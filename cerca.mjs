import fs from "node:fs";
const cfg = JSON.parse(fs.readFileSync("config.json", "utf8"));
const oggi = new Date().toISOString().slice(0, 10);
const schema = `Rispondi SOLO con un array JSON di oggetti {name,url,deadline ("AAAA-MM-GG" o ""),min (minuti minimi, 0 se assente),max (minuti massimi, 0),maxP (esecutori massimi, 0),minYear (0),etaMin (0),etaMax (0 = nessun limite d’età massimo),naz (paesi ammessi in italiano separati da virgola; stringa vuota se aperto a tutte le nazionalità),fee (quota di iscrizione numerica, 0 se gratuito, null se non indicata),valuta (es. EUR),stato ("Inedita" se solo opere inedite, altrimenti ""),allowed (array scelto SOLO tra: ${cfg.strumenti.map(n => n + (cfg.inglese?.[n] ? " (" + cfg.inglese[n] + ")" : "")).join(", ")}; scrivi sempre solo il nome italiano, senza le parentesi; vuoto se organico libero),note (una riga),pagina (indirizzo della FONTE da cui hai letto il concorso, se presente nel testo)}. Includi solo concorsi aperti (scadenza dopo ${oggi}) con una pagina ufficiale. Non inventare nulla. Se non ce ne sono, rispondi [].`;
const UA = { "user-agent": "Mozilla/5.0 (compatible; ComposerManager/1.0)" };
const testo = h => h.replace(/<(script|style|noscript)[\s\S]*?<\/\1>/gi, " ").replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim();
async function scarica(u) { const r = await fetch(u, { headers: UA, signal: AbortSignal.timeout(20000) }); if (!r.ok) throw new Error(r.status); return r.text(); }

async function leggiSiti() {
  const out = [], visti = new Set();
  for (const s of cfg.siti) {
    try {
      const h = await scarica(s); let t = `\nFONTE: ${s}\n${testo(h).slice(0, 8000)}\n`;
      const host = new URL(s).hostname; visti.add(s); let n = 0;
      for (const m of h.matchAll(/href="([^"#]+)"/gi)) {
        if (n >= 5) break; let u; try { u = new URL(m[1], s).href } catch { continue }
        if (visti.has(u) || new URL(u).hostname !== host || !/bando|concors|call|competition|contest|award|prize|regolament|rules|opportunit|\/opps?\//i.test(u)) continue;
        visti.add(u); n++;
        try { t += `\nFONTE: ${u}\n${testo(await scarica(u)).slice(0, 1200)}\n` } catch { }
      }
      out.push(t);
    } catch (e) { console.error("Sito non leggibile:", s, e.message) }
  }
  return out;
}
function gruppi(a) {
  const max = cfg.max_caratteri || 20000, g = []; let cur = "";
  for (const t of a) { if (cur && cur.length + t.length > max) { g.push(cur); cur = "" } cur += t }
  if (cur) g.push(cur); return g.length ? g : [""];
}
const pausa = ms => new Promise(r => setTimeout(r, process.env.CM_PAUSA !== undefined ? +process.env.CM_PAUSA : ms));
async function perGruppi(f) {
  const tutti = []; let ok = 0, ultimo;
  for (const g of GR) {
    try { const r = await f(g); if (r === null) return null; ok++; tutti.push(...r) } catch (e) { ultimo = e; console.error("ERRORE", e.message) }
    await pausa(4000);
  }
  if (!ok) throw ultimo; return tutti;
}
const promptWeb = siti => `Cerca sul web concorsi di composizione musicale attualmente aperti. Siti da controllare: ${cfg.siti.join(", ") || "(nessuno)"}. Query utili: ${cfg.query.join("; ")}. ${schema}${siti ? "\n\nTESTO DELLE PAGINE DEI SITI:\n" + siti : ""}`;

async function gemini(siti) {
  const k = process.env.GEMINI_API_KEY; if (!k) return null;
  const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${cfg.gemini_model}:generateContent`, {
    method: "POST", headers: { "content-type": "application/json", "x-goog-api-key": k },
    body: JSON.stringify({ contents: [{ parts: [{ text: promptWeb(siti) }] }], tools: [{ google_search: {} }] })
  });
  if (!r.ok) throw new Error("Gemini " + r.status + " " + (await r.text()).slice(0, 200));
  const j = await r.json();
  return estrai((j.candidates?.[0]?.content?.parts || []).map(p => p.text || "").join(""), "gemini");
}
async function claude(siti) {
  const k = process.env.ANTHROPIC_API_KEY; if (!k) return null;
  const r = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST", headers: { "content-type": "application/json", "x-api-key": k, "anthropic-version": "2023-06-01" },
    body: JSON.stringify({ model: cfg.claude_model, max_tokens: 4000, tools: [{ type: "web_search_20250305", name: "web_search", max_uses: 5 }], messages: [{ role: "user", content: promptWeb(siti) }] })
  });
  if (!r.ok) throw new Error("Claude " + r.status + " " + (await r.text()).slice(0, 200));
  const j = await r.json();
  return estrai((j.content || []).filter(b => b.type === "text").map(b => b.text).join(""), "claude");
}
async function compat(p, siti) {
  const k = process.env[p.chiave]; if (!k) return null; if (!siti) return [];
  const r = await fetch(p.url, {
    method: "POST", headers: { "content-type": "application/json", authorization: "Bearer " + k },
    body: JSON.stringify({ model: p.modello, temperature: 0, messages: [{ role: "user", content: `Dal testo di queste pagine di concorsi di composizione estrai i concorsi. ${schema}\n\nTESTO:\n${siti}` }] })
  });
  if (!r.ok) throw new Error(p.nome + " " + r.status + " " + (await r.text()).slice(0, 200));
  const j = await r.json();
  return estrai(j.choices?.[0]?.message?.content || "", p.nome);
}
function estrai(t, fonte) {
  const a = t.indexOf("["), b = t.lastIndexOf("]");
  if (a < 0 || b < a) return [];
  return JSON.parse(t.slice(a, b + 1)).map(c => ({ ...c, fonte }));
}
function pulisci(c) {
  if (!c || !c.name) return null;
  const web = u => /^https?:\/\//.test(u || "") ? u : "";
  const url = web(c.url) || web(c.pagina);
  const dl = /^\d{4}-\d\d-\d\d$/.test(c.deadline) ? c.deadline : "";
  if (dl && dl < oggi) return null;
  if (!url && !dl) return null;
  return { name: String(c.name), url, deadline: dl, min: +c.min || 0, max: +c.max || 0, maxP: +c.maxP || 0, minYear: +c.minYear || 0, etaMin: +c.etaMin || 0, etaMax: +c.etaMax || 0, naz: Array.isArray(c.naz) ? c.naz.join(", ") : String(c.naz || ""), fee: typeof c.fee === "number" ? c.fee : null, valuta: String(c.valuta || "€"),
    stato: c.stato === "Inedita" ? "Inedita" : "", note: String(c.note || ""), allowed: (c.allowed || []).filter(x => cfg.strumenti.includes(x)), fonte: c.fonte, trovato: oggi };
}
async function chat(prompt) {
  const g = process.env.GEMINI_API_KEY;
  if (g) {
    const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${cfg.gemini_model}:generateContent`, { method: "POST", headers: { "content-type": "application/json", "x-goog-api-key": g }, body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }] }) });
    if (r.ok) { const j = await r.json(); return (j.candidates?.[0]?.content?.parts || []).map(p => p.text || "").join(""); }
    console.error("agente: Gemini", r.status);
  }
  for (const p of cfg.compatibili) {
    const k = process.env[p.chiave]; if (!k) continue;
    const r = await fetch(p.url, { method: "POST", headers: { "content-type": "application/json", authorization: "Bearer " + k }, body: JSON.stringify({ model: p.modello, temperature: 0, messages: [{ role: "user", content: prompt }] }) });
    if (r.ok) { const j = await r.json(); return j.choices?.[0]?.message?.content || ""; }
    console.error("agente:", p.nome, r.status);
  }
  throw new Error("Agente: nessun modello disponibile");
}
async function tavily(q, n) {
  const r = await fetch("https://api.tavily.com/search", { method: "POST", headers: { "content-type": "application/json", authorization: "Bearer " + process.env.TAVILY_API_KEY }, body: JSON.stringify({ query: q, search_depth: "basic", max_results: n }) });
  if (!r.ok) throw new Error("Tavily " + r.status + " " + (await r.text()).slice(0, 150));
  return (await r.json()).results || [];
}
// Senza Tavily la ricerca sul web la fa Gemini stesso (Google Search), una parola chiave alla volta.
async function geminiCerca(q) {
  const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${cfg.gemini_model}:generateContent`, { method: "POST", headers: { "content-type": "application/json", "x-goog-api-key": process.env.GEMINI_API_KEY }, body: JSON.stringify({ contents: [{ parts: [{ text: `Cerca sul web concorsi di composizione musicale con questa ricerca: "${q}". ${schema}` }] }], tools: [{ google_search: {} }] }) });
  if (!r.ok) throw new Error("Gemini " + r.status + " " + (await r.text()).slice(0, 150));
  const j = await r.json();
  return estrai((j.candidates?.[0]?.content?.parts || []).map(p => p.text || "").join(""), "agente");
}
// Agente: cerca con le parole chiave, legge le pagine trovate, estrae i concorsi e propone nuove ricerche.
// Con --approfondita: più parole chiave combinate (anno, organico), più risultati, segue i collegamenti utili e fa più giri.
const DEEP = process.argv.includes("--approfondita") || process.env.CM_DEEP === "1";
const nrm = s => String(s || "").normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
const KW = /deadline|scadenza|call for|competition|contest|prize|award|concorso|bando|submission|candidatur|wettbewerb|concours|concurso/i;
const LINK = /call for|competition|contest|prize|award|bando|concors|apply|submission|guideline|rules|regolament|score|wettbewerb|concours/i;
const NO = /facebook|twitter|instagram|youtube|linkedin|google|mailto:|javascript:|\.(jpe?g|png|gif|zip|pdf|mp3|mp4)(\?|$)/i;
function linkUtili(h, base, n) {
  const out = []; const re = /<a\s[^>]*href="([^"#]+)"[^>]*>([\s\S]*?)<\/a>/gi; let m;
  while ((m = re.exec(h)) && out.length < n) {
    let u; try { u = new URL(m[1], base).href } catch { continue }
    if (!/^https?:/.test(u) || NO.test(u) || out.includes(u)) continue;
    if (LINK.test(u + " " + testo(m[2]))) out.push(u);
  }
  return out;
}
function queryApprofondite(D, n) {
  const y = new Date().getFullYear(), anni = D.anni || (new Date().getMonth() >= 5 ? [y + 1, y + 2] : [y, y + 1]);
  const base = D.parole_chiave_base || ["Composition Competition", "Call for Scores", "Call for Works", "Call for Submissions", "Composition Prize", "Composition Award", "Commission Competition", "Concorso di composizione", "Premio di composizione", "Kompositionswettbewerb"];
  const ctx = D.contesti || ["wind orchestra", "orchestra", "chamber ensemble", "unpublished work", "open to all ages", "international"];
  const tutte = [];
  for (const k of base) { for (const a of anni) tutte.push(`${k} ${a}`); for (const c of ctx) tutte.push(`${k} ${anni[0]} ${c}`) }
  const inizio = Math.floor(Date.now() / 6e4) % tutte.length;
  return Array.from({ length: Math.min(n, tutte.length) }, (_, i) => tutte[(inizio + i * 7) % tutte.length]).filter((q, i, a) => a.indexOf(q) === i);
}
async function agente() {
  const T = !!process.env.TAVILY_API_KEY;
  if (!T && !process.env.GEMINI_API_KEY) return null;
  const D = { giri: 3, query_per_giro: 16, risultati_per_query: 8, pagine_per_giro: 30, link_per_pagina: 2, ...(cfg.approfondita || {}) };
  const A = DEEP ? { ...D, interessi: (cfg.agente || {}).interessi } : cfg.agente || {};
  const giri = A.giri || 2, maxPag = A.pagine_per_giro || 12, nRis = DEEP ? D.risultati_per_query : 5;
  const perGiro = (DEEP && !T) ? Math.min(A.query_per_giro, 8) : (A.query_per_giro || 6);
  const usate = new Set(), viste = new Set(), trovati = []; let ok = 0;
  let queries;
  if (DEEP) queries = queryApprofondite(D, perGiro);
  else {
    // con molte parole chiave, ogni giorno ne usa un gruppo diverso: in pochi giorni le copre tutte
    const inizio = (Math.floor(Date.now() / 864e5) * perGiro) % cfg.query.length;
    queries = Array.from({ length: Math.min(perGiro, cfg.query.length) }, (_, i) => cfg.query[(inizio + i) % cfg.query.length]);
  }
  for (let g = 1; g <= giri && queries.length; g++) {
    const pagine = [];
    for (const q of queries) {
      usate.add(q);
      try {
        if (T) { for (const r of await tavily(q, nRis)) if (r.url && !viste.has(r.url) && pagine.length < maxPag) { viste.add(r.url); pagine.push(r) } }
        else { trovati.push(...await geminiCerca(q)); await pausa(4000) }
        ok++;
      } catch (e) { console.error("agente:", e.message) }
    }
    let testi = [];
    for (const r of pagine) {
      let t = r.content || "", h = "";
      try { h = await scarica(r.url); t = testo(h).slice(0, DEEP ? 3000 : 3500) } catch { }
      testi.push(`\nFONTE: ${r.url}\n${t}\n`);
      if (DEEP && h) for (const u of linkUtili(h, r.url, D.link_per_pagina)) {
        if (viste.has(u)) continue; viste.add(u);
        try { testi.push(`\nFONTE: ${u}\n${testo(await scarica(u)).slice(0, 1800)}\n`) } catch { }
      }
    }
    if (DEEP) testi = testi.filter(t => KW.test(t));
    for (const gr of testi.length ? gruppi(testi) : []) {
      try { trovati.push(...estrai(await chat(`Dal testo di queste pagine estrai i concorsi di composizione musicale. ${schema}\n\nTESTO:\n${gr}`), "agente")); ok++ } catch (e) { console.error("agente:", e.message) }
      await pausa(4000);
    }
    if (g < giri) {
      try {
        const t = await chat(`Sei un agente che cerca concorsi di composizione. Interessi del compositore: ${(A.interessi || []).join(", ") || "nessuno indicato"}. Query già usate: ${[...usate].join(" | ")}. Concorsi finora trovati: ${trovati.map(c => c.name).join("; ") || "nessuno"}. Proponi al massimo ${perGiro} NUOVE query di ricerca web, diverse dalle precedenti, in italiano o inglese, per scoprire altri concorsi aperti. Rispondi SOLO con un array JSON di stringhe.`);
        queries = JSON.parse(t.slice(t.indexOf("["), t.lastIndexOf("]") + 1)).filter(x => typeof x === "string" && !usate.has(x)).slice(0, perGiro);
      } catch { queries = [] }
    }
  }
  if (!ok) throw new Error("Agente: nessuna ricerca è riuscita (controlla le chiavi e i modelli)");
  console.log(`agente${DEEP ? " (approfondita)" : ""}: ${usate.size} query, ${viste.size} pagine lette`);
  return trovati;
}
const prev = fs.existsSync("data/concorsi.json") ? JSON.parse(fs.readFileSync("data/concorsi.json", "utf8")) : {};
const vecchi = prev.concorsi || [];
const GR = gruppi(!DEEP && cfg.siti.length ? await leggiSiti() : []);
if (!DEEP) console.log("Gruppi di pagine da analizzare:", GR.length); else console.log("Ricerca approfondita: solo agente con parole chiave");
const lavori = DEEP ? [["agente", agente]] : [["gemini", () => perGruppi(g => gemini(g))], ["claude", () => perGruppi(g => claude(g))], ["agente", agente], ...cfg.compatibili.map(p => [p.nome, () => perGruppi(g => compat(p, g))])];
const nuovi = []; let tentati = 0, riusciti = 0;
for (const [nome, f] of lavori) {
  try { const r = await f(); if (r === null) continue; tentati++; riusciti++; nuovi.push(...r); console.log(nome + ": " + r.length + " concorsi") }
  catch (e) { tentati++; console.error("ERRORE", e.message) }
}
if (!riusciti) { console.error(tentati ? "Tutti i provider hanno dato errore (vedi sopra)." : "Nessuna chiave API trovata nei Secrets."); process.exit(1) }
const mappa = new Map();
for (const c of [...vecchi, ...nuovi.map(pulisci)]) {
  if (!c || (c.deadline && c.deadline < oggi)) continue;
  const key = nrm(c.name); if (key && !mappa.has(key)) mappa.set(key, c);
}
fs.mkdirSync("data", { recursive: true });
fs.writeFileSync("data/concorsi.json", JSON.stringify({ aggiornato: oggi, approfondita: DEEP ? oggi : (prev.approfondita || ""), concorsi: [...mappa.values()] }, null, 1));
console.log(`Concorsi aperti: ${mappa.size}`);
