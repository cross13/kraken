---
id: voice-mode
title: Tell Octo what to do by voice
summary: Hold Space, say the job, and confirm it on screen before anything runs. Your voice is transcribed on your own computer.
track: howto
order: 5
area: setup
minutes: 4
goto: library:settings
---

You dictate a command instead of clicking through Home: a plan, a fix, running a spec's tasks, stopping a run, opening a screen. Octo answers aloud in English with a British voice, whatever language the interface is in.

## Set it up once

Octo ships neither a transcriber nor a model, and sends no audio anywhere. It uses **whisper.cpp** on your computer.

1. Install it: `brew install whisper-cpp`.
2. Download a model file from the whisper.cpp project. Use `ggml-small.bin`: it answers in under a second and gets Spanish commands right, which `ggml-base.bin` does not.
3. Open **Settings › Voice**. Under **Hearing**, press **Choose…** and pick the model file. A model placed in `~/.octo/voice/` is found by itself.
4. In the same block, set the language you dictate in. With a language chosen Octo tells the transcriber which words to expect (*plan*, *hotfix*, *T3*), so short commands come out right. **Detect** works without that help and mistakes them more often.
5. The first time you talk, your system asks whether Octo may use the microphone. Allow it. **Ask now** in the same block brings that question up early.

Each of the three lines under **Hearing** shows a check when it is ready. Until they all do, Voice mode still works with typed commands.

## Give a command

1. Press **Voice** in the title bar, or ⌘⇧V.
2. Hold **Space**, speak, and release. You can also click the orb: it stops by itself 1.5 seconds after you stop talking, and gives up if you say nothing for 5 seconds. One utterance can last up to 45 seconds.
3. Read what Octo understood:
   - A command that only reads or navigates is done at once: *"What's running?"*, *"Stop T3"*, *"Open the plan for invoices"*, *"Open settings"*, *"Find the next ticket"*, *"Ask the Assistant why the build failed"*.
   - A command that starts work waits for you: *"Make a plan to export invoices to CSV"*, *"Make the plan"* (the plan of the open spec), *"Run the plan"*, *"Continue"* (the next task), *"Retry T3"*, *"Fix the login that times out"*, *"Hotfix the login times out"*. The ring round the orb turns orange and the card **What I am about to do** shows the job, the branch and where it stops.
4. Correct any misheard word in the card's text box. That text is saved as the brief of the spec.
5. Confirm with **Enter**, the filled button, or by saying *"confirm"*. Discard with **Esc** or by saying *"cancel"*.

## Ask where things stand

Say *"Good morning"*, *"Briefing"* or *"Where are we?"*. Octo says the count in one line and shows the briefing in **Answer**: what waits on you, what is in Build, what is running, the open tickets with no plan and what is uncommitted. No Claude run is spent on it. If tickets are listed, you can pick one straight away.

## Pick the next ticket

1. Say *"Find the next ticket"* or *"What's next?"*. Octo asks your tracker and lists the open tickets that have no spec yet under **Open tickets with no plan**, numbered. It says only how many there are; you read the list.
2. Choose one: say *"the second"* or its key (*"APS 14"*), press its number, or click it.
3. The card shows the ticket and the branch. Confirm, and Octo drafts the requirements and the plan from that ticket, stopping at the plan's approval.

## New work: the ticket first

With a tracker connected, a plan for new work asks whether to file its ticket first.

1. Say *"Make a plan to export invoices to CSV"*.
2. Answer *"yes"* or *"ticket first"*, or press **Draft the ticket first**. To skip the ticket, say *"no"* or *"plan only"*, or press **Plan only, no ticket**. *"Cancel"* discards the whole command.
3. Claude drafts the ticket. The card shows its title, its description and the exact call to your tracker.
4. Confirm. Octo files the ticket, then drafts the requirements and the plan linked to it.

If the ticket cannot be drafted or filed, Octo says why and offers the plan without one.

## Talk to Claude

A sentence that is not a command is put to Claude: *"How does the export handle currencies?"*, *"What did we leave half finished?"*. This run only reads.

1. Ask. Octo says the gist in a few words and shows the full answer under the orb, in **Answer**.
2. Read it there. It stays on screen while you give other commands, until you close it.
3. Work from it: press **Make a plan from this** or say *"plan that"*, and the question and the answer become the brief of a plan, shown for your confirmation and editable first. **Copy** puts the answer on the clipboard.
4. To go back to an earlier answer, press **Read the answer** under it in **Last commands**.

When you ask for something to be done, Claude proposes the command and Octo shows it for your confirmation like any other. Press **Esc** or start talking to stop an answer that is taking too long.

Every spoken reply is a few words. The detail is always on screen: the card, the ticket list or the answer.

## What it does not do

- Deleting, reverting, merging and pushing are not voice commands. Octo says so and does nothing; those stay on the screens that confirm them.
- *"Approve"* does not approve. It opens the step that waits for you, and you approve it there.
- A plan started by voice uses the branch you are on as it is. It does not ask for a base branch or pull first, as Home's start gate does. Switch branch before you speak if that matters.
- It does not listen in the background. The microphone opens when you hold Space or click the orb. With **Conversation** on (see below) it also opens by itself right after Octo answers, while Voice mode is on screen.

## The reply

Two more switches sit in the same block:

- **Conversation** makes Octo listen again by itself after each answer, so you can reply without touching a key. It stops listening when you stop talking, or after 5 seconds of silence. It is off until you turn it on.
- The field under it is how Octo addresses you now and then, for example *sir*. Leave it empty and it does not.

Under **Speaking** in the same settings you turn **Read replies aloud** off and choose who speaks. **Test** says a line with the choice on screen.

- **System voice** uses a British English voice that comes with your computer; you can pick another one installed there.
- **Local voice** is synthesised on your computer with the open Kokoro model. Choose which one under it: **Heart** is the default and is the voice the OpenJarvis project speaks with; the list also has its other American and British voices, **Jarvis** (a deeper, measured British butler) and five Japanese voices. The replies stay in English with any of them. All of them are synthetic voices, not copies of any person. Octo does not ship them. To install them:
  1. Download the *Jarvis LVM* package (`broduer/Jarvis` on Hugging Face, about 130 MB) into `~/.octo/voice/jarvis-lvm`.
  2. In that folder, create its environment and install what it needs. Python 3.10 to 3.12:
     `python3 -m venv .venv && .venv/bin/pip install -r requirements.txt`
  3. Reopen **Settings › Voice**. The **Local voice** option no longer says *not installed*.

  The first reply after opening Voice mode can take a couple of seconds while the voice loads; after that a reply starts in about a second. If the local voice is missing or fails, the system voice says the reply instead.
