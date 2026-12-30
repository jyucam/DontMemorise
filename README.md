# Don't Memorise

Don't Memorise is a small, browser-based active-recall study app for IB Diploma
Physics. It provides equation flashcards, definition flashcards, and a
navigable data-booklet-style reference.

Check it out here: https://jyucam.github.io/DontMemorise/

The app uses plain HTML, CSS, JavaScript, and JSON, with no build step or npm
runtime dependencies. The included Node.js server only serves the app files.

## Features

- **Equation flashcards**
  - Generate a shuffled deck by course level, topic, and card count.
  - Enter a meaning for each variable and describe the phenomenon.
  - Reveal the meanings and equation description when ready.
- **Definition flashcards**
  - Generate a shuffled deck by SL/HL level, topic, and card count.
  - Reveal a term's full definition on demand.
- **All definitions view**
  - Browse every definition in syllabus order.
  - Filter by level and topic.
- **Data booklet panel**
  - Open a reference panel from the equation and definition study pages.
  - Jump directly to a topic section.
- **KaTeX rendering**
  - Equation and definition notation is rendered through KaTeX.
- **Optional Google sign-in**
  - Save your display name, course level, and exam session.
  - Your saved level preselects the course level on both flashcard pages and
    in the definition list, without overriding a manual choice or changing a
    generated deck.

## Requirements

- [Node.js](https://nodejs.org/) for the included local server
- A modern browser
- Internet access for the KaTeX CDN styles and scripts

## Run locally

From the repository root:

```powershell
npm start
```

Then open:

```text
http://localhost:3000/
```

The server listens on `127.0.0.1` and uses port `3000` by default. Set `PORT` to
use another port:

```powershell
$env:PORT = 8080
npm start
```

No dependency installation is required to serve the app. If `npm` isn't on your
PATH, use `node server.js` instead.

## Pages

All app paths are relative so the same files work locally and at
[GitHub Pages](https://jyucam.github.io/DontMemorise/).

| Page | Purpose |
| --- | --- |
| `./` | Home page and links to both study modes |
| `./equations.html` | Equation flashcards and data-booklet reference |
| `./definitions.html` | Definition flashcards |
| `./definitions.html?view=list` | Full definition browser |
| `./profile.html` | Google sign-in, study preferences, and account deletion |

## Firebase setup

The repository ships with placeholder values in `firebase-config.js` and
`mode: 'disabled'`. Study features still work, and the app doesn't load the
Firebase browser SDK in this mode.

1. In the [Firebase console](https://console.firebase.google.com/), create a
   project, register a web app, enable the **Google** provider in Authentication,
   and create a Cloud Firestore database.
2. Under Authentication → Settings → Authorized domains, add
   `jyucam.github.io` (the hostname, without `/DontMemorise/`). Add `localhost`
   too if you need to test live sign-in locally.
3. Publish `firestore.rules` before enabling live sign-in. Paste the file into
   Firestore Database → Rules and publish it, or run:

   ```sh
   npx firebase login
   npx firebase deploy --only firestore:rules --project YOUR_PROJECT_ID
   ```

4. In Google Cloud Console → APIs & Services → Credentials, restrict the Firebase
   browser API key to these website referrers:
   - `https://jyucam.github.io/*` for GitHub Pages. Cross-origin requests may
     send only the origin, so don't restrict this to the `/DontMemorise/` path.
   - `https://YOUR_PROJECT_ID.firebaseapp.com/*` for the Firebase Auth popup handler.
   - `http://localhost:3000/*` only if you need to test live sign-in locally.

   Under **API restrictions**, limit the key to **Identity Toolkit API**,
   **Token Service API**, and **Cloud Firestore API**. Referrer restrictions
   don't replace Firebase Auth or Firestore rules.
5. Copy the web app config into `firebase-config.js` and set `mode: 'live'`.
   This public config is not a secret. Do not commit service-account credentials.

### Profiles and deletion

Firestore stores one document per account at `users/{uid}`. The owner can get,
create, update, and delete it, but cannot list profiles. Each document has
exactly these fields:

| Field | Value |
| --- | --- |
| `displayName` | Trimmed text, 1–60 characters |
| `courseLevel` | `SL` or `HL` |
| `examSession` | Trimmed text, up to 20 characters; `""` when unset |
| `createdAt` | Server timestamp set on creation and never changed |
| `updatedAt` | Server timestamp set on every write |

Email and photo URL stay in Firebase Auth. Account deletion asks you to confirm
with the same Google account, deletes the Firestore profile, and then deletes
this app's Firebase Auth account, not your Google account. If the second step
fails, retry deletion from the profile page. Signing in to an existing account
without a profile will not recreate it automatically.

### Emulators and tests

Use Node.js 22.15 or newer for the tests and install the development-only tools
with `npm install`. To try the app with local emulators, set
`mode: 'emulator'` and `projectId: 'demo-dontmemorise'` in
`firebase-config.js`, and start the emulators:

```sh
npx firebase emulators:start --only auth,firestore --project demo-dontmemorise
```

Open the app on `localhost` or `127.0.0.1`. Run
`localStorage.setItem('dm:emulators', '1')` in that origin's browser console and
reload to opt in. Emulator mode stays disabled without all of these settings; it
never connects to a live project. Remove the opt-in with
`localStorage.removeItem('dm:emulators')` and restore the shipped config when done.

```sh
npm test
npm run test:rules -- --project demo-dontmemorise
```

The rules tests require Java 25 or newer for Firebase CLI 16's Firestore
emulator. Leave port `8080` free and use the demo project for the rules test.

## Data files

### `equations.json`

Contains 132 equation cards. Each card includes a section, course level,
LaTeX equation, variable meanings and units, and a description.

```json
{
  "section": "A1: Kinematics",
  "level": "Standard and Higher Level",
  "eq": "v = u + at",
  "vars": [
    {
      "symbol": "v",
      "meaning": "final velocity",
      "unit": "\\mathrm{m\\,s^{-1}}"
    }
  ],
  "description": "Kinematics equation for constant acceleration."
}
```

Equation levels are:

- `Standard and Higher Level`
- `Additional Higher Level`

Use LaTeX source in `eq`, `symbol`, and `unit`. The app passes this source to
KaTeX.

### `definitions.json`

Contains 195 definition entries grouped by topic and course level. The top-level
object has a `source` object and a `definitions` array.

```json
{
  "source": {
    "title": "IBDP Physics Terminology (First exam 2025)",
    "author": "Louis Wong - IGCSE and IB Physics Walkthrough",
    "file": "IBDP Physics Terminology (FE2025)(1).pdf",
    "firstExam": 2025
  },
  "definitions": [
    {
      "topic": "A1: Kinematics",
      "level": "SL",
      "term": "Velocity",
      "definition": "**Vector** that describes the **rate of change of position**."
    }
  ]
}
```

Definition levels are `SL` and `HL`.

In a definition string:

- Wrap inline LaTeX in `$$...$$`.
- Wrap bold text in `**...**`.
- Wrap subscript text in `<sub>...</sub>`, including in terms. For example,
  `"term": "Carbon dioxide (CO<sub>2</sub>)"`.

The definition page validates the JSON structure before enabling the deck
controls.

## Editing the study content

1. Edit `equations.json` or `definitions.json`.
2. Keep valid JSON and preserve the fields described above.
3. Refresh the relevant page in the browser.

The page loads the JSON over HTTP, so opening an HTML file directly with a
`file://` URL is not supported.

## Accuracy and sources

This project is a study aid, not an official IB publication. Equation selection,
notation, and wording can vary between syllabus versions.

The definition data was adapted from **IBDP Physics Terminology (First
exam 2025)** by **Louis Wong - IGCSE and IB Physics Walkthrough**. Always check
the current official IB Physics data booklet and course materials for
authoritative syllabus wording and coverage.

## Project files

- `server.js` - minimal Node.js HTTP server
- `index.html` - home page
- `equations.html` - equation flashcard page
- `definitions.html` - definition flashcard and list page
- `profile.html` / `profile.js` - account settings and deletion
- `firebase-config.js` / `firebase-app.js` - configuration and guarded Firebase initialization
- `auth.js` / `auth-menu.js` - session state and navigation menu
- `profile-store.js` - profile validation and Firestore access
- `firestore.rules` / `firebase.json` - Firestore rules and local emulator settings
- `tests/` - unit, HTTP integration, and Firestore rules tests
- `booklet.js` - reusable data-booklet web component
- `styles.css` / `booklet.css` - application styling
- `equations.json` / `definitions.json` - study data
