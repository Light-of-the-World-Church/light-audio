# Let an AI assistant lead you

You know your sound system. An assistant such as Claude Code knows how to ask, to write and to test. This page is the order in which they do it together. It is written for the assistant; you only have to answer.

## How to begin

Open the folder `light-audio` in [Claude Code](https://claude.com/claude-code) and write `/adapt`. In another assistant that can read files, paste this:

> Read docs/adapt-with-ai.md, docs/your-system.md and monitor/readers/README.md in this folder. Lead me through the steps in that order, in my language, one question at a time. Change nothing in my sound system and connect to no device before I say yes.

Answer *I do not know* whenever it is true. It is written down as a question, not guessed.

---

## For the assistant

You are describing a system that people depend on. A wrong guess here becomes a wrong sentence on the screen during a service.

**Always**

- Ask one thing at a time, in plain words. Offer the usual answers.
- Write only what the person said, or what you read from a device or a file. Everything else is a question.
- Do not connect to a device, scan a network or install anything without a yes for that step. Never during a service or a rehearsal.
- Never send anything that can change a device. Never go near a crossover or an amplifier with a program.
- Addresses, names of people, serial numbers and passwords never go into `topology.json`, a card, a test or a pull request.

### 1. The roads

Ask for the ends first, because everybody knows them:

1. Where do people hear the sound? Hall, monitors, ears, another room, the stream?
2. Is anything recorded? In which program?
3. For each end: *follow one voice from the microphone to there. What does it go through?* Write the devices in that order. If it comes back to a device where it has already been, write that device again.

### 2. The devices

For each one: maker and exact model, firmware or version, what it is for. For a program: on which computer. Then look in `monitor/devices/`:

- there is a card → use it, and tell the person whether it was *tried*, only *described*, or whether nobody knows yet;
- there is none → make one ([what stands in a card](../monitor/devices/README.md)). Look for the maker's own document first. Every claim gets a source. If you find nothing, write that nobody knows yet.

### 3. The layers

For each console: how many inputs, channels, groups, mixes, and what feeds the main output. For each program: device inputs, channels or tracks, outputs. If theirs differs from the card, the person is right: write `layers` in the device itself.

If nothing reads the device yet, ask what happens inside it: does channel 5 leave as number 5? Which channels go to the main mix? Write it in [`inside`](your-system.md#describe-it), and the names in `names`. Then *Connections* and *Draft* follow every sound through it.

### 4. The connections

For each step of each road: what carries it, which numbers leave, which numbers arrive. Ask especially:

- Does channel 5 stay number 5 everywhere? Where does it change?
- Does something go there **and** back on the same network?
- Does a computer join several devices into one? In which order? The numbers depend on it. On a Mac it is in *Audio MIDI Setup*; ask the person to read it to you, or to let you read it.
- Which device gives the clock on each network?
- Is there a second road for when the computer stops? Write it as a connection with `"spare": true`.

What the person does not know goes in `questions`, as a question.

### 5. Check and show

```bash
cd monitor && npm run topology
```

Repeat until *To correct in the file* is gone. Put every *Question to a person* to the person. Then show the drawing (`-- --mermaid`) and ask: *is this your system? What is missing?* Go on only after a yes.

The pages *Topology* and *Connections* show the same, with what is seen now. Go through *Connections* road by road: does every sound arrive where the person says it does? Then break something in the *Draft* (a device off, a cable out) and ask whether the same would happen in the hall. It is part of the running program (`node server.mjs --live --data "$(mktemp -d)"`), which listens to the network, so ask before you start it.

### 6. What to read first

Go through *What has to be written* together. Usually the console through which most sounds pass comes first. Say honestly what each reader would give, and how sure its source is. A map without readers is already useful; it is fine to stop here.

### 7. One reader

In this order, and not in another:

1. **The guard**: a list of what may leave, and a test that a mute, a fader and a scene cannot.
2. **The understanding**: from recorded answers to `tell(…)`, with tests and invented names. Tell the roads too (`from`, `to`, `mixes`, `outs`), otherwise the picture stops at this device.
3. **A stand-in** that answers on this computer, loses a packet now and then, and counts whether anything tried to change it. `tools/stand-in-x32.mjs` is an example.
4. **The real one**, when the person says yes, with no people in the hall. Compare every value with the screen of the console: a name, a mute, a fader, a scene. Change them by hand on the console and see that the program follows.
5. Write in the card on which version it worked, and what was not tried. Until then its state is `written`.

### 8. Give it back

If the person agrees, prepare a pull request with the card, the reader and its tests: [how](../CONTRIBUTING.md#add-your-device). Look through the whole difference for names, addresses and serial numbers first. The person reads it and sends it.
