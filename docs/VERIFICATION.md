# Verification record

Checked on 26 December 2026, on Windows 11 with Node 24 and an installed copy of Google Chrome.

## What was checked

| Check | Result | Evidence |
|---|---|---|
| Engine tests | 14 of 14 pass | `results/test-log.txt` |
| Planner tests | 7 of 7 pass | `results/test-log.txt` |
| Engine against a separate brute-force solver, 1,500 tiny networks | Same answer on all 1,494 that were small enough to solve by brute force | `results/test-log.txt` |
| Planner against the best possible plan, 60 small networks | Best possible gain in all 60. Buying single fixes reached 94% | `results/test-log.txt` |
| 13 deliberate faults put into the engine | All 13 caught | `results/mutation-log.txt` |
| Browser checks: main tasks, both maps for every profile, downloads, keyboard, accessibility, reduced motion | All pass | `results/ui-test-log.txt` |
| Network requests made by the app | None | `results/ui-test-log.txt` |
| Contrast of at least 4.5, targets of at least 24 px, a name for each control, no sideways scroll | Pass on 8 views, down to 390 px wide | `results/ui-test-log.txt` |
| All simulated studies run a second time | Same numbers | `results/summary.json` |
| Release copy opened in a new folder: file hashes, tests, build and browser checks | Pass | `SHA256SUMS.txt` |

## Faults found in review, and fixed

- The search accepted a 1,395 m walk for a 215 m trip. It now has a detour limit.
- On the King's Cross map, a check for a seat cost the comparison methods twice what it cost CrossCue. All methods now pay the same, and a test checks this.
- The study on unseen trips left out the strongest comparison method. It is now included.
- Two of the 13 deliberate faults were not caught at first. Each now has its own test.
- A failed study once produced a summary full of zeros. The summary step now stops if data is missing.

## What was not checked

- **No people took part.** Nobody with a disability has tested CrossCue.
- No screen reader was used. The accessibility checks are automatic, and they find only some problems.
- Only Chrome was tested. Firefox, Safari and real phones were not.
- Nobody visited King's Cross. Results for that map describe OpenStreetMap on one day.
- The *Age and Ageing* walking speeds were read from the abstract as shown in search results, not the full paper.
- The effort points were not compared with real prices.

CrossCue is a prototype. It is not a safety certificate for any crossing, route or street.
