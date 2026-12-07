---
id: multi-repo-workspace
title: Work on several repositories in one spec
summary: Turn a folder into a workspace made of several repositories, so one plan builds a feature across all of them and Ship opens a pull request in each.
track: howto
order: 4
area: setup
minutes: 7
goto: library:settings
check: workspace
---

You end up with one workspace that holds, say, `api` and `web`, a single spec whose tasks each run inside the repository they belong to, and one branch and one pull request per repository at the end.

A workspace that is one repository needs none of this and keeps working exactly as before.

1. Open the folder that **contains** the repositories (**Library › Settings › Repository › Open another folder…**). That folder gets its own `.octo/`, where the specs, hooks and steering for the whole workspace live. It does not need to be a git repository itself.
2. Under **Repositories in this workspace**, Octo lists the git repositories it found in the folder. Check the id beside each one, then press **Add**. The id is the name tasks will use (`[api]`) and it cannot be changed later. A repository somewhere else on disk is added with **Add a repository…**.
3. Fill in the line under each repository: what it is, in a few words (`REST API (NestJS)`). Claude reads it to decide where each piece of work goes.
4. Write the requirements and draft the plan as usual. The plan now names files as `api/src/…` and every task carries its repository: `- [ ] T1 [api] @backend-expert: …`. One task, one repository.
5. If the format check says a task **names no repository**, open the task in **Build** and pick one from the chips in its panel. A task without one does not run, and **Run all** will not start while one is missing.
6. Press **Run all**. Each task starts inside its own repository, with that repository's `CLAUDE.md` and its own agents and skills, and can read the others. Tasks of different repositories in the same wave run at the same time.
7. In **Ship**, the steps appear once per repository the spec touched: the same branch name in each, its own commit, an optional code review and its own pull request. When two or more pull requests are open, press **Update N descriptions on GitHub** under **Link the pull requests**, and each one lists the others. The **Tracker** step sends every branch and pull request to the ticket.

## Where things show up

The side bar's **Changes** and the status bar follow one repository at a time; the chips at the top of Changes switch it, and each chip shows how many files that repository has uncommitted. **Explorer** marks the folders that are repositories, and **Search** looks in all of them. **Activity › Reviews** lists the pull requests of the repository selected there.

## Why it matters

A repository nested inside another one is only accepted when the outer one ignores it (`.gitignore`) or holds it as a submodule; otherwise a commit in the outer repository would swallow it, and Octo says so instead of adding it. A repository that only has uncommitted changes the spec did not make is listed at the bottom of Ship and is shipped only if you press **include**. Removing a repository from the list never touches its folder.
