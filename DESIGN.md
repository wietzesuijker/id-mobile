---
name: Namely Wild
description: Names as paper slips under a photo on a dark mount, with one cobalt accent.
colors:
  accent: "#2342B8"
  on-accent: "#FFFFFF"
  tint: "#E2E8FC"
  warn: "#843F00"
  warn-tint: "#FCEBD9"
  page: "#F4F5F7"
  card: "#FFFFFF"
  ink: "#14171C"
  quiet: "#535B67"
  line: "#D3D8E0"
  edge: "#B4BCC9"
  accent-dark: "#B1C0FF"
  on-accent-dark: "#0F1E5A"
  tint-dark: "#28325C"
  warn-dark: "#FFBE87"
  warn-tint-dark: "#43290F"
  page-dark: "#13161B"
  card-dark: "#1E222A"
  ink-dark: "#ECEEF2"
  quiet-dark: "#A9B1BE"
  line-dark: "#3A414D"
  edge-dark: "#4D5665"
  mount-ground: "#0E1013"
  mount-ink: "#F2F3F5"
  mount-scrim: "rgba(14,16,19,0.72)"
  brand-ground: "#2342B8"
  brand-ink: "#FFFFFF"
typography:
  display: { fontFamily: "Atkinson Hyperlegible Next", fontSize: "32px", fontWeight: 700, lineHeight: "38px" }
  title: { fontFamily: "Atkinson Hyperlegible Next", fontSize: "24px", fontWeight: 700, lineHeight: "30px" }
  heading: { fontFamily: "Atkinson Hyperlegible Next", fontSize: "18px", fontWeight: 600, lineHeight: "24px" }
  body: { fontFamily: "Atkinson Hyperlegible Next", fontSize: "16px", fontWeight: 400, lineHeight: "23px" }
  strong: { fontFamily: "Atkinson Hyperlegible Next", fontSize: "16px", fontWeight: 600, lineHeight: "23px" }
  small: { fontFamily: "Atkinson Hyperlegible Next", fontSize: "14px", fontWeight: 400, lineHeight: "20px" }
  credit: { fontFamily: "Atkinson Hyperlegible Next", fontSize: "12px", fontWeight: 400, lineHeight: "16px" }
rounded:
  paper: "3px"
  chip: "8px"
  control: "12px"
  card: "16px"
spacing:
  xs: "4px"
  s: "8px"
  m: "12px"
  l: "16px"
  xl: "24px"
  xxl: "32px"
components:
  button-filled:
    backgroundColor: "{colors.accent}"
    textColor: "{colors.on-accent}"
    typography: "{typography.strong}"
    rounded: "{rounded.control}"
    padding: "12px"
    height: "48px"
  button-tonal:
    backgroundColor: "{colors.tint}"
    textColor: "{colors.ink}"
    typography: "{typography.strong}"
    rounded: "{rounded.control}"
    padding: "12px"
    height: "48px"
  button-plain:
    backgroundColor: "transparent"
    textColor: "{colors.accent}"
    typography: "{typography.strong}"
    rounded: "{rounded.control}"
    padding: "12px"
    height: "48px"
  icon-button:
    textColor: "{colors.ink}"
    size: "48px"
  chip:
    backgroundColor: "{colors.card}"
    textColor: "{colors.ink}"
    typography: "{typography.body}"
    rounded: "{rounded.chip}"
    padding: "0 16px"
    height: "48px"
  chip-selected:
    backgroundColor: "{colors.accent}"
    textColor: "{colors.on-accent}"
    typography: "{typography.strong}"
    rounded: "{rounded.chip}"
    padding: "0 16px"
    height: "48px"
  card:
    backgroundColor: "{colors.card}"
    textColor: "{colors.ink}"
    rounded: "{rounded.card}"
    padding: "16px"
  slip:
    backgroundColor: "{colors.card}"
    textColor: "{colors.ink}"
    rounded: "{rounded.paper}"
    padding: "12px"
  slip-yours:
    backgroundColor: "{colors.tint}"
    textColor: "{colors.ink}"
    rounded: "{rounded.paper}"
    padding: "12px"
  slip-held:
    backgroundColor: "{colors.warn-tint}"
    textColor: "{colors.ink}"
    rounded: "{rounded.paper}"
    padding: "12px"
  input:
    backgroundColor: "{colors.card}"
    textColor: "{colors.ink}"
    rounded: "{rounded.control}"
    padding: "0 12px"
    height: "48px"
  photo-credit:
    backgroundColor: "{colors.mount-scrim}"
    textColor: "{colors.mount-ink}"
    typography: "{typography.credit}"
    rounded: "{rounded.chip}"
    padding: "4px 8px"
---

# Design system: Namely Wild

## Overview

**Creative North Star: "The determination slip"**

In a collection, each person who names a specimen adds a small paper slip under it. Namely Wild works the same way. The photo is the specimen, on a dark mount. The names people gave are slips of paper below it, with the name on record on top and the edges of the others showing.

The look is plain and quiet so the photo carries the screen. Surfaces are flat. One cobalt accent marks what you can do. Amber appears only when something needs another look. Type is set in one family made for legibility, because people read this outdoors, in motion and at large text sizes.

Each screen does one job, and its main actions stay within reach of the thumb. All sizes here are in dp. The tokens above write 1 dp as 1px. The source is `src/ui/theme.ts`, and the shared parts are in `src/ui/primitives.tsx` and `src/ui/Slip.tsx`.

**Key Characteristics:**
- The photo comes first, whole and uncropped, on the same dark ground in both themes.
- Names and decisions are paper slips with a thin edge and nearly square corners.
- One accent, with amber for warnings.
- Flat surfaces, with no shadows.
- Targets of at least 48 dp, and layouts that change when text gets large.

## Colors

Cool greys, white paper and one cobalt ink. Every theme token has a light and a dark value. In the list above, dark values end in `-dark`. The app follows the phone's theme.

### Primary
- **Cobalt ink** (`accent`): filled buttons, plain button text, selected chips, pack progress and the border of the name search field. In the dark theme it becomes a pale periwinkle, so it still reads as ink on a dark page.
- **On cobalt** (`on-accent`): text and icons on a filled accent.
- **Cobalt wash** (`tint`): tonal buttons, slips that carry your own name or decision, the outbox summary, a chosen group or place, and a pressed search result.

### Secondary
- **Amber ink** (`warn`): text for a problem, a held name or a download that is not finished. It always comes with words that say what is wrong.
- **Amber paper** (`warn-tint`): the ground of a slip that needs another look.

### Neutral
- **Page** (`page`): the ground of every screen and the header.
- **Paper** (`card`): slips, cards, inputs and chips that are not selected.
- **Ink** (`ink`): main text and icons.
- **Quiet ink** (`quiet`): scientific names, places, dates, hints, secondary icons, and the border of ordinary inputs and of chips that are not selected.
- **Line** (`line`): dividers between search results and the empty part of the progress bar.
- **Slip edge** (`edge`): the border of a slip, slightly stronger than a line.

### Fixed in both themes
- **Mount** (`mount-ground`, `mount-ink`, `mount-scrim`): the ground behind a photo, the words on it, and the see-through backing of the credit and photo count.
- **Brand cobalt** (`brand-ground`, `brand-ink`): the icon, the splash screen and the welcome panel.

### Named Rules
**The one ink rule.** Cobalt means you can act on this, this is selected, this is yours, or this much is done. Nothing else is cobalt except the brand panel.

**The amber with words rule.** Amber never works alone. A line of text always says what happened.

**The fixed mount rule.** Photo grounds do not change with the theme.

## Typography

**Font:** Atkinson Hyperlegible Next, in regular, regular italic, semibold, semibold italic and bold. All five files ship with the app, so they work offline.

**Character:** open, sturdy and easy to tell apart, down to the slashed zero. One family does all the work. Size, weight and quiet ink set the order.

### Hierarchy
- **Display** (bold, 32/38): the welcome line only.
- **Title** (bold, 24/30): the one question or answer on a screen, and the headline of an empty screen.
- **Heading** (semibold, 18/24): the main name on a slip, section and card headings, and screen headers.
- **Body** (regular, 16/23): explanations and chip labels.
- **Strong** (semibold, 16/23): button labels, selected chips, names in lists and your own decision.
- **Small** (regular, 14/20): who named it, when, where, status and hints.
- **Credit** (regular, 12/16): the photographer's credit on a photo, and nowhere else.

### Named Rules
**The italic name rule.** Scientific names at genus level and below are italic. Names of higher groups, such as families, are upright. When a scientific name leads because there is no common name, it is semibold italic.

**The common name first rule.** The common name leads when there is one. The scientific name follows in small quiet type, with its rank in front unless it is a species.

**The letter case rule.** Labels and headings use sentence case. Names keep the case iNaturalist gives them.

## Layout

On a phone held upright, the photo fills the space that is left above the words. The words take at most 58% of the height, or 68% when there is more to read or text is large. Actions sit in a bar below the words.

- **Beside:** when the screen is wider than it is tall, or at least 840 dp wide, the words move next to the photo. That column is 45% wide, up to 440 dp.
- **Reading width:** home, settings, the outbox, the name search and the pack form stop at 640 dp and sit in the middle.
- **Large text:** above a font scale of 1.3, grouped buttons stack, one per line, and the action bar scrolls with the words.
- **Short screens:** below 760 dp, a panel with more to read also scrolls its actions with the words.
- **Safe areas:** the bottom padding is the phone's own inset or 12 to 16 dp, whichever is larger.

Spacing uses six steps: 4, 8, 12, 16, 24 and 32. Screens have 16 dp at the sides. Lines within a slip are 4 apart, buttons and chips 8, parts of a photo panel 12, and sections of a page 16.

**The thumb rule.** A screen with a main action keeps it at the bottom. It moves into the scrolling words only when text is large or the screen is short.

## Elevation & depth

There are no shadows. The header has none either. Depth comes from tone: page, then paper, then a wash. The mount is darker than all of them in both themes, so a photo reads as set in.

**The stack rule.** Only slips pile up. Up to three edges show under the top slip, each 5 dp tall and 5 dp further in on both sides. The number of edges stands for the slips below it, up to three.

## Shapes

- **Paper** (3): slips, thumbnails in a list and the small photo strip. Almost square, like a cut label.
- **Chip** (8): chips and the backing of photo credits.
- **Control** (12): buttons and text inputs.
- **Card** (16): cards, pack cards and the welcome panel.

Photos being named run edge to edge with square corners. Slips, chips and inputs have a 1 dp border. Cards have none.

**The corner rule.** The corner says what a thing is. Tight corners are paper. Round corners are controls and containers.

Icons are outlined Lucide icons. They are 24 alone, 20 beside a label and 16 beside small status text.

## Components

### Buttons
- **Shape:** softly rounded (12), at least 48 tall, 12 padding, with an optional icon 8 from the label. Labels wrap and are never cut off.
- **Filled:** cobalt ground with on cobalt text. The one thing most people will do next.
- **Tonal:** cobalt wash with ink text. A real choice next to the main one, or one of several equal answers.
- **Plain:** cobalt text with no ground. Small ways out, such as Pass, Undo and Take it back, and the risky answer in a question, such as Delete.
- **Pressed:** 80% opacity, with a ripple on Android.
- **Off:** 45% opacity, for icon buttons too.
- **Busy:** a spinner replaces the icon, the label stays, and the button cannot be pressed.
- **Icon button:** a 24 icon in a 48 square with a spoken label. It fades to 60% when pressed.

**The one filled rule.** A group of actions has at most one filled button. When no answer is better than another, as in "Could it still be this?", none is filled.

### Chips
Chips pick one value from a short set. They are at least 48 tall with 16 at the sides and 8 between them. A selected chip turns cobalt and semibold. Search results in the pack form use the same chip as a button. Chips, slips you can tap and the photo strip dim to 80% when pressed, like buttons.

### Cards
Cards hold settings, pack summaries and grouped controls. They are paper on the page, with 16 corners, 16 padding and no border. A pack card has no padding of its own. It opens with four cropped photos in a row 112 tall, then a 4 dp progress bar, then the facts.

### Inputs
Paper ground, 1 dp border, 12 corners, 12 at the sides. Ordinary inputs are at least 48 tall with 16 text and a quiet border. The name search is the main input of its screen, so it is 52 tall with 18 text and a cobalt border. Every input has its label above it in small quiet text, never only a placeholder. The caret and selection are cobalt. Problems show as amber text near the input.

### Lists
Names found in search are plain rows, at least 48 tall, with a line between them. They become slips only once someone has given them. A pressed row takes the cobalt wash. A species with a stored photo has a 56 thumbnail at the right, which opens the two photos together and never chooses the name. Names in the outbox are slips with a 64 thumbnail at the left.

### Navigation
The header is flat and has the same ground as the page, with an 18 semibold title. While naming, the title is the position in the pack, such as "3 of 20", and arrows on the right move one back or forward. There is no tab bar.

### Determination slip
The signature part. A slip is paper with a 1 dp edge, 3 corners and 12 padding. The name comes first, the scientific name second, and who gave it last.

- **Paper:** a name on record, or any slip with nothing special about it.
- **Cobalt wash:** your name or your decision.
- **Amber paper:** something changed and needs another look.
- **Stack:** the record shows the edges of the other slips. Tap it and they fan out below, each indented by 16.
- **Other uses:** the outbox summary, the question when names are hidden, and the three steps on the welcome panel.

### Photo mount
Photos show whole, never cropped, where people name them. Crops are only for thumbnails. Swipe to change photo, pinch up to 6 times, or double tap for 2.5 times. Zoom settles in 200 ms and jumps straight there when the phone asks for less motion. The credit sits at the bottom left and wraps, so the licence is never cut off, and the count at the bottom right when there is more than one photo.

To compare, the photo to name and the photo of the species get about the same size, one above the other, or side by side when the screen is wider than it is tall. Each has its words below it, and the photo takes what they leave.

### Empty states
A title, one or two plain sentences in quiet ink, and an action when there is something to do.

## Do's and don'ts

### Do:
- **Do** give the photo the space that is left after the words and actions.
- **Do** take colours, spacing and corners from `src/ui/theme.ts`, and text styles from the shared `T` component.
- **Do** use a slip for a name someone gave or a decision you made.
- **Do** keep every target at least 48 by 48 dp.
- **Do** check every screen in both themes and at 200% text.
- **Do** let words wrap, and stack buttons when text is large.
- **Do** put the state in words beside any colour or icon.

### Don't:
- **Don't** add shadows. Use tone or a slip edge.
- **Don't** add a second accent colour. Amber is for warnings only.
- **Don't** crop a photo where someone is naming it.
- **Don't** change the mount with the theme.
- **Don't** put two filled buttons in one group.
- **Don't** treat offline as an error. Say what is on the phone and what is not.
