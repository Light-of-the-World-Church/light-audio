# Contributing

The program looks at the sound of a church while people are praying in it. A change is good when it says the truth, says it plainly, and touches nothing.

## How a change gets in

`main` in this repository is the program. Only the church that makes it can write there; everybody else proposes, and we read, try and decide.

1. **Say what you want to do** in [Issues](https://github.com/Light-of-the-World-Church/light-audio/issues), if it is more than a small repair.
2. **Fork**: the button at the top of the page makes your own copy. Do there whatever you like.
3. **Make the change** in a new branch of your copy, following [Every change](#every-change).
4. **Open a pull request** from your copy to `main` here. Say what you tried it on.
5. **We read it**, may ask for something, try it, and merge it, or say why not.

If we say no, your copy is still yours: the [licence](LICENSE) lets you keep it and pass it on. What you send here is under the same licence.

Bulgarian is as welcome as English.

## Before you start

- Read [How it works](docs/how-it-works.md): it is the promise to the people who use it.
- Read the [Code map](docs/code-map.md): it says which file to open.
- **Try things on the invented church**, not on a system that is in use:

  ```bash
  cd monitor
  node server.mjs --demo --port 8799
  ```

- Real consoles only with the agreement of the person who runs them, never during a service, and always with a folder of its own: `--live --meters --data "$(mktemp -d)"`.

## Two rules without an exception

1. **Nothing is sent that changes a device.** The guards in `lib/ucnet.mjs` and `lib/daw.mjs` stay as they are. Control is a different program, with another connection, other tests and another conversation. Please open an issue before you write such code.
2. **What is not read is not shown as fine.** *I do not know* is a full answer.

## Every change

1. **Code.** Two outside libraries, no build step. Please keep it so.
2. **A test** for every new behaviour and every repaired mistake, in `test-new.mjs`. Break the code once on purpose and see that the test fails: a test that stays green is worth nothing.
3. **All tests** are green (under a minute, nothing leaves the computer; we run them again before a merge):

   ```bash
   cd monitor
   npm install --omit=optional --ignore-scripts
   npm test
   ```

4. **Both languages.** See below.
5. **The documents**, if people can see the change: [How it works](docs/how-it-works.md), its Bulgarian version in `docs/bg/`, and the [Code map](docs/code-map.md) if a file is new.
6. **A look at it** at 390, 820 and 1440 pixels, light and dark.

`golden/` holds what the earlier look could do. If you move something on purpose, say where it went in `MOVED` or `golden/reworded.json`. Do not just delete the line.

## Add your device

This is the most useful thing you can bring, because we can try only what we have.

1. **A card** in `monitor/devices/`: copy one of the same kind ([the fields](monitor/devices/README.md)). `status` is the honest part:
   - `described`: somebody has written how it is read, and you give the `source`;
   - `tried`: you have read a real one with a reader that is in the pull request. Write in `on` the exact version and the month.
2. **The table** in the guide: `node tools/topology.mjs --cards` prints it, put it in [docs/your-system.md](docs/your-system.md).
3. **A reader**, if you have one, in `monitor/readers/`: [what it must do](monitor/readers/README.md). The guard and its test come first.
4. **Your topology** as an example, if you like, without names and addresses.

A card alone, with a good source, is already a good pull request.

## Words

- Short sentences for somebody who is in a hurry and is not a sound engineer.
- A warning says what is wrong, what the hall hears, and what to do. In this order.
- The words on the screen: *technician, volunteer, musician, IEM, muted, urgent, attention, good to know*.
- Do not write a guess as a fact. Write *approximately*, *not measured*, *I do not see it*.

## Languages

The program is written in English. Bulgarian is a complete copy, made with a dictionary:

```bash
cd monitor
npm run lang                                  # is every text translated?
node tools/lang.mjs bg "<an empty folder>"    # makes the Bulgarian program
```

When you add or change a text, add its translation in `lang/bg.json` under the same file. If you do not speak Bulgarian, say so in the pull request and we will write it. For another language copy `lang/bg.json` as `lang/<code>.json` and translate the right side.

## Colours and drawing

- Colours stand as names in `app/base.css`, for light and for dark. Please do not write a colour anywhere else, except the cables in `app/cables.css`.
- A state is never a colour alone: there is always a mark and a word.
- Buttons are at least 44 pixels high. On *Live* nothing may move when a problem comes or goes.

## What does not belong here

Names of people, phone numbers, recordings, snapshots of a real console, addresses of a real network, `site.json`, `topology.json`, passwords, and the manuals of the makers. The names in `replay/` are invented. If you add an example, invent the names too.
