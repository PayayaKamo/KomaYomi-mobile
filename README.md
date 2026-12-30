# KomaYomi Mobile

[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![Latest release](https://img.shields.io/github/v/release/PayayaKamo/KomaYomi-mobile)](https://github.com/PayayaKamo/KomaYomi-mobile/releases/latest)
[![Platforms: Android, iOS and HarmonyOS NEXT](https://img.shields.io/badge/platforms-Android%20%7C%20iOS%20%7C%20HarmonyOS%20NEXT-3ddc84.svg)](#requirements)
[![React Native](https://img.shields.io/badge/React%20Native-0.88-61dafb.svg)](https://reactnative.dev)

**Read the same manga page in Japanese, Chinese and English — on your phone.**

Native mobile edition of [KomaYomi](https://github.com/PayayaKamo/KomaYomi): pair the same page across
language versions, compare it full-page or panel by panel, and keep Markdown notes locally. Projects
open straight on the device, nothing is uploaded, and no account is needed. This repository is an
independent app; the desktop edition and the browser build are separate projects.

Android and iOS use React Native. The [HarmonyOS NEXT reader](#harmonyos-next) is a separate
native ArkUI app in this repository with a smaller feature set.

## Android and iOS features

- **Import** a `.mnproj` project with the system file picker.
  - Packaged projects carry their page images inside the archive.
  - Reference projects store image paths; pick the original volume folder once and the matching pages
    are copied into app storage.
- **Sample project** so a fresh install has something to read:
  - the demo archive is downloaded once from a GitHub Release (about 65 MB), with progress, cancel
    and retry;
  - the archive is cached on the device, so the demo imports offline afterwards and survives being
    removed from the library;
- **Browse** volumes and chapters. Switch between a responsive thumbnail grid, compact grid and
  list with language labels. The app remembers your layout. Filter to pages with notes without
  losing their original numbers.
- **Continue reading** from the project library. The app remembers the chapter, page, panel,
  view, layout, hidden languages and selected original language for each project.
- **Bookmarks and review** for pages and panels. Save a place with ☆, reopen it from the library,
  and quiz yourself with the artwork, translations and notes. [How review works](#bookmarks-and-review).
- **Compare reader**:
  - one column per language, ordered by the project's `langOrder`;
  - side-by-side or overlay layout;
  - full page or a single panel, following the page's reading direction and explicit panel numbers;
  - mask switch to hide languages; tap a language chip to toggle a column;
  - pan follows the finger, pinch to zoom, double tap to reset;
  - **Previous / Next panel** buttons that continue onto the neighbouring page instead of stopping at
    the page edge.
- **Original view**: the uncropped page for each language, one lane on phones and two on tablets,
  with language tabs, per-pane pinch/pan, a live zoom ratio and a reset button.
- **Panel detail**: open it by double-tapping the active panel or tapping **Open panel**; every
  language shows the same crop enlarged, with **Previous / Next panel** and **Previous / Next page**
  navigation across page boundaries.
- **Deep links** restore a page, view or panel from a link, including on a cold start.
- **Edit / Read** switch in the header: read-only mode is persisted and disables note editing,
  imports and project removal in the UI.
- **Page and panel notes** in local SQLite. Open **Notes** on a page or panel, filter by scope,
  search within the page, and edit Markdown text, categories and tags. Imported notes and earlier
  mobile notes appear together. The first saved edit moves legacy text into the page document.
- **Note pins**. Choose a language and tap the artwork in the editor to place or move a pin.
  Tap a marker in compare or panel detail to find its note. Overlapping markers show a count.
  Changes stay in the app's copy of the project.
- **[Export a copy](#export-a-copy)** with the system file picker. Take saved notes, pins and
  tags back to Desktop or Online in a packaged or reference `.mnproj` file.
- **Interface** in English, Simplified Chinese and Japanese, following the system language with
  English as the fallback.

## What it cannot do yet

- No automatic panel detection: panels are taken from the project file, not detected on the phone.
- No panel workbench: no manual panel editing, splitting, numbering or templates.
- No annotation editing or rendering.
- No plugins, WebDAV/remote storage or automatic backups.
- No export (HTML, PNG, Word, PDF/print).
- No multi-root library scanning or shared thumbnail cache.
- Read-only mode is enforced in the UI only; there is no server process to reject writes.
- The [iOS](#ios) app requires a local build. The v0.3.0 downloads do not include the new
  export, bookmarks or review features described here.

## How to run

### Requirements

- Node.js >= 22.11 and npm.
- Android: JDK 21, Android SDK (platform 37, build-tools 37, NDK 27.1, CMake 3.22), plus an emulator
  or a USB device.
- iOS: macOS with Xcode and CocoaPods.
- For the standalone HarmonyOS NEXT app, see the [separate requirements](harmony/README.md).

### Install and start

```bash
npm install
npm start           # terminal 1: Metro
npm run android     # terminal 2: build and install on an emulator or device
```

The home screen shows **Open sample project** when no project is imported yet; it opens a demo
library with three volumes in Japanese, Chinese and English. To use your own project, copy a
`.mnproj` file to the device and choose **Open project…**.

### Android device or emulator

Start an AVD in Android Studio (or connect a device with USB debugging enabled), confirm it is
visible with `adb devices`, then run `npm run android`. Debug builds use the ABI list in
`android/gradle.properties`; release builds ship `arm64-v8a`, `armeabi-v7a` and `x86_64` (see
[Releases](#releases)).

### iOS

On macOS:

```bash
cd ios && pod install && cd ..
npm run ios
```

The iPhone layout supports portrait and both landscape orientations. On iPad it also supports
upside-down portrait. Reading settings, review, notes and export follow the device orientation.

Open `ios/KomaYomiMobile.xcworkspace` in Xcode if you prefer to build from the IDE. A physical
iPhone needs an Apple development team for signing. The iOS simulator workflow builds a Release
app and checks that the empty library opens on both iPhone and iPad. It runs on main when
the app, iOS project or dependencies change, and can also be started from the Actions tab.

### Checks

```bash
npm run typecheck
npm test
npm run lint
```

## The four repositories

KomaYomi ships as four repositories that share the same project format but target different
environments.

| Repository | Role | Current scope |
| --- | --- | --- |
| [KomaYomi](https://github.com/PayayaKamo/KomaYomi) | Desktop full edition (Electron + local server) | Import and multi-root scanning, automatic panel detection, panel workbench (drag/resize, split, numbering, templates), align presets, annotations, plugins, WebDAV/backups, server-side read-only, HTML/PNG/Word/print export. |
| [KomaYomi-online](https://github.com/PayayaKamo/KomaYomi-online) | Browser-only edition | Open a `.mnproj` and read, annotate and export static HTML or PNG entirely in the browser; no server, works offline. |
| **KomaYomi-mobile** (this repo) | React Native for Android and iOS, ArkUI for HarmonyOS NEXT | Local projects, multilingual reading, reading progress and notes. HarmonyOS currently reads packaged projects and their notes. |
| [KomaYomi-docs](https://github.com/PayayaKamo/KomaYomi-docs) | Documentation site generated by CI | Build artifacts pushed automatically from the desktop repository; do not edit by hand. Published at [payayakamo.github.io/KomaYomi-docs](https://payayakamo.github.io/KomaYomi-docs/). |

## Details

### Tech stack

| Area | Choice |
| --- | --- |
| Runtime | React Native 0.88.1 (new architecture), React 19.3 |
| Language | TypeScript 6 |
| Package manager | npm (lockfile committed) |
| Storage | `@op-engineering/op-sqlite` (SQLite) |
| Files | `@dr.pogodin/react-native-fs`, `@react-native-documents/picker` |
| Gestures | `react-native-gesture-handler` 3 |
| Archive | `fflate` |

### Project layout

```
App.tsx                     state-based navigation, deep links + database bootstrap
src/shared/                 vendored pure logic from the desktop app
src/types/project.ts        manifest / config / storage types
src/lib/db.ts               SQLite schema and queries
src/lib/projectImport.ts    .mnproj import (packaged and reference)
src/lib/projectFormat.ts    archive metadata and version checks shared by both clients
src/lib/harmonyBook.ts      HarmonyOS reader model, page lanes and progress
src/lib/notes.ts            note editor, migration and filtering
src/lib/compareImage.ts     crop geometry, offsets and pin placement
src/lib/sampleProject.ts    demo library download, cache and import
src/lib/library.ts          manifest + images -> library view model
src/lib/files.ts            RNFS helpers and SAF folder copy bridge
src/lib/imageSize.ts        intrinsic image size cache for panel crops
src/lib/panelGeometry.ts    panel geometry ported from the desktop app
src/lib/deeplink.ts         custom-scheme reader routes (`komayomi://…`)
src/lib/panelNavigation.ts  reading-order panel stepping across pages
src/i18n/                   en / zh / ja catalogs and locale detection
src/screens/                home, library, page grid, reader, panel detail, page notes
src/components/             compare/original canvases, panel crop, zoom/pan surface, UI primitives
scripts/                    shared-code sync from the desktop app
harmony/                    native HarmonyOS NEXT entry module and build files
```

### Shared code

Shared pure logic is vendored from the desktop app with `scripts/sync-shared.mjs` (types, project
migrations, formatting helpers, Markdown renderer, reading-order helpers). Do not edit files under
`src/shared`; change the desktop sources and re-run:

```bash
npm run sync:shared
```

### Deep links

The app registers the `komayomi` scheme on Android and iOS:

```
komayomi://reader/<volume>/<chapter>/<page>/<compare|original>[/panel/<id>]
```

Pages are 1-based in the link and converted to the app's zero-based index. A link opens the matching
project, page and view; a `panel/<id>` suffix opens the panel detail view. Links are handled on a
cold start and while the app is already running. If several imported projects contain the same
volume and chapter ids, the first match is used.

### Export a copy

After saving your notes, return to the project's chapter list on Android or iOS and tap
**Export a copy**. Choose a format and tap **Save a copy…** to open the system file picker.

- **With images** includes the page images stored on the device. Choose this for another computer or
  phone. If any image is missing, use references or import again with all the original images.
- **References** saves a smaller file. Keep the original image folder with it for relinking.

Both include saved page and panel notes, pins, tags, imported page annotations and the library
configuration. The app suggests a new filename ending in `-mobile.mnproj`. Keep your original
project until you have opened the copy. Bookmarks, review dates and reading progress stay on
the device. The copy omits desktop templates, presets and edit history.

### Bookmarks and review

On Android and iOS, tap **☆** to save the current page in Original or full-page Compare.
In single-panel Compare or panel detail, the star saves just that panel. Tap **★** to remove it.
Open **Bookmarks & review** from the project library or the reader's **⋯** menu. Select a row
to reopen that page or panel. If a panel is missing, you can still open its page. Hidden and
excluded pages stay in the list for removal and are skipped during review.

Choose **Review due** or **Practice all**. Pick a language and try to recall the meaning
before tapping **Show answer**. The other available languages appear alongside the notes.
A page includes every note on the page. A panel only shows notes attached to that panel.

- **Remembered** schedules the next review in 1, 3, 7, 14 and then 30 days. Early practice
  keeps the existing due date. Dates follow your device's local calendar.
- **Again** makes the card due today. You can retry missed cards at the end of the round.

Bookmarks and review progress are local to each imported project, including in read-only mode.
They stay in the app's SQLite settings and leave the original `.mnproj` unchanged.
Removing a project also clears its bookmarks and review history on this device.

### Reference projects

When a reference `.mnproj` is imported, the app immediately opens a folder picker. Pick the folder
that contains the volume folders (the same root the project was exported against). On Android the
picked SAF tree is copied by the small `KomaFiles` native module; on iOS the folder is read through
RNFS. If the folder is skipped, the project still opens with missing-image placeholders.

### Sample project

The demo library is a packaged `.mnproj` with three volumes (Japanese, Chinese and English). It is
**not** bundled in the APK: the archive is 65 MB of already-compressed page images, so shipping it
would grow every download by roughly that amount. Instead:

- The home screen shows **Open sample project** while no project is imported (and keeps the entry
  afterwards so the demo can be reopened).
- On the first tap the archive is downloaded from the
  [`demo-library-v1`](https://github.com/PayayaKamo/KomaYomi-mobile/releases/tag/demo-library-v1)
  release into `Documents/samples/demo-project-v1.mnproj`, with progress, cancel and retry. The
  import then uses the same pipeline as a picked project, so Android unpacks natively and iOS falls
  back to the JavaScript unzip.
- Later taps reuse the cached archive, also offline, and reuse the imported project when it already
  exists (fixed project id `demo-library`, shown with a **Sample** badge).
- Removing the demo from the library deletes its images and notes but keeps the cached archive, so
  reopening it needs no further download.

To publish new demo content, bump `SAMPLE_ARCHIVE_FILE` in `src/lib/sampleProject.ts`, upload the
archive to a new `demo-library-vN` release and update `SAMPLE_DOWNLOAD_URL` accordingly.

### Releases

[Download the latest release](https://github.com/PayayaKamo/KomaYomi-mobile/releases/latest).
For Android, choose the universal APK if you are unsure which architecture your device uses.
To keep your local notes and reading progress, install the update over the previous version.

Releases are built by [.github/workflows/release.yml](.github/workflows/release.yml). The workflow
runs on every `v*` tag and can also be started by hand (`workflow_dispatch`). It builds every Android
release artifact, uploads them as workflow artifacts, and creates or updates the GitHub Release with
them attached:

| Artifact | Architectures | Notes |
| --- | --- | --- |
| `KomaYomi-mobile-<version>-android-universal.apk` | arm64-v8a + armeabi-v7a + x86_64 | One file that installs on any supported device; the largest download. |
| `KomaYomi-mobile-<version>-android-arm64-v8a.apk` | arm64-v8a | Smallest APK for current phones and tablets. |
| `KomaYomi-mobile-<version>-android-armeabi-v7a.apk` | armeabi-v7a | Older 32-bit ARM phones. |
| `KomaYomi-mobile-<version>-android-x86_64.apk` | x86_64 | x86_64 emulators and Intel-based Chromebooks. |
| `KomaYomi-mobile-<version>-android.aab` | all three | Developer testing with bundletool. Android cannot install this file directly. |

- The workflow builds Android packages. The HarmonyOS NEXT developer preview is built separately
  with DevEco and attached as an unsigned HAP. iOS builds require Xcode on macOS and Apple signing.
- The packages include React Native, Hermes and op-sqlite for the listed architectures.
- The APKs and AAB use the repository's Android debug key for testing. Store distribution requires
  separate signing. Changing the signing key breaks in-place upgrades. Uninstalling deletes local notes.
- The version comes from `version` in [package.json](package.json). The tag must be `v<version>` and
  is validated in CI, so tag, release title and artifact names always match. The Android
  `versionCode` is derived from the same version (`major * 10000 + minor * 100 + patch`).
- Every release's changes are listed in [CHANGELOG.md](CHANGELOG.md).

To cut a release, update the changelog, release notes and HarmonyOS version, then run the tests.
Use the new version in the commands below.

```bash
npm version 0.3.0 --no-git-tag-version
git add package.json package-lock.json CHANGELOG.md .github/release-notes.md harmony
git commit -m "chore(release): prepare 0.3.0"
git tag -a v0.3.0 -m "KomaYomi Mobile 0.3.0"
git push --atomic origin main v0.3.0
```

After the Android workflow finishes, upload the verified HarmonyOS release build as
`KomaYomi-mobile-<version>-harmony-unsigned.hap` to the same release.

### HarmonyOS NEXT

Open [`harmony/`](harmony/) in DevEco Studio, or use `npm run harmony:build` with the HarmonyOS
command-line tools on PATH. The project targets API 26 with a minimum of API 12. The debug HAP
is unsigned until you configure signing in DevEco Studio.

The native ArkTS/ArkUI reader imports **packaged** projects with the system picker and keeps
a local library. Compare editions side by side or vertically, switch to a single language,
zoom, step through panels and view imported notes and pins. Save page and panel bookmarks
and practise with the translations hidden without changing your reading position. Switch
between grid, compact and list views, filter to pages with notes, review due bookmarks and
retry missed cards. The UI is in
Simplified Chinese. Reference folders, editing, export and the sample downloader are still
unavailable. See [HarmonyOS setup and checks](harmony/README.md).

### License

Same license as the KomaYomi desktop project: [MIT](LICENSE).
