# How it works

What the program promises. If it does something else, that is a mistake: please [tell us](https://github.com/Light-of-the-World-Church/light-audio/issues).

## Four places

| Place | The question it answers | What is there |
|---|---|---|
| **Before the service** | Are we ready? | the check, what is left for human eyes, what will be recorded, what is different since everything worked |
| **Live** | Is the sound right? | the answer, what to do, the levels, the tempo of the click, the recording |
| **After the service** | What happened? | the day on one line, the problems, the recordings, the diary, the questions |
| **The system** | How is it connected? | the connections, the topology, rules and manuals, the page for musicians, every parameter, versions, phones |

Keys **1** to **4** change the place, **/** opens the search. The line under the names is the path of the sound, device by device.

## Three ways to look

- **Technician** (`/`): everything.
- **Volunteer** (`/phone`): one answer, a list to tick by eye, and what to do.
- **Musician** (`/ears`): the own in-ear mix, to look at.

These are not accounts. The Mac on which the program runs is always the technician. Every other device gets its way of looking from the code with which it was let in.
There is also `/screen`, for a screen that hangs somewhere and only shows the state.

## What it reads

| From where | What | How often |
|---|---|---|
| both consoles (UCNet, TCP 53000) | about 20 000 parameters and every change | at once |
| the consoles' meters (`--meters`) | the levels at the input, after the gate, after the fader and in Main | 20 times a second, on the screen twice |
| macOS | AVB streams and errors, audio devices, programs, free space, reported delay | every 5 seconds to 10 minutes |
| SuperRack Performer | racks, inputs, outputs, the snapshot in use | when the session changes, from a copy |
| Studio One | whether it records, armed tracks, loop, time left | at once |
| the `.song` file | the inputs and outputs of the tracks | when it changes, only reading |

**Not read:** the crossover, the amplifiers, the inside of stored scenes, the levels inside SuperRack. They are shown as *I do not know*, never as fine.

## Why it cannot change anything

- `lib/ucnet.mjs` lets out only *subscribe*, *unsubscribe*, *keep alive*, *send the lists* and, with `--meters`, *send the levels*. Every other packet is stopped before the network.
- `lib/daw.mjs` compares every packet to Studio One byte by byte with the only two that are allowed.
- There is no control on any screen. The **Draft** in *Connections* works on a copy in the memory and is sent nowhere.
- It writes only its own files: a diary, the levels as numbers, what a person told it. It never records sound.

## Warnings

A warning says **what** is wrong, **what the hall hears** because of it and **what to do**, in order. Three weights: *urgent*, *attention*, *good to know*.
You can answer it: **I saw it** makes it quiet, **It is normal** teaches the program that in your church this is how it should be.

*Now everything works* writes down all settings of both consoles. From then on *What changed* shows the difference. The button asks for a clean check first, or for a few words about what is not right.

## Connections

Three drawings of the same thing: a **diagram** of the devices, **cables** like a patch bay, and a list **channel by channel**.

- A circle is where a sound comes in, a triangle is where people hear it, an empty square is where it stops.
- Press a channel to see its whole path. Hold Cmd to add another one.
- **Before** shows an earlier day, **Now** is the present, **Draft** shows what would become of the sound if a cable were moved.
- A cable that carries nothing now is a red broken line.

## On a phone

Start the program with `--lan`. Then, on the Mac: *The system* → *Phones and access* → choose the way of looking. The phone scans the square, or opens the address and types the six digits. A code is for one device and for ten minutes. The device stays let in for 180 days after its last visit; it is removed on the same page.

For an icon on an iPhone: Safari → Share → Add to Home Screen, and type the code *inside* the icon, because it does not share its entry with Safari.

The server answers only on the local network and never on the AVB network. The connection is plain `http`. **That is enough for looking and not enough for control**; if you ever add a button that changes something, solve that first. Do not open it to the internet.

We have tried the pages in the size of a phone, not yet on many real phones.

## A window of its own, and watching all the time

```bash
zsh monitor/tools/build-app.sh
```

makes *Light Audio.app* in your *Applications* folder (Xcode's command line tools are needed). The window only shows. The watching runs apart from it, held by macOS, so closing the window does not stop the diary. To stop the watching: *Settings* → *Stop watching*. The last picture then stays on the screen, pale.

It does not start by itself when the Mac is switched on.

## Your own building

`topology.json`, in the same folder as `site.example.json`, says which devices you have, what connects them and by which road each sound goes: [Your sound system, not ours](your-system.md). Without it the program takes our arrangement.

`site.json`, beside the folder `monitor`, holds what belongs to one building: the addresses of the consoles, the AVB numbers of the devices, the folder of the recordings. The form is in `site.example.json`. Without it the consoles are found by what they announce.

`services` in the same file says when the services are: a day of the week or a date, from and to. Only in these hours the program warns that the talkback of the console reaches the hall, because at a rehearsal that is right. An end before the beginning is on the next day.

The same hours tell the program when to expect that the system is switched on (`lib/startup.mjs`). While it is being switched on, what is not on yet is a step that is awaited and not a trouble: the page “Live” shows what has come and at what time, and what comes by itself. Ten minutes before the service everything must be on, and twenty minutes before it at least something; otherwise the program warns. Outside the hours, when nobody plays, a device that is off is only mentioned. Each switching on is kept in `monitor-data/startups.json`, so that the program learns how long the steps usually take. Without `services`, or without the levels, the quiet part does not work and everything is said at once, as before. Without the list nothing is said about the talkback.

Beside `monitor` the program also looks for a small knowledge base, all of it optional:

| | |
|---|---|
| `library/guide.md` | your own rules. When this file has rules, it is read instead of `monitor/guide.md`, and that file explains how a rule is written |
| `manuals/` | the manuals as PDF. We may not give them to you: download them from the makers. The names are in `lib/guide.mjs`, `BOOKS` |
| `knowledge/` | your notes, for example what to do when there is no sound |

## A new version

The program updates nothing by itself. Whoever looks after it puts the new files in the folder and runs

```bash
node tools/release.mjs "what is new, in a sentence"
```

This runs the tests and starts the new version apart from the old one. Only then does the button **New version** appear on the Mac's screen. If the new version does not start, the old one goes on.

## Where its files are

- `monitor-data/`, beside `monitor`: the diary, the questions and answers, what is usual, the working states.
- `~/.local/share/audiosystem/`: the levels, the last picture, the list of devices that were let in (only a fingerprint of each key).
- With `--demo`: a temporary folder, removed by macOS.
