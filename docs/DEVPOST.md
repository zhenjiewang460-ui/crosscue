# Devpost submission text

Copy each part into the matching field. Headings inside "Project story" can be pasted as they are.

## Project name

CrossCue

## Elevator pitch (200 characters at most)

Barriers close trips in sets, so fixes have to come in sets. CrossCue checks whether a walk works for a particular person, and shows a city which fixes open it.

## Built with

javascript, html5, css3, svg, web-workers, node.js, openstreetmap, playwright, ffmpeg, claude

## Project story

### The problem

A blind person walks from a ferry pier to a rail station. At one crossing the signal makes no sound, and the kerb has no tactile paving. Add the sound, and they still cannot find the kerb. Lay the paving, and they still cannot tell when it is green. The trip opens only when both are done.

Cities often fix access one item at a time: the busiest spot, the cheapest job, the latest complaint. That can spend money and open nothing. Step-free route planners miss the problem too, because this route has no steps.

### What CrossCue does

**For a traveller,** it checks a walk against what that person needs:

- Is there enough green time to cross at their speed?
- Is there a place to rest before they need one?
- Is there a cue they can use at the turns?
- Can they manage the steps, kerbs, slopes and widths?

The answer is one of three: this trip works, this trip is blocked, or nobody has checked. If data is missing, CrossCue says so and lists what to check on site. Directions can be read as a list, shown one large step at a time, spoken or printed.

**For a city,** it finds the cheapest complete set of fixes for every blocked trip. Then it buys the sets that open the most trips for the effort. The result is a work list in order, with the trips each set opens. A switch helps the worst-served group first.

### Technical explanation

One search engine does both jobs. It builds routes step by step and tracks effort, time, metres since the last rest and turns since the last usable cue. A partial route is dropped only when another is at least as good on all of them. That matters: a slower way past a bench can beat a quicker way that runs out of rest later.

The search first looks for a route with no barriers and no blanks. If there is none, it looks for the route with the fewest things to check. If that fails too, it finds the cheapest complete set of fixes.

The planner asks every blocked trip for its set, counts how many trips each set would open, and buys the best value. Fixes already bought are free for the next set.

Crossing times use the UK Traffic Signs Manual. Rest distances and slopes use the UK guide Inclusive Mobility. The app is one HTML file that works offline. It uses no libraries and no AI model, so every answer can be traced.

### What we found

These results come from 40 simulated districts. They test the method. No people took part.

| With 30 points of work | All trips that work | Trips the planner never saw |
|---|---|---|
| Nothing fixed | 57% | 58% |
| Busiest spots first | 61% | 63% |
| Best single fix each time | 78% | 69% |
| **CrossCue sets** | **85%** | **79%** |

At very small budgets, single fixes are slightly better. After that they run out of fixes that open anything alone.

We also ran CrossCue on King's Cross in London, using OpenStreetMap. Only 2 of 21 wheelchair trips could be confirmed. None of the 42 mapped signal crossings records how long the green lasts. That describes the map, not the street, and it shows what a survey should collect first.

### How it was built

The project was made from nothing during the hackathon, on 26 December 2026.

1. Read the UK guidance and turned it into checks.
2. Wrote the search engine, and a separate brute-force solver to test it against.
3. Built a generator for simulated districts, and a converter for OpenStreetMap.
4. Added the city planner and four simpler methods to compare it with.
5. Built the interface, checked it in a real browser, and revised it several times.

**Use of AI.** AI use was significant. Claude Opus 5.6, through Claude Code, did most of the research, design, code, tests, studies, writing and video script, working from the entrant's brief. The entrant chose the challenge, the field and the rules for honest evidence, and is responsible for the submission. The voice in the video is synthetic.

### Challenges

- **The search called a bad trip open.** It offered a 1,395 m walk for a 215 m trip, because no barrier was in the way. We added a detour limit.
- **Our comparison was unfair at one point.** On the London map, a site check cost the other methods twice what it cost CrossCue. We found it in review, fixed it, and added a test that every method pays the same price.
- **The strongest rival was missing from one study.** We first left the best single fix out of the test on unseen trips. We added it. The gap became smaller, and we report the smaller one.
- **Tests that pass can still be weak.** We broke the engine on purpose in 13 ways. The tests missed two of them, so we wrote a test for each.

### Accomplishments

- On 1,494 tiny networks, the engine gives the same answer as a brute-force solver every time.
- With blank map values, CrossCue never called a blocked trip clear in our studies.
- Every trip and every plan can be used without the map, by keyboard, and on a phone screen.

### What we learned

- Step-free is not the same as usable. In our simulated districts, 97% of step-free routes for blind cane users had a barrier, or no route was found.
- "No data" and "no problem" must never look the same.
- Speed matters more than expected. If a wheelchair user crosses 20% slower than stated, 37% of their "clear" routes stop working. So the app has a margin for a tired day.

### Limits

CrossCue has not been tested with disabled people. The main demo district is invented. Effort points are our assumption, not prices. CrossCue can spot blank data but not wrong data. It is not a safety certificate for any crossing.

### What's next

1. Test the needs, words and directions with disabled travellers, and pay them for it.
2. Work with one highway authority to add real costs and signal timings.
3. Weight trips by how many people make them.
4. Add works, broken lifts and other changes through the day.

### Credits

Map data © OpenStreetMap contributors, under the Open Database Licence. UK Department for Transport: Traffic Signs Manual, chapter 6, and Inclusive Mobility. Walking speeds: Asher and others, Age and Ageing, 2012. Related work: AccessMap and OpenSidewalks (University of Washington), and REST (Fulman and Mazumdar).

## Images, in order

1. `media/cover.png` (thumbnail, 3:2)
2. `media/screenshots/1-trip-blocked.png`: A blocked trip and the two fixes it needs
3. `media/screenshots/2-trip-opened.png`: With both fixes, the trip opens
4. `media/screenshots/4-city.png`: The city's work list, in sets
5. `media/screenshots/3-one-step.png`: Directions, one step at a time
6. `media/screenshots/5-kings-cross-trip.png`: On the real map, a blank is something to check
7. `media/screenshots/7-evidence.png`: The studies and their limits
8. `media/screenshots/8-phone.png`: On a phone

## Video

`media/crosscue-demo.mp4`, with `media/crosscue-demo.srt` as the caption file. Captions are also drawn into the picture.
