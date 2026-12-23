# LaporIn Final Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Safe to show, one journey proven. **Spec:** `docs/PRD-final.md`

## Review Focus
- An officer opens a report from another area by changing the address: refused. (Task 3)
- The language model is down: the resident can still send a report with a form. (Task 4)
- A photo with location data: the location is removed from the file. (Task 3)

### Task 1: Safety first
- [ ] List every file with accounts, emails, phone numbers or keys. Report file names and counts only
- [ ] Remove the two account files. Seed data uses `@example.com` and made-up names, and a random password printed once on the owner's screen
- [ ] Remove fixed fallback keys. The app stops with a clear message if a secret is missing
- [ ] Add a secret scan to CI
- [ ] In `docs/HUMAN.md`: which accounts need a new password, how to make the repo private for now, and the two choices for the old history (leave it after changing every password, or clean it with `git filter-repo` together with Abhi)
- [ ] Commit `security: remove demo accounts and fallback keys`

### Task 2: Baseline tests
- [ ] Get backend and frontend running with a local database. Write down each step that was missing
- [ ] Add a test setup and one test for sign-in, one for creating a report, one for changing a status. Commit

### Task 3: Access and photos
- [ ] A table of every endpoint and the role it needs. Tests for R4. Fix what fails
- [ ] Check file type by content, limit the size, remove location data
- [ ] Face sign-in: off by default. If keeping it takes more than consent, delete and tests, remove it. Commit

### Task 4: One journey
- [ ] Browser test for R5, with a scripted model answer
- [ ] A plain form as the fallback for the chat
- [ ] Local tamper-evident log by default. Fix every mention of Mumbai. Commit

### Task 5: README and demo
- [ ] README for R7, with a fictional demo and screenshots
- [ ] Check the pages at 390 px and by keyboard with the Chrome DevTools MCP. Commit
