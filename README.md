# Namely Wild

Identify iNaturalist observations with no connection. Download a pack on wifi, name what you see on the train or at the field station, and send the names when you are back online.

**[Open the web version](https://wietzesuijker.github.io/namely-wild/)** or **[download the Android app](https://github.com/wietzesuijker/namely-wild/releases)**. On an iPhone, open the web version in Safari and add it to the home screen.

<p>
  <img src="fastlane/metadata/android/en-US/images/phoneScreenshots/1-pack.jpg" width="24%" alt="A moth photo filling the screen, the name on record below it, and the buttons Pass, Name it and Agree">
  <img src="fastlane/metadata/android/en-US/images/phoneScreenshots/3-question.jpg" width="24%" alt="The question Could it still be Creekbed Orange Underwing, after choosing the broader name Paranotoreas">
  <img src="fastlane/metadata/android/en-US/images/phoneScreenshots/4-held.jpg" width="24%" alt="A name held back because someone else named the ant differently in the meantime">
  <img src="fastlane/metadata/android/en-US/images/phoneScreenshots/6-dark.jpg" width="24%" alt="The same photo screen in the dark theme">
</p>

Downloading and naming need no account. Sending needs an iNaturalist account and a version built with a client id, see [Sign-in](#sign-in).

## What it does

- **Works offline from start to finish.** Photos, names on record and a searchable species list for the area are all on the phone. Every decision is saved the moment you make it.
- **Shows species next to the photo.** The commonest species of the area come with a photo, so you can compare them with the one you are naming, also offline.
- **Never sends over a record that changed.** Before sending, each name is compared with the live observation. If someone added a name that does not fit with yours, or the photos changed, the app keeps yours and shows you what is new.
- **Asks the disagreement question while you can still see the photo.** When your name is broader than the one on record, iNaturalist needs to know whether you think the finer name is wrong.
- **Lets you name it first.** A pack can hide existing names until you have given yours.

Every name comes from a person. The app never suggests a name from a photo, and nothing is sent until you press Send.

## How a name is checked before it is sent

The app stores what you saw along with what you decided. When you send, it fetches the observation again and compares all three.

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

## Development

You need Node 24. Android builds also need JDK 17 and the Android SDK, and iOS builds need Xcode.

```sh
npm ci
npm run web        # or: npm run android, npm run ios
npm run check      # types, lint and unit tests
npm run screenshots # store and README images, from CC0 photos on iNaturalist
npm run test:web   # the whole flow in a browser, offline included, with accessibility checks
```

| Folder | Holds |
| --- | --- |
| `src/core` | Types and decisions, with no I/O |
| `src/api` | iNaturalist requests, parsed with zod at the edge |
| `src/db` | SQLite store, native and web |
| `src/sync` | Filling packs and sending decisions |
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

Change `version` in `package.json`, then push a tag such as `v0.1.0`. The release workflow builds a signed APK and app bundle and attaches them to a GitHub release. It needs the secrets `ANDROID_KEYSTORE` (base64) and `ANDROID_KEYSTORE_PASSWORD`, with the key alias `namely-wild`.

The same tag also goes to the stores once their accounts are set up. These steps are skipped until then, and have not run yet.

| Store | Needs |
| --- | --- |
| Google Play, as a draft for internal testing | The secret `PLAY_SERVICE_ACCOUNT` (JSON key of a service account with access to the app). Play wants the first bundle of a new app uploaded by hand. |
| TestFlight | The secret `APPLE_API_KEY` (App Store Connect key, `.p8` text) and the variables `APPLE_TEAM_ID`, `APPLE_KEY_ID` and `APPLE_ISSUER_ID` |

## Privacy and licence

No analytics and no servers of its own. See [PRIVACY.md](PRIVACY.md).

The code is under the [MIT licence](LICENSE). Observations, names and photos belong to the people credited on them, under the licences they chose. Namely Wild is an independent project and is not made or endorsed by iNaturalist.
