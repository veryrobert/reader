# Reader

A read-later app that reads articles aloud. It has one user: you.

[Try the demo](https://reader.robertfarrelly.com/demo) · [Notes and setup](docs/NOTES.md)

## Save

Paste a link, share a page from Safari, or add a PDF. The article's text is pulled out and kept, and the queue shows how far through each one you are. Finished articles move to the archive.

<img src="https://raw.githubusercontent.com/veryrobert/reader/HEAD/docs/queue.png" width="280" alt="The queue">

## Listen

Each article is read aloud paragraph by paragraph with a Google voice, starting with its title. The word being spoken is marked, and you can double-tap any paragraph to start there. Audio is made once and kept, so listening again costs nothing, and an article can be saved for offline.

<img src="https://raw.githubusercontent.com/veryrobert/reader/HEAD/docs/listen.png" width="280" alt="An article">

## Speed read

One word at a time, with its focus letter held still so your eye doesn't move. It follows the voice if that's playing.

<img src="https://raw.githubusercontent.com/veryrobert/reader/HEAD/docs/speed.png" width="280" alt="The speed reader">

## Voices

Thirty Google voices, in Chirp or Gemini. Swipe through and each one plays a sample. When the queue moves on to the next article, the voice changes so you know a new piece has started. ElevenLabs is there too, for comparing.

<img src="https://raw.githubusercontent.com/veryrobert/reader/HEAD/docs/voices.png" width="280" alt="Settings">

## Feeds

Follow blogs and news sites, YouTube channels and podcasts. Tap a post to read it first, and + Add to keep it. Press and hold a feed to move it.

<img src="https://raw.githubusercontent.com/veryrobert/reader/HEAD/docs/feeds.png" width="280" alt="Feeds">

## Podcasts and video

Episodes and videos play right in the feed. Add one to the queue to come back to it later.

<img src="https://raw.githubusercontent.com/veryrobert/reader/HEAD/docs/podcast.png" width="280" alt="A podcast episode"> <img src="https://raw.githubusercontent.com/veryrobert/reader/HEAD/docs/video.png" width="280" alt="A YouTube channel">

## Discover

Articles, videos and podcasts you haven’t saved, picked to match what you read and highlight, in sections by theme, with the latest in AI, Irish and world news, Hacker News, and history lectures and podcasts in sections of their own. Tap an article to read it first, or a video or episode to play it. It refreshes every morning, when you open it after a few hours, or when you pull down.

<img src="https://raw.githubusercontent.com/veryrobert/reader/HEAD/docs/discover.png" width="280" alt="Discover">

## Built with

Next.js, React and Tailwind on Vercel, with Google Cloud for the voices. [The notes](docs/NOTES.md) cover how it works, running it locally, the Google setup and the iPhone Shortcut.

## Tests

- `npm test` runs the quick checks: book parsing, article extraction, image matching, chapter headings and moving highlights when a book is parsed again. No network needed.
- `npm run test:e2e` opens the app in a phone-sized browser against its own test library (`.test-data`, made fresh each run) and checks page turns, the page holding through the text sheet, rotation and the speed reader, and books and articles reopening where you left them. Stop `npm run dev` first; both use the same build folder.
