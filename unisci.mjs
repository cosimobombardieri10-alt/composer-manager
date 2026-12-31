// Unisce due versioni di data/concorsi.json (quella già nel repository e la nostra) senza perdere nulla.
// Uso: node unisci.mjs <file-da-aggiornare> <altro-file>
import fs from "node:fs";
const [, , base, altro] = process.argv;
const leggi = f => { try { return JSON.parse(fs.readFileSync(f, "utf8")) } catch { return {} } };
const nrm = s => String(s || "").normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
const a = leggi(base), b = leggi(altro), oggi = new Date().toISOString().slice(0, 10), mappa = new Map();
for (const c of [...(a.concorsi || []), ...(b.concorsi || [])]) {
  const k = nrm(c && c.name); if (!k) continue;
  const p = mappa.get(k);
  if (!p) mappa.set(k, c); else if ((c.trovato || "") >= (p.trovato || "")) mappa.set(k, { ...p, ...c });
}
const max = (x, y) => (x || "") > (y || "") ? x : y;
const out = { aggiornato: max(a.aggiornato, b.aggiornato) || oggi, approfondita: max(a.approfondita, b.approfondita) || "", concorsi: [...mappa.values()].filter(c => !c.deadline || c.deadline >= oggi) };
fs.writeFileSync(base, JSON.stringify(out, null, 1));
console.log(`Unione: ${(a.concorsi || []).length} + ${(b.concorsi || []).length} -> ${out.concorsi.length} concorsi`);
