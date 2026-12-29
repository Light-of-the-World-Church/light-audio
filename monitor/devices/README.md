# Cards

One file for each kind of device. Its name, without `.json`, is what stands after `card` in `topology.json`. `links.json` holds the kinds of connections.

| Field | |
|---|---|
| `name` | maker and model |
| `kind` | `console`, `stagebox`, `computer`, `program` (plugins), `recorder`, `player`, `stream`, `processor` (crossover and the like), `network` |
| `status` | `tried`: this program has read a real one. `written`: there is a reader, but it has been tried only with a stand-in. `described`: somebody has written how it is read, and `source` says where. `idea`: nobody here knows yet. `closed`: it is not read, on purpose. |
| `layers` | what the sound passes inside it, from in to out |
| `way` | how it is read, and who says so |
| `careful` | what can go wrong when it is read |
| `reader` | with `tried` and `written`: the files that read it |
| `on` | only with `tried`: the exact version and the month |
| `source` | the pages where it is described |

A card describes a model, never one building: no addresses, names or serial numbers. How to send one: [Add your device](../../CONTRIBUTING.md#add-your-device).
