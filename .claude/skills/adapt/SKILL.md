---
name: adapt
description: Leads a person step by step to describe their own sound system (consoles, stage boxes, audio networks such as AVB, Dante or SoundGrid, computers, plugin and recording programs) and to adapt Light Audio to it. Use it whenever somebody wants to use this program with other devices than ours, asks "will it work with my console", wants to write or change topology.json, a device card or a reader, or asks for a map of their audio connections.
---

# Adapt Light Audio to another sound system

Read these three first, then follow the first one step by step:

1. `docs/adapt-with-ai.md`: the order of the questions and the rules
2. `docs/your-system.md`: what the words in `topology.json` mean and what the program does with them today
3. `monitor/readers/README.md`: only when it comes to a reader

Speak the language of the person, one question at a time. If `topology.json` already exists, run `cd monitor && npm run topology` and go on from what is missing there instead of asking everything again.

Do not connect to a device, scan a network or install anything without a yes for that step. Nothing that can change a device is ever sent. What nobody knows is written down as a question, never guessed.
