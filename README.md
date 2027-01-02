# Namely Wild

Learn to tell wildlife apart, then put names to real iNaturalist records that wait for one. For phones, with a good connection or none.

**[Open the web version](https://wietzesuijker.github.io/namely-wild/)** or **[download the Android app](https://github.com/wietzesuijker/namely-wild/releases)**. On an iPhone, open the web version in Safari and add it to the home screen.

<p>
  <img src="fastlane/metadata/android/en-US/images/phoneScreenshots/1-question.jpg" width="24%" alt="Two zebras in grassland, with the question whether they are Plains or Grévy's Zebras">
  <img src="fastlane/metadata/android/en-US/images/phoneScreenshots/3-waiting.jpg" width="24%" alt="A record someone has named, with six butterflies seen nearby to choose from">
  <img src="fastlane/metadata/android/en-US/images/phoneScreenshots/4-two-names.jpg" width="24%" alt="Two names for one butterfly, each with a photo of the species to compare">
  <img src="fastlane/metadata/android/en-US/images/phoneScreenshots/6-your-names.jpg" width="24%" alt="Four sent names, three of which became research grade">
</p>

Learning and naming need no account. Sending needs an iNaturalist account and a version built with a client id, see [Sign-in](#sign-in).

## What it does

- **Opens on a photo and a question.** Two look-alikes at first, then four, up to nine. Afterwards you see both side by side. When you match them reliably, the app offers real records of the same family.
- **Brings the records where one name counts.** Most waiting records have a species name from one person. If a second person reaches the same species, the record usually becomes research grade. You can also choose records that are stuck above species, threatened, introduced, or named as a species that iNaturalist does not expect at that place.
- **Hides earlier names until you have given yours.** A second opinion is worth more when it is independent. If the two differ, you see both and choose again.
- **Offers the species recorded nearby, with photos.** They come from the area of the record, never from a model that looks at the picture. You can search for any other name, or name only the genus or family.
- **Names species in your language.** The names come from iNaturalist, in 32 languages. The app picks the one your phone uses, and you can choose another. The rest of the app is in English, Spanish or French.
- **Sends as you go.** With a connection, a name goes out when you move on to the next record, and you see what it changed. You can also keep names until you press Send.
- **Works the same without signal.** Save 50, 100 or 200 records for a trip. On mobile data or a slow connection, the app saves only the next few photos ahead, unless you choose otherwise. Every decision is stored the moment you make it, and goes out later.
- **Never sends over a record that changed.** See the next section.
- **Lets you report and hide.** Report a photo, a record, a comment, a name or an account to iNaturalist's curators, or hide everything by one person on your phone.
- **Shows what became of your names.** Disagreements come first, because those are the ones to learn from.

Every name comes from a person.

## How a name is checked before it is sent

The app stores what you saw along with what you decided. Before a name goes out, as you go or when you press Send, it fetches the observation again and compares all three.

| Since the download | What happens |
| --- | --- |
| Nothing relevant changed | Sent |
| Your name is already on the record | Marked as sent, not posted twice |
| Someone added a name outside the lineage of yours | Held for you |
| The record moved to a finer name than yours | Held, because the disagreement question is new |
| A photo was added, removed or replaced | Held |
| Your account gave another name elsewhere | Held |
| The observation is gone | Held |
| The answer to an earlier try got lost | Nothing is posted for two minutes. Then the record is read again, which shows whether the name arrived |
| iNaturalist does not show the last name sent from here yet | The change waits for up to two minutes. After that, the name counts as deleted there |

The rules are one pure function in [`src/core/reconcile.ts`](src/core/reconcile.ts).

One check looks at the map instead. If iNaturalist has no confirmed record of your species within 200 km of the photo, the name comes back to you once, and goes when you keep it.

## Development

You need Node 24. Android builds also need JDK 17 and the Android SDK, and iOS builds need Xcode.

```sh
npm ci
npm run web        # or: npm run android, npm run ios
npm run check      # types, lint and unit tests
npm run screenshots # store and README images, from CC0 photos on iNaturalist
npm run test:web   # the whole flow in a browser, offline included, with accessibility checks
```

AI agents wrote most of the code. [CONTRIBUTING.md](CONTRIBUTING.md) has the rules they work by, and which check enforces each one.

| Folder | Holds |
| --- | --- |
| `src/core` | Types and decisions, with no I/O |
| `src/api` | iNaturalist requests, parsed with zod at the edge |
| `src/db` | SQLite store, native and web |
| `src/sync` | Filling groups, sending names and reading what became of them |
| `src/starter` | The first round, which ships with the app |
| `src/ui`, `src/app` | Components and screens |
| `test/store`, `fastlane` | Screenshots and text for the store listings |
| `test/phone` | Maestro flows that run the release build on an Android emulator in airplane mode, and on an iOS simulator |

### Sign-in

Register an application at [inaturalist.org/oauth/applications/new](https://www.inaturalist.org/oauth/applications/new) with these redirect URIs:

```
io.github.wietzesuijker.namelywild://oauth
https://wietzesuijker.github.io/namely-wild/oauth
```

Then set `EXPO_PUBLIC_INAT_CLIENT_ID` when you build. The app uses PKCE, so there is no client secret. For releases, set the repository variable `INAT_CLIENT_ID`.

### Releasing

Change `version` in `package.json`, then push a tag such as `v0.1.0`. The release workflow builds a signed APK and app bundle and attaches them to a GitHub release. It needs the secrets `ANDROID_KEYSTORE` (base64) and `ANDROID_KEYSTORE_PASSWORD`, with the key alias `id-mobile`.

The same tag also goes to the stores once their accounts are set up. These steps are skipped until then, and have not run yet.

| Store | Needs |
| --- | --- |
| Google Play, as a draft for internal testing | The secret `PLAY_SERVICE_ACCOUNT` (JSON key of a service account with access to the app). Play wants the first bundle of a new app uploaded by hand. |
| TestFlight | The secret `APPLE_API_KEY` (App Store Connect key, `.p8` text) and the variables `APPLE_TEAM_ID`, `APPLE_KEY_ID` and `APPLE_ISSUER_ID` |

## Privacy and licence

No analytics and no servers of its own. See [PRIVACY.md](PRIVACY.md).

The code is under the [MIT licence](LICENSE). Observations, names and photos belong to the people credited on them, under the licences they chose. Namely Wild is an independent project and is not made or endorsed by iNaturalist.
