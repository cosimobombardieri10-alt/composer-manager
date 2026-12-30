// Controlla le chiavi API e stampa un riepilogo chiaro. Non stampa mai le chiavi.
import fs from "node:fs";
const cfg = JSON.parse(fs.readFileSync("config.json", "utf8"));
const prove = [
  { n: "TAVILY_API_KEY", d: "ricerca sul web (Tavily)", f: k => fetch("https://api.tavily.com/search", { method: "POST", headers: { "content-type": "application/json", authorization: "Bearer " + k }, body: JSON.stringify({ query: "composition competition", max_results: 1 }) }) },
  { n: "GEMINI_API_KEY", d: `Gemini, modello ${cfg.gemini_model}`, f: k => fetch(`https://generativelanguage.googleapis.com/v1beta/models/${cfg.gemini_model}`, { headers: { "x-goog-api-key": k } }) },
  { n: "OPENROUTER_API_KEY", d: "OpenRouter", f: k => fetch("https://openrouter.ai/api/v1/auth/key", { headers: { authorization: "Bearer " + k } }) },
  { n: "GROQ_API_KEY", d: "Groq (Llama)", f: k => fetch("https://api.groq.com/openai/v1/models", { headers: { authorization: "Bearer " + k } }) },
  { n: "MISTRAL_API_KEY", d: "Mistral", f: k => fetch("https://api.mistral.ai/v1/models", { headers: { authorization: "Bearer " + k } }) },
  { n: "ANTHROPIC_API_KEY", d: "Claude (a pagamento, facoltativa)", f: k => fetch("https://api.anthropic.com/v1/models", { headers: { "x-api-key": k, "anthropic-version": "2023-06-01" } }) },
];
const spiega = { 401: "chiave non valida o scaduta: ricreala nei Secrets, senza spazi", 403: "chiave non autorizzata o servizio non abilitato", 404: "modello o indirizzo non più disponibile: cambia il nome in config.json", 429: "limite gratuito raggiunto: riprova più tardi" };
let valide = 0, errori = 0; const llm = [];
console.log("=== Verifica delle chiavi ===");
for (const p of prove) {
  const k = (process.env[p.n] || "").trim();
  if (!k) { console.log(`–  ${p.n}: non impostata (${p.d})`); continue }
  try {
    const r = await p.f(k);
    if (r.ok) { console.log(`✔  ${p.n}: chiave valida (${p.d})`); valide++; if (p.n != "TAVILY_API_KEY") llm.push(p.n) }
    else { console.log(`✖  ${p.n}: errore ${r.status} - ${spiega[r.status] || "controlla la chiave"}`); errori++ }
  } catch (e) { console.log(`✖  ${p.n}: nessuna risposta (${e.message})`); errori++ }
}
if (/\s/.test(process.env.TAVILY_API_KEY || "")) console.log("!  TAVILY_API_KEY contiene spazi o a capo: ricreala incollando solo la chiave");
console.log("--- Riepilogo ---");
console.log(process.env.TAVILY_API_KEY ? "Ricerca sul web: Tavily impostata" : "Ricerca sul web: Tavily NON impostata (l'agente userà solo Gemini)");
if (!llm.length) { console.log("ATTENZIONE: nessun modello valido (Gemini, Llama o altri): la ricerca non può estrarre i concorsi."); process.exit(1) }
console.log(`Modelli pronti: ${llm.join(", ")}`);
if (errori) console.log(`Ci sono ${errori} chiavi con errore: i servizi corrispondenti verranno saltati.`);
