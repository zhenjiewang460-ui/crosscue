# Sources, licences and AI use

## Standards and research

| What we use | Source |
|---|---|
| Crossings conventionally timed for 1.2 m/s, with 1.0 m/s allowed. Green for 6 to 12 s with far-side signals. Clearance is road width divided by speed | Department for Transport, *Traffic Signs Manual*, chapter 6, sections 11.6 to 11.8 |
| Distance people can go without a rest: 50 m with a stick, 150 m for wheelchair users and people with impaired vision | Department for Transport, *Inclusive Mobility*, section 3.4 |
| Slopes up to 1 in 20 | *Inclusive Mobility*, section 4.3 |
| Mean walking speed over 65: 0.9 m/s for men and 0.8 m/s for women | Asher and others, *Age and Ageing*, 2012. We read the abstract as shown in search results, not the full paper |

These documents are cited, not copied. They are UK sources. Other countries have other rules.

## Related work

- **AccessMap** and **OpenSidewalks**, Taskar Center, University of Washington: routing by a person's own limits for slope and kerbs.
- **REST** (Fulman and Mazumdar, arXiv 2611.07095): walking routes that pass seating often enough.

CrossCue adds two things. It treats signal time, rest and turns without a cue as limits in one search. It also turns the same search into complete sets of fixes for a city.

We found no tool that does both, but we did not carry out a full literature review.

## Data

- **King's Cross:** © OpenStreetMap contributors, [Open Database Licence 1.0](https://opendatacommons.org/licenses/odbl/1-0/). Extract of 26 December 2026 from the Overpass API. The query is `data/overpass-query.txt`. We removed phone numbers, email addresses and other contact tags, because CrossCue does not need them. `data/kings-cross.json` is a database made from that extract, offered under the same licence.
- **Tern Quay** and every district in the studies: made by `src/city.js`. All simulated.

## Software

The app and the engine use no third-party code, fonts or images. Development used Node.js, Playwright with Google Chrome (browser checks, screenshots and video frames) and ffmpeg (video). None of them is included. The fonts are those already on the reader's computer.

## Use of AI

AI use was significant.

- **Claude Opus 5.6**, through Claude Code, did most of the work from the entrant's brief: research, choice of method, code, tests, simulated studies, interface, documents and video script.
- The entrant chose the challenge, the field (human factors, accessibility and transport) and the rules for honest evidence. The entrant is responsible for the submission.
- The voice in the video is synthetic: "Microsoft Mark", built into Windows.
- The app itself contains no AI model. Every answer comes from rules and search, so it can be traced and repeated.
