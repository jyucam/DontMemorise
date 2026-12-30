# Don't Memorise

Don't Memorise is a small, browser-based active-recall study app for IB Diploma
Physics. It provides equation flashcards, definition flashcards, and a
navigable data-booklet-style reference.

Check it out here: https://jyucam.github.io/DontMemorise/

The app uses plain HTML, CSS, JavaScript, and JSON. It has no npm dependencies;
the included Node.js server only serves the app files.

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
http://127.0.0.1:3000/
```

The server listens on `127.0.0.1` and uses port `3000` by default. Set `PORT` to
use another port:

```powershell
$env:PORT = 8080
npm start
```

No dependency installation is required.

## Pages

| Page | Purpose |
| --- | --- |
| `/` | Home page and links to both study modes |
| `/equations.html` | Equation flashcards and data-booklet reference |
| `/definitions.html` | Definition flashcards |
| `/definitions.html?view=list` | Full definition browser |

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
- `booklet.js` - reusable data-booklet web component
- `styles.css` / `booklet.css` - application styling
- `equations.json` / `definitions.json` - study data
