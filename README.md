# Termwise — medical terminology

A spaced-repetition study app for med and nursing students: 154 terms and 168 word parts across 12 body systems.

- **Review** — spaced-repetition cards; each word part is introduced just before the first term that uses it.
- **Build** — every term split into prefix / root / combining vowel / suffix, plus a "build the term" challenge.
- **Quiz** — 10 questions by body system: definition → term, term → definition, part meanings, spelling.
- **Say** — pronunciation guide with the stressed syllable in bold, playback, and speech checking in Chrome.
- **Glossary** — search by term, meaning or part.

A copy also lives on the `termwise` branch of [hsk-reader](https://github.com/Slickhoz-bit/hsk-reader/tree/termwise); this repo is the hosted one.

## Hosting

Served by GitHub Pages from `main`: <https://slickhoz-bit.github.io/Termwise/>.
One-time setup: **Settings → Pages → Build and deployment → Source: Deploy from a branch → `main` / `(root)` → Save.**
After that, every push to `main` redeploys within a minute or two.

On a phone, open the link in Chrome and choose **Add to Home screen** to install it; it works offline after the first visit.
Progress is stored in the browser (localStorage) on that device.

## Files

| File | What it is |
|---|---|
| `index.html` | The whole app: data, styles and script in one file |
| `manifest.webmanifest`, `icon*.{svg,png}` | Install-to-home-screen metadata and icons |
| `sw.js` | Offline cache (network first, cache fallback) |
| `tests/smoke.js` | jsdom test: validates the term data and clicks through every tab |
| `.github/workflows/test.yml` | Runs the test on every push to `main` |
| `.nojekyll` | Tells Pages to serve files as-is |

## Editing terms

Terms live in `TERMS_RAW` inside `index.html`, one per line: `system|seg.ments|definition|pro-NUN-see-AY-shun`.
Segments must join to the full term, and every non-vowel segment must exist in `PARTS_RAW` (`surface|p/r/s|display|meaning`).
Run `cd tests && npm install && node smoke.js ../index.html` — it fails on a missing part, a bad line, or a pronunciation without exactly one stressed syllable.
