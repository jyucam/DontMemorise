# Don't Memorise

[Don't Memorise](https://jyucam.github.io/DontMemorise/) is a React + Vite + TypeScript app for active recall in IB Diploma Physics. Practise as a guest or sign in with Google to save your course preferences and study progress.

## Run locally

Use Node.js 22.12+ and a current browser. From the repository root:

```sh
npm ci
npm run dev
```

To serve the production build at `http://localhost:3000/`:

```sh
npm run build
npm start
```

Vite writes the build to `dist/`, and `npm start` runs `server.js` to serve that directory only. The server binds to `127.0.0.1`; set `PORT` to use a different port. Opening the app with a `file://` URL is not supported.

## Study and reference

- **Study** (`#/study`): generate a shuffled deck of equations, definitions, or both. Choose a course level, card count, and topics. SL decks include SL content; HL decks include both levels. Reveal the answer and rate each card once per deck: **Again**, **Shaky**, or **Got it**. If you type an answer, browser-only automarking highlights matched concepts and common physics mix-ups, then suggests a rating. You always choose the final rating. Guest ratings are not saved or synced later.
- **Resources** (`#/resources`): open the same data booklet available on Study, browse syllabus-ordered **Definitions** (`#/resources/definitions`), or explore interactive **Simulations** (`#/resources/simulations`). The definitions list's SL and HL filters match the selected level exactly.
- **Dashboard** (`#/dashboard`, in the account menu): review daily and weekly streaks, activity, recall accuracy, topic strength, and practice suggestions. Weekly streaks require three active days from Monday to Sunday. The exam countdown uses the first day of the saved exam month as an estimate. Reset clears saved study statistics, not your profile.
- **Profile** (`#/profile`, in the account menu): set your display name, course level, and optional exam session, or delete your Don't Memorise account.

Deep links can preselect modes and topics, for example `#/study?mode=equations&topic=A1,B5` or `#/resources/definitions?topic=C4&topic=E4`. Older `#/resources?topic=...` links still open the filtered definitions list when they specify a valid topic. A link to an HL-only topic enables HL content for that view without changing your profile. C4 and E4 have definitions but no equation cards.

## Checks

```sh
npm run typecheck
npm run build
npm test
npm run test:server
npm run test:rules -- --project demo-dontmemorise
```

`npm test` runs the Vitest unit tests. The HTTP integration tests use the built `dist/`, so build first. Firestore rules tests run on the emulator and require Java 25+ with port `8080` free.

## Content and sources

The app loads and validates the following data files over HTTP. Edit the copies under `public/`; Vite copies them into `dist/` unchanged.

| File | Contents |
| --- | --- |
| `public/equations.json` | Equations, variable meanings and units, and descriptions. `eq`, `symbol`, and `unit` use LaTeX. |
| `public/definitions.json` | SL and HL definitions. Terms and definitions can use `**bold**`, `<sub>subscript</sub>`, and `$$inline LaTeX$$`. |
| `public/booklet-reference.json` | Mathematical equations, uncertainties, constants, metric multipliers, and unit conversions. Topic equations come from `equations.json`. |

KaTeX is bundled with the app. This is a study aid, not an official IB publication; use the current IB Physics data booklet and course materials for authoritative wording and coverage. Definitions were adapted from *IBDP Physics Terminology (First exam 2025)* by Louis Wong — IGCSE and IB Physics Walkthrough.

## GitHub Pages deployment

In the repository's **Settings → Pages**, set **Source** to **GitHub Actions**. `.github/workflows/deploy.yml` builds and publishes `dist/` on pushes to `main` or when manually run. Vite's relative base supports the project subdirectory, and hash routing lets all page links work without server rewrites.

## Optional Firebase setup

Firebase web configuration is in `src/lib/firebase-config.ts`. To use a separate project, register a Firebase web app, enable Google authentication, create a Cloud Firestore database, and publish `firestore.rules` before enabling `mode: 'live'`. Add the Pages hostname (no repository path) to Firebase Auth's authorized domains. To test live sign-in locally, authorize `localhost` too and allow the actual local port in the API key's website restrictions. Allow the Pages origin and Firebase Auth popup origin (`https://YOUR_PROJECT_ID.firebaseapp.com/*`); restrict the key to Identity Toolkit, Token Service, and Cloud Firestore. Do not commit service account credentials.

The owner-only `users/{uid}` profile and `users/{uid}/stats/summary` documents store preferences and statistics, not email or photo URLs. Account deletion confirms the Google identity, deletes both Firestore documents atomically, then deletes the app's sign-in account. If that last step fails, retry deletion from Profile; your Google account is unaffected.

For local emulator testing, set `mode: 'emulator'` and `projectId: 'demo-dontmemorise'` in `src/lib/firebase-config.ts` in a local working copy. Run `npx firebase emulators:start --only auth,firestore --project demo-dontmemorise`, open the app on `localhost` or `127.0.0.1`, run `localStorage.setItem('dm:emulators', '1')` in the browser console, and reload. Emulator mode stays disabled without this opt-in and never connects to a live project.
