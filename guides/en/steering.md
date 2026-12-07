---
id: steering
title: Tell Claude what this project is
summary: Write steering docs once and every run — chat, drafting, tasks, hooks — starts knowing your stack and conventions.
track: howto
order: 1
area: library
minutes: 6
goto: library:steering
check: steering
---

Steering docs are markdown files in `.octo/steering/` that are placed at the start of every run: the Assistant, spec drafting, tasks and hooks. Write your stack, commands and conventions there once, instead of in every prompt.

1. Open **Library › Steering**. With no docs yet, press **Install or update Octo's defaults** in the strip at the top of the Library: among the other defaults it writes `product.md`, `tech.md` and `structure.md`, all set to **Always**, and reports what it installed.
2. Fill them in. The starter docs are headings and empty `- **Label**:` bullets, and Quick Start only counts a doc as done once it says something beyond that.
3. For anything else, press **New doc**, give it a **Name**, a one-line **Description**, and pick **When a run gets it**:
   - **Always** — in every run. Keep these short; they cost tokens on every call.
   - **For matching files** — needs a **Path pattern** like `src/**/*.tsx`. It only applies when a run is handed matching file paths, which today means hooks set off by a file save.
   - **Only when asked** — only when pinned, or named with `#name` in the Assistant.
   - **Claude decides** — only the name and description go into the prompt, as one line of a list. The body does not.
4. Choose **This project** or **All my projects** under **Where it lives**. The second kind lives in `~/.octo/steering/`.
5. **Save changes** is enabled only when something changed. **Delete** asks once, naming the file.
6. To put a doc that is not **Always** into every run for a while, open it and press **Pin to every run**. Pins are saved per project; **Unpin** when you're done.
7. Open the **What a run receives** tab to see the exact text a run would get. If you have a **For matching files** doc, type a path into the field to try the pattern.

Your root `CLAUDE.md` and `AGENTS.md` show up in the list marked **not managed here**: they are always included. With the local Claude CLI, `CLAUDE.md` is read by the CLI itself, so Octo does not add it a second time. Edit them with **Edit file**, which opens the file in an editor tab.

## Why it matters

Nothing else reaches every run. A good agent or skill only applies when it is picked; steering is there whether or not the automatic choice was right, so it is the cheapest way to stop Claude guessing your test command.
