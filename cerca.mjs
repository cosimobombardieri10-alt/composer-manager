import fs from "node:fs";
const cfg = JSON.parse(fs.readFileSync("config.json", "utf8"));
const oggi = new Date().toISOString().slice(0, 10);
const schema = `Rispondi SOLO con un array JSON di oggetti {name,url,deadline ("AAAA-MM-GG" o ""),min (minuti minimi, 0 se assente),max (minuti massimi, 0),maxP (esecutori massimi, 0),minYear (0),stato ("Inedita" se solo opere inedite, altrimenti ""),allowed (array scelto SOLO tra: ${cfg.strumenti.join(", ")}; vuoto se organico libero),note (una riga)}. Includi solo concorsi aperti (scadenza dopo ${oggi}) con una pagina ufficiale. Non inventare nulla. Se non ce ne sono, rispondi [].`;
const UA = { "user-agent": "Mozilla/5.0 (compatible; ComposerManager/1.0)" };
const testo = h => h.replace(/<(script|style|noscript)[\s\S]*?<\/\1>/gi, " ").replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim();
async function scarica(u) { const r = await fetch(u, { headers: UA, signal: AbortSignal.timeout(20000) }); if (!r.ok) throw new Error(r.status); return r.text(); }

async function leggiSiti() {
  let out = "";
  for (const s of cfg.siti) {
    try {
      const h = await scarica(s); out += `\nFONTE: ${s}\n${testo(h).slice(0, 8000)}\n`;
      const host = new URL(s).hostname, visti = new Set([s]); let n = 0;
      for (const m of h.matchAll(/href="([^"#]+)"/gi)) {
        if (n >= 5) break; let u; try { u = new URL(m[1], s).href } catch { continue }
        if (visti.has(u) || new URL(u).hostname !== host || !/bando|concors|call|competition|contest|award|prize|regolament|rules/i.test(u)) continue;
        visti.add(u); n++;
        try { out += `\nFONTE: ${u}\n${testo(await scarica(u)).slice(0, 5000)}\n` } catch { }
      }
    } catch (e) { console.error("Sito non leggibile:", s, e.message) }
  }
  return out.slice(0, cfg.max_caratteri || 20000);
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
  if (!c || !c.name || !/^https:\/\//.test(c.url || "")) return null;
  const dl = /^\d{4}-\d\d-\d\d$/.test(c.deadline) ? c.deadline : "";
  if (dl && dl < oggi) return null;
  return { name: String(c.name), url: c.url, deadline: dl, min: +c.min || 0, max: +c.max || 0, maxP: +c.maxP || 0, minYear: +c.minYear || 0,
    stato: c.stato === "Inedita" ? "Inedita" : "", note: String(c.note || ""), allowed: (c.allowed || []).filter(x => cfg.strumenti.includes(x)), fonte: c.fonte, trovato: oggi };
}
const vecchi = fs.existsSync("data/concorsi.json") ? JSON.parse(fs.readFileSync("data/concorsi.json", "utf8")).concorsi || [] : [];
const siti = cfg.siti.length ? await leggiSiti() : "";
const lavori = [["gemini", () => gemini(siti)], ["claude", () => claude(siti)], ...cfg.compatibili.map(p => [p.nome, () => compat(p, siti)])];
const nuovi = []; let tentati = 0, riusciti = 0;
for (const [nome, f] of lavori) {
  try { const r = await f(); if (r === null) continue; tentati++; riusciti++; nuovi.push(...r); console.log(nome + ": " + r.length + " concorsi") }
  catch (e) { tentati++; console.error("ERRORE", e.message) }
}
if (!riusciti) { console.error(tentati ? "Tutti i provider hanno dato errore (vedi sopra)." : "Nessuna chiave API trovata nei Secrets."); process.exit(1) }
const mappa = new Map();
for (const c of [...vecchi, ...nuovi.map(pulisci)]) {
  if (!c || (c.deadline && c.deadline < oggi)) continue;
  const key = c.name.toLowerCase(); if (!mappa.has(key)) mappa.set(key, c);
}
fs.mkdirSync("data", { recursive: true });
fs.writeFileSync("data/concorsi.json", JSON.stringify({ aggiornato: oggi, concorsi: [...mappa.values()] }, null, 1));
console.log(`Concorsi aperti: ${mappa.size}`);
