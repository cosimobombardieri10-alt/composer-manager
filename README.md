# Composer Manager — versione GitHub

Ogni giorno GitHub esegue `cerca.mjs`: legge i siti di `config.json`, cerca con le 30 parole chiave (ne usa un gruppo diverso ogni giorno), analizza le pagine con Gemini, Llama e gli altri servizi gratuiti e salva i concorsi aperti in `data/concorsi.json`. L'app li carica e li confronta con il tuo catalogo, applicando i filtri di età, nazionalità e quota.

## File da caricare nel repository (Add file → Upload files, sostituiscono i vecchi)
- `index.html`, `cerca.mjs`, `config.json`, `manifest.webmanifest`, `sw.js`, `icon-192.png`, `icon-512.png` nella cartella principale
- `.github/workflows/cerca.yml` (se non si carica, crealo con Add file → Create new file, nome `.github/workflows/cerca.yml`)
- NON caricare `data/concorsi.json`: contiene i concorsi già trovati.

## Secrets (Settings → Secrets and variables → Actions)
`GEMINI_API_KEY` (consigliata), `GROQ_API_KEY` o `OPENROUTER_API_KEY` (Llama), `MISTRAL_API_KEY`, `TAVILY_API_KEY` (facoltative). Le chiavi vanno solo nei Secrets, mai nei file.

## Account Google (facoltativo)
In `config.json` scrivi l'ID client Google in `"google_client_id"`, oppure incollalo nell'app. Origine JavaScript autorizzata: `https://TUONOME.github.io`. I dati stanno in una cartella nascosta del tuo Google Drive.

## Dopo il caricamento
Actions → Ricerca concorsi → Run workflow. Non usare «Re-run» sulle vecchie esecuzioni. I risultati dell'IA vanno sempre controllati sul bando ufficiale.

## Versione Android
- Installazione immediata: dal telefono apri l'app in Chrome, sezione **Android**, pulsante «Installa l'app su Android».
- File APK (facoltativo, gratuito): 1) vai su pwabuilder.com e incolla l'indirizzo dell'app; 2) «Package for stores» → Android → genera il pacchetto e scarica lo zip; 3) nel repository: Releases → Create a new release → carica il file `.apk`; 4) copia l'indirizzo del file e scrivilo in `config.json` nel campo `"android_apk_url"` (deve iniziare con https://). Nell'app compare il pulsante «Scarica APK». Senza il file `assetlinks.json` sul dominio principale l'app mostra una barra del browser in alto.

## Ricerca approfondita
Workflow `.github/workflows/approfondita.yml` (ogni domenica e a richiesta: Actions → Ricerca approfondita → Run workflow). Combina parole chiave come Composition Competition, Call for Scores, Call for Works con anno e organico, legge le pagine trovate, segue i collegamenti ai bandi e aggiunge i concorsi a `data/concorsi.json`. Richiede `TAVILY_API_KEY` (consigliata) oppure `GEMINI_API_KEY`. Le parole chiave si modificano in `config.json`, sezione `"approfondita"`.

https://cosimobombardieri10-alt.github.io/composer-manager/
