# Working on this project with Claude

- Answer in the language the person writes in.
- Read `docs/code-map.md` first and open only the files it names. `docs/how-it-works.md` is what the program promises.
- Follow `CONTRIBUTING.md` for every change: a test that fails without it, all tests green, both languages, the documents.
- Somebody wants to use it with other devices: follow `docs/adapt-with-ai.md` (the skill `adapt`).
- Text for people is written in English in the code, with its Bulgarian in `monitor/lang/bg.json`. `node tools/lang.mjs check` must say that every text has its translation.
- If `CLAUDE.local.md` exists, read it too: it has the rules of this computer.

## Safety: this program looks at a live sound system

- It is read-only. Never widen `allowed()` in `lib/ucnet.mjs` or the guard in `lib/daw.mjs`, and never go round them.
- Try things with `--demo`, or with `--live --pretend --data <temporary folder>`. No real console without explicit permission, and never during a service.
- A trial must not write in `~/.local/share/audiosystem` or in `monitor-data`: always give `--data`.
- Stop only the processes you started. Port 8787 may be the program that people are looking at.
- A church runs a copy of this folder in its own language, not this folder. The copy is made with `tools/lang.mjs`, put in place without deleting anything there, and offered with `tools/release.mjs`. A person presses *New version*.
- No names, addresses, recordings, snapshots, `site.json` or `topology.json` in git. Look at `git diff --cached` before every commit.
