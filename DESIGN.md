---
name: Namely Wild
description: The photo sets the colour of the screen. Everything else is type and flat cells.
colors:
  brand: "#F4A3B8"
  page: "#ff9bb8"
  ink: "#20151a"
  quiet: "#462c35"
  tint: "#e98ea8"
  press: "#d9849d"
  card: "#ffc8d8"
  warn: "#7A1F00"
  page-night: "#4d2a34"
  ink-night: "#fef9fb"
  quiet-night: "#e0d6d9"
  tint-night: "#5f3f48"
  press-night: "#6b4d56"
  card-night: "#3a2027"
  warn-night: "#FFC9AE"
typography:
  display: { fontFamily: "Truculenta_800ExtraBold, system-ui, sans-serif", fontSize: "46px", fontWeight: 800, lineHeight: "44px" }
  title: { fontFamily: "Truculenta_800ExtraBold, system-ui, sans-serif", fontSize: "32px", fontWeight: 800, lineHeight: "33px" }
  heading: { fontFamily: "Truculenta_800ExtraBold, system-ui, sans-serif", fontSize: "23px", fontWeight: 800, lineHeight: "26px" }
  body: { fontFamily: "FamiljenGrotesk_400Regular, system-ui, sans-serif", fontSize: "17px", fontWeight: 400, lineHeight: "24px" }
  strong: { fontFamily: "FamiljenGrotesk_600SemiBold, system-ui, sans-serif", fontSize: "17px", fontWeight: 600, lineHeight: "22px" }
  small: { fontFamily: "FamiljenGrotesk_400Regular, system-ui, sans-serif", fontSize: "14px", fontWeight: 400, lineHeight: "19px" }
rounded: { control: "2px" }
spacing: { xs: "4px", s: "8px", m: "12px", l: "16px", xl: "24px", xxl: "32px" }
components:
  button-filled: { backgroundColor: "{colors.ink}", textColor: "{colors.page}", typography: "{typography.strong}", rounded: "{rounded.control}", padding: "12px 16px", height: "52px" }
  button-tonal: { backgroundColor: "{colors.tint}", textColor: "{colors.ink}", typography: "{typography.strong}", rounded: "{rounded.control}", padding: "12px 16px", height: "52px" }
  button-tonal-pressed: { backgroundColor: "{colors.press}", textColor: "{colors.ink}" }
  button-plain: { backgroundColor: "transparent", textColor: "{colors.ink}", typography: "{typography.strong}", rounded: "{rounded.control}", padding: "12px 16px", height: "52px" }
  icon-button: { textColor: "{colors.ink}", size: "48px" }
  chip: { backgroundColor: "{colors.tint}", textColor: "{colors.ink}", typography: "{typography.body}", rounded: "{rounded.control}", padding: "0 16px", height: "48px" }
  chip-selected: { backgroundColor: "{colors.ink}", textColor: "{colors.page}", typography: "{typography.strong}" }
  input: { backgroundColor: "{colors.card}", textColor: "{colors.ink}", typography: "{typography.body}", rounded: "{rounded.control}", padding: "0 12px", height: "48px" }
  choice: { backgroundColor: "{colors.tint}", textColor: "{colors.ink}", typography: "{typography.strong}" }
---

# Design System: Namely Wild

## Overview
**Creative North Star: "The photo sets the colour"**

Every screen about a photo stands on one flat colour taken from that photo. A zebra in dry grass gives a brown screen, a butterfly on a leaf gives an olive one. Screens without a photo stand on the app's own pink. All other colours on a screen are worked out from that one ground.

The photo comes first and gets the most room. Under or beside it come a few large words, and then flat cells to press. There are no frames, shadows or ornaments around a photo, and no words on top of one.

The tone is warm and plain. Names and questions are set in Truculenta, a heavy and slightly odd display face. Everything else is Familjen Grotesk.

**Key Characteristics:**
- One flat ground per photo, and one ink on it.
- Photos in full and edge to edge, with square corners where they meet the screen edge.
- Look-alikes side by side at the same size.
- Flat cells, one of them filled in ink.
- One short motion, when the two species arrive after an answer.

## Colors
Each ground is made in code from one colour. `themeOf()` in `src/ui/theme.ts` returns the whole set, and `useTheme()` reads it. The values in the frontmatter are the set that the pink gives by day and by night. A photo gives other values with the same names.

### Primary
- **Ground** (`page`): what everything stands on. On a photo screen it comes from the photo. On the round end, settings, Your names and the list of groups it comes from `BRAND`.
- **Brand pink** (`brand`): the seed for screens without a photo. A photo whose colour cannot be read stands on the stored colour of its group, such as birds or plants. It is an input. The pink people see is `page`, which is also the colour of the app icon, the splash screen and the web page before the app loads.

### Neutral
- **Ink** (`ink`): text, icons, the filled button, the selected chip. The theme also calls it `accent`, and `onAccent` is the ground colour on top of it.
- **Quiet** (`quiet`): credits, places, dates, scientific names, hints, and the border of a plain field.
- **Tint** (`tint`): cells to press, and the space beside a photo that does not fill its frame.
- **Press** (`press`): the same cell while pressed, and the bands of a round that are still to come.
- **Card** (`card`): fields, and the names other people gave.
- **Warn** (`warn`): text about something that went wrong. There is one value for light grounds and one for dark grounds.

### From a photo to a ground
1. `meanColour()` in `src/platform` reads the mean colour of the photo on the device. Photos that ship with the app and the group photos have theirs stored.
2. `rich()` in `src/core/colour.ts` keeps the hue and makes it deep and full: OKLab lightness 0.37, chroma 2.2 times what it was and never above 0.1. A photo with little hue gives a greyish ground. Photo grounds are therefore always dark with a light ink, and the pink is the one light ground.
3. `palette()` sets the ink and then moves the ground until the two read well. A ground with a luminance under 0.2, and every ground at night, gets a light ink. Night also holds the ground at a luminance of 0.035 or less.

Mixes of the ground with the ink give the rest: 10 percent ink for `tint`, 17 percent for `press`. `quiet` is ink with 17 percent ground. `card` is the ground with 45 percent white, or with 25 percent black when the ground is dark.

### Named Rules
**The One Ground Rule.** A screen takes all its colours from one ground. Wrap it in `Stand` and read `useTheme()` inside. A part that is about another photo, such as the second half of Compare, gets its own `Stand`.

**The One Ink Rule.** There is no accent colour. What matters most is filled in ink, with the ground as its text colour.

**The Reads Rule.** `palette()` aims for at least 7 to 1 between ink and ground. Quiet text stays above 4.5 to 1 on the ground and on a tint. New mixes have to hold that on every ground, by day and at night.

## Typography
**Display Font:** Truculenta 800
**Body Font:** Familjen Grotesk 400 and 600, both with an italic

On the web both fall back to `system-ui, sans-serif` for letters they lack. Phones do that by themselves.

**Character:** Truculenta is tall, dense and a little wild, so names and questions stand out without colour. Familjen Grotesk is calm and open beside it, and easy to read at small sizes.

### Hierarchy
- **Display** (800, 46px, 44px): the result at the end of a round or a feed, and the question on Home when it stands beside the photo.
- **Title** (800, 32px, 33px): the question, the answer, and the main parts of Settings and Your names.
- **Heading** (800, 23px, 26px): parts of a page, and a species name under a large photo.
- **Body** (400, 17px, 24px): sentences.
- **Strong** (600, 17px, 22px): buttons, names in cells, counts such as "1 of 8".
- **Small** (400, 14px, 19px): credits, places, dates, field labels and hints. This is the smallest size.

The header title of a pushed screen is Truculenta at 24px.

### Named Rules
**The Two Voices Rule.** Truculenta is for names, questions and results. Sentences, buttons and labels are always Familjen Grotesk.

**The Italic Rule.** The scientific name of a genus or anything below it is italic. Names of higher groups stand upright. Italic has no other use.

**The Use T Rule.** Text goes through `T` in `src/ui/primitives.tsx` with one of the six roles and a tone. It sets the heading role for screen readers too.

## Layout
Photos and grids run to the screen edge. Words keep 16px from it, and 12px from the side of a cell. Between photos in a grid there is a gap of 2px, so they read as one set. Between parts of a page there is 24 or 32px.

- **Phone upright:** the photo on top, words under it, then the cells. The main button stays at the bottom, in reach of a thumb.
- **Wide or on its side:** as soon as the screen is wider than it is high, the photo goes on the left and the words on the right.
- **Short screens:** under 760px high the photo takes less height.
- **Large text:** from a font scale above 1.3, buttons go one per line, grids get fewer columns, and photos in a list go small beside their names.
- **Readable width:** forms stop at 640px, results and the naming bar at 720px, Home at 1080px.

In a question the photo takes up to 40 percent of the height on a phone and 80 percent beside the words. After an answer it shrinks to 25 percent on a phone, so the two species fit under it. On a short screen the question gives it 32 percent on a phone, and a round gives it 66 beside the words.

Every control is at least 48px high and buttons are 52px. Groups of photos that can go on sideways, such as the groups on Home, scroll sideways at a fixed tile of 132px.

### Named Rules
**The Whole Photo Rule.** The photo someone has to judge is shown in full, with nothing cut off and nothing on top. Photos to compare it with may be cropped. `focus()` picks the part to keep.

**The Same Size Rule.** Two species next to each other get the same size and the same crop height, so the difference people see is in the animal or plant.

## Elevation & Depth
Flat. There are no shadows, gradients, blurs or outlines around surfaces, and headers have no line under them. What can be pressed is a tone away from the ground. What matters most is filled in ink. A photo needs no edge, because the ground already comes from it.

## Shapes
Rectangles. Controls, fields, cards and the group tiles have a corner of 2px, which takes off the sharpest point and no more. Photos at the screen edge and in grids are square. The only border is the 1px line of a field: quiet, or ink when it is the one field the screen is about.

Icons are Lucide outlines, 24px alone and 20px beside words. Every icon without words has a label for screen readers.

The app icon is a butterfly of two equal halves, in ink on the pink. `scripts/icons.mjs` draws every size from one path.

## Components

### Buttons
Flat blocks with a centred label in Strong, 52px high, with 12 by 16px of space inside.
- **Filled:** ink with ground text. The one step that moves someone on, such as "Next photo" or "Name photos".
- **Tonal:** a tint cell with ink text. Everything else that is a real choice, such as "Not sure, show me".
- **Plain:** no fill. Side steps such as "I know a group" and "Undo".
- **Pressed:** tonal and plain turn to `press`, filled drops to 85 percent.
- **Disabled and busy:** disabled is at 45 percent. Busy shows a spinner before the label.
- **Focus on the web:** a 2px white ring with a dark one around it, so it shows on any ground and any photo.

### Icon buttons
A 24px icon in a 48px square without a fill. Pressed is 60 percent, disabled 45 percent.

### Chips
For one choice out of a few. 48px high, a tint cell with Body text. The selected chip is filled in ink and its text goes to Strong, so the choice never rests on colour alone. Chips wrap and stand 8px apart.

### Inputs
A `card` fill with a 1px border, 48px high, with the label above it in Small. The main field of a screen has an ink border, 18px text and 52px of height. Problems come under the field in `warn`.

### Choices
The species to pick from. Each cell holds a photo with the name under it in Strong, on a tint. Two cells stand side by side on a phone and on a short screen, and one above the other next to the record on a tall one. From six choices on a phone, and with large text, a cell becomes a line with a 72 by 84px photo in front of the name.

### Reveal
What the answer was, in Title, then the two species side by side, each on the side it had in the question. Their photos take the height that is left, up to a tall portrait, and the names and credits stand under them so that nothing has to be scrolled. With large text each photo has its name right under it, one species after the other. They rise 56px in 280ms with `cubic-bezier(0.2, 0.9, 0.25, 1)`. When someone asks for less motion they are simply there. Opening a photo fades it in over 120ms and zoom settles in 200ms, both still under the same setting.

### Round bands
Eight bands across the top, one per photo. A match is a full band of 6px in ink, a miss is a line of 2px in ink, and a photo to come is a full band in `press`. The count is next to it in words.

### Photo with its credit
Place, date and the credit of the photographer stand under the photo of a record, in Small and quiet. In the reveal and in Compare each species photo has its credit too. The species to pick from show theirs once the answer is there.

### Walls and tiles
Square photos 2px apart with words under them. They show a round, a feed and the names someone gave. On Home, species that were not matched yet are at 30 percent, and their label says so to screen readers.

### Names from others
A `card` block with the name, who gave it and when. It shows only after someone has answered.

### Navigation
There is no tab bar. Home is the hub, and a cross or the back arrow leads back to it. Headers take the ground and the ink of their screen. Name it, Photos, Compare and Report or hide open as sheets.

## Do's and Don'ts

### Do:
- **Do** take colours from `useTheme()` inside a `Stand`, and sizes from `space`, `radius`, `TOUCH` and `T`.
- **Do** check a new screen on a light ground, a dark ground and at night.
- **Do** keep one filled button per group of actions.
- **Do** say a state in words or shape as well as in colour.
- **Do** put the credit under a photo that is shown large.
- **Do** let text wrap and grow. Nothing may depend on a label that fits on one line.

### Don't:
- **Don't** write a hex value in a screen or component. A fixed colour will clash with some photo.
- **Don't** lay words, buttons or a dark overlay on a photo.
- **Don't** add shadows, gradients or a card inside a card.
- **Don't** add an accent colour for success or progress. Ink, size and words do that.
- **Don't** crop the photo that someone is asked to judge.
- **Don't** add motion beyond the reveal and the photo itself.
