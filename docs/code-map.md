# Code map

Which file does what, so that you open one file and not forty. The first lines of every file say the same in more words.

No build step and no framework: the server is plain Node.js, the pages are plain HTML, CSS and JavaScript. Many lines are long. Search by name.

## The way of the data

```
consoles, macOS, SuperRack, Studio One
        → collectors (ucnet, mac, superrack, studio, daw)      read, never write
        → models (state, wiring, patch, levels)                a small picture of now
        → sound.mjs: assess()                                  warnings, the path, what to do
        → server.mjs: /api/state, /api/events                  one answer for all screens
        → app/                                                 draws it
```

`lib/demo.mjs` and `lib/pretend.mjs` stand in the place of the collectors, so everything after them is the same with and without devices.

## `monitor/`

| File | What it does |
|---|---|
| `server.mjs` | starts everything, holds the present state, answers the addresses, says who may open what |
| `guide.md` | the starter rules for *Help* |
| `test.mjs`, `test-new.mjs` | all the tests |
| `lang/bg.json` | the Bulgarian text of everything the program says |
| `golden/` | what the look before December 2026 could do; a test fails if something of it is lost |
| `replay/` | an incident and two consoles with invented names, for the tests and for `--demo` |
| `topology.example.json` | the description of our arrangement; the own one is `../topology.json` |
| `devices/` | one card for each kind of device, and `links.json` for the kinds of connections; its `README.md` explains the fields |
| `readers/` | one file for each kind of device that the program itself does not know; its `README.md` is the contract |
| `ui/` | the icons and the description of the web app |

### `lib/`: reading

| File | What it does |
|---|---|
| `ucnet.mjs` | the read-only connection to a StudioLive console. **`allowed()` is the guard** |
| `state.mjs` | the raw parameters of a console → a small readable model |
| `levels.mjs`, `tempo.mjs` | the levels from the meters; the tempo of the click and the tapped delay |
| `mac.mjs` | what macOS says about AVB, devices, programs and the disk |
| `superrack.mjs` | the session of SuperRack Performer, from a copy |
| `studio.mjs`, `daw.mjs` | the saved song of Studio One; what Studio One says it is doing now (with a guard of its own) |
| `roads.mjs` | the road of every sound in any building, from the description and from what the readers tell; the draft over it; what both sides use but the file does not mention |
| `tells.mjs` | says what the program knows about its own five devices in the words of a reader, so that they stand on the same roads |
| `osc.mjs` | questions over OSC, with the guard: a value never leaves, except the few allowed words |
| `readers.mjs` | runs the readers from `readers/`, cleans what they say, and survives one that breaks |
| `site.mjs` | `site.json`, and where the two outside libraries are |

### `lib/`: understanding

| File | What it does |
|---|---|
| `topology.mjs` | the description of the building: what is wrong in it, the roads, what stops with what, what can be read. **Which of our five devices are present is decided here** |
| `sound.mjs` | what works, what does not, where, why, what to try |
| `wiring.mjs`, `patch.mjs`, `plan.mjs`, `loops.mjs` | the connections: as a flat list, as a patch bay, as a diagram, and whether a sound comes back to itself |
| `card.mjs` | everything about one channel, and where its sound stops |
| `whatif.mjs` | the draft: the same count over a changed copy |
| `preflight.mjs` | the check before a service |
| `record.mjs`, `remind.mjs` | what each track records; the band plays, but nobody records |
| `ears.mjs` | the in-ear mixes |
| `guide.mjs`, `search.mjs` | the rules, the manuals and the notes |

### `lib/`: remembering

| File | What it does |
|---|---|
| `memory.mjs`, `diary.mjs`, `day.mjs` | the diary, the questions, what is usual; finished moves in a few lines; one day on one line |
| `baseline.mjs`, `known.mjs` | *Now everything works*; how each device looked when it was last seen |
| `blackbox.mjs` | the levels, one line of numbers a second |
| `rest.mjs`, `disk.mjs` | the watching can be stopped; a full disk must not stop the program |
| `access.mjs` | codes and devices |
| `version.mjs` | the button *New version* |

### `app/`: the screens

| File | What it does |
|---|---|
| `index.html`, `app.js`, `app.css` | the frame, the four places, search, settings |
| `before.js`, `onair.js`, `after.js`, `system.js` | one for each place |
| `map.js` | *Topology*: drawn only from the description, so it is the same for any system |
| `patch.js`, `plan.js`, `cables.css`, `draft.js` | the connections and the draft of our five devices |
| `roads.js`, `roads.css` | *Connections*, *Levels* and *Draft* of a building with other devices |
| `card.js`, `graph.js`, `manual.js`, `note.js` | the sheets: a channel, its levels back in time, a manual, a note |
| `phone.html`, `ears.html`, `screen.html`, `pair.html` | the pages for a volunteer, a musician, a screen on the wall, and the code |
| `live.js`, `base.css`, `qr.js`, `hold.js` | used by several pages |

### `tools/`

| File | What it does |
|---|---|
| `topology.mjs` | reads a description and says what follows from it, in words, as a drawing or for a program; prints the table of the cards |
| `demo-other.mjs` | the program in an invented hall with other devices (`npm run demo:other`) |
| `stand-in-x32.mjs` | answers like an X32, as its description says, and counts whether somebody tried to change it |
| `lang.mjs` | makes a copy in another language, and checks the dictionary |
| `release.mjs` | tests the folder and offers it as a new version |
| `build-app.sh`, `app.m`, `latency.c` | the window for the Mac, and the small program that asks macOS for the delay |
| `api-shape.mjs`, `ui-inventory.mjs` | make the lists in `golden/` |
| `unread.mjs` | only what is new in the diary, short, for an AI assistant |

## Starting the server

```
node server.mjs --demo | --live | --replay
```

| Option | |
|---|---|
| `--port 8787` | the port |
| `--minutes 10` | stops by itself |
| `--meters` | reads the levels too |
| `--lan` | answers devices on the local network, each let in with a code |
| `--data <folder>` | its own folder for everything it writes. **Always give it when you try something** |
| `--pretend` | with `--live`: two consoles from the saved picture instead of the real ones |
| `--access <file>` | another list of the devices that were let in |
| `--venu <address>` | asks once a minute with a ping whether the crossover is on |

| Variable | |
|---|---|
| `AUDIOSYSTEM_SITE` | another `site.json` |
| `AUDIOSYSTEM_TOPOLOGY` | another `topology.json` |
| `AUDIOSYSTEM_VENDOR` | another folder with the two libraries |
| `AUDIOSYSTEM_S1HELP` | another folder with the help of Studio One |

## The main addresses

| | |
|---|---|
| `/`, `/phone`, `/ears`, `/screen`, `/pair` | the pages |
| `/api/state`, `/api/events` | everything about now; the same as a stream |
| `/api/patch`, `/api/was`, `/api/whatif` | the connections now, before, and in the draft |
| `/api/wires`, `/api/try` | the roads in a building with other devices, and the draft over them |
| `/api/topology` | the description, with what is seen of each device now |
| `/api/card`, `/api/history`, `/api/day`, `/api/days` | a channel, its levels, a day |
| `/api/preflight`, `/api/good`, `/api/since` | the check, *Now everything works*, what changed |
| `/api/judge`, `/api/ack`, `/api/comment`, `/api/answer`, `/api/ask` | what a person tells the program |
| `/api/access/code`, `/api/access/revoke`, `/api/pair` | the devices |

`/api/state` is also the simplest way for another program on the same Mac to ask how the sound is.
