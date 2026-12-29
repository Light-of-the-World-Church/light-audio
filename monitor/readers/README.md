# Readers

One file for each kind of device that the program itself does not know.

- `presonus-studiolive.mjs` reads the consoles that we have.
- `behringer-x32.mjs` is the example to copy: a guard with a short list, a stand-in to try it with, and all the roads inside the console. **Nobody has tried it on a real console yet.**

```js
export const cards = ['behringer-x32-midas-m32'];   // file names from devices/, without .json

export function start({ id, host, device, meters, tell, broke }) {
  // id     the name of the device in topology.json
  // host   its address from site.json ("devices": { "<id>": { "host": "…" } }), or null
  // device what stands about it in topology.json, for example its "slot"
  // meters true if the program may read levels now
  // tell   say what you see, as often as you like
  // broke  say that something went wrong later, for example in an 'error' event
  tell({ online: true, say: 'scene “Sunday”', channels: [{ n: 1, name: 'Vocal', mute: false, db: -18.5 }] });
  return () => { /* close everything you opened */ };
}
```

| In `tell` | |
|---|---|
| `online` | `true` only if the device has answered. Without it the screen says *no data*. |
| `level` | `ok`, `warn`, `crit` or `unknown`. If you leave it out, a device that answers is `ok`. |
| `say` | one short sentence: the scene, or what is wrong |
| `channels` | `n`, `name`, and if you know them `mute` and `db`. What you do not know, leave out. |

With these the page *Connections* follows every sound through the device. Without them it stops there, or goes by what the file says in `inside`.

| | |
|---|---|
| in a channel: `from` | what it takes now: `[{ by: 'analog', n: 5 }]`. `by` is a kind from `devices/links.json` |
| in a channel: `to` | the names of the mixes to which it goes: `['Main', 'Ears 1']`. Not those where its send is off |
| in a channel: `down` | `true` if its fader is at the bottom |
| `mixes` | `[{ name: 'Main', mute: false }, { name: 'Drums', to: ['Main'] }]`, and `from` if something enters the mix directly |
| `outs` | what leaves: `[{ by: 'usb', n: 1, ch: 1 }, { by: 'analog', n: 15, mix: 'Main' }, { by: 'usb', n: 9, in: { by: 'analog', n: 9 } }]`. The last one is a socket that goes out as it came in. `after: true` if a mute of the channel stops it too |

When the device goes away, the last settings stay on the page, pale and marked as old. The levels disappear at once.

## The rules

1. **Only ask.** Everything that leaves passes through one function with a short list of what is allowed. A test tries to mute, to move a fader and to load a scene, and must fail. See `allowed()` in `lib/ucnet.mjs`.
2. **What you do not see, say so.** When the answers stop, tell `{ online: false, say: 'why' }`. Old numbers on the screen are worse than none.
3. **Ask rarely.** A console has other work during a service. Come back slowly after a lost connection.
4. **Close everything** in the function that you return.
5. **Test it without the device.** Keep a few real answers with invented names, and play them to the reader in the tests.
6. **Then the real device**, with the agreement of the person who runs it, never during a service.

A mistake while your reader starts, or one that you give to `broke`, takes nothing else with it. An error in a socket that nobody listens to can still stop the program, so listen to `'error'` on everything you open.
