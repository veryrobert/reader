<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

## Tests

Run `npm test` and `npm run test:e2e` before pushing to `main`. Add a test with each fix: a unit test in `tests/unit` for parsing and matching logic, a browser test in `tests/e2e` for reading behaviour.

## How reader works

The rules every screen follows. Change them here first, then in the code.

### Structure
- Tabs: Queue, Library, Add (+), Discover, Feeds. Each is a place; Settings is the sliders icon at the top right of each.
- Back names where it goes ("‹ Queue", "‹ Library"), and goes there.
- Settings holds settings only.

### Reading
- Articles and books share one set of controls. Pending: one bar for both, sketched in the polish goal.
- A tap on the middle of a page shows or hides the controls; a tap near the edge turns the page.
- In a book, the chapter line at the bottom opens Contents.
- Text size, font, theme, and pages or scroll live in More, then Text and theme. There's no Aa button over the text.

### Listening
- One player for articles, the AI voice and recordings. Pending: the player grows from the reading bar, sketched in the polish goal.
- A book's recording starts at the chapter you're reading.

### Components
- Sheets: `Sheet`, a 26px serif title, closed by a drag down, a tap outside or Escape.
- Menus and popovers close on a tap outside and with Escape.
- Toast: `showToast(text, undo?)` from `lib/toast`. Use it to confirm an action, with Undo whenever the action can be taken back (Archive, Not for me).
- Selected choices invert (`bg-ink text-bg`). Unselected choices are outlined (`ring-1 ring-line`).
- Actions are buttons, never underlined links.
- Small icon buttons use `hit` for a finger-sized tap area.
- Pictures use `Img`. Put `img-frame` on the box around one, so the box hides if the picture fails.

### Type and icons
- Whole-pixel sizes only. UI text is 12, 13, 14 or 15px; reading text follows the reader's setting.
- Serif titles: 19 (list rows), 23 (section headings), 26 (sheet and page titles).
- Phosphor icons at 14, 16, 18 or 20. Tabs and the player ring use 23.
- `tests/unit/style.test.ts` checks these.

### Wording
- Sentence case. Curly apostrophes. Messages end with a full stop.
- One word per thing: "Add" (to the queue or a feed), "Archive" and "Move back to queue", "Recording" (LibriVox) and "AI voice", "Speed read" (the word-at-a-time reader) and "Speed" (playback).
- Errors say what happened in plain words. Anything that may be technical goes through `plainError` from `lib/plain` before it reaches the screen.

### States
- Lists: grey skeleton rows while loading.
- Empty: one line at 15px in `text-ink-3` saying what goes here and how to add it.
- Errors: a plain sentence where the thing failed, with a way to try again where one makes sense.

### Data
- A link sent twice at once is saved once: the server waits for the first save, and the app ignores a second tap.
- Highlighting over a highlight joins the two (`mergeHighlights`).
- The shelves' book details live in `lib/library/details.json`. Run `scripts/book-details.mts` after changing `shelves.json`.
