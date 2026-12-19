# Tap2Print Documentation

> Last audited: 2026-12-16
> Scope of this audit: the full repository as it exists on disk, including all uncommitted work.
> Everything marked **Implemented / Verified** below was checked against source code and the test suite.

This folder is the single source of truth for the Tap2Print project. It is written for new
developers and AI coding agents who need to understand the product, the code, the decisions, the
history, and what is still missing without re-reading the entire codebase.

---

## Read in this order

| Document | What it answers |
| --- | --- |
| [00-project-overview.md](00-project-overview.md) | What Tap2Print is, the stack, repo layout, glossary, status snapshot |
| [01-architecture.md](01-architecture.md) | How the backend is structured, request lifecycle, configuration, runtime |
| [02-database.md](02-database.md) | Every collection, field, index, relationship, and lifecycle |
| [03-api-reference.md](03-api-reference.md) | Every endpoint, DTO, status code, error shape, and example |
| [04-security.md](04-security.md) | Authentication, authorization, JWT/refresh design, CORS, threat notes |
| [05-testing.md](05-testing.md) | Test strategy, infrastructure, full test matrix, last verified result |
| [06-bugs-and-decisions.md](06-bugs-and-decisions.md) | Bugs found and fixed, plus architecture decision records |
| [07-roadmap.md](07-roadmap.md) | What is in progress, pending, and planned |
| [CHANGELOG.md](CHANGELOG.md) | Dated, phase-wise history of all work |
| [phases/](phases/README.md) | One document per development phase with implementation detail |
| [guides/local-development.md](guides/local-development.md) | How to build, run, and test locally |

---

## Documentation maintenance policy (mandatory)

This policy exists because the project owner requires documentation to stay current automatically.

When you implement, change, fix, or refactor anything:

1. **Never document something as complete unless the code exists and tests pass.** Do not write
   aspirational documentation.
2. Record the change in [`CHANGELOG.md`](CHANGELOG.md) with a date and a short description.
3. Update the matching phase document under [`phases/`](phases/README.md). If the work does not fit
   an existing phase, create the next numbered phase document and add it to `phases/README.md`.
4. Update the relevant reference document:
   - schema or index change -> [`02-database.md`](02-database.md)
   - endpoint, DTO, status code, or error change -> [`03-api-reference.md`](03-api-reference.md)
   - auth, JWT, CORS, or authorization change -> [`04-security.md`](04-security.md)
   - test added/removed or result changed -> [`05-testing.md`](05-testing.md)
   - bug or non-obvious design choice -> [`06-bugs-and-decisions.md`](06-bugs-and-decisions.md)
   - feature status change -> [`07-roadmap.md`](07-roadmap.md)
   - architecture or stack change -> [`01-architecture.md`](01-architecture.md)
5. If you add a new documentation file, link it from this table of contents.
6. Include **evidence**: file paths, endpoint names, and test names. Prefer `path:line` references
   when pointing at specific code.
7. Use these status labels consistently:
   - **Implemented / Verified** - code exists and the relevant tests pass.
   - **In Progress** - partially implemented; state exactly what is missing.
   - **Planned** - designed but not started.
   - **Not Started** - only mentioned as future work.
8. Keep every command runnable from the repository root unless stated otherwise.

`AGENTS.md` at the repository root repeats the short version of these rules for AI agents.
