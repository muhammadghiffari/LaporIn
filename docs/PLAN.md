# LaporIn Final Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task.

**Status:** all tasks done; proof in `docs/PROGRESS.md`. Struck lines were changed by the owner on 24 December 2026. Face sign-in and admin accounts continue in `docs/PLAN-2.md`.

**Goal:** Safe to show, one journey proven. **Spec:** `docs/PRD-final.md`

## Review Focus
- An officer opens a report from another area by changing the address: refused. (Task 3)
- The language model is down: the resident can still send a report with a form. (Task 4)
- A photo with location data: the location is removed from the file. (Task 3)

### Task 1: Safety first
- [x] List every file with accounts, emails, phone numbers or keys. Report file names and counts only
- [x] Remove the two account files. Seed data uses `@example.com` and made-up names, and a random password printed once on the owner's screen
- [x] Remove fixed fallback keys. The app stops with a clear message if a secret is missing
- [x] Add a secret scan to CI
- [x] ~~In `docs/HUMAN.md`: which accounts need a new password, how to make the repo private for now, and the two choices for the old history (leave it after changing every password, or clean it with `git filter-repo` together with Abhi)~~ The passwords were fake and the repo is private. The history is an optional step now
- [x] Commit `security: remove demo accounts and fallback keys`

### Task 2: Baseline tests
- [x] Get backend and frontend running with a local database. Write down each step that was missing
- [x] Add a test setup and one test for sign-in, one for creating a report, one for changing a status. Commit

### Task 3: Access and photos
- [x] A table of every endpoint and the role it needs. Tests for R4. Fix what fails
- [x] Check file type by content, limit the size, remove location data
- [x] ~~Face sign-in: off by default. If keeping it takes more than consent, delete and tests, remove it.~~ It was removed here and rebuilt in `docs/PLAN-2.md`. Commit

### Task 4: One journey
- [x] Browser test for R5, with a scripted model answer
- [x] A plain form as the fallback for the chat
- [x] Local tamper-evident log by default. Fix every mention of Mumbai. Commit

### Task 5: README and demo
- [x] README for R7, with a fictional demo and screenshots
- [x] Check the pages at 390 px and by keyboard with the Chrome DevTools MCP. Commit
