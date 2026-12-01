# Workspace

How does a `Workspace` file slot behave across `missing`, `text`, and `binary` modality states under read, edit, move, remove, search, and replace operations?

## Reading

- Each row matches the target path modality state (`from`) and the incoming operation `event`.
- A blank condition cell imposes no restriction on that column; `|` matches any listed scalar value.
- `holds` rows describe implemented behavior verified against `'ruled'` and `'today'`.

## Axes

| column  | part      | from                                                                                                                                                                                                                    |
| ------- | --------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| from    | condition | Target path modality state before the operation (`missing`, `text`, `binary`)                                                                                                                                           |
| event   | condition | File operation (`readPlain`, `readRange`, `writeWhole`, `writeRange`, `prepend`, `append`, `move`, `remove`, `search`, `replace`)                                                                                       |
| to      | outcome   | Target path modality state after the operation (`missing`, `text`, `binary`)                                                                                                                                            |
| outcome | outcome   | Operation result (`missing`, `created`, `modified`, `retyped`, `moved`, `removed`, `ignored`, `readText`, `readRange`, `matchedText`, `noMatch`, `replacedText`, `replacedZero`, `rejectedMissing`, `rejectedModality`) |

## Transitions

| id           | from           | event      | to      | outcome          | why                                                                              | state | today |
| ------------ | -------------- | ---------- | ------- | ---------------- | -------------------------------------------------------------------------------- | ----- | ----- |
| workspace-1  | missing        | readPlain  | missing | missing          | While missing, readPlain returns undefined without modifying files.              | holds |       |
| workspace-2  | text           | readPlain  | text    | readText         | While text, readPlain returns the full text content without mutating state.      | holds |       |
| workspace-3  | binary         | readPlain  | binary  | missing          | While binary, readPlain returns undefined without modifying the binary file.     | holds |       |
| workspace-4  | missing        | readRange  | missing | missing          | While missing, readRange returns undefined cleanly.                              | holds |       |
| workspace-5  | text           | readRange  | text    | readRange        | While text, readRange extracts the clamped text slice.                           | holds |       |
| workspace-6  | binary         | readRange  | binary  | rejectedModality | While binary, readRange throws MODALITY without mutating the file.               | holds |       |
| workspace-7  | missing        | writeWhole | text    | created          | While missing, writeWhole creates a new text file marked created.                | holds |       |
| workspace-8  | text           | writeWhole | text    | modified         | While text, writeWhole replaces content and marks the file modified.             | holds |       |
| workspace-9  | binary         | writeWhole | text    | retyped          | While binary, writeWhole retypes the slot to a modified text file.               | holds |       |
| workspace-10 | missing        | writeRange | missing | rejectedMissing  | While missing, writeRange throws MISSING without creating a file.                | holds |       |
| workspace-11 | text           | writeRange | text    | modified         | While text, writeRange splices the range and marks the file modified.            | holds |       |
| workspace-12 | binary         | writeRange | binary  | rejectedModality | While binary, writeRange throws MODALITY without altering binary content.        | holds |       |
| workspace-13 | missing        | prepend    | text    | created          | While missing, prepend creates a new text file with the content.                 | holds |       |
| workspace-14 | text           | prepend    | text    | modified         | While text, prepend prefixes text and marks the file modified.                   | holds |       |
| workspace-15 | binary         | prepend    | binary  | rejectedModality | While binary, prepend throws MODALITY without altering binary content.           | holds |       |
| workspace-16 | missing        | append     | text    | created          | While missing, append creates a new text file with the content.                  | holds |       |
| workspace-17 | text           | append     | text    | modified         | While text, append suffixes text and marks the file modified.                    | holds |       |
| workspace-18 | binary         | append     | binary  | rejectedModality | While binary, append throws MODALITY without altering binary content.            | holds |       |
| workspace-19 | missing        | move       | missing | ignored          | While missing, move returns false with nothing to relocate.                      | holds |       |
| workspace-20 | text \| binary | move       | missing | moved            | When present as text or binary, move relocates the file and clears its old path. | holds |       |
| workspace-21 | missing        | remove     | missing | ignored          | While missing, remove returns false without emitting removal.                    | holds |       |
| workspace-22 | text \| binary | remove     | missing | removed          | When present as text or binary, remove deletes the file and returns true.        | holds |       |
| workspace-23 | missing        | search     | missing | noMatch          | While missing, search yields zero hits.                                          | holds |       |
| workspace-24 | text           | search     | text    | matchedText      | While text, search scans lines and reports matching hits.                        | holds |       |
| workspace-25 | binary         | search     | binary  | noMatch          | While binary, search skips the binary file and yields zero hits.                 | holds |       |
| workspace-26 | missing        | replace    | missing | replacedZero     | While missing, replace reports zero occurrences and zero files changed.          | holds |       |
| workspace-27 | text           | replace    | text    | replacedText     | While text, replace rewrites matching text and counts changed files.             | holds |       |
| workspace-28 | binary         | replace    | binary  | replacedZero     | While binary, replace skips the binary file and modifies zero files.             | holds |       |
