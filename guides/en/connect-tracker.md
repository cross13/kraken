---
id: connect-tracker
title: Connect a ticket tracker
summary: Add your tracker's server to Claude Code, sign in, pick the project, and check which tool each step will call.
track: howto
order: 1
area: tickets
minutes: 6
goto: library:tickets
check: tracker
---

A tracker linked to this project, so Home lists its open tickets and each spec can keep its ticket in step. Octo talks to a tracker through a server you add to Claude Code (an MCP server): it reads them from `.mcp.json` and `~/.claude.json`, including the per-project entries `claude mcp add` writes.

1. Open **Library › Tickets**. If no server is set up yet, the page shows the exact command for Jira and for any other tracker, each with **Copy**. Press **Open a terminal**, run the command in this project, then press **Check again**.
2. Each server shows as a tab with a **+**; click one to add it as a tracker.
3. The line at the top always says what the next step is, with its button. First it is **Sign in**: your browser opens and comes back on its own, and the session renews by itself. If your admin gave you a token instead, paste it into **Token, if you have one instead** and press **Save token** — `Bearer …`, `Basic …` or the token on its own, stored encrypted in your system's keychain.
4. Next the top line offers **Connect & read tools**. Octo asks the tracker what it can do and matches each thing it needs to one of the tracker's tools. If it fails, **Copy report** gives you the whole exchange to paste somewhere useful.
5. Under **Connect**, **What kind of tracker** is **Jira** (Atlassian's own server, whose tools Octo already knows), **Tracker** (tasks with a plan and a checklist) or **Other** (Octo matches what the server offers as well as it can). **Server address** comes from your Claude Code configuration; changing it here changes it for Octo only.
6. Under **Choose where**, press **Read the list** and pick the **Atlassian site** or **Client / project**. Nothing can be listed without it. Jira also takes a **Project key** — the short code before a ticket's number — needed only to create tickets.
7. Under **Write back**, tick **Keep tickets in step with specs**. Every change is shown exactly as it would be sent, and nothing is sent until you confirm it.
8. **Advanced: which tool does what** is collapsed because it fills itself in. Open it to see each thing Octo does — **Create ticket**, **Write plan**, **Link PR**, **Search** and the rest — and the tool it calls; change any that are wrong, or set **— none —**. **Read the tools again** is there too.

## Tip

Reading the tools only fills blanks: a match you corrected stays corrected the next time you connect. The line at the top says **Ready** once everything is in place.
