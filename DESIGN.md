---
name: reader
description: Quiet reading and listening interface. Warm paper canvas, ink pill controls, serif reading type, soft spring motion.
---

# Reader design

## Atmosphere

The interface stays out of the way. The page is warm off-white, text is near-black ink, and there is no accent colour. The only solid element is the ink pill: the player, primary buttons and the selected voice. Article images supply whatever colour there is.

## Colour

| Token     | Light                  | Dark                     | Use                                |
| --------- | ---------------------- | ------------------------ | ---------------------------------- |
| bg        | #f6f5f1                | #0f0f0e                  | Page                               |
| surface   | #ffffff                | #181817                  | Inputs, sheets                     |
| sunk      | #eeece7                | #1f1f1d                  | Skeletons, segmented track, code   |
| ink       | #171615                | #eeece7                  | Text, pill fill                    |
| ink-2     | #5f5b55                | #a8a49d                  | Secondary text                     |
| ink-3     | #9a958e                | #6e6a64                  | Meta, placeholders                 |
| line      | ink at 8%              | ink at 9%                | Hairlines, rings                   |
| mark      | ink at 4.5%            | ink at 5%                | Hover wash, active paragraph       |

## Type

- Interface: Geist Variable, 12–15px.
- Reading: Newsreader Variable with optical sizing on. Body 19–20px, line height 1.68. Titles 34–44px, tracking −1.5%.
- Meta lines use tabular figures.

## Shape

- Pills (`rounded-full`) for every control and the player.
- 12px radius on thumbnails and voice chips, 16px on hero images, 28px on sheets.
- One shadow (`shadow-float`), used only on floating things: the player, sheets, and a focused input.

## Motion

- Springs with no bounce for layout (0.5s). A small bounce (0.08–0.18) only on things that arrive: the player and sheets.
- Article title and image are shared between the library and the reader, so they move into place instead of cutting.
- The paragraph being read sits at full ink with a soft wash. Other paragraphs drop to 42% opacity over 500ms.
- Icon swaps scale from 0.6 and fade in over 180ms.
- Respects `prefers-reduced-motion` through `MotionConfig reducedMotion="user"`.
