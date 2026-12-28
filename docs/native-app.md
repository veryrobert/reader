# reader as a native app for iPhone, iPad and Mac

## Context

reader is a Next.js web app for one person. It saves articles, feeds, Hacker News threads, PDFs, podcasts, YouTube and public-domain books (Gutenberg text and LibriVox recordings). Everything can be read or listened to, with highlights, notes, a reading bar and an AI voice. On iPhone it runs in Safari, so it inherits Safari's limits: the system's selection menu, background audio that stops, no share sheet, no lock-screen artwork, no widgets and no offline guarantee.

The goal is a native app that other people can sign up for and pay for. It needs accounts, sync, personalisation, iPad and desktop versions, uploads, and search across podcasts, YouTube and the web. It should cost less than Matter (about $60–80 a year) and ElevenReader Ultra (about $99 a year), and later get its own name (not decided yet).

Decisions taken: SwiftUI, built on your Mac with Xcode, in Apple's Liquid Glass design. The app is empty when you first open it: what's in it comes from the interests and sources you choose while signing up.

## What makes it different

One sentence: **anything you save can be read or heard, and you can switch between the two without losing your place.**

- **Both ways for every kind of content.** Matter and ElevenReader turn text into speech. reader also turns speech into text: podcasts and YouTube get transcripts you can read, highlight and search. Books pair real recordings with the matching text (`lib/align.ts`, `lib/timings.ts` already do this).
- **A classics library built in.** About 100 curated public-domain books with covers, chapters and human recordings, free to every user. No other read-later app ships a library.
- **Highlights work the same everywhere.** Highlight a sentence while listening, in a book, an article or a podcast transcript, and they all land in one list with one export.
- **Calm by design.** No streaks, no feed of the day, and nothing that pushes you to keep going.
- **Cheaper.** On-device voices cost nothing to run, which keeps the price low (see Pricing).

## Rule: users cost nothing to run

Nothing a user does may cost you money. Every feature runs on the user's device or on a free Apple or public service. Your only fixed costs are the Apple Developer account ($99 a year) and a domain.

## Architecture

```
SwiftUI app (iPhone, iPad, Mac): everything runs here
  Extraction       Defuddle (reader's current extractor) running in JavaScriptCore
  Feeds, podcasts  fetched by the device, refreshed in the background
  Voices           Apple's on-device voices, plus Kokoro (open weights) on device
  Transcripts      Apple SpeechAnalyzer, on device
  AI               Apple Foundation Models, the on-device model in iOS 26 and later
  Storage, sync    CloudKit private database, counted against the user's own iCloud
  Accounts         the user's Apple ID through CloudKit; signing up is choosing interests
  Source directory a list of feeds, podcasts, newsletters and channels by interest, bundled in the
                   app and updated from CloudKit's public database (free)
  Payments         StoreKit 2 directly, with no RevenueCat or Stripe
```

- **No server.** Vercel's free Hobby plan doesn't allow commercial use, and a paid plan is $20 a month, so the app doesn't depend on one. The current Next.js site stays as your own web reader.
- **Reused code:** Defuddle and the extraction rules from `lib/extract.ts` and `lib/sources.ts` are bundled as JavaScript. The logic in `lib/chapters.ts`, `lib/highlights.ts`, `lib/align.ts` and `lib/podcast.ts` is ported to Swift, with the same unit-test cases. The classics catalogue (`lib/library/*`, `details.json`) ships inside the app.
- **Sync:** SwiftData backed by CloudKit gives iPhone, iPad and Mac the same library, highlights and positions for free.
- **Windows and Linux:** left out. Syncing a web version would need a server.

## Liquid Glass

iOS 26, iPadOS 26 and macOS 26 draw controls as Liquid Glass: they float over the content, refract what's behind them, and change shape as you use them. The text and artwork run to the edges, and the controls sit on top in glass. reader's rule that "the content is the page" fits this well. Building with standard SwiftUI gives most of it for free.

- **Tabs:** a glass tab bar with Inbox, Queue, Library and Discover, plus Search as its own round tab on the right (`Tab(role: .search)`). It shrinks to a small pill while you scroll down a list and comes back when you scroll up (`tabBarMinimizeBehavior(.onScrollDown)`). This replaces reader's own hide-on-scroll code.
- **The player:** while something plays, a glass mini player sits just above the tab bar (`tabViewBottomAccessory`). When the tab bar shrinks, the mini player moves in beside it. Tap it and it opens into the full player. One player for everything, as now.
- **Reading:** the text fills the screen with no bars. A tap brings up the reading bar as one floating glass bar at the bottom: Contents, Listen in the middle and Speed read. It's symmetrical, as now. When you press Listen, the bar morphs into the player controls (`GlassEffectContainer` with `glassEffectID`, so the buttons flow into each other).
- **Top of the reading view:** Back, Highlights and More are separate small glass buttons floating over the text rather than a solid bar.
- **Highlighting:** the bar with colours, Note, Copy and Play from here is a glass capsule that grows out of the selection.
- **Sheets:** Contents, Settings and Following are glass sheets that open at half height and expand.
- **Colour:** glass picks up colour from what's behind it, such as a book cover or an episode's artwork. The app's own colour is used only for the main action (Listen) and selected states. Highlights keep their colours.
- **iPad and Mac:** a glass sidebar (Inbox, Queue, Collections, Following) floating over the content, with the toolbar as grouped glass buttons.
- **App icon:** made in Apple's Icon Composer as layers, so it works in the light, dark, tinted and clear styles.
- **Accessibility:** with Reduce Transparency the glass becomes frosted and solid, and Increase Contrast adds borders. The system handles both, but each screen is checked with them on. Reduce Motion turns the morphing into a fade.
- **Restraint:** glass is for controls, not the content. Article text, book pages, cards in lists and highlights stay solid and plain, and glass is never stacked on glass.

## Native features, by phase

**Phase 1: iPhone (TestFlight)**
- The reading view ported from `components/Reader.tsx`: pages and scroll, themes, the reading bar, press-and-drag highlighting (now native text selection with a custom menu), notes and Contents.
- **Background audio** with `AVAudioSession`, Now Playing on the lock screen with artwork and chapters, remote controls, a sleep timer and speed control. This ports `lib/episode.ts` and `lib/usePlayer.ts`.
- A **Share extension** to save from Safari, Mail, Podcasts, YouTube or any app.
- **Offline**: downloads for text and audio, in the background with `URLSession`.
- Sync through iCloud, plus importing your current reader data.

**Phase 2: launch**
- Subscriptions and the paywall, onboarding (see How content is found), and imports from Pocket's export (Pocket shut down in 2025), Instapaper, Matter, Readwise CSV and OPML.
- **Widgets**: Continue reading, Continue listening and Queue.
- **App Intents**: Siri and Shortcuts for "Save to …" (the app's name) and "Play my queue", plus Spotlight search of saved items.
- Live Activity for listening. CarPlay audio, which needs Apple's CarPlay audio entitlement; apply early.

**Phase 3: iPad and Mac**
- **iPad**: a sidebar and list-detail layout, two panes (reading and highlights side by side), multiple windows, keyboard shortcuts, highlighting with Apple Pencil, and Stage Manager.
- **Mac**: the same SwiftUI code with a menu bar, a toolbar, drag and drop of files to save them, a Safari web extension and Handoff from iPhone.

## Uploads

- EPUB (new parser on the server; chapters go through `lib/chapters.ts`), PDF (`lib/pdf.ts`), DOCX, plain text and Markdown.
- Files are kept on the device and in the user's own iCloud, so they cost you nothing.
- Newsletters: follow their RSS feeds (Substack, Ghost and Buttondown all have them). An email-in address is left out because it needs a server.
- Later, if wanted: a publisher portal for writers to list long-form pieces or serials in Discover.

## How content is found

The app starts empty. There's no default feed and no picks you didn't ask for. Everything in it comes from four places: sources you follow, things you save, searches and the classics library.

### Places in the app
- **Inbox:** new pieces from the sources you follow, such as feeds, newsletters, podcasts and channels. Nothing in it is saved until you keep it. Matter separates Inbox and Queue the same way.
- **Queue:** what you've kept to read or hear, from the Inbox, the share sheet, search or an upload.
- **Collections:** your own groups of saved pieces, highlights and books, like Cosmos's clusters (for example "Essays on cities" or "For the train"). A piece can be in several. Collections replace folders and tags.
- **Discover:** more of what you already like. It's built on the device from your interests, your follows and what you finish, so it's empty until you've followed or saved something.

### Signing up (the onboarding)
1. **Interests:** pick some from about 30, such as AI, design, history, climate, football, cooking, fiction and philosophy. You can also type your own.
2. **Sources for those interests:** a short list from the source directory in four rows: writers and newsletters, sites, podcasts and YouTube channels. Each source shows a sample title or two. Tap to follow; nothing is followed for you.
3. **Read or listen:** mostly reading, mostly listening or both. This sets the default for Listen and the voice.
4. **Bring your own:** import Pocket, Instapaper, Matter or Readwise exports, or an OPML file of feeds or podcasts. This screen can be skipped.

Interests and follows can be changed later under Following. Nothing is sent anywhere; it's all kept in your iCloud.

### Following anything with RSS
RSS is what powers following, and almost everything has a feed:
- **Any site:** paste or share a site's address and the app finds its feed from the page's feed link, or from the usual paths: `/feed`, `/rss`, `/atom.xml`, `/index.xml`.
- **Writers:** Substack (`name.substack.com/feed`), Ghost, Medium (`medium.com/feed/@name`), Buttondown, Beehiiv and WordPress all publish feeds. Following a writer from an article you liked comes from the byline: "Follow Jane Smith" finds her feed.
- **Podcasts:** Apple's free iTunes Search API finds a show and gives its RSS address; episodes come from that feed. Overcast, Pocket Casts and Apple Podcasts share links work too.
- **YouTube:** every channel and playlist has a free feed (`youtube.com/feeds/videos.xml?channel_id=…`). Sharing a channel or video from the YouTube app offers to follow the channel.
- **Social and forums:** Bluesky profiles, Mastodon accounts and subreddits (`/r/name/.rss`) have feeds, and so do Hacker News front pages and searches (hnrss).
- **Newsletters without a feed:** left out for now. An email-in address needs a server, and reading Gmail needs Google's paid security review.

Feeds are checked by the phone in the background, a few times a day, so there is no server.

### Search
One box. Type a topic, a name or an address:
- **An address:** the app saves it, or offers to follow it if it's a site, feed, show or channel.
- **A topic or a name:** results come in rows: **Sources** to follow (from the directory, plus Apple's podcast search), **Episodes** (podcast search), **Articles** (Hacker News search and your followed sources), **Books** (the classics library, Gutenberg and LibriVox), and **Yours** (saved pieces and highlights, searched on the device by meaning).
- **YouTube** has no free search that scales (the official API allows about 100 searches a day for the whole app). Videos come from followed channels and the share sheet.

### More like this
From any piece, the Contents panel offers:
- **More from this source**, and **Follow** if you haven't.
- **Related sources** from the directory, matched on interest tags and an on-device embedding of the piece.
- **Links in this piece**, which reader's links view already collects.

This is how Cosmos grows a collection: from something you liked to things next to it. It's also Matter's "swipe up for more like this".

### The source directory
- A hand-picked list of about 1,000 sources to start, each with a name, feed address, kind (writer, site, podcast or channel), interests and a one-line description. Built from reader's existing Discover sources (`lib/discover.ts`) and feeds list (`lib/feeds.ts`), then extended by interest.
- It's bundled in the app and updated from CloudKit's public database, so additions reach everyone without an app update and without a server.
- Later, users could suggest sources, and public collections could be followed (Cosmos's following feed). This needs moderation, so it isn't in the first version.

## Features from Matter and ElevenReader that fit

| Feature | From | How it works here |
|---|---|---|
| Inbox apart from Queue, following writers | Matter | Inbox from RSS; "Follow" on any byline |
| Discover from your reading history, "more like this" | Matter | On-device, from follows, finishes and the directory |
| Ask about a piece (Matter's Co-Reader) | Matter | Apple's on-device model, answers quote the text |
| Lock icon on paywalled pieces | Matter | Shown when extraction gets only a teaser |
| Highlight export to Readwise, Notion, Obsidian and Markdown | Matter | Files and share sheet, from the device |
| Import any file: EPUB, PDF, documents, pasted text | ElevenReader | Already in Uploads |
| Choose a voice per piece, and word-by-word highlighting while listening | ElevenReader | Already in reader; voices on device |
| A catalogue of books to listen to (ElevenReader's Explore) | ElevenReader | The classics library with human recordings |
| A spoken brief of new pieces (ElevenReader's GenFM, two AI hosts) | ElevenReader | Optional "Brief": a short spoken run-through of your Inbox, written by the on-device model and read by two on-device voices. Off by default |

Left out: Matter's social features and streaks, and ElevenReader's cloud voices, which cost money per use.

## AI features

All on device, so they're free to run:
- **Voices (core):** Apple's premium voices, plus Kokoro running on the device (quality and speed still to test on older iPhones). No cloud voices.
- **Transcripts** for podcasts and YouTube with Apple SpeechAnalyzer, or YouTube captions where they exist, so both can be read and highlighted.
- **Recaps and Ask** with Apple's on-device Foundation Models: "Previously" at the start of a book chapter, and questions about one article answered with quotes. These need an iPhone 15 Pro or later; on older phones they're hidden.
- **Discover and "more like this"** from on-device text embeddings (Apple's NaturalLanguage framework), matched against your interests, follows and finishes.
- **Brief (optional):** a short spoken run-through of new Inbox pieces, as above.
- Left out: AI-written articles, chat as the main screen and auto-tagging you can't see.

## Pricing

Since users cost nothing to run, Plus pays for features, not usage.

| | Free | Plus |
|---|---|---|
| Price | $0 | **$2.99 a month or $24.99 a year**, or **$49.99 once** for lifetime |
| Saves, feeds, classics library, Apple voices | Unlimited | Unlimited |
| Kokoro voices | Two | All |
| Transcripts, recaps, Ask | Five a month | Unlimited |
| Sync to iPad and Mac, highlight export, themes | iPhone only | Yes |

Matter is about $60–80 a year and ElevenReader Ultra about $99. After Apple's 15% small-business commission, each subscriber brings in about $21 a year, all of it margin.

## Phases and order of work

1. **iPhone app:** the Xcode project in a new `apple/` folder, targeting iOS 26 with Liquid Glass; the extraction bundle (Defuddle in JavaScriptCore); SwiftData with CloudKit; Queue, Reader, Player with background audio and the lock screen, Share extension and offline. Ship to TestFlight.
2. **Launch:** the name, StoreKit paywall, onboarding with the source directory, Inbox and following by RSS, Collections, imports (Pocket, Instapaper, Matter, Readwise, OPML), widgets, App Intents, App Store listing and review.
3. **iPad and Mac** targets, CarPlay and the Safari extension.
4. **Search and on-device AI:** search, "more like this", Discover, transcripts, Kokoro voices, recaps, Ask and Brief.

**Working split:** Swift code is written here, but only your Mac can build it. Each step ends with you building in Xcode, unless you attach the Mac's project folder through Remote Control so I can run `xcodebuild` and the tests directly.

## Verification

- **Extraction:** the same test pages that `tests/unit` uses, run through the JavaScriptCore bundle, must give the same blocks as the web app.
- **App:** XCTest for the sync queue, highlight offsets (the same cases as `tests/unit`), chapter parsing and entitlement logic. XCUITests for save, read, highlight, listen with the screen locked, and offline. StoreKit testing with a `.storekit` configuration file for purchases, renewals and refunds.
- **Discovery:** feed-finding tests on a fixed set of real sites (Substack, Ghost, Medium, WordPress, YouTube, Bluesky, Mastodon, Reddit, podcasts) saved as files, so the tests don't need the network. A fresh install must show nothing until interests and follows are chosen.
- **Glass:** screenshots of each screen in light, dark, Reduce Transparency and Increase Contrast, and the tab bar, mini player and reading bar checked while scrolling.
- **On device:** TestFlight builds on your iPhone and iPad. Check lock-screen controls, the share sheet from Safari and YouTube, and offline mode in flight mode.
- **Cost check:** before launch, confirm that the app makes no network requests to anything you pay for. Use the Network instrument in Xcode during a full session.
