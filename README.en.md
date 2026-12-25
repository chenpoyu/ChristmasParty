# Joyful Christmas 2026

[繁體中文](README.md) | **English**

An interactive show system for a Christmas lunch party of up to 15 people. The host runs the event from a control console while the projector shows an animated opening, a bingo draw, word and quiz games, and a gift reveal. Everything runs on one computer, with no internet connection, backend or accounts.

![Standby screen](docs/screenshots/main/P-S01-standby.png)

| Bingo draw (projector) | Host console |
|---|---|
| ![Bingo draw](docs/screenshots/main/P-S04-bingo-drawn.png) | ![Host console](docs/screenshots/main/H-S04-1920.png) |
| **Quiz (projector)** | **Gift reveal (projector)** |
| ![Quiz](docs/screenshots/main/P-S06-quiz-revealed.png) | ![Gift reveal](docs/screenshots/main/P-S08-1-intro.png) |

> Screenshots were taken in rehearsal mode, and all names shown are test data. The interface is in Traditional Chinese only.

## Features

- **Two synchronized windows**: the host console controls the show and the projector view only displays it. If the projector view is opened late, refreshed or reopened, it returns to the current state.
- **Nine scenes**: standby, 20-second animated opening, lunch, bingo, Zhuyin word puzzle, quiz, hidden Santa mission, gift reveal, and closing group photo.
- **Bingo**: draws 1–50 without replacement and checks 15 fixed cards automatically. If more people win at once than there are prizes left, the system runs a fair draw.
- **Scored games**: 36 scored questions plus one warm-up, with timers, leaderboards, score corrections and tie-breaks.
- **Prize ledger**: prevents duplicate awards, supports renaming and revoking, and exports to CSV.
- **Live-event safeguards**: emergency stop, single-screen mode, automatic backup and recovery, and separate rehearsal and live data.

The word puzzle shows the first [Zhuyin (Bopomofo)](https://en.wikipedia.org/wiki/Bopomofo) symbol of each character, and players guess the full phrase.

## Quick start

You need Node.js (tested with v24) and Chrome or Edge.

```bash
npm ci
npm run dev
```

1. Open <http://127.0.0.1:5180/> in the browser.
2. In the rehearsal section (彩排), open the host console (主持人控制台) and the projector view (投影畫面). Both windows must use the same browser.
3. Move the projector view to the projector screen, press `F11` for full screen, and click once to enable sound.

### Host console shortcuts

| Key | Action |
|---|---|
| `Space` | Main action for the current scene |
| `←` `→` | Change scene |
| `P` | Pause or resume |
| `M` | Mute |
| `F` | Full screen |
| `H` | Single-screen mode |
| `Esc` | Emergency stop |

## Build the offline Windows package

```powershell
npm run build
powershell -ExecutionPolicy Bypass -File tools/release/package.ps1
```

The package is created in `release-out/Xmas2026/`; packaging again clears that folder first. Copy the whole folder to the event computer, double-click `Start-Event.cmd` to start, and `Stop-Event.cmd` to finish. The event computer does not need Node.js, and the server listens only on `127.0.0.1`.

## Online demo (GitHub Pages)

This is a front-end-only site, so it can be deployed directly to GitHub Pages. Under **Settings → Pages**, set **Source** to **GitHub Actions**. Every push to `main` then tests, builds and deploys the site.

- Use a desktop browser, and open the host console and projector view from the rehearsal section (彩排).
- Data stays in each visitor's own browser. It is not uploaded or shared between visitors.
- The quiz answers are included in the site code, so do not use the online version for a contest that needs secret questions.

## Adapt it to your event

| File | Contents |
|---|---|
| `config/event.config.json` | Event name, date, scene schedule, prize counts |
| `config/QUESTION-BANK.json` | Word puzzle and quiz questions |
| `config/bingo-cards.json` | The 15 bingo cards, which must match the printed PDFs in `assets-source/print/` |

Some titles and host lines are written directly in the components under `src/`, so search there too when renaming the event.

## How it works

```mermaid
flowchart LR
  H[Host console] -->|commands| R[Reducer validates and computes]
  R -->|full state and backups| S[(localStorage)]
  R -->|public state without secrets| B[BroadcastChannel]
  B --> P[Projector view]
  S -->|restored on reopen| H
```

- Only one console can write at a time, enforced with Web Locks and a writer epoch. A second console becomes read-only.
- Every action is saved before it is broadcast. If saving fails, the state rolls back.
- The projector view receives only public data and never gets unrevealed answers.

**Built with**: Vue 3, TypeScript, Vite, Pinia, GSAP, Canvas, Web Audio API, Vitest, Playwright

```text
config/         event settings, questions, bingo cards
src/core/       game rules and state
src/sync/       window synchronization and storage
src/host/       host console
src/presenter/  projector scenes
src/audio/      synthesized sound effects and background audio
src/fx/         particle effects
tests/          unit and end-to-end tests
docs/           specs, game rules, host script, long-run record (in Chinese)
```

## Testing

```bash
npm run typecheck
npm test
npm run build
npm run test:e2e
```

End-to-end tests use the locally installed Google Chrome and need a build first. There are currently 75 unit tests and 23 end-to-end tests.

On 2026-12-22 the offline package ran continuously for about 90 minutes: 42 full run-throughs, 0 JavaScript errors and 0 external network requests. That was the version before it was renamed for public release. See the [long-run record](docs/gate3/LONGRUN-RECORD.md) (in Chinese).

## Limitations

- Designed for one host using two screens on the same computer. It does not connect across devices.
- Data is kept in the browser's localStorage, so clearing browsing data also deletes the event records.
- The question bank includes 2026 current-affairs questions. Update them before reusing it.

## Assets and license

- The seven scene backgrounds were generated with Google Gemini. The bingo machine, Santa, gift boxes and particles are drawn in code, and the audio is synthesized with Web Audio.
- Fonts are Noto Sans TC and Cinzel (SIL Open Font License). Other packages are covered by their own licenses.
- Developed with the help of Claude Code.
- All rights reserved. The source is public for viewing only; please do not reproduce, modify or redistribute it without permission. Third-party packages and fonts remain under their own licenses.
