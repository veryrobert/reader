# Reader: notes

The detail behind the README: every feature, how it's built, and how to set it up.

## Features in detail

- **Queue and archive.** New saves go in the queue. When an article finishes it moves to the archive, and the next one in the queue starts. Turn that off under "Play the next article" in Settings (the button at the top of the library), which is also where you pick the voice: swipe through the voice cards, each named with Google's one-word description of it, and the one that settles in the middle is chosen and plays a short sample. The samples either side are made and loaded ahead, so swiping plays at once. The archive button in the reader moves an article either way by hand.
- **Progress.** Each row shows how far through you are, or Finished.
- **Synced position.** Where you stopped is saved on the server, so the phone picks up where the laptop left off. The newer of the two positions wins.
- **Word highlight.** The word being spoken is marked, and Back 30 seconds crosses into earlier paragraphs. Google's voices don't give word timings, so by default `lib/align.ts` estimates them from the audio's pauses. The sync button in the speed reader turns on exact timing (remembered on the device): `/api/timings` then runs each paragraph's audio once through Google Speech-to-Text with word times, lines the transcript up with the paragraph's words (`lib/timings.ts`) and keeps the result next to the audio. While it's on, the paragraph highlight and the speed reader both use it; until it arrives, or if it fails, the estimate stands in. It costs per minute of audio after a free hour a month, which is why it's off unless switched on. Speech-to-Text needs the Cloud Speech-to-Text API enabled in the Google project; the first 60 minutes a month are free.
- **Reading view.** The paragraph being read stays at full strength and the others fade back a little. A hairline across the top of the screen shows how far through the article the voice is. The bars and player fade when you scroll down and come back when you scroll up (in the library too), and are always shown near the top and end of the page.
- **Gapless paragraphs.** With about five seconds of a paragraph left, the next one's audio is loaded and its words timed. Google's audio has up to a second of silence at each end, so once the voice stops speaking the next paragraph starts after a short pause, from just before its first word, rather than playing the silence out.
- **Listening from a paragraph.** Double-tap a paragraph to start the voice there; a single tap does nothing but bring the bars back.
- **Transitions.** Opening an article carries its title and picture across from the list; tabs, and going into or out of a feed, slide toward the side you're heading.
- **Swipe between articles.** In an article, swipe left for the next one in the list and right for the previous one (queue or archive, whichever it's in).
- **Speed reader.** Speed read in the article toolbar shows one word at a time, the way Spritz does: each word's focus letter (a little left of its middle, where the eye naturally lands) is marked in orange and always sits on the same point, between two tick marks, so the eye never moves. It eases in over the first few words. Closing it saves its place: opening it again resumes at that word, and Listen starts from that paragraph. Its controls match the player: back a sentence, slower, play, faster, forward a sentence. It runs at 150 to 900 words a minute, holding longer on punctuation and paragraph ends. If the voice is playing, it follows the voice instead.
- **Sleep timer.** The moon button in the player: 15, 30 or 60 minutes, or the end of the article. The volume fades out over the last few seconds.
- **Highlights and notes.** Select text in an article and pick a colour: yellow, orange, red, pink, green or blue. The last colour used comes first. Tap a highlight to add a note or remove it. The highlighter button lists them, copies them as Markdown or downloads a `.md` file. The library has a link to export every highlight at once.
- **Offline.** More → Save for offline in the reader saves the article and all of its audio to the phone. Audio for the voice you have selected is generated first if it doesn't exist yet. The app shell is cached too, so a downloaded article opens and plays with no signal.
- **Storage budget.** Vercel's free plan allows about 10,000 reads and 2,000 writes/listings of Blob storage a month, and pauses the store for the rest of the period if either runs out. So your reading state is one file (`state/user.json`) and your library list another (`state/library.json`): opening the app is two reads and no listings. Changes use conditional writes (`ifMatch`) and are redone if something else wrote in between, so nothing is lost. Reading positions are held on the phone and saved when you pause, leave the app, or every five minutes. Feeds and Discover are cached for a few minutes. The older per-article files were copied across the first time and are no longer read. Each new paragraph of audio is still one write, so heavy listening is the main thing that counts against the allowance.
- **Discover.** A tab of articles you haven't saved, closest to what you read first (`lib/discover.ts`). The pool is your feeds' recent posts plus about 17 long-form sources (Longreads, Noema, Asterisk, Quanta, LRB, Construction Physics, Hacker News best and others). Your taste is your saved articles' titles, descriptions and highlights, weighted up by what you finished and highlighted and by how recently you saved it; each candidate's title and summary is compared with it word by word (TF-IDF, done here, so it costs nothing). A lead card with a picture and three top picks, then a section per theme (AI and technology, science, politics and society, books and culture, history, design, life and mind), each a row to swipe through, ordered by how close they are to you, and "Something different" for wildcards and odd ones out. Each pick shows how close it is (as a percentage) and "Like …" for which of your articles it's closest to. Tap to read it first, + Add to keep it, the eye to hide one. Fixed sections come first: the latest in AI (Simon Willison, TechCrunch, MIT Technology Review, The Verge, Ars Technica, OpenAI, Google DeepMind, Hugging Face, and AI stories on Hacker News with 100 points or more), newest first, from the last three days; posts from Simon Willison, TechCrunch, MIT Technology Review and Hacker News that aren't about AI go to the general picks instead; Irish news (RTÉ, Irish Times, TheJournal) and world news (Guardian, BBC, Al Jazeera, NPR; the New York Times blocks apps like this one, so isn't included), the latest few from each, from the last two days; Hacker News (best), closest first; and history, a mix of lectures (Gresham College, Fall of Civilizations, History Hit on YouTube), podcasts (In Our Time, The Rest Is History, Hardcore History; episodes under 20 minutes skipped) and articles (HistoryExtra, Public Domain Review), going back a year. Videos and episodes from your own feeds can be picked too; they play in a sheet. Rebuilt every day at 06:00 UTC by a Vercel cron (`vercel.json` → `/api/discover/cron`; set `CRON_SECRET` to lock it to Vercel) on pull to refresh, and in the background when you open Discover and the picks are more than four hours old. Each build remembers when it first showed each piece, and a piece's score halves for every day and a half it has been shown, so the top changes from day to day; a piece is remembered while it could still be picked and for 30 days after, so one that dropped out doesn't come straight back. Pull to refresh goes further: what's on screen counts as shown four and a half days ago, so the rebuild brings in other pieces rather than the same ones. The news and the latest in AI are by date, so none of this touches them.
- **Titles and turns.** An article listened to from its start opens with its title, then the first paragraph. With Settings → Playback → Change voice each article on (the default), each article the queue moves on to is read in the other voice of a pair (your voice and one of the other kind: Charon with Kore, say), so it's plain that a new piece has begun. Off: one voice throughout. Not with ElevenLabs.
- **ElevenLabs (for comparing).** A third option under Settings → Voice. Set `ELEVENLABS_API_KEY` in Vercel (a key with Text to Speech, Voices read and User read access). Voices come from the account; trying one plays ElevenLabs' own preview, so it costs nothing. Before each paragraph the remaining monthly credits are checked and a paragraph that would go past them isn't made, so it never spends beyond the free allowance. Its audio comes with exact word times (`/with-timestamps`), saved alongside it, so the highlight lines up without Speech-to-Text (`lib/eleven.ts`, `/api/voices`). Chirp stays the default.
- **Feed order.** Press and hold a feed, then drag it into place; there's no handle. The order is saved on the server, so it's the same on every device. Settings has a Feeds sort: Your order, Latest post, or A–Z; dragging switches back to your order.
- **Episodes keep playing.** Episodes play through one audio element for the whole app (`lib/episode.ts`), so leaving the article or closing the sheet doesn't stop them. A bar above the tab bar shows what's playing, with play or pause and a close button; tapping it opens the episode's article if it's saved. The episode player shows the show's square artwork in full. Sheets have no Done button: swipe down or tap outside.
- **Podcasts.** Paste a podcast's RSS feed into Add a feed. Episodes show their length and artwork with a play badge. Tapping one plays it right there in a sheet, with its show notes and an Add to queue button; + Add keeps it for later. In the queue, the article has an episode player (artwork, scrubber, back 15, forward 30, speed, lock-screen controls) above its show notes. It remembers where you stopped (by the episode's audio, so a place reached in a feed carries into the queue), and the voice and an episode never play over each other (`lib/podcast.ts`, `components/EpisodePlayer.tsx`).
- **No duplicates.** Saving a link you already have opens the copy you have instead of adding another; links are compared without tracking tags, fragments, "www." or a trailing slash, and YouTube links by video. Any duplicates saved before show once, as the first copy (`lib/urls.ts`).
- **Feeds.** On the Feeds tab, the + opens Add a feed: type a name or topic to search (Feedly's public feed search, `/api/feeds/search`) and Follow a result, or paste a site's address and Reader finds its RSS or Atom feed. The tab lists your feeds, each with its own colour cover; tap one to see its posts. The outlined + Add under a post puts it in your queue. Tapping the post opens a preview to read first (`/api/articles/preview`, nothing saved): Add in its toolbar keeps it, and Listen keeps it and starts reading. Pictures come from the feed (media tags, enclosures, or the first image in a post), or else from the post's own share image (`/api/og`, looked up once it's on screen and kept). YouTube channels work too: paste the channel's address and its videos show with a play badge; tapping one plays it in a sheet (YouTube's privacy-enhanced embed) with its description, rather than saving it as text. A YouTube link added with the + (or the + Add under a video) goes in the queue as a video: the article shows the video, which plays where its picture was and pauses the voice, and its description is the text. Details come from YouTube's oEmbed endpoint and the channel's feed, since YouTube asks servers to sign in before showing a watch page (`lib/youtube.ts`).
- **Reading settings.** Theme (Auto, Light, Sepia, Dark), text size and serif or sans, kept on each device. In Settings, or More → Text and theme in an article.
- **Layout.** The library has a tab bar with a + in the middle for adding a link (typed, or pasted from the clipboard), Queue and Archive (only once something is archived) to its left, and Discover and Feeds to its right. Settings is the sliders button at the top right. An article has a toolbar: Listen, Speed read, Share and Archive, with offline, the original link and delete under More.
- **PDFs.** + → Add a PDF picks a file from the phone. It's read in the browser with pdf.js (`lib/pdf.ts`), so large files never upload: lines are rebuilt into paragraphs and headings, page numbers and running headers are dropped, and words split across lines are rejoined. The paragraphs are saved like an article; its cover is a block of colour with a circle (`components/CoverArt.tsx`), one of twelve pairs, picked from its id. Scanned PDFs have no text to read.
- **Links.** Links in an article stay tappable and open in the browser. Articles saved before this get their links by reading the original once more (`/api/articles/[id]/links`), keeping only paragraphs whose text hasn't changed.
- **Opening.** The iPhone launch screen (`/splash`) and the first paint are pure black (or white); the loader sits first in the page and eases from that into the app's background before the bars appear.
- **Lock screen.** Play, pause, next and previous paragraph, and back 30 seconds, through the Media Session API. A podcast episode takes the lock screen while it plays and the voice takes it back when it starts. Between articles, a little silence plays while the next one loads, so a locked iPhone doesn't stop the page.

## Demo

https://reader.robertfarrelly.com/demo is the real app on three sample articles, open to anyone without a password. Nothing is saved, saving links is switched off, and it never calls Google. Feeds and Discover are real: the demo follows five public feeds (Noema, Second Captains, World Science Festival, Interconnects and the Public Domain Review, in `lib/demo/feeds.ts`), so episodes and videos play, and Discover ranks the long-form sources against the sample articles. Posts and picks open on their own sites, since the demo can't save them. Both come from public routes (`/api/demo/feeds`, `/api/demo/discover`) that are cached for hours. Charon and Kore on Chirp, and Kore on Gemini, play recordings kept in `public/demo/audio`. Any other voice is read by the browser's own voice.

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
- Tailwind CSS 4, Motion for transitions, Phosphor icons
- Geist for the interface, Newsreader for reading
- Defuddle and linkedom to extract articles
- Google Cloud Text-to-Speech for both voice engines
- Vercel Blob for articles and state, and Google Cloud Storage for audio once `GCS_BUCKET` is set. Locally, files go in `./.data`.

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

## Audio in Cloud Storage

Each new paragraph of audio is one stored file. On Vercel's free plan that's one of about 2,000 writes a month, so heavy listening would use the allowance up. With `GCS_BUCKET` set, new audio goes to a Google Cloud Storage bucket instead, where writes cost a fraction of a cent per thousand (`lib/gcs.ts`). The bucket stays private: the app reads it with the same keyless Google sign-in the voices use and passes the audio on through `/api/audio/…`, in the byte ranges Safari asks for. Audio already made stays in Blob storage and is still used.

To switch it on:

1. In the Google Cloud console, create a bucket in the same project as the voices: Standard storage, a single region (`us-east1`, near Vercel's servers and in the free tier), uniform access, public access prevention on.
2. In the bucket's Permissions, grant the service account the voices use the **Storage Object Admin** role on that bucket only.
3. In Vercel, add `GCS_BUCKET` with the bucket's name, and redeploy.

Without `GCS_BUCKET`, everything stays in Blob storage as before.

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

The Shortcut sends the page as Safari has it, so sites that block servers, or sit behind your own login, still save.

Create a Shortcut called **Save to Reader**:

1. In its details, turn on **Show in Share Sheet** and set it to receive **Safari web pages**.
2. Add **Run JavaScript on Web Page** with:

   ```js
   completion({ url: location.href, html: document.documentElement.outerHTML });
   ```

3. Add **Get Contents of URL** with:
   - URL: `https://reader.robertfarrelly.com/api/articles`
   - Method: `POST`
   - Headers: `Authorization` = `Bearer YOUR_APP_TOKEN`
   - Request Body: **File**, with the **JavaScript Result** from step 2
4. Add **Show Notification** with the text "Saved".

In Safari, Share → Save to Reader. The first run asks to allow the JavaScript; allow it for all sites.

To save links from other apps as well, make a second Shortcut that receives URLs and sends JSON with key `url` and value **Shortcut Input**. Reader then fetches the page itself.

## Saving from a desktop browser

Add this as a bookmark:

```
javascript:location.href='https://reader.robertfarrelly.com/?save='+encodeURIComponent(location.href)
```

On Android, the installed app appears in the share sheet without any setup.

## How it works

- `POST /api/articles` takes `{ url, html? }`, runs Defuddle, splits the result into blocks (paragraphs, headings, quotes, list items, images) and saves `articles/{id}.json` and adds it to `state/library.json`. Paragraphs over about 2,800 bytes are split at sentence boundaries to stay inside Google's request limits.
- `GET /api/tts?id&block&provider&voice&style` returns the cached MP3 URL for one block, or generates it first. The player fetches the next two paragraphs while one is playing.
- The player is a single `<audio>` element. A silent clip plays on your first tap so iOS lets later paragraphs play. Lock screen and headphone controls go through the Media Session API (next/previous track = next/previous paragraph).
- Voice and speed are kept in the browser's local storage. Positions, progress, archive, highlights and your feeds are one file, `state/user.json`, and the library list is `state/library.json` (`lib/state.ts`, `lib/articles.ts`). Each change is a conditional write that's redone if something else wrote in between. Positions are held on the phone while listening and saved on pause, when the app goes to the background, or every five minutes.
- `GET /api/feeds` fetches every feed and returns the latest posts. `POST` with `{ url }` adds a feed, finding it from a site's address if needed. `DELETE ?url=` removes one.
- `GET /api/highlights` returns all highlights as Markdown; `?id=` returns one article's.
- `public/sw.js` is a service worker. It keeps the app shell and articles you have opened, and serves downloaded audio from the phone's cache, including the byte ranges iOS asks for.

## Files

```
app/
  page.tsx               library (server: auth and list)
  login/page.tsx
  demo/page.tsx          public demo, sample articles
  api/articles/          save, list, get, delete
  api/tts/route.ts       both voice engines, cached
  api/files/             serves ./.data locally
  api/state/             positions, progress, archive, highlights
  api/feeds/             RSS and Atom
  api/highlights/        Markdown export
components/
  App.tsx                view state, URL sync, synced state, transitions
  Library.tsx  Reader.tsx  Player.tsx  VoiceSheet.tsx  Sheet.tsx  SpeedReader.tsx
lib/
  extract.ts  tts.ts  storage.ts  articles.ts  auth.ts
  state.ts  feeds.ts  highlights.ts  offline.ts  align.ts  display.ts  colors.ts
  usePlayer.ts           playback, prefetch, sleep timer, autoplay, Media Session
  voices.ts              voice list and defaults
  demo/                  sample articles and recorded-voice lookup
scripts/
  demo-audio.mjs         records the demo audio
```
