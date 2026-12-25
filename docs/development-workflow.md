---
status: current
---

# Development workflow

This page records this project's own commands and integrations. Shared rules
are in the [foundation pages](foundation/README.md).

## Setup

```sh
bin/setup
bin/doctor
bin/check --full
```

Setup needs Git, Python 3, and QMD, plus direnv when the project has an
`.envrc`, and checks also need ShellCheck; see
[required tools](foundation/knowledge-search.md#required-tools).
Create `.envrc` only when the project needs environment settings, and review
it before running `direnv allow`; search does not need it.

## What a new game gets

Creators start a game from GitHub's ZIP of `main`, or from `git archive` when
an assistant is working in this checkout. Both follow the `export-ignore`
entries in `.gitattributes`, so a game never gets the files only this
repository uses: the Project Starter tooling, `docs/`, `memory/`, `tests/`,
and the Starter workflow. This was decided on December 24, 2026, over a
preparation script in each game, which an assistant could skip. A copy made
with GitHub's template button or `git clone` keeps the files; that is
accepted, since the instructions use neither.

`export-ignore` can't remove the Project Starter block inside `AGENTS.md`, so
the instructions in `README.md` and the project skill have the assistant
delete it, and `npm run check` fails in a finished game that still has it.

- Leave a new file out in `.gitattributes` when only this repository uses it.
- Keep a mention of a left-out file out of every page and script games get.
  Put it here, or in another file that is left out.

`bin/make-game-copy <folder>` writes the copy a game starts from, from the
current commit and any uncommitted changes to tracked files.
`tests/test_game_copy.py` checks that such a copy has only the expected files,
no mention of the others, and no broken links.

The maintainer tools need Git, Python, ShellCheck, QMD, and direnv, on macOS
or Linux. They never become prerequisites for the Node-only macOS/Windows game
workflow, a boundary confirmed on October 1, 2026 to keep it portable.

## Checks

Follow the [check schedule](foundation/engineering-policy.md#checks). Run
`npm ci` to install application dependencies first. `bin/check-application`,
which `bin/check --full` runs after the foundation checks, verifies Node 24 or
newer, runs the Python tooling tests in `tests/`, and then runs the existing
`npm run check` (tests, script/config/art checks, and production build).
`tests/test_check_application.py` covers its order, runtime gate, and failure
handling.

`npm run test:play` plays the production build in Electron with simulated
controllers and saves screenshots to `release/play-test/`. It stays out of
`npm run check`, since it downloads Electron for the local computer, about
120 MB, the first time. CI's Linux jobs run it.

GitHub validation has two workflows:

- [Build](../.github/workflows/build.yml) ships with every game. It runs
  `npm run check` on macOS, Windows, and Linux, and plays and packages the game
  on Linux.
- [Starter](../.github/workflows/starter.yml) stays here. It runs
  `bin/check --full`, then makes a game's copy and runs Build's Linux commands
  in it. It also runs for changes to the Markdown pages that games get.

Full CI success must be checked for the delivered revision; a local pass does
not establish a remote result.

## Runtime and toolchain versions

`.nvmrc` and CI select the latest Node LTS (`lts/*`), and `package.json`
requires Node 24 or later. `bin/check-application` stops before any check only
when Node is older than 24. Maintainer tooling needs Python 3.9 or later.
Follow the [version policy](foundation/engineering-policy.md#runtime-and-toolchain-versions).

## Deployment

Pushes do not deploy. In a personalized game project, `npm run shipit` runs
`npm run check` and then deploys over SSH to the Steam Machine, as described
in [the project skill](../.agents/skills/make-steam-game/SKILL.md). The
starter example itself is never deployed, so nonfunctional changes here need
no deployment. Follow the
[deployment policy](foundation/engineering-policy.md#deployment-decisions).

## Project Starter

`.project-starter.json` records the installed Project Starter release and the
hashes of its managed files. Update them with Project Starter's `bin/sync`,
and record any intentional local change as an override with its reason.
