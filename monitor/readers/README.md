# Readers

One file for each kind of device that the program itself does not know. `presonus-studiolive.mjs` is a working example.

```js
export const cards = ['behringer-x32-midas-m32'];   // file names from devices/, without .json

export function start({ id, host, tell, broke }) {
  // id     the name of the device in topology.json
  // host   its address from site.json ("devices": { "<id>": { "host": "…" } }), or null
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

## The rules

1. **Only ask.** Everything that leaves passes through one function with a short list of what is allowed. A test tries to mute, to move a fader and to load a scene, and must fail. See `allowed()` in `lib/ucnet.mjs`.
2. **What you do not see, say so.** When the answers stop, tell `{ online: false, say: 'why' }`. Old numbers on the screen are worse than none.
3. **Ask rarely.** A console has other work during a service. Come back slowly after a lost connection.
4. **Close everything** in the function that you return.
5. **Test it without the device.** Keep a few real answers with invented names, and play them to the reader in the tests.
6. **Then the real device**, with the agreement of the person who runs it, never during a service.

A mistake while your reader starts, or one that you give to `broke`, takes nothing else with it. An error in a socket that nobody listens to can still stop the program, so listen to `'error'` on everything you open.
