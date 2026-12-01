# Lamplight PN: NCLEX-PN study app (formerly Termwise)

A spaced-repetition study app for practical-nursing and medical students: 322 terms, 290 word parts, 89 abbreviations
(including The Joint Commission's "Do Not Use" list) and the Greek/Latin plural rules, across 13 topics.

- **Review** — spaced-repetition cards scheduled with FSRS-5 (target recall 85/90/95%). Review styles: flip and rate
  yourself, multiple choice, or say/type the answer, where the app checks the answer and suggests a rating from accuracy
  and response time. Includes a Today bar with a daily goal, a per-day review limit with catch-up mode, a streak with one
  free rest day a week, a 7-day forecast, Quick 10 exam questions from your weakest area, and a hands-free audio mode.
- **Drug cards** — 127 common drugs (class, uses, checks, adverse effects, teaching, ISMP high-alert flag), checked against FDA labels; searchable under Look up → Drugs, with a drug quiz under Practice.
- **Case studies** — Next Generation NCLEX-style unfolding cases and bowtie/trend items (highlight, matrix, drop-down, select-all, bowtie) with NCSBN scoring.
- **Progress report**, **exam-date mode**, **Redo my misses**, **guided dosage practice** (worked example → setup → on your own), and **backup/restore** (file on Android 1.3+, or copy/paste text).
- **Daily reminder** (Android app 1.1+) — optional, set in Study settings; one a day, skipped on days you've studied.
- **Build** — every term split into prefix / combining form / combining vowel / suffix, plus a "build the term" challenge.
- **Practice** — every activity in one tab: 1,500 NCLEX-PN style questions, each with explanations for every wrong choice, across the 8 exam areas, 44 case studies and standalone NGN items, a timed
  practice exam, dosage calculation with a built-in calculator and math guide, 84 lab values, ABGs, and terminology quizzes.
- **Picture cards** — 31 drawn cards: positioning, injection sites, pressure injury stages, ECG rhythm strips and PPE order.
- **Problem cards** — cards missed 8 or more times are flagged; add a memory tip or pause them. Listed on Progress.
- **Week-by-week plan** — with an exam date, Review shows this week's focus areas and Progress shows the plan to exam day.
- **Home-screen widget** (Android app 1.4+) — due cards, streak and today's goal.
- **Say** — pronunciation with the stressed syllable in bold, playback, and speech checking.
- **Look up** — one search across terms, drugs, abbreviations and lab ranges; plural rules under Terms.
- **Progress** — exam countdown, this week's plan as tappable tasks, accuracy by exam area, problem cards.
- **Settings** (gear icon) — exam date, backup, reviewing, topics, lab ranges, WA license steps, About.

Study aid only, not a clinical reference.

## Install on Android

Download **Termwise.apk** from the [latest release](https://github.com/Slickhoz-bit/Termwise/releases/latest) and open it
(allow "install unknown apps" for your browser or Files app when asked). Install it once; after that:

- **Content updates arrive by themselves.** The app checks the `release` branch every few hours (and on demand under
  Review → Study settings → Check for updates), downloads the new page, and offers **Reload now**. A downloaded page that
  fails to start is discarded automatically and the built-in one is used.
- **App updates** (changes to the Android shell itself) show a banner with a **Download** button. Android always asks
  before installing an APK, so this step needs one tap from you.

The website version runs at <https://slickhoz-bit.github.io/Termwise/> and can be installed from Chrome (⋮ → Install app).

## How a change ships

```
push to main ──► test (tests/run.sh: data checks, every tab, regression tests)
                   │ only if green
                   ▼
                 android: stamp page version (commit time), build APK (+ publish to "latest" release if signed)
                   ├──► release branch: page-<version>.html + version.json  ──► installed apps update over the air
                   └──► GitHub Pages (Settings → Pages → Source: GitHub Actions)
```

- Change only `index.html` (content, fixes): nothing else to do; phones get it over the air.
- Change the Android shell (`app/`): bump `versionCode` (and `versionName`) in `app/build.gradle`, so installed apps
  offer the new APK.

### One-time setup

1. **Signing key.** Add the repository secret `TERMWISE_KEYSTORE_B64`: the base64 text of the release keystore
   (alias `termwise`, store and key password `termwise-release`; the passwords are in the workflow on purpose, since
   the keystore file itself is the secret). It was generated with:

   ```
   keytool -genkeypair -keystore termwise-release.jks -alias termwise -keyalg EC -groupname secp256r1 \
     -sigalg SHA256withECDSA -validity 36500 -storepass termwise-release -keypass termwise-release \
     -dname "CN=Termwise, O=Slickhoz-bit"
   base64 -w0 termwise-release.jks > TERMWISE_KEYSTORE_B64.txt
   ```

   (An elliptic-curve key keeps the secret short, about 1,400 characters, so it survives copy and paste on a phone.
   The build prints the key file's SHA-256 prefix; it should be `b555cae23f356362`.)

   Keep `termwise-release.jks` somewhere safe: every future APK must be signed with it, or phones refuse to install it
   over the old one. Without the secret CI still checks that the APK builds, but publishes nothing, because a
   debug-signed APK could never be updated in place. Only ever install the APK from the Releases page.
2. **Pages.** Settings → Pages → Build and deployment → Source: **GitHub Actions**, so the site is only deployed after
   the tests pass.

## Files

| Path | What it is |
|---|---|
| `index.html` | The whole app: data, styles and script in one file (copied into the APK at build time) |
| `app/` | Android shell: `MainActivity.java` (WebView, phone text-to-speech and speech recognizer bridge, over-the-air updates) |
| `manifest.webmanifest`, `icon*`, `sw.js` | Website install metadata, icons, offline cache |
| `tests/` | `run.sh` runs `smoke.js` and `behaviour.js` in jsdom |
| `.github/workflows/build.yml` | Test → build → release branch → Pages |
| `.github/workflows/labels.yml`, `tools/check_labels.py` | Monthly openFDA check of the 127 drug labels; opens an issue when a boxed warning or label date changes |

## Editing content

Data lives in `index.html`:

- `PARTS_RAW` — `id|p/r/s|display|meaning`
- `TERMS_RAW` — `system|seg.ments|definition|pro-NUN-see-AY-shun`. Segments join to the term; `o`, `e`, `i` alone are
  combining vowels; `surface=id` points a spelling at a part (e.g. `card=cardi`); a single unmatched segment is a whole word.
- `ABBR_RAW` — `abbreviation|meaning|note|d` (`d` = Joint Commission "Do Not Use")
- `PLUR_RAW` — `singular|plural|rule|other accepted plural`

`cd tests && npm install && ./run.sh` fails on a missing or unused part, a duplicate term, or a pronunciation without
exactly one stressed syllable.

Sources: definitions checked against the Merriam-Webster Medical Dictionary; word-part conventions as in standard
terminology texts (e.g. Chabner, *The Language of Medicine*); The Joint Commission official "Do Not Use" list; ISMP
list of error-prone abbreviations.
