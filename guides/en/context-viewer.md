---
id: context-viewer
title: See what every run carries, and trim it
summary: Activity › Context sizes everything that enters Claude's window before your prompt, sets it against what the runs really used, and says where to cut.
track: howto
order: 4
area: activity
minutes: 5
goto: activity:context
---

Every run starts with text you did not type: what the Claude CLI reads on its own (`CLAUDE.md`, its memory files, its tools) and what Octo injects (steering, the agent, the skills). **Activity › Context** measures all of it, so "why is this run so heavy" has an answer you can act on.

1. Open **Activity › Context**. Nothing here starts a run: the sizes come from the files on disk, as estimates (characters ÷ 3.5), marked `≈`.
2. Read **The window**. The top bar is the model's whole window to scale; the wide bar under it is the loaded part, opened up. Each segment is named below with its size and who loads it — **CLI** or **Octo**. The dashed line is 75% of the window, where a run gets close to compaction.
3. Pick a step — **Chat · Requirements · Plan · Task · Review** — to see what that step adds: the agent the router would choose and the skills injected with it.
4. Read **Per step**. The bar is what is loaded; the mark is the measured peak of the runs of that step; the hatched stretch between them is what the run read with its tools. A long hatched stretch means the cost is in the reading, not in what you load.
5. Read **Where to cut**. Each line with an orange dot is something you can change, largest saving first, with a link to the file or the Library section. Grey lines are information.
6. **Sources** lists every file with who loads it and when. Click a name to open the file. A file marked **loaded twice** reaches the prompt through two paths.
7. **Heaviest runs** appears once runs have been measured. Open one to see what its prompt was made of — steering, skills, agent, your prompt — and how much of the peak was everything else.

## Why it matters

What is loaded in every run is paid in every run, and it is the same text whether the task needs it or not. A `CLAUDE.md` that grew into a reference manual costs more than the CLI itself; moved into steering docs set to **Claude decides**, the same knowledge costs one line each until a run asks for it.
