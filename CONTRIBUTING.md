# Working on Namely Wild

For people and AI coding agents who change this repository, and for anyone who wants to know how it was made. Agents wrote most of the code here. One person decides what the app does and what goes out.

## The app

A phone app for naming wildlife records that wait on iNaturalist. Read [PRODUCT.md](PRODUCT.md) before you change what it does and [DESIGN.md](DESIGN.md) before you change how it looks. The signal may go at any moment and the phone may close the app at any moment, so a feature that works only online, or that loses a decision, is broken.

A wrong name in iNaturalist is a cost to other people. That is why the rules below are strict about sending and relaxed about most other things.

## Commands

- `npm run check` runs types, lint and unit tests. One test: `npx jest test/core/reconcile.test.ts -t 'is held'`.
- `npm run test:web` builds the web version and runs the whole flow in Chrome and Safari's engine. Don't run it beside `check`: both slow down and tests time out. It always uses port 4174, so run it once at a time.
- `npx playwright test identify --project=chrome` repeats one file on the build you already have. After a change in `src`, build again first with `EXPO_PUBLIC_INAT_CLIENT_ID=test npm run build:web`, or you test the old code.
- The Android and iOS folders are generated. Change them through `app.json`, `app.config.js` or a file in `plugins/`, never by hand.
- The phone tests in `test/phone` run in CI, where the emulators are.

## Rules that a check enforces

| Rule | Enforced by |
| --- | --- |
| `src/core` holds rules without I/O and imports nothing from outside | Lint |
| Requests go through `src/api`, which starts at most one a second and sorts the failures | Lint. Loading a photo file in `src/platform` is the exception |
| Visible text uses `T`, which sets the font, the size and the colour | Lint |
| No lookbehind in a regular expression, because older Safari then fails to start the app | Lint |
| New words go into `en.ts`, `es.ts` and `fr.ts` in `src/text` | Types |
| A name is posted at most once, even when the answer gets lost | `test/core/at-most-once.test.ts` and `plugins/post-once.js` |
| A name goes out only if the record still says what the person saw | `test/core/reconcile.test.ts`, `test/core/sync.test.ts` |
| An update keeps what was saved | `test/phone/android.sh` installs the last release, names records, then updates it |
| Screens pass the axe accessibility checks | `npm run test:web` |

If you find yourself writing a rule here that a tool could check, write the check.

## Rules that need judgment

- **Every name comes from a person.** Never suggest a name from the picture, fill one in, or send one that nobody chose.
- **The earlier name stays hidden until the person has answered.** Its value as a second opinion depends on that.
- **Never send anything to iNaturalist from a test or a script.** The tests use a made-up server. Reading is fine, at one request a second.
- **A conflict goes back to the person.** Don't settle one in code.
- **Saved data outlives your change.** Someone's phone holds data written by every release so far. Add a migration, never rewrite an old one.
- **No points, rankings, streaks or timers.** They reward fast names over right ones.
- **Say only what you measured.** An emulator tells you whether something works, not how fast it is on a phone.

## Footguns

- The app ignores presses in the first half second after a record opens, so a test that presses at once does nothing. Use `decide` in `test/web/inaturalist.ts`.
- On an iPhone, Safari can drop a tap when a new control appears between the finger going down and coming up. `src/platform/touch.web.ts` holds such changes back.
- The web version keeps its data in one file that it rewrites after every save, so only one tab may have it open.
- Ask iNaturalist for at most 30 species at a time. 60 gave an error. Use `nb` for Norwegian, and expect Cyrillic for `sr-Latn`.

## How a change gets in

1. For a bug, write the test first and see it fail for the reason you expect.
2. Run `npm run check` and `npm run test:web`.
3. Ask an agent that didn't write the change to break it. Tests by the author share the author's blind spots.
4. Open a pull request that says what changes for the person using the app. `check` and `android` must pass.
5. Changes to sending, storage, sign-in, native code, dependencies and workflows wait until a person has read them and added the label `human-reviewed`. The check `human-review` fails until then. The label counts for the commit it was added to, so a new push needs a new look.

Agents never add that label. GitHub can't tell the difference, because agents here use the maintainer's account, so this step rests on trust.

Write for someone who reads it once: short sentences, everyday words, no history of how you got there.
