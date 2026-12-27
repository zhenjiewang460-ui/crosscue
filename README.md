# CrossCue

**CrossCue checks whether a walk works for a particular person, and tells a city which fixes open it.**

A blind person may need two things at one crossing: a signal that makes a sound, and tactile paving that marks the kerb. Add only one and the trip is still closed. Barriers close trips in sets, so fixes have to come in sets. Priority lists that score fixes one at a time cannot see this.

Built for UrbanForge: Engineering Tomorrow's Cities, December 2026.

![A blocked trip on the simulated district, with the two fixes that open it](media/screenshots/1-trip-blocked.png)

## Try it

Open `dist/index.html` in a current browser. It is one file. It needs no install, no account and no network.

1. The app opens on a blocked trip. Tick one fix. The trip stays blocked. Tick both, and it opens.
2. Pick **Walks slowly with a stick**, then **School** to **Market hall**, and press **Play crossing**. The grey dot walks at the usual design speed. The yellow dot is still in the road when traffic starts.
3. Open **Fix the city**. Move the budget and compare CrossCue's sets with the other ways to spend it.
4. Change the map to **King's Cross, London**. Blank map data is shown as something to check, never as a pass.

The original private release bundle includes a captioned demo video. The publicly available interactive demo can be opened from `index.html` or `dist/index.html`.

## What it does

**For a traveller.** CrossCue looks at the things a person can run out of on a walk:

| Resource | What uses it up | What restores it |
|---|---|---|
| Seconds at a signal | Road width, walking speed | Nothing, so the margin must be positive |
| Metres since a rest | Every metre walked | A seat |
| Turns held in mind | Each turn without a cue | A cue this person can perceive |

It also checks steps, kerbs, slopes, widths, tactile paving, signal sound and lifts. The answer is one of three: this trip works, this trip is blocked, or nobody has checked. Directions come as a list, as one large step at a time, spoken by the browser, or printed.

**For a city.** CrossCue asks every blocked trip for its cheapest complete set of fixes, then buys the sets that open the most trips for each point of effort. The result is an ordered work list that can be downloaded. A switch puts the worst-served group first.

## What we found

All figures here come from **simulated districts**. They test the method. **No people took part, and nothing here is a safety certificate.**

| At 30 effort points | All trips that work | Trips the planner never saw |
|---|---|---|
| Nothing fixed | 57% | 58% |
| Busiest spots first | 61% | 63% |
| Cheapest first | 63% | 63% |
| Best single fix each time | 78% | 69% |
| **CrossCue sets** | **85%** | **79%** |

- 40 districts. For the second column we planned with half of the trips and scored the other half.
- With 5 to 10 points, buying the best single fix is slightly better than CrossCue. After that it runs out of fixes that open anything alone.
- When every effort cost is changed at random between half and double, sets do at least as well as every other method in 39 of 40 districts.
- A step-free route still has a barrier, or no route is found, on 55% of 20,430 trips. For wheelchair users it is 26%. For blind cane users it is 97%.
- When map values are blank, CrossCue made no false "clear" calls. When map values are **wrong**, it cannot tell: with 5% wrong, 9% of its clear trips have a barrier.

On the real King's Cross map, only 2 of 21 wheelchair trips can be confirmed from OpenStreetMap. None of the 42 mapped signal crossings records how long green lasts. That describes the map, not the street.

Every number is in `results/summary.json`, with 95% intervals.

## Run the checks

You need Node 22 or later. There are no packages to install for these.

```
node tools/run-all.mjs tests         # engine and planner tests, about 20 s
node tools/mutate.mjs                # breaks the engine on purpose, about 1 min
node tools/run-all.mjs experiments   # all simulated studies, about 3 min on 8 cores
node tools/summarise.mjs             # writes results/summary.json
node tools/single-fix-kx.mjs         # best-single-fix baseline for King's Cross, a few minutes
node tools/build.mjs                 # writes dist/index.html, about 40 s
```

Browser checks, screenshots and the video need Playwright with Chrome. The video also needs ffmpeg, and Windows for the voice. Each script says how to point it at them.

## Files

| Path | Contents |
|---|---|
| `dist/index.html` | The app, ready to open |
| `src/engine.js` | Barrier rules, route search and planner. No dependencies |
| `src/city.js` | Simulated district generator |
| `src/guide.js`, `src/app.*`, `src/worker.js` | Directions, interface, background planning |
| `tests/` | Tests, with a separate brute-force solver in `oracle.js` |
| `tools/` | Build, experiments, mutation check, screenshots, video |
| `data/` | OpenStreetMap extract, the query used, and the network built from it |
| `results/` | Raw results, summary and test logs |
| `docs/TECHNICAL.md` | How the method works, and its limits |
| `docs/SOURCES.md` | Standards, data, licences and AI use |
| `docs/VERIFICATION.md` | What was checked and what was not |

## Limits

- Not tested with disabled people. That comes next, and it could change the needs, the wording and the defaults.
- The six profiles are starting points. Needs vary a lot within every group, so the main ones can be adjusted.
- Effort points are our assumption, not prices.
- Tern Quay, the main demo district, is invented.
- Crowds, works, weather and noise are left out.
- Do not use CrossCue to decide whether a real crossing is safe.

## Credits and licence

Code: MIT, see `LICENSE`. Map data © OpenStreetMap contributors, under the Open Database Licence. Built with AI assistance: see `docs/SOURCES.md`.
