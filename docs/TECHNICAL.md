# How CrossCue works

One search engine (`src/engine.js`) answers two questions. Can this person make this trip? What is the least work that would open it? The app, the city planner, the studies and the tests all use the same code.

## 1. Needs, not diagnoses

A profile is a set of numbers and switches. It says how fast someone crosses, how far they go without a rest, how many turns they hold in mind, which cues they can perceive, and which steps, kerbs, slopes and widths they manage. The app lets the user change the main ones.

| Profile | Speed | Rest within | Turns without a cue | Cues they can use |
|---|---|---|---|---|
| Walks slowly with a stick | 0.8 m/s | 50 m | no limit | text, picture, landmark |
| Uses a wheelchair | 1.0 m/s | 150 m | no limit | text, picture, landmark |
| Blind, uses a long cane | 1.0 m/s | 150 m | 2 | sound, tactile strip |
| Follows one step at a time | 1.0 m/s | no limit | 1 | picture, landmark |
| Cannot read the local signs | 1.2 m/s | no limit | 2 | picture, landmark |

The rest limits and the slope limit come from *Inclusive Mobility*. The turn limits are our assumption, because we found no standard that gives them.

## 2. Pass, fail or unknown

Each check on a crossing, kerb, step, slope, width or lift gives one of three results. A blank in the data gives *unknown*. Unknown never counts as a pass.

**Crossing time.** A person needs `2 s + width / speed`. They get `green + clearance`. If the map has no timing, CrossCue assumes the shortest standard green (6 s) and clearance at 1.2 m/s. If that is not enough, the answer is "check", not "blocked".

Example from the demo district: a road 18.4 m wide, crossed at 0.8 m/s, needs 25 s. The signal gives 23 s.

**A kerb can be good for one person and bad for another.** A raised kerb blocks a wheelchair user. A blind cane user can find it. A flush kerb needs tactile paving to be found.

## 3. The route search

The search builds routes from partial trips. Each partial trip records:

- effort of the fixes used so far
- time so far
- metres since the last rest
- turns since the last usable cue
- which barriers it used

A partial trip is dropped only if another one, arriving along the same street in the same direction, is at least as good on effort, time, rest and turns. This matters. A slower way past a bench can beat a quicker one that runs out of rest later.

The search runs in up to three modes, in this order:

1. **Clear:** no barrier and no unknown allowed. If it finds a route, the trip works.
2. **Check:** unknowns allowed. It finds the route with the fewest things to check.
3. **Fix:** barriers allowed at a cost. It finds the cheapest complete set of fixes, then the quickest route among equals.

A route counts only if it takes no more than twice the quickest time, or three minutes over it. Without this limit, the search called a 215 m trip open by way of a 1,395 m walk.

**Fast mode and exact mode.** To be certain that the set is the cheapest, the search must also compare *which* barriers two partial trips used. That is the exact mode. The app uses the fast mode, which compares only their total effort. On 364 tiny blocked networks both modes gave the brute-force answer every time. Fast mode is not proven to be optimal in general. The fixes it returns always open the trip.

## 4. Choosing fixes for a city

1. Ask every blocked trip for its cheapest complete set.
2. For each set, count the blocked trips whose own set lies inside it.
3. Buy the set with the most trips per point of new effort that still fits the budget.
4. Repeat. Items already bought are free, so later sets get cheaper.

With **Help the worst-served group first**, each round looks first for a set that helps the group with the smallest share of open trips.

This is a greedy method. It does not promise the best possible plan. On 60 small networks, where every combination could be tried, it reached 100% of the best possible gain. Buying single fixes reached 94%.

**What we compare it with**

| Method | How it spends |
|---|---|
| Best single fix | Buys the one fix that opens the most trips per point right now. Stops when no single fix opens any |
| Busiest first | Fixes the barriers that lie on the most shortest routes |
| Cheapest first | Fixes the lowest-cost barriers first |
| Random | Any barrier, in random order |

Every method pays the same price for the same item.

## 5. Data

**Simulated districts.** `src/city.js` builds a street grid from a seed: blocks, crossings, signal times, kerbs, seats, cues, slopes, a railway with steps, and sometimes a lift. The app's district, Tern Quay, is seed 29. We chose it from the first 80 seeds because it shows every kind of outcome. The studies use seeds from 1001, which we did not choose from.

**King's Cross.** `tools/build-osm.mjs` turns an OpenStreetMap extract into the same format. The network has 21.7 km of walkable links, 111 crossings and 164 kerb points. OpenStreetMap has no signal timings here, and almost no slopes or direction cues. CrossCue therefore skips slopes and cues on this map and says so. A place to rest is unknown unless a bench is mapped.

## 6. Results

Seeds and code are fixed, so the studies can be repeated. Ranges are 95% bootstrap intervals over districts. Full numbers are in `results/summary.json`.

- **Sets against other methods** (40 districts, 30 points): 85% of trips work with sets, against 78% for the best single fix, 63% cheapest first and 61% busiest first. Sets won in 39 of 40 districts. In the other district they were 2 trips behind.
- **Trips the planner never saw:** 79% [76 to 82] with sets, against 69% [67 to 72] for the best single fix.
- **Small budgets:** at 5 points the best single fix gives 64% and sets give 63%. At 10 points it is 69% and 68%.
- **Fairness:** putting the worst-served group first moves the total from 86% to 85%, and that group from 55% to 66%.
- **Walking speed:** if people walk 20% slower than they said, 37% of the "clear" wheelchair routes and 50% of the "clear" stick routes no longer give enough time at some crossing. The app has a switch that plans with this margin.
- **Wrong data:** CrossCue catches blanks, not errors. With 5% of values wrong, 9% of its clear trips have a barrier. With 20% wrong, it is 30%.

The simulated districts come from our own generator. The results show that the method works when barriers combine in this way. They do not show how often that happens in a real city.

## 7. The app

- One HTML file with no libraries. A content security policy blocks all network requests.
- The city planner runs in a background worker, so the page stays usable.
- Results are never shown by colour alone. Status always has an icon and words.
- The browser checks cover keyboard use, contrast, target size, names for controls, and a 390-pixel screen. They are automatic checks. They do not replace testing with people who use assistive technology.
- The map is not the only way in. Every route is also a list, and every plan is also a table.

## 8. What comes next

1. Test the needs, words and directions with disabled travellers, and pay them for it.
2. Replace effort points with real costs from a highway authority.
3. Collect signal timings on site. The app already makes the survey sheet.
4. Weight trips by how many people make them.
5. Add conditions that change, such as works, broken lifts and crowds.
