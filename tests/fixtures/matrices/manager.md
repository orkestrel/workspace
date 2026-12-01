# WorkspaceManager

How does `WorkspaceManager` transition across `empty`, `active`, and `detached` registry states across workspace addition, pointer switching, store open/save, removal, and clearing?

## Reading

- Each row matches the manager registry state (`from`) and the incoming operation `event`.
- A blank condition cell imposes no restriction on that column; `|` matches any listed scalar value.
- `holds` rows describe implemented behavior verified against `'ruled'` and `'today'`.

## Axes

| column  | part      | from                                                                                                          |
| ------- | --------- | ------------------------------------------------------------------------------------------------------------- |
| from    | condition | Registry state before the event (`empty`, `active`, `detached`)                                               |
| event   | condition | Registry operation (`add`, `switchKnown`, `openStored`, `openUnknown`, `saveKnown`, `removeActive`, `clear`)  |
| to      | outcome   | Registry state after the event (`empty`, `active`, `detached`)                                                |
| outcome | outcome   | Operation result (`activated`, `keptActive`, `switched`, `hydrated`, `saved`, `removed`, `cleared`, `absent`) |

## Transitions

| id         | from                        | event        | to       | outcome    | why                                                                     | state | today |
| ---------- | --------------------------- | ------------ | -------- | ---------- | ----------------------------------------------------------------------- | ----- | ----- |
| manager-1  | empty                       | add          | active   | activated  | While empty, add mints a workspace and auto-activates it.               | holds |       |
| manager-2  | active                      | add          | active   | keptActive | While active, add registers the new workspace while keeping active.     | holds |       |
| manager-3  | detached                    | add          | active   | activated  | While detached, add auto-activates the newly registered workspace.      | holds |       |
| manager-4  | empty                       | switchKnown  | empty    | absent     | While empty, switchKnown returns undefined with no workspaces mounted.  | holds |       |
| manager-5  | active                      | switchKnown  | active   | switched   | While active, switchKnown points active at the targeted workspace.      | holds |       |
| manager-6  | detached                    | switchKnown  | active   | switched   | While detached, switchKnown restores an active pointer to the target.   | holds |       |
| manager-7  | empty                       | openStored   | active   | hydrated   | While empty, openStored loads from store, registers, and activates it.  | holds |       |
| manager-8  | active                      | openStored   | active   | hydrated   | While active, openStored hydrates from store and switches active.       | holds |       |
| manager-9  | detached                    | openStored   | active   | hydrated   | While detached, openStored hydrates from store and becomes active.      | holds |       |
| manager-10 | empty                       | openUnknown  | empty    | absent     | While empty, openUnknown misses both registry and store.                | holds |       |
| manager-11 | active                      | openUnknown  | active   | absent     | While active, openUnknown returns undefined without altering active.    | holds |       |
| manager-12 | detached                    | openUnknown  | detached | absent     | While detached, openUnknown returns undefined leaving active unset.     | holds |       |
| manager-13 | empty                       | saveKnown    | empty    | absent     | While empty, saveKnown finds no workspace and returns false.            | holds |       |
| manager-14 | active                      | saveKnown    | active   | saved      | While active, saveKnown persists the registered workspace snapshot.     | holds |       |
| manager-15 | detached                    | saveKnown    | detached | saved      | While detached, saveKnown persists the remaining registered workspace.  | holds |       |
| manager-16 | empty                       | removeActive | empty    | absent     | While empty, removeActive returns false with nothing to remove.         | holds |       |
| manager-17 | active                      | removeActive | detached | removed    | While active, removeActive drops active while peers remain detached.    | holds |       |
| manager-18 | detached                    | removeActive | detached | absent     | While detached, removeActive finds the active id absent and stays idle. | holds |       |
| manager-19 | empty \| active \| detached | clear        | empty    | cleared    | From any state, clear destroys all workspaces and empties the manager.  | holds |       |
