# Composer Manager — versione web con ricerca giornaliera

Ogni giorno GitHub esegue `cerca.mjs`: legge i siti elencati in `config.json`, li fa analizzare da Gemini, OpenRouter, Groq, Mistral (e Claude, se imposti la chiave) e salva i concorsi aperti in `data/concorsi.json`. L'app li carica e li confronta con il tuo catalogo.

Passi (dettagli nella guida in chat):
1. Estrai lo zip. Crea un repository PUBBLICO su github.com e carica tutto il contenuto, cartelle `.github` e `data` comprese.
2. Crea almeno una chiave API gratuita (Gemini, OpenRouter, Groq o Mistral) e salvala in Settings → Secrets and variables → Actions come `GEMINI_API_KEY`, `OPENROUTER_API_KEY`, `GROQ_API_KEY`, `MISTRAL_API_KEY`.
3. Scrivi i siti in `config.json`, nell'elenco "siti".
4. Settings → Pages → Deploy from a branch → main, cartella root.
5. Actions → Ricerca concorsi → Run workflow.

Non scrivere mai le chiavi nei file: vanno solo nei Secrets. I risultati dell'IA vanno controllati sul bando ufficiale.
