# LaporIn: final PRD

**Goal:** the ~~public~~ repo is safe to link from a CV, and one report can be followed from chat to "resolved" in a demo with fictional people.

*Changed on 24 December 2026 by the owner: R3 rebuilds face sign-in, R8 is new, and the old passwords in the repo were fake. The repo is private. The table "Now" is the state before the work started; the state today is under "Status".*

**Now** (last commit 1 December 2025):

| # | Problem | Where |
|---|---|---|
| F1 | Demo accounts with a shared password and some real email addresses are public | `USER_CREDENTIALS.md`, `DEMO_ACCOUNTS.md`, seed files |
| F2 | The encryption key has a fixed fallback in code | `backend/services/blockchainService.js` |
| F3 | Face sign-in stores face data; consent and deletion are not described | `backend/routes/auth.routes.js`, `prisma/schema.prisma` |
| F4 | No automated tests | whole repo |
| F5 | Texts name the retired Polygon Mumbai network, while the settings use Amoy | `README.md`, `chat.routes.js` |

## Requirements
| ID | Requirement | Accepted when |
|---|---|---|
| R1 | No credentials or real personal data in the current files | A secret scan and a search for email addresses find nothing real |
| R2 | The app does not start without its secrets | Missing or default key gives a clear error |
| R3 | Face sign-in is optional and off until the resident agrees. Adults only, residents only, never officers or admins. Consent text before the camera opens (what, why, how long, how to delete), saved with time and version. Enrolment needs the password again. Only encrypted face numbers are stored. The server decides, with a limit on tries, a tested threshold, protection against replay and a random head turn. It can be deleted at any time and goes with the account. Password sign-in always works. The text says that this does not stop every fake | Tests: refuse, accept, sign in, wrong face, no face, two faces, replay, too many tries, delete, sign in after delete. One browser test with a fake camera. No picture of a real person in the repo |
| R4 | Each role sees only what it should | Tests: a resident cannot read another resident's private report or change a status |
| R5 | One full journey works | Browser test: chat report, check by an officer, status change, resident sees it, record verified |
| R6 | It works without a blockchain wallet | Local tamper-evident log by default; test network is optional |
| R7 | Correct README | What it does, who built what, how to run, limits, "hackathon prototype" |
| R8 | System admins cannot delete each other's accounts, nor their own by mistake | Tests for delete and for the way around it through a role change |

## Done means
R1 to R8 pass, CI is green, and `docs/HUMAN.md` has the steps ~~for changing passwords and for the old git history~~ that only the owner can do.

## Status on 24 December 2026
~~Last full runs at commit `fix: findings of the final review`: browser 20 of 20, backend 231 of 231, lint and typecheck without errors.~~
~~Last full runs after the server and web part of the audit fixes: browser 24 of 24, backend 256 of 256, lint and typecheck without errors.~~
~~Last full runs after all audit fixes: browser 25 of 25, backend 280 of 280, lint and typecheck without errors.~~ Last full runs after the review of the audit fixes: browser 26 of 26, backend 293 of 293, lint and typecheck without errors. On 25 December 2026 all steps of the CI file passed from a fresh clone on Linux (WSL, Node 22) at `dad0429`, with the same numbers. The Android changes are not compiled. Commands with `jest` run in `backend/`.

| ID | State | Proof |
|---|---|---|
| R1 | pass, current files only | `npm run check:secrets` is clean. The old Git history still holds three face photos and real email addresses: optional step in `docs/HUMAN.md` |
| R2 | pass | `npx jest secrets` |
| R3 | pass with invented faces | `npx jest face`: refuse, accept, sign in, wrong face, no face, two faces, replay, limits, delete, sign in after delete. `e2e/wajah.spec.ts` with a fake camera |
| R3, real people | **not yet** | The threshold 0.5 was tested with invented 3D heads only. No real camera or phone was used. The owner measures with `npm run wajah:ukur` |
| R4 | pass | `npx jest access endpoints wilayah`: 36 endpoints x 6 roles |
| R5 | pass, with a scripted model answer | `e2e/journey.spec.ts` |
| R6 | pass | `npx jest ledger blockchain` |
| R7 | pass | `README.md`: what it does, who built what, how to run, limits, "Prototipe hackathon" |
| R8 | pass | `npx jest access`: delete, own account, role change, email of another admin |

| Done means | State | Proof |
|---|---|---|
| R1 to R8 pass | **not yet** | only the part of R3 with real people is open |
| CI is green | **not yet** | `.github/workflows/ci.yml` never ran on GitHub; it starts after the push |
| `docs/HUMAN.md` has the owner's steps | pass | `docs/HUMAN.md` |

Known limits: one error screen on the settings page of an officer in an early test run was never explained; 40 more loads did not repeat it. Docker, Flutter, Safari, Firefox and a screen reader were never tried.
