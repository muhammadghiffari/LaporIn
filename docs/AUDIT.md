# Audit LaporIn

Date: 24 December 2026
Commit: 052fda2 (branch `final/safe-demo`)

What this repo does: LaporIn lets residents of a neighbourhood (RT/RW) report problems by form or chat, with a photo. Officers follow the reports up, and every change goes into a record that shows later tampering. There is a web app, one server with a PostgreSQL database, an Android app, and an optional blockchain test network.

Load I assumed: one RW, up to some hundreds of residents, a handful of officers with the page open all day, and one server process with 512 MB to 1 GB of memory.

"Checked" below means: read in the code, and run with a small script where that is written.

## Must fix

1. **The web framework has a known hole that lets strangers run code** (`package.json:L29-32`)
   - **What this is:** The web app uses Next.js 16.0.3 and React 19.2.0. Both the lock file and the installed copy have these versions.
   - **Problem:** The Next.js advisory CVE-2025-66478 covers App Router apps on 16.0.x before 16.0.7, and this app uses the App Router. One crafted request can run code on the web server. Two later holes in the same part were fixed in 16.0.10.
   - **Fix:** Update `next` and `eslint-config-next` to the newest 16.0.x (at least 16.0.10), and `react` and `react-dom` to the newest 19.2.x. Then run lint, typecheck and the browser tests. If the old version was ever online, also replace the secrets of that web host.
   - **If we skip it:** Anyone on the internet can take over the web server. Do this before going online.
   - **Status:** fixed (251fdf5). Next.js is now 16.5.3, not a 16.0.x: the newest 16.0.x (16.0.11) is still open to critical holes that were fixed in 16.3.3 and 16.4.1. React is 19.2.9

2. **Every list refresh loads all photos from the database** (`backend/routes/reports.routes.js:L436-452`)
   - **What this is:** `GET /reports` gives the list of reports. Three screens ask for it again every 10 seconds (`components/ReportsList.tsx:L45`, `components/RTQueuePanel.tsx:L90`, `app/laporan/page.tsx:L96`).
   - **Problem:** The query uses `include`, so it reads every column, also the photo, which is stored as long text. The photo is never sent in the list. Two of the screens set no limit. With 200 reports of 2 MB each, one refresh moves about 500 MB into the server.
   - **Fix:** Add `omit: { imageUrl: true }` to this query (Prisma 6 supports it). Do the same in the time chart query at L1328. Also set a highest value for `limit`.
   - **If we skip it:** The server gets slow and runs out of memory after some weeks of use, and everybody is offline.
   - **Status:** fixed (822b707)

3. **An open connection keeps receiving reports after verification is withdrawn** (`backend/services/reportAccess.js:L45-57`)
   - **What this is:** `emitReport` sends live changes over a socket (a connection that stays open). It reads the role, the area and the password again before each send.
   - **Problem:** It does not read `isVerified`. An officer withdraws the verification of a resident whose page is open. Normal requests are then refused, but the socket still gets the reports of that RT.
   - **Fix:** Add `isVerified` to the `select` and skip viewers for whom `belumDiverifikasi` is true. Add one case to `backend/tests/wilayah.test.js`.
   - **If we skip it:** A person who was removed can still read neighbours' new report changes until the page is closed.
   - **Status:** fixed (52d7846)

4. **A resident can put a fake link or button in an official email** (`backend/services/emailService.js:L195-210, L315-333, L419-423, L647-653`)
   - **What this is:** For each new report the server sends an email to officers and admins.
   - **Problem:** The title, description, location and name go into the HTML of the email as they are. A report with `<a href="...">Verify your account</a>` as description shows a working link inside a real LaporIn email.
   - **Fix:** Add one small `escapeHtml` function and use it for each of these values, also in the shared text templates. Add one test with `<a>` in the title.
   - **If we skip it:** An officer can be led to a fake sign-in page. This only happens when email is switched on.
   - **Status:** fixed (a48813a)

5. **"Clear app data" also deletes the tables it promises to keep** (`backend/scripts/clear-app-data.js:L5-26`)
   - **What this is:** `npm run clear-app-data` empties the users and reports. It says that chat logs, training data, AI logs and fraud logs stay.
   - **Problem:** It uses `TRUNCATE ... CASCADE`. In PostgreSQL this also empties every table that points to `users` or `reports`, and all four "kept" tables do, directly or through another table. The script then prints "AI-related tables untouched". There is no question before it starts.
   - **Fix:** Correct the comment and the last message, name the four tables in the list, and ask for a typed confirmation that shows the database host. Do not print the full database address.
   - **If we skip it:** Somebody loses data that the script said was safe, without a way back.
   - **Status:** fixed (a48813a)

6. **Two admins can undo each other's role change** (`backend/routes/auth.routes.js:L331-411`)
   - **What this is:** The edit form sends the whole account: name, email, role and RT/RW. The server first reads the account, then writes all fields by id only.
   - **Problem:** Admin A opens the form of an officer. Admin B makes that officer a normal resident. Admin A then saves a new name, and the old officer role comes back. Two requests in the same moment can also pass the check "an admin role cannot be changed", because the role is read before the write.
   - **Fix:** Let the form also send the role it was opened with. Write with `where: { id, role: <that role> }`, and answer 409 ("the account was changed, open it again") when no row matches.
   - **If we skip it:** A person whose rights were removed gets them back without anybody noticing. It is rare with a few admins.
   - **Status:** fixed (52d7846)

7. **Building the root Docker image copies the secrets into it** (`Dockerfile:L7`)
   - **What this is:** The root `Dockerfile` runs `COPY backend .`. Docker uses a `.dockerignore` file to leave files out.
   - **Problem:** There is only `backend/.dockerignore`, and Docker does not read it when the build starts from the root. A build on the owner's computer puts `backend/.env`, the local database and the Windows `node_modules` into the image. The last one also replaces the fresh Linux packages.
   - **Fix:** Add a root `.dockerignore` with `**/node_modules`, `**/.env*`, `backend/.local-db`, `.git` and `laporin_app`.
   - **If we skip it:** Anyone who gets the image has all keys, and the image may not start. A build by the host from GitHub is not affected, because `.env` is not in Git.
   - **Status:** fixed (a48813a). Checked with a listing of the files; Docker itself was not run

8. **The Android app cannot send any photo** (`laporin_app/lib/screens/reports/create_report_screen.dart:L68`, `laporin_app/lib/screens/chat/chat_screen.dart:L93`)
   - **What this is:** The app turns the photo into text (base64) and sends it to the server.
   - **Problem:** The server only accepts text that starts with `data:image/...;base64,` (`backend/services/photoService.js:L14`). The app sends the text without this start. I ran the server function with such text: it answers that the photo must be an image file.
   - **Fix:** In both places build `'data:image/jpeg;base64,${base64Encode(bytes)}'`. The server looks at the real content, so the type in the text does not matter. `chat_screen.dart:L572` decodes the raw text to show the photo, so remove the start there with `.split(',').last`.
   - **If we skip it:** Every report with a photo from the Android app fails.
   - **Status:** fixed (e031f91). Not compiled: Flutter is not installed. The points to try are in `docs/HUMAN.md` section 10

9. **The same RT/RW can be written in ways that do not match** (`backend/routes/auth.routes.js:L12, L514, L612-617`, `laporin_app/lib/screens/auth/register_screen.dart:L123`)
   - **What this is:** The RT/RW text decides who sees and verifies whom. The server accepts `RT001/RW005`, `rt001/rw005` and `RT1/RW5`, and stores the text as typed.
   - **Problem:** Some places ignore capital letters, others do not. A resident who registers as `rt001/rw005` in the Android app never appears in the waiting list of the RT head. `RT1/RW5` never matches `RT001/RW005` anywhere. The app also gives `05/02` as the example, and the server refuses exactly that.
   - **Fix:** Make one function that turns the text into `RT001/RW005`, and use it wherever an account is saved (register, create, edit). Correct the example in the app. Old rows need one update. Add one test.
   - **If we skip it:** Residents wait for a verification that nobody can see. The web form already forces the right shape, so this hits the app and accounts made by admins.
   - **Status:** fixed (52d7846) on the server; old rows need the step in `docs/HUMAN.md` section 8. The example text in the Android app: fixed (e031f91), not compiled

10. **One account can use up the AI limit and fill the database** (`backend/routes/chat.routes.js:L296`, `backend/routes/reports.routes.js:L58, L85`, `backend/routes/chat.routes.js:L48-53`)
    - **What this is:** Chat, address lookup and new reports call paid or limited outside services. A new report can store a 5 MB photo.
    - **Problem:** Only sign-in, password, code and face routes have a limit. One resident with a loop can use the whole AI limit of the day, so the chat stops for all. A chat draft with a photo also stays in memory after its 10 minutes, until the same person chats again. About 50 left drafts with big photos are some hundred MB.
    - **Fix:** Use the installed `express-rate-limit` per account on these routes, as `batasiGantiSandi` already does. In `simpanDraftTertunda`, first delete all expired drafts.
    - **If we skip it:** One angry or broken client can stop the service for the neighbourhood.
    - **Status:** fixed (52d7846)

11. **Chat stops working after about two photos** (`components/ChatWidget.tsx:L202-208`)
    - **What this is:** With each message the web chat sends the whole conversation again, with every photo in it.
    - **Problem:** A photo may be 5 MB and becomes a third larger as text. The server accepts 10 MB per request (`backend/server.js:L46`). After two photos of 4 MB, every later message is refused, also "yes, send it".
    - **Fix:** Send `imageUrl` only for the last three messages, because the server does not look further back (`chat.routes.js:L1177`), and make photos smaller in the browser before sending. The Android chat has the same pattern in `_prepareMessagesForApi`.
    - **If we skip it:** A resident with two photos cannot finish the report and must reload the page.
    - **Status:** fixed (822b707) in the web app, fixed (e031f91) in the Android chat, not compiled

12. **The chat never knows the resident's RT/RW** (`backend/routes/chat.routes.js:L1203-2190`)
    - **What this is:** When a resident names no place, the chat should use their RT/RW as the location.
    - **Problem:** The code reads `user.rt_rw`, but this object only has `rtRw`. The value is always empty, in about 20 lines. The location becomes "Lokasi tidak disebutkan", and the RT/RW is never added to an address.
    - **Fix:** Replace `user.rt_rw` with `userTerformat.rt_rw`, which exists and is right. Add one test: a message without a place gives a draft with the resident's RT/RW.
    - **If we skip it:** Chat reports miss the place, and officers must ask for it.
    - **Status:** fixed (822b707)

13. **A late "session ended" answer throws away a new session** (`lib/api.ts:L30-51`)
    - **What this is:** When the server answers 401 (not signed in), the web app removes the token (the proof of sign-in) and opens the sign-in page.
    - **Problem:** It does not check which token the answer belongs to. A second tab asks for reports every 10 seconds. The user changes the password and gets a new token. The answer to a request with the old token arrives after that and removes the new one.
    - **Fix:** Only sign out when the token in `error.config.headers.Authorization` is the same as the token in `localStorage`.
    - **If we skip it:** Some people are signed out right after a password change. No data is lost.
    - **Status:** fixed (822b707)

14. **The Android app stays "signed in" after the session has ended** (`laporin_app/lib/services/api_service.dart:L31-39`)
    - **What this is:** On a 401 answer the app removes the token from the phone's storage.
    - **Problem:** The state in memory does not change. `clearAuth()` in `auth_provider.dart:L89` was made for this, but nothing calls it. After a password change on the web, the app still shows the name and the loaded reports, and every action fails with an error text. Sign-out does not clear the loaded reports either.
    - **Fix:** Give `ApiService` a callback for 401 that calls `clearAuth()`, clear `reportProvider` there and at sign-out, and show the sign-in screen.
    - **If we skip it:** The user must close the app to get out. On a shared phone the old reports stay visible until then.
    - **Status:** fixed (e031f91), sign-out too: it opened a page that did not exist. Not compiled: Flutter is not installed. The points to try are in `docs/HUMAN.md` section 10

## Should fix

15. **The hosting guide asks the owner to sign in before the server is live** (`docs/HUMAN.md:L183-194`)
    - **What this is:** Section 8 is the list of steps to put the app online.
    - **Problem:** Step 4 says to sign in as the example admin and change the password. The new server only starts in step 6, and the web page in step 7. The step cannot be done there, and step 5 closes the window where the password was shown once.
    - **Fix:** In step 4 only write "save the password in your password manager". Move "sign in and change the password" to step 8, after the health check.
    - **If we skip it:** The owner gets stuck, or the password of the example admin is lost or never changed.
    - **Status:** fixed (docs commit after e031f91). The email row also missed `EMAIL_HOST`, without which no email is sent

16. **RT heads and secretaries see buttons that always fail** (`components/RTQueuePanel.tsx:L34`)
    - **What this is:** The waiting list has the buttons "start" and "finish" for a report.
    - **Problem:** The list shows them to `ketua_rt`, `sekretaris_rt` and `sekretaris`. The server and `docs/AKSES.md` only allow `pengurus` and `admin`. Each click gives an error.
    - **Fix:** Use `hasPermission(user?.role, PERMISSIONS.REPORT_UPDATE_STATUS)` from `lib/permissions.ts`, as the report page already does.
    - **If we skip it:** Officers think that the app is broken, also in a demo.
    - **Status:** fixed (96ba888)

17. **The map asks for the same addresses again at each opening** (`backend/routes/reports.routes.js:L631-745`)
    - **What this is:** The map needs a position for each report. Without one, the server asks Google to find the address.
    - **Problem:** The answer is not kept. 300 reports without a position mean 300 outside questions at the same moment, for each opening of the map. There is also one database query per report for the border of its RT, although most reports share a few RTs. The position is part of the anti-tamper record, so it must not be written into the report later.
    - **Fix:** Keep found positions in a `Map` in memory with the address as key and a highest size. Read the borders once per RT before the loop.
    - **If we skip it:** The map gets slower with each report, and Google can block or bill the key. Without a Google key only the extra queries remain.
    - **Status:** fixed (82624d2). At most 1000 addresses; a found one is kept 30 days, a failed one is asked again after 1 hour; nothing is written into the report

18. **The trend charts show the days in the wrong order** (`backend/routes/reports.routes.js:L1360-1366`, `backend/routes/auth.routes.js:L93-111`)
    - **What this is:** The dashboard and the analytics page draw reports and new residents over time.
    - **Problem:** The points are sorted by their text. I ran the sort: "01 Des 2026" comes before "15 Okt 2026" and "30 Nov 2026". For residents per week, the first weeks of all months of a year are also added together.
    - **Fix:** Sort the rows by `createdAt` before grouping (the residents query already does), and remove the sort by text. Use `getWeek` for the week of residents. Add one test over a month change.
    - **If we skip it:** Officers see a wrong trend on almost every day of the month.
    - **Status:** fixed (82624d2). Weeks are ISO weeks with their own year in both charts

19. **There are two copies of "create a report", and they already differ** (`backend/routes/chat.routes.js:L85-241`, `backend/routes/reports.routes.js:L85-365`)
    - **What this is:** The form and the typed command "kirim laporan" in the chat (also used by the Android app) each have their own code to check, save and announce a report.
    - **Problem:** The chat copy does not tell the spam check that a report is confidential. The text of a confidential report then goes to the AI service one more time, after it was marked. The chat copy also skips the location check and the live message.
    - **Fix:** First pass `rahasia` in the chat copy (one line, with a test like the one for the form). Then move the shared part into one function that both routes call.
    - **If we skip it:** Each later rule must be written twice, and one copy will be forgotten again. The chat text itself was already sent to the AI during the talk, so the extra leak is small.
    - **Status:** fixed (52d7846, 82624d2). Both ways use `kirimLaporan`. ~~New for the form: a repeat of the resident's own report at the same place within a day is refused, as the chat already did~~ After the review: only an exact repeat within 24 hours is refused, in the form and in the chat (same title, description, location text and confidential mark, within 50 m or both without GPS, old report not cancelled); a similar report is only written to the check log, which no officer page shows yet

20. **Old scripts, unused code and unused packages** (`backend/scripts/`, `backend/middleware/permissions.js:L56-180`, `laporin_app/pubspec.yaml`)
    - **What this is:** Code and packages that no page, route, test or current guide uses. I searched the whole tree for each name.
    - **Problem:** `fix-missing-logs.js` is harmful: it adds history rows without an anti-tamper record, so the check of those reports fails. `debug-rt-reports.js` prints email addresses. Also unused: `test-email-*.js`, `test-fraud-detection.js`, `view-users.*`, `ssh-helper.sh`, `setup-prisma.sh`, `requireRtRwAccess`, `requireOwnershipOrRtRw`, `getPermissionDescriptions`, `LaporInLogo.tsx`, the package `react-hook-form`, and 19 packages in the Android app (for example `firebase_messaging`, `hive`, `go_router`, `socket_io_client`). The Android project also has each Gradle build file twice.
    - **Fix:** Delete them. Keep one set of Gradle files, and build the app once afterwards.
    - **If we skip it:** Somebody runs a harmful script, and the app stays bigger and harder to build.
    - **Status:** fixed (f58248e) for the scripts, functions, logo and `react-hook-form`. left: the Android packages and doubled Gradle files, because a deletion there cannot be checked without Flutter; optional step in `docs/HUMAN.md` section 10

I left out 9 smaller ones:

- The default error page shows file paths when `NODE_ENV` is not `production`. **Status:** fixed (82624d2)
- The photo age check never works, because the date is read under the wrong name. **Status:** fixed (82624d2). A photo without a time zone counts as WIB, so in WITA and WIT it looks up to 2 hours newer, never older
- A polygon border never reports "outside" (the web only sends circles). **Status:** fixed (82624d2)
- The Android app says "email changed" although nothing was changed. **Status:** fixed (e031f91): the text is now true. The change itself is a choice in `docs/HUMAN.md` section 11. Not compiled
- A failed AI log makes a saved report look failed. **Status:** fixed (82624d2), also for the spam log, the emails and the live message
- Email capital letters make two accounts. **Status:** fixed (82624d2) for new accounts and sign-in. Two old accounts that differ only in capital letters stay separate; each signs in with its exact spelling
- The RT border can come from an RW admin. **Status:** fixed (82624d2)
- `/RW1` also matches `/RW10` in the map border. **Status:** fixed (82624d2), also in the list of the map and when a border is saved
- The port setting in `docker-compose.yml` can point to the wrong port. **Status:** fixed (82624d2). Checked by reading; Docker was not run

## For the owner

These are choices, not findings.

- The email code (`/auth/send-verification-code`, `/auth/verify-code` and one Android screen, about 670 lines) protects nothing today: registering never asks for it. Finish it or drop it.
- There is no way to reset a forgotten password. Today only a change in the database helps.
- The tables `Bantuan` and `ChatbotTrainingData`, and the `Bantuan` part of the contract, are not used by any code path.

Verdict: a good base with careful sign-in, face and record code, but do not put it online before 1 to 7 are fixed; 1 and 2 come first.

Lean: -1650 lines, -20 dependencies possible.

Not checked:

- No test suite, build, Docker image, CI run or browser test was started. The Android app was only read, not compiled.
- I ran small scripts only for the photo, border, chart order, RT/RW and error page cases. The other findings come from reading the code.
- Read only in part: the map page, the dashboard and analytics layout, the second half of the chat widget and the admin panel, the browser tests, and the smaller Android screens.
- `backend/.env`, the Git history and `docs/archive` were not opened. Other packages were not compared with a list of known holes.
