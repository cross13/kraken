---
id: hooks
title: Run Claude automatically on app events
summary: Hooks are small files in .octo/hooks/ that start a Claude run or a shell command when a spec, task or wave changes state.
track: howto
order: 4
area: library
minutes: 5
goto: library:hooks
---

A hook is a JSON file in `.octo/hooks/` (or `~/.octo/hooks/` for every project; the project copy wins on the same id). When its event happens, it asks Claude to do something, or runs a shell command. Claude runs show up in History like any other.

1. Open **Library › Hooks**. To get Octo's own hooks, press **Install or update Octo's defaults** in the strip at the top of the Library — it installs the default agents, skills, hooks and steering docs together and says how many it installed, updated or kept as you edited them. You get three hooks:
   - **Validate & improve code** — after a wave finishes; the next wave waits for it. Runs `code-reviewer` to typecheck and apply safe fixes.
   - **Update CHANGELOG & docs** — when a spec is finished.
   - **Audit document format on advance** — when a spec moves to its next phase; shipped turned off.
2. The list is on the left; click a hook and its form opens on the right. The switch on each row turns the hook on or off.
3. Press **New hook**. Either describe it under **Generate with Claude** and press **Generate** — Claude writes the file and it opens in the form when it is done — or fill the form yourself: **Title** (required), **When it runs**, **What it does** (**Ask Claude** or **Run a shell command**), an optional **Agent** and **What to ask Claude**, then **Create hook**. The file looks like this:

   ```json
   {
     "id": "run-tests",
     "title": "Run the tests",
     "trigger": "wave-complete",
     "enabled": true,
     "blocking": true,
     "actionType": "run-command",
     "command": "npm test"
   }
   ```

4. **When it runs** is one of: a spec moves to its next phase (`spec-advance`), a spec is finished (`spec-done`), a task finishes (`task-complete`), a wave finishes (`wave-complete`), a spec file is saved in the app (`file-save-in-app`, with an optional path pattern), or only when you press **Run now** (`manual`). The same list, with the ids, is under the form.
5. Tick **Wait for it before the next wave starts** when **Run all** should not start the next wave until the hook is done. Without it the hook runs in the background.
6. **Run now** runs the selected hook once and tells you, in place, that it is running and then whether it finished or failed. **Save changes** is enabled only when something changed; **Delete** asks once, naming the file.

## Loops

A hook can't feed itself. `file-save-in-app` fires on saves made in the app's editor, which autosaves as you type, and hook runs write through the `claude` command instead, so a hook's own edits never set it off again. On top of that, each hook has a four-second pause before it can run again.
