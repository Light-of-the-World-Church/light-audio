# Your sound system, not ours

The program was written for one church. Yours has other consoles, another network, another recording program. This page says how you describe your system, what the program does with the description today, and what still has to be written.

You do not have to do it alone: [an AI assistant can lead you through it](adapt-with-ai.md), question by question.

## The idea: a map with four levels

1. **Roads.** Which sounds are there, and where does each one end? *Voices go to the hall. The mixes go to the ears. Everything goes to the recording.*
2. **Devices.** Through what does the sound pass: consoles, stage boxes, computers, programs, a crossover.
3. **Layers.** What is inside each device: input, channel, group, main, output. A console has five, a plugin program three. A sound that passes four devices passes about twenty places where it can stop.
4. **Connections.** What carries the sound from one device to the next, and on which channels: analogue cable, USB, AVB, Dante, SoundGrid.

You write this map once, in a file called `topology.json`. It stays on your computer: git ignores it.

## Describe it

```bash
cd light-audio
cp monitor/topology.example.json topology.json
```

The example is our own arrangement. Here is a small one:

```json
{
 "name": "Small hall",
 "devices": {
  "desk":   { "card": "behringer-x32-midas-m32", "does": "mixes for the hall and for the ears" },
  "mac":    { "card": "apple-mac", "joined": [ { "by": "usb", "name": "Console USB", "in": 32, "out": 32 } ] },
  "reaper": { "card": "cockos-reaper", "on": "mac" },
  "hall":   { "end": "the people in the hall" }
 },
 "links": [
  { "from": "desk", "out": "15-16", "to": "hall", "by": "analog", "mix": "Main" },
  { "from": "desk", "out": "1-32", "to": "reaper", "in": "1-32", "by": "usb" }
 ],
 "flows": [
  { "what": "voices and instruments", "goes": ["desk", "hall"] },
  { "what": "recording", "goes": ["desk", "reaper"] }
 ],
 "eyes": [ "The batteries of the microphones are new.", "The amplifiers go on last." ]
}
```

| Word | What it means |
|---|---|
| `devices` | everything the sound passes through. You choose the short names. |
| `card` | which kind of device it is: a file name from [`monitor/devices/`](../monitor/devices), without `.json` |
| `end` | in place of a card: here people hear it. The people at home, who hear the stream, are an end too. |
| `does` | what it is for, in your words. The firmware or the version can stand here. |
| `name`, `layers` in a device | if yours is called differently, or has other layers than the card says |
| `on` | a program runs on this computer. If the computer stops, the program stops too. |
| `joined` | the audio devices through which a computer hears and plays, with the number of their channels. One is enough. If an aggregate device joins several, write them **in their real order**: the numbers go on from one part to the next: after 24 AVB channels, USB 1 is number 25. |
| `name` in a part, `device` in a program | how the audio device is called in Audio MIDI Setup |
| `links` | what connects two devices, in the direction of the sound. `by` is a kind from [`links.json`](../monitor/devices/links.json); `out` and `in` are the channels at each side. |
| `flows` | the road of each sound, device by device. One device may stand twice: with us the sound leaves the stage console and comes back to it. |
| `inside` | what happens in a device that nothing reads yet: `"straight"` (what comes in as 5 leaves as 5), or a list such as `{ "from": "analog 1-24", "to": "usb 1-24" }` and `{ "from": "usb 1-24", "to": "mix Main" }`. The channels get the numbers of `from`; `"ch": "none"` means that the sound goes past the channels. A reader is stronger than this: it sees how the device is set now. |
| `names` | the names of the channels in order, if nothing reads them |
| `mix` in a connection | what leaves by it is this mix, for example `Main` |
| `spare` in a connection | a second road, used only when the first one stops |
| `slot` in a console | which kind of connection its card is, if it is not USB: `dante`, `madi` … |
| `eyes` | what a person checks by eye before a service |
| `questions` | what you do not know yet. The check repeats it until somebody answers. |

Network addresses do not belong here. They go in `site.json`, which nobody sees but you: `"devices": { "desk": { "host": "…" } }`.

## Check it

```bash
cd monitor
npm run topology
```

It asks no device and changes nothing. It reads the file and says:

- **what is wrong in it**: a device that does not exist, 40 channels into 32, two sounds in one place, a road without a connection;
- **the roads**, with the number of devices and layers on each;
- **what stops with what**: which sounds are lost when one device goes off;
- **the numbers in the computer**, counted from the joined parts;
- **what can be read today**, what others have described, and what nobody knows;
- **questions to a person**, for example which device gives the clock on each network;
- **what has to be written**, the most important first.

`npm run topology -- --mermaid` gives a drawing that GitHub shows. This is ours:

```mermaid
flowchart LR
  d_stage["stage<br/>PreSonus StudioLive 24R"]
  d_mac["mac<br/>Mac"]
  d_rack["rack<br/>Waves SuperRack Performer"]
  d_hall["hall<br/>PreSonus StudioLive 32 Series III"]
  d_recorder["recorder<br/>PreSonus Studio One 5"]
  d_crossover["crossover<br/>dbx DriveRack VENU360"]
  d_speakers(["the people in the hall"])
  d_ears(["the musicians, in their ears"])
  d_stage -->|"avb 1-24"| d_rack
  d_rack -->|"usb 1-24"| d_hall
  d_hall -->|"avb 11-12"| d_stage
  d_stage -->|"analog 1-2"| d_crossover
  d_crossover -->|"analog"| d_speakers
  d_stage -->|"analog"| d_ears
  d_stage -->|"avb 1-24"| d_recorder
```

## What the program does with it today

![Topology: the roads of the sound, device by device](pictures/topology.png)

| | |
|---|---|
| Page **Topology** | draws any system from the file, with what is seen of each device now |
| Which connections it opens | only to devices that are in the file |
| Warnings | none about a device that you do not have |
| Names and numbers of the audio devices in the Mac | from the file |
| What you check by eye | from the file |
| Page **Connections** | every sound of every road, from the socket to the people: which numbers it takes in each device, where it is muted, where it stops, and where nobody knows what happens further on |
| **Levels** | of every channel whose reader tells them. Only what is now, they are not written |
| **Draft** | switch a device off, cut a connection, move the channels, switch on a spare road, and see who stops hearing what. Only worked out, nothing is sent |
| The tempo, the check of the tracks, the IEM page, the levels at three points | **only for our five devices**: StudioLive 24R, StudioLive 32, Mac, SuperRack Performer, Studio One |

![Connections in a building with an X32: the recording and the stream](pictures/other-building.png)

Look at it before you describe your own. This starts an invented small hall with an X32, REAPER and OBS, in which the console is only a stand-in:

```bash
cd monitor
npm run demo:other
```

How much you see depends on what is said. With a reader: the names, the mutes, the groups and the levels as they are now. Without one, from the file alone: the roads and the numbers. Where neither says what happens inside a device, the picture says *I do not know* and does not guess. When two readers see a number that the file does not mention, the page says that too.

We have compared this general picture with the detailed one of our own system: the same 32 channels reach the Main, and the same channels the same IEM mixes. With a real building that is not ours nobody has tried it yet.

It runs on a Mac. On another system the demo and the map may work, but nobody has tried.

## Which devices we know something about

**Tried** means that this program has read a real one, in our church, with the version in the card. **A reader is written** means that it has been tried only with a stand-in, which answers as the description says: the real device may do something else. **Described** means that somebody else has written how it is read: we have not tried it, and it may be different on your firmware.

| Device | State | How it is read |
|---|---|---|
| Mac | tried (macOS 15.2, Apple silicon, December 2026) | The tools of macOS itself: AVB streams and errors, audio devices and what they are joined from, programs, free space. |
| PreSonus Studio One 5 | tried (version 5.5.2, December 2026) | The saved song (a zip with XML), and its own remote service for what it is doing now. Not published. |
| PreSonus StudioLive 24R | tried (firmware 2.8.2, December 2026) | UCNet, TCP 53000. The maker has not published it. [1](https://github.com/featherbear/presonus-studiolive-api) |
| PreSonus StudioLive 32 Series III | tried (firmware 2.8.2, December 2026) | UCNet, TCP 53000. The maker has not published it. [1](https://github.com/featherbear/presonus-studiolive-api) |
| Waves SuperRack Performer | tried (version 14.30, December 2026) | Its session file, read from a private copy. Not a published format. |
| Behringer X32, Midas M32 | a reader is written, not tried on a real one | OSC over UDP 10023. Described in detail by Patrick-Gilles Maillot, not by the maker. In topology.json port A of AES50 is 1–48 and port B is 49–96; if the card in the console is not USB, write its kind in “slot”. [1](https://sites.google.com/site/patrickmaillot/x32) [2](https://codeblog.jonskeet.uk/2024/01/02/digimixer-protocols/) |
| Allen & Heath Avantis | described | MIDI over TCP. The maker publishes the document. [1](https://support.allen-heath.com/hc/en-gb/articles/45146889174801-Avantis-MIDI-TCP-IP-Protocol) |
| Allen & Heath dLive | described | MIDI over TCP. The maker publishes the document. [1](https://www.allen-heath.com/content/uploads/2023/05/dLive-MIDI-Over-TCP-Protocol-V1.9.pdf) |
| Allen & Heath SQ | described | MIDI over TCP. The maker publishes the document. [1](https://support.allen-heath.com/hc/en-gb/articles/47793537575953-SQ-MIDI-Protocol-Firmware-V2-0-3) [2](https://www.allen-heath.com/content/uploads/2023/11/SQ-MIDI-Protocol-Issue5.pdf) |
| Behringer WING | described | OSC over UDP, and a faster protocol of its own. Described by Patrick-Gilles Maillot. [1](https://sites.google.com/site/patrickmaillot/wing) |
| OBS Studio | described | A WebSocket of its own, part of OBS from version 28. The project publishes the document. [1](https://github.com/obsproject/obs-websocket) |
| ProPresenter | described | A network API of its own. The maker publishes the document. [1](https://openapi.propresenter.com/) |
| REAPER | described | OSC and a web page of its own, both switched on in its preferences. [1](https://www.reaper.fm/sdk/osc/osc.php) |
| Soundcraft Ui12, Ui16, Ui24R | described | The WebSocket of its own web page. There is an open library for it. [1](https://github.com/fmalcher/soundcraft-ui) [2](https://fmalcher.github.io/soundcraft-ui/more/websocket) |
| Yamaha TF, QL, CL | described | A text protocol over TCP. Described by volunteers for TF; by their words much of it holds for QL, CL and DM3. [1](https://github.com/BrenekH/yamaha-rcp-docs) |
| Network switch | nobody knows yet | Some switches tell the state of their ports. Nobody has tried it with this program. |
| Stage box | nobody knows yet | The console to which it belongs usually knows whether it is there. Write in “name” which one it is. |
| Windows computer | nobody knows yet | The program runs on a Mac and sees nothing inside another computer. A small helper would have to run there. |
| dbx DriveRack VENU360 | not read, on purpose | We do not read it, on purpose. A mistake in a crossover can burn speakers and hurt ears. |

| Connection | State | How it is read |
|---|---|---|
| AVB / Milan | tried | macOS tells about its own streams and errors, and each StudioLive console about what it hears. |
| USB audio | tried | macOS says whether the device is there. |
| Dante | described | The open tool netaudio lists the devices, their channels and who listens to whom, without Dante Controller. [1](https://pypi.org/project/netaudio/) [2](https://github.com/chris-ritsen/network-audio-controller) |
| AES50 | nobody knows yet | The console at its end knows whether it is there. |
| AES67, Ravenna | nobody knows yet | Streams are announced on the network. Nobody has tried it with this program. |
| Inside the computer | nobody knows yet | From one program to another, through a virtual device or the same interface. |
| MADI | nobody knows yet | The device at its end knows whether it is there. |
| The internet | nobody knows yet | Whether the people at home hear it, is known only by the service that sends the stream. |
| Waves SoundGrid | nobody knows yet | We know of no open description. What is patched can perhaps be read from the session of the Waves program. |
| Analogue cable | cannot be asked | Nobody can ask a cable. The program sees only what leaves one device and what enters the next. |

What the file cannot say yet: one mix that goes into another inside a console. A reader can say it.

Your device is not here? [A card](../monitor/devices/README.md) is one small file. Copy one of the same kind, change it, and [send it to us](../CONTRIBUTING.md#add-your-device).

## Teach it a new device

A *reader* is one small file in [`monitor/readers/`](../monitor/readers) that listens to one kind of device and tells the program what it sees. The page *Topology* shows it at once, and nothing else has to change. [What a reader must do](../monitor/readers/README.md).

One rule stands above the others: **a reader only asks**. With most consoles the same message that asks for a fader can also move it. So the first thing you write is not the reading but the guard: a short list of what may leave, and a test that a change cannot.
