# LaporIn: final PRD

**Goal:** the public repo is safe to link from a CV, and one report can be followed from chat to "resolved" in a demo with fictional people.

*Changed on 24 December 2026 by the owner: R3 rebuilds face sign-in, R8 is new, and the old passwords in the repo were fake. The table below is the state before the work started.*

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
R1 to R8 pass, CI is green, and `docs/HUMAN.md` has the steps for changing passwords and for the old git history.
