---
id: models
title: Choose your models
summary: Pick the model every run uses, an optional planning model for drafting, and read where each model in the list came from.
track: howto
order: 1
area: setup
minutes: 3
goto: library:settings
---

You set which Claude model runs your work, and optionally a second one for the steps that are mostly thinking.

1. Open **Settings** and pick the **Models** section; the steps at the top of it say what each choice is for. The **Model** list is discovered, not hardcoded. Press the refresh icon beside the heading to look again; discovery also reruns when you switch project or save or delete an API key.
2. Read the chip on each row, which says how Octo knows about that model:
   - **your account** — Anthropic lists it for your stored key.
   - **your Claude Code** — named in your Claude Code settings (`~/.claude/settings.json`, the project's `.claude/settings.json` or `settings.local.json`) or in `$ANTHROPIC_MODEL`. This is how aliases the catalog does not know show up.
   - **not verified** — a model Octo knows about. It probably exists; nobody has checked that your account can use it.
3. Pick one. With **Claude on this computer** it is passed to the `claude` command as `--model`, so aliases it understands, like `opus` and `sonnet`, also work.
4. Under **Planning model**, leave **Same as the model** or pick a second one. It is used for writing Requirements, the Plan and its tasks, and for audits. Running tasks and the Assistant always use the first model.
5. Under **Model for short runs**, leave **Haiku (default)** or pick another. It is used only by the runs that write one short thing and stop: the completion summary, a pull request description, a ticket draft and the list of open questions. **Same as the model** switches it off.

## Checking an API key

The API key field is in the **Connection** group and only appears once you choose **Anthropic API**. Press **Save and check**: Octo asks Anthropic which models the key reaches and says **Key accepted**, or shows Anthropic's error right there — so a wrong key no longer waits for your first run to fail.

## Why there is no "test this model" button

The `claude` command can only check a model by starting a real run. A wrong id fails quickly and costs nothing, but a right one is a live, paid request. Trying every known model would spend your credits just to fill a list, so without an API key you get your Claude Code settings plus the models Octo knows about, honestly marked **not verified**.
