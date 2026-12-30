# Light Audio

**It watches a church sound system and says in plain words what works, what does not, where, and what to try.** It only reads. It cannot move a fader, press a mute or load a scene.

It was written in December 2026 for one church, whose sound goes through two PreSonus consoles, a network, a Mac with plugins and back. When something in such a chain is silent, there are thirty places to look. This program looks at them all the time.

![Live: what is wrong now, what to do, and the levels](docs/pictures/live.png)

*(Български: [docs/bg](docs/bg/README.md). The program is in English, and a complete Bulgarian copy of it is made with one command.)*

## What it is used for

- **By the person at the console**, to find quickly where a sound stops: at the socket, in a muted group, in the network, in the computer.
- **By volunteers**, who get one answer on a phone: *it is fine*, or *this is wrong, do this*.
- **Before a service**, to check the whole path with one button, and to be told what is left for human eyes.
- **After it**, to see what happened and when, without anybody having taken notes.
- **When something is about to be changed**, to see on a drawing what would stop, before a cable is touched.

It does not mix, and it does not replace the person who listens.

## Is it for you?

Two halves, and it is good to know which one you are looking at.

**The general half** works from a description of *your* system: which devices there are, how many layers are inside each, what connects them, by which road each sound goes. You write it in one file, and the program draws it: *Topology* says what stops with what, *Connections* follows every sound from the socket to the people, and *Draft* shows what would be lost if you change something. [Your sound system, not ours](docs/your-system.md).

**The detailed half** (the levels at three points and over time, the IEM page, the tempo, the check of the recording) was drawn for our five devices:

```
microphones → StudioLive 24R (stage) → AVB → Mac: SuperRack Performer
            → USB → StudioLive 32 (hall) → AVB → 24R → crossover → speakers
and on the Mac also Studio One, which records
```

- **You have something close to this:** most of it will work for you.
- **You have other consoles, Dante, SoundGrid, another recording program:** you begin with the map; `npm run demo:other` shows how it looks in a hall with an X32. For each device somebody has to write a small *reader*. We have collected [what is known about the usual ones](docs/your-system.md#which-devices-we-know-something-about), but **we have tried only our own**. Everything else has to be tested on a real device, by somebody who has one.
- **You do not know where to begin:** [an AI assistant can lead you](docs/adapt-with-ai.md) through the inputs, the outputs, the layers and the connections, one question at a time.

If you make it work with your devices, please send it back as a pull request, so that the next church does not begin from nothing.

The connection to our consoles and to Studio One uses their own network language, which PreSonus has not published. It is known only from people who listened to it. **It works with the versions we have (console firmware 2.8.2, Studio One 5.5.2, SuperRack Performer 14.30) and may stop after any update.** PreSonus, Waves and dbx have nothing to do with this program.

## Look at it without any device

You need a Mac and [Node.js](https://nodejs.org) 26.

```bash
git clone https://github.com/Light-of-the-World-Church/light-audio.git
cd light-audio/monitor
node server.mjs --demo
```

Open <http://localhost:8787>. This is an invented church: the band plays, the levels move, one thing is wrong. Nothing on your computer or your network is read, and everything it writes goes to a temporary folder.

## What it does

- **Before the service: are we ready?** One button checks the whole path and what is left for human eyes: batteries, amplifiers, the ears of each musician.
- **Live: is the sound right?** What is wrong, what the hall hears because of it, and what to do, in order. The levels of every channel at three points, the tempo of the click, and whether it is being recorded.
- **After the service: what happened?** The day on one line, a diary of every change, what was recorded.
- **The system: how is it connected?** Every channel from its socket to the speakers, as cables, as a diagram or as a list. **Before** shows how it was, **Draft** shows what would become of the sound if you moved a cable.
- **Topology: which devices, which layers, which roads?** The whole system on one page, drawn from your own description.
- **It remembers.** Press *Now everything works*, and next time it says exactly what is different.
- **It helps.** Rules in plain words next to the warning they answer, with the page of the manual, if you have put the manual in its folder.
- **On a phone.** A volunteer sees one answer and what to do. A musician sees the own in-ear mix. Only on your own network, with a one-time code.
- **"I do not know" is an answer.** What the program cannot read, it never shows as fine.

![Connections: one channel from the microphone to the speakers](docs/pictures/connections.png)

| ![Before the service](docs/pictures/before.png) | ![A volunteer's phone](docs/pictures/phone.png) |
|---|---|

## Use it with real consoles

```bash
cd light-audio/monitor
npm install --omit=optional --ignore-scripts
node server.mjs --live --meters
```

It finds the consoles by what they announce on the network. If it does not, or if you want it to know your folders and your AVB devices, copy `site.example.json` to `site.json` and fill in what you know. That file stays on your computer.

For other devices, describe your system first: `cp monitor/topology.example.json topology.json` in the folder `light-audio`, and [go on from here](docs/your-system.md).

Then read [How it works](docs/how-it-works.md): how to open it on phones, how to make it a program with its own window that watches by itself, and where your own rules and manuals go.

## Is it safe during a service?

- Only a short list of packets may leave towards the consoles: *subscribe*, *I am still here*, *send me the lists*. Everything else is stopped before the network, also if somebody adds it by mistake. A test tries to mute, to move a fader and to load a scene, and must fail.
- Towards Studio One the list is even shorter: two packets, compared byte by byte.
- The SuperRack session is read from a copy. Songs are opened only for reading.
- It is still one more program and one more listener on your network. Try it first at a rehearsal.

There are about 140 automatic tests. They have not seen your building.

## Documents

| | |
|---|---|
| [How it works](docs/how-it-works.md) | what it reads, what each screen says, phones, the window, updates, your own rules |
| [Your sound system, not ours](docs/your-system.md) | describe your devices and connections; which consoles and networks are known; how to add one |
| [Let an AI assistant lead you](docs/adapt-with-ai.md) | the questions, in order, and the rules for the assistant |
| [Code map](docs/code-map.md) | which file does what, the addresses of the server, the options |
| [Contributing](CONTRIBUTING.md) | how a change gets in, the tests, the languages, the rules for words and colours |
| [docs/bg](docs/bg/README.md) | the Bulgarian description, in more detail |

## Who makes it, and what you may do with it

Developed by **Light of the World Church, Plovdiv, Bulgaria**, together with Claude, Anthropic's AI model. In Bulgarian it is called *Светлина - Аудио*: *svetlina* means *light*.

It is free, under the [MIT licence](LICENSE): use it, change it, build on it, pass it on, in a church or anywhere else. The one condition is that the copyright line stays in the copies. There is no guarantee.

It stands on two libraries: [presonus-studiolive-api](https://github.com/featherbear/presonus-studiolive-api) (MIT), without which it would not understand a word the consoles say, and [PDF.js](https://github.com/mozilla/pdf.js) (Apache 2.0) for the manuals.

**Would you like to take part?** Tell us about a problem or an idea in [Issues](https://github.com/Light-of-the-World-Church/light-audio/issues), or send a change as a pull request: [how that works](CONTRIBUTING.md#how-a-change-gets-in).

Our other programs: [Light Stage Play Console](https://github.com/Light-of-the-World-Church/light-stage-play-console), one button for music, voices and pictures in a play.
