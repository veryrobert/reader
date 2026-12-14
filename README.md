# Reader

A personal read-later app that reads articles aloud. It has one user: you.

You save a link, it pulls out the article text, and it reads it to you paragraph by paragraph with a Google voice. The paragraph being read is highlighted. Two voice engines are built in, and you switch between them in the Voice sheet:

- **Chirp 3 HD.** Fast and steady. Priced per character, with a monthly free allowance.
- **Gemini TTS.** Takes a written direction for tone and pace. Slower to generate.

Both use the same 30 voice names. Audio for each paragraph is generated once and cached, so listening again costs nothing. Playback speed is applied in the browser, so it doesn't create new audio.

## Demo

https://reader.robertfarrelly.com/demo is the real app on three sample articles, open to anyone without a password. Nothing is saved, saving links is switched off, and it never calls Google. Charon and Kore on Chirp, and Kore on Gemini, play recordings kept in `public/demo/audio`. Any other voice is read by the browser's own voice.

The recordings are made once with your Google login, then committed:

```bash
npm run demo:audio
```

That costs a few cents at most. Run it again after changing `lib/demo/articles.json`, which holds the sample articles; it skips recordings that already exist.

## Where it lives

| | |
| --- | --- |
| Live | https://reader.robertfarrelly.com |
| Demo | https://reader.robertfarrelly.com/demo |
| Local | https://reader.test |
| Code | https://github.com/veryrobert/reader (private) |
| Hosting | Vercel, team `veryroberts-projects`, project `reader`, Hobby plan |
| DNS | Cloudflare, `robertfarrelly.com` |
| Voices | Google Cloud project `project-c13d02ac-5ebd-4102-9c6` |
| Listed on | https://index.robertfarrelly.com |

## Stack

- Next.js 16 (App Router), React 19, TypeScript
- Tailwind CSS 4, Motion for transitions, Lucide icons
- Geist for the interface, Newsreader for reading
- Defuddle and linkedom to extract articles
- Google Cloud Text-to-Speech for both voice engines
- Vercel Blob for article and audio storage. Locally, files go in `./.data`.

## Run it locally

Reader runs alongside the other projects in `~/Sites` at https://reader.test. It is listed in `~/Sites/.local-dev/sites.config.cjs` on port 5117, Caddy proxies the `.test` name to it, and pm2 keeps the dev server running.

First time:

```bash
cd ~/Sites/reader
npm install
gcloud auth application-default login
gcloud auth application-default set-quota-project project-c13d02ac-5ebd-4102-9c6
printf 'GOOGLE_PROJECT_ID=project-c13d02ac-5ebd-4102-9c6\n' > .env.local
~/Sites/.local-dev/setup.sh
```

After that, `pm2 restart reader` restarts it and `pm2 logs reader` shows its output. `npm run dev` on its own also works, at http://localhost:3000.

Locally there is no password when `APP_TOKEN` is empty, and files are kept in `./.data`. Saving and reading work without Google. Listening uses your own Google login from the `gcloud` step.

## Google Cloud setup

Already done for project `project-c13d02ac-5ebd-4102-9c6` (My First Project):

- Cloud Text-to-Speech API and Agent Platform (Vertex AI) API are on.
- Service account `reader-tts` has Agent Platform User and Service Usage Consumer.
- Workload identity pool `vercel` with OIDC provider `vercel`. The issuer is `https://oidc.vercel.com/veryroberts-projects` and the allowed audience is `https://vercel.com/veryroberts-projects`.
- `owner:veryroberts-projects:project:reader:environment:production` may act as `reader-tts`.

Your Google organisation blocks service account keys, so the app doesn't use one. It signs in to Google in one of two ways:

- **Locally:** your own Google login, through `gcloud auth application-default login`.
- **On Vercel:** Vercel's OIDC token, exchanged for short-lived Google credentials. Only the production deployment of a Vercel project named `reader` is trusted. To let preview deployments use voices too, add a second principal in the pool's Grant access panel, ending in `environment:preview`.

## Deploy to Vercel

1. Push to GitHub (`veryrobert/reader`) and import the repo in Vercel.
2. In the project, go to Storage → Create → Blob and connect it. That adds `BLOB_READ_WRITE_TOKEN` for you.
3. Keep the project name `reader`, because Google trusts that exact name. Add these environment variables:
   ```
   APP_TOKEN=a long password of your choice
   GOOGLE_PROJECT_ID=project-c13d02ac-5ebd-4102-9c6
   GCP_PROJECT_NUMBER=538899265074
   GCP_SERVICE_ACCOUNT_EMAIL=reader-tts@project-c13d02ac-5ebd-4102-9c6.iam.gserviceaccount.com
   GCP_WORKLOAD_IDENTITY_POOL_ID=vercel
   GCP_WORKLOAD_IDENTITY_POOL_PROVIDER_ID=vercel
   ```
4. Deploy.
5. Add the domain. In the Vercel project, go to Settings → Domains and add `reader.robertfarrelly.com`. In Cloudflare, add a DNS record for `robertfarrelly.com`:
   - Type: `CNAME`
   - Name: `reader`
   - Target: the value Vercel shows for the domain
   - Proxy status: DNS only (grey cloud), so Vercel can issue the HTTPS certificate
6. Open https://reader.robertfarrelly.com on your phone, sign in with `APP_TOKEN`, then use Share → Add to Home Screen.

Pushing to `main` deploys again.

`APP_TOKEN` is your password. Make it long. Your browser stores a hash of it in a cookie that lasts about a year.

## Saving from your phone (iOS Shortcut)

Create a Shortcut called **Save to Reader**:

1. In its details, turn on **Show in Share Sheet** and set it to receive URLs and Safari web pages.
2. Add **Get Contents of URL** with:
   - URL: `https://reader.robertfarrelly.com/api/articles`
   - Method: `POST`
   - Headers: `Authorization` = `Bearer YOUR_APP_TOKEN`
   - Request Body: JSON, with key `url` and value **Shortcut Input**
3. Add **Show Notification** with the text "Saved".

In Safari, Share → Save to Reader.

For pages behind a login, a second version of the Shortcut can use **Run JavaScript on Web Page** to return `document.documentElement.outerHTML` and send it as `html` alongside `url`. Reader then uses the page as you see it.

## Saving from a desktop browser

Add this as a bookmark:

```
javascript:location.href='https://reader.robertfarrelly.com/?save='+encodeURIComponent(location.href)
```

On Android, the installed app appears in the share sheet without any setup.

## How it works

- `POST /api/articles` takes `{ url, html? }`, runs Defuddle, splits the result into blocks (paragraphs, headings, quotes, list items, images) and saves `articles/{id}.json` and `meta/{id}.json`. Paragraphs over about 2,800 bytes are split at sentence boundaries to stay inside Google's request limits.
- `GET /api/tts?id&block&provider&voice&style` returns the cached MP3 URL for one block, or generates it first. The player fetches the next two paragraphs while one is playing.
- The player is a single `<audio>` element. A silent clip plays on your first tap so iOS lets later paragraphs play. Lock screen and headphone controls go through the Media Session API (next/previous track = next/previous paragraph).
- Voice, speed and where you stopped in each article are kept in the browser's local storage.

## Files

```
app/
  page.tsx               library (server: auth and list)
  login/page.tsx
  demo/page.tsx          public demo, sample articles
  api/articles/          save, list, get, delete
  api/tts/route.ts       both voice engines, cached
  api/files/             serves ./.data locally
components/
  App.tsx                view state, URL sync, transitions
  Library.tsx  Reader.tsx  Player.tsx  VoiceSheet.tsx
lib/
  extract.ts  tts.ts  storage.ts  articles.ts  auth.ts
  usePlayer.ts           playback, prefetch, Media Session
  voices.ts              voice list and defaults
  demo/                  sample articles and recorded-voice lookup
scripts/
  demo-audio.mjs         records the demo audio
```
