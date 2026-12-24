# LaporIn Second Plan: face sign-in and account safety

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A resident can choose to sign in with their face, safely, and can stop at any time; system admins cannot remove each other.

**Architecture:** The browser only takes three small pictures and sends them. The server finds the face, checks the head turns, computes the 128 face numbers in a worker thread, and decides. Only the numbers are stored, encrypted with AES-256-GCM. Pictures live in memory for one request.

**Tech Stack:** Express, Prisma, Jest, `@vladmandic/face-api` 1.7.15 on the TensorFlow.js wasm backend, `sharp`, Next.js, Playwright.

**Spec:** `docs/PRD-final.md` (R3 and R8)

**Status:** all tasks done on 24 December 2026; proof in `docs/PROGRESS.md`. What differs from this plan is in `docs/DECISIONS.md`.

## Global Constraints

- Code, comments, messages and page texts are in simple Indonesian, like the rest of the repo. No new names in English where the file uses Indonesian.
- Password sign-in always works, also when face sign-in is broken, off, or limited.
- Face sign-in: only role `warga`, verified, 18 or older by their own statement. Off until the user agrees.
- Enrolment only while signed in and after the password is typed again. The camera never opens before consent.
- Stored: encrypted face numbers, consent time, consent text version. Never a photo. Face numbers and pictures never go into a log, an answer, an error, or another service.
- The server decides the match. Threshold 0.5 (distance between stored numbers and the frontal picture). Turned pictures must be within 0.6 of the frontal picture of the same try.
- A challenge works once and ends after 90 seconds.
- Never commit a picture of a real person. Test faces: `backend/tests/fixtures/wajah/` only.
- Never print passwords, email addresses, tokens or keys. No push. No history rewrite.
- Ponytail rule: the smallest complete change, no extra options, no wrapper that is used once. Comments only for a reason the code cannot show.

## Review Focus

- The user is made an officer after enrolling: the face data is deleted and face sign-in is refused. (Task 2)
- The password is changed because someone else knew it: that person's enrolled face must stop working. (Task 2)
- Someone asks whether an email address exists through the face sign-in: the answer is the same as for a wrong face. (Task 2)
- The camera is blocked, missing or used by another program: a clear message, and the password form is still there. (Task 3)
- Many people sign in at the same moment: the rest of the server keeps answering. (Task 1)

---

### Task 1: The face engine

**Files:**
- Create: `backend/services/faceEngine.js` (public side), `backend/services/faceWorker.js` (worker thread with the model)
- Modify: `backend/package.json`, `backend/package-lock.json`
- Test: `backend/tests/faceEngine.test.js`
- Existing, do not change the pictures: `backend/tests/fixtures/wajah/`

**Interfaces:**
- Produces from `faceEngine.js`:
  - `bacaWajah(gambar: string[], langkah: ('depan'|'kiri'|'kanan')[]): Promise<{ angka: number[] }>`; `gambar` are `data:image/jpeg;base64,...` strings, one for each step, the first step is always `depan`. `angka` are the 128 numbers of the frontal picture.
  - `class GagalWajah extends Error { kode }` with `kode` one of `GAMBAR_RUSAK`, `TIDAK_ADA_WAJAH`, `LEBIH_DARI_SATU`, `ARAH_SALAH`, `ORANG_BERBEDA`, `SIBUK`. `message` is a short Indonesian text for the user.
  - `jarak(a: number[], b: number[]): number` (euclidean), `BATAS_COCOK = 0.5`, `BATAS_PUTAR = 0.6`
  - `tutup(): Promise<void>` stops the worker (tests and server shutdown).
- Directions are from the person's own side. In a camera picture that is not mirrored, `kiri` means the nose is nearer to the right edge of the face. Value: with landmark x-positions `p[0]`, `p[16]` (jaw ends) and `p[30]` (nose tip), `putar = ((p30-p0)-(p16-p30))/(p16-p0)`. `kiri` ≥ 0.3, `kanan` ≤ -0.3, `depan` between -0.2 and 0.2. Measured on the fixtures: front within ±0.07, turned 0.42 to 0.72.

- [x] **Step 1: Failing tests** in `faceEngine.test.js`, using the fixtures:
  - `a-depan, a-kiri, a-kanan` with `['depan','kiri','kanan']` gives 128 finite numbers; the same in the order `kanan, kiri`
  - the distance between two reads of person a (one of them re-encoded with `sharp` at quality 60 and 10% darker) is below `BATAS_COCOK`; person a against person b is above it
  - `kosong` → `TIDAK_ADA_WAJAH`; `berdua` → `LEBIH_DARI_SATU`; three frontal pictures for `depan, kiri, kanan` → `ARAH_SALAH`; left and right swapped → `ARAH_SALAH`; front of a with turns of b → `ORANG_BERBEDA`
  - `GAMBAR_RUSAK` for: wrong number of pictures, no data URL, text called JPEG, an SVG, a picture above 400 KB, a picture of 8000 x 8000 pixels
  - eleven reads at once: at least one `SIBUK`, the others succeed, and a `setInterval` of 20 ms on the main thread is never late by more than 200 ms while they run
  - after the worker has died (`tutup()`), the next read starts a new one and works
- [x] **Step 2:** `cd backend && npx jest faceEngine` → FAIL, module not found
- [x] **Step 3:** `npm i @vladmandic/face-api@1.7.15 @tensorflow/tfjs@4.22.0 @tensorflow/tfjs-backend-wasm@4.22.0`. Worker: `require('@vladmandic/face-api/dist/face-api.node-wasm.js')`, `setWasmPaths(<folder of tfjs-backend-wasm>/dist/)`, `tf.setBackend('wasm')`, load `tinyFaceDetector`, `faceLandmark68Net`, `faceRecognitionNet` from the package's own `model` folder, detector options `{ inputSize: 416, scoreThreshold: 0.3 }`. Decode with `sharp` (`limitInputPixels` 4096 x 4096, JPEG, PNG or WebP by content, `rotate()`, resize to fit 640 x 640 without enlarging, no alpha, raw), `tf.tensor3d(..., 'int32')`, and dispose every tensor.
- [x] **Step 4:** The worker starts at the first read, not when the server starts. One worker, one read at a time, at most 10 waiting, then `SIBUK`. If the worker stops with an error, every waiting read is refused with `SIBUK` and the next read starts a new worker. It must not keep the process alive (`unref`).
- [x] **Step 5:** `npx jest faceEngine` → PASS, then the whole suite `npx jest` → PASS
- [x] **Step 6:** Commit `feat: read faces on the server in a worker`

### Task 2: Consent, enrolment, sign-in, deletion, and admins

**Files:**
- Create: `backend/routes/face.routes.js`, `backend/services/faceService.js` (encryption, challenges, consent text), `backend/scripts/ukur-wajah.js`
- Modify: `backend/prisma/schema.prisma`, `backend/config/secrets.js`, `backend/scripts/make-env.js`, `backend/.env.example`, `backend/server.js`, `backend/routes/auth.routes.js`, `docs/AKSES.md`, `backend/tests/helpers/globalSetup.js`, `backend/tests/access.test.js`, `backend/tests/endpoints.test.js`, `e2e/backend.js`
- Test: `backend/tests/face.test.js`, `backend/tests/access.test.js`, `backend/tests/secrets.test.js`

**Interfaces:**
- Consumes: everything Task 1 produces.
- Produces, under `/api/auth/face`:

| Call | Who | Body | Answer |
| --- | --- | --- | --- |
| `GET /` | `warga` | | `{ tersedia, aktif, disetujui_pada, versi, sampai, persetujuan: { versi, judul, isi: string[] } }` |
| `POST /enroll/start` | `warga` | `{ password, setuju: true, dewasa: true, versi }` | `{ id, langkah }` |
| `POST /enroll` | `warga` | `{ id, gambar: string[3] }` | `{ aktif: true, disetujui_pada, versi, sampai }` |
| `DELETE /` | `warga` | | `{ aktif: false }` |
| `POST /login/start` | everybody | | `{ id, langkah }` |
| `POST /login` | everybody | `{ email, id, gambar: string[3] }` | the same as `POST /auth/login` |

- `langkah` is one of `depan,kiri,kanan`, `depan,kanan,kiri`, `depan,kiri,depan`, `depan,kanan,depan`, chosen with `crypto.randomInt`.
- New model `FaceCredential` (`face_credentials`): `userId` primary key, relation to `User` with `onDelete: Cascade`, `data Bytes`, `consentAt DateTime`, `consentVersion String @db.VarChar(20)`, `expiresAt DateTime`.

- [x] **Step 1: Failing tests** in `face.test.js` through `supertest`, with the real engine and the fixtures. A helper answers a challenge with the pictures its `langkah` asks for.
  - refuse: without `setuju`, without `dewasa`, with an old `versi`, with a wrong password → 400, and the table stays empty
  - accept: consent time, version and `expiresAt` 12 months later are saved; `data` contains neither the numbers as text nor as floats; two enrolments of the same pictures give different `data`
  - sign in: person a gets a token that works on `/auth/me`
  - wrong face, no face, two faces, wrong direction, different people in one try: refused, no token
  - replay: the same `id` a second time is refused, also when the first try failed; an `id` older than 90 seconds is refused; an enrolment `id` does not work for sign-in, nor for another user
  - the answer for an unknown email, an account without face sign-in, an officer and a wrong face are the same: status 401 and the same text
  - too many tries: the 6th failed try within 15 minutes for one email address is 429, from any address and in capital letters too; the 21st within 24 hours as well; the password still works
  - delete, then sign in with the face → 401; deleting the account removes the row; changing the password removes the row; `PUT /users/:id` to any role but `warga` removes the row
  - an expired row is refused and removed
  - data of user 1 copied to user 2 in the database does not open (the user ID is part of the encryption as additional data)
  - without `FACE_SECRET`: `GET /` says `tersedia: false`, the other calls 503, the server starts and the password works
  - nothing printed: spy on `console.log`, `console.error` and `console.warn` during a full journey and a failed one; no output contains a picture, a face number or the email address
- [x] **Step 2: Failing tests** in `access.test.js`: an `admin` cannot delete another `admin` or `admin_sistem`, an `admin_sistem` cannot delete an `admin` or `admin_sistem`, nobody can delete their own account through `DELETE /users/:id`; an `admin_sistem` cannot turn an `admin` into a `warga` with `PUT /users/:id` (that would be a way around it). Status 403, the account is still there.
- [x] **Step 3:** `cd backend && npx jest face access secrets` → FAIL
- [x] **Step 4: Consent text.** In `faceService.js`, version `2026-12-24`, title `Masuk dengan wajah`, and these lines:
  1. `Yang disimpan: 128 angka yang menggambarkan wajah Anda, dalam bentuk terkunci (terenkripsi), beserta waktu dan versi persetujuan ini. Foto tidak disimpan. Tiga foto dari kamera dikirim ke server kami, diperiksa di sana, lalu langsung dibuang.`
  2. `Untuk apa: hanya untuk memeriksa bahwa Anda yang masuk ke akun ini. Angka itu tidak dikirim ke pihak lain.`
  3. `Berapa lama: paling lama 12 bulan. Terhapus lebih cepat bila Anda mematikannya, mengganti password, menjadi pengurus, verifikasi akun Anda dicabut, atau akun Anda dihapus.`
  4. `Cara menghapus: buka Pengaturan, bagian Masuk dengan wajah, lalu tekan "Matikan dan hapus data wajah".`
  5. `Batasnya: pemeriksaan ini tidak menghentikan semua penipuan. Video, foto dari beberapa arah, topeng, atau orang yang sangat mirip bisa lolos. Password tetap bisa dipakai kapan saja.`
- [x] **Step 5: Implement.** AES-256-GCM, random 12-byte IV, key = SHA-256 of `FACE_SECRET`, additional data = `wajah:<userId>`. `FACE_SECRET` is optional, but when it is filled `requireSecrets` applies the same length and example rules as for the other keys; `npm run secrets` creates it. Challenges live in a `Map` in memory (at most 1000, the oldest goes first) with a `shortcut:` comment: works for one server process. Expired rows are deleted when the server starts and every 24 hours (`unref`). For sign-in the pictures are read first and the account is looked up after that, so the time does not tell whether the account exists. Limits with `express-rate-limit`: 5 failed tries in 15 minutes and 20 in 24 hours for each email address in lower case (the second limit was added after the final review), 30 for each network address, 60 `login/start` for each network address. Reuse one function for the answer of both sign-ins. Error texts of the engine about the picture itself (`GAMBAR_RUSAK` to `ORANG_BERBEDA`) go to the user with 400, `SIBUK` with 503.
- [x] **Step 6:** `ukur-wajah.js`: `npm run wajah:ukur -- <folder>` reads a local folder with one subfolder for each person, prints the distances for the same person and for different people with the smallest, middle and largest value, and how many would pass at 0.5. It prints folder names and numbers only, saves nothing, and refuses a folder inside this repo other than the fixtures.
- [x] **Step 7:** Update `docs/AKSES.md` for the new rows and the delete rule. `npx jest face access endpoints secrets seed` → PASS, then the whole suite → PASS
- [x] **Step 8:** Commit `feat: optional face sign-in with consent, and protect admin accounts`

### Task 3: The pages and one browser journey

**Files:**
- Create: `components/KameraWajah.tsx`, `components/MasukWajah.tsx` (used on the settings page), `e2e/wajah.spec.ts`
- Modify: `app/login/page.tsx`, `app/pengaturan/page.tsx`, `store/authStore.ts`, `playwright.config.ts` only if needed

**Interfaces:**
- Consumes: the calls from Task 2.
- Produces: `<KameraWajah langkah={string[]} onSelesai={(gambar: string[]) => void} onBatal={() => void} />`; `loginWajah(email, id, gambar)` in the store, sharing the saving of the token with `login`.

- [x] **Step 1: Failing browser test** `e2e/wajah.spec.ts`. The fake camera replaces `navigator.mediaDevices.getUserMedia` with a canvas stream that shows the fixture for the step named in the page's `data-langkah`. One journey as `warga2`: open settings → the consent text is visible and the camera has not been asked for (count calls) → "Tidak sekarang" leaves it off → agree, tick 18+, type the password → the three steps → active, with the date → sign out → sign in with the face → dashboard → the wrong person's pictures are refused and the password form still works → switch off and delete → face sign-in is refused. Also: the whole journey up to "active" with the keyboard only at 390 px; the camera refuses (`NotAllowedError`) and is missing (`NotFoundError`) → message plus password; an officer does not see the section; with `prefers-reduced-motion` nothing on the camera screen moves by itself; no page is wider than 390 px; every camera track is stopped after finishing, cancelling and leaving the page.
- [x] **Step 2:** `npx playwright test wajah` → FAIL
- [x] **Step 3: Build it** with the look the app has now (blue and white cards, the classes in `app/pengaturan/page.tsx`). Use the skill `frontend-design:frontend-design`. The preview is mirrored, the pictures that are sent are not. Pictures: JPEG, quality 0.85, longest side 640. Each step has one plain instruction (`Lihat lurus ke kamera`, `Putar kepala ke kiri Anda`, `Putar kepala ke kanan Anda`), a count such as `Langkah 2 dari 3`, and a button `Ambil gambar`, read aloud through `aria-live`. The user takes the picture; nothing is taken without a press. Buttons are at least 44 px high.
- [x] **Step 4:** `npx playwright test` → PASS (also the three old tests), `npm run lint`, `npm run typecheck` → PASS. Look at the screens at 390 px and 1440 px.
- [x] **Step 5:** Commit `feat: face sign-in on the sign-in and settings pages`

### Task 4: Documents

**Files:**
- Modify: `README.md`, `SECURITY.md`, `docs/DECISIONS.md`, `docs/HUMAN.md`, `docs/PROGRESS.md`, `docs/PRD-final.md`, `docs/PLAN.md`, `docs/HASIL-SEMALAM.md`, `docs/README.md` if it names face sign-in

- [x] **Step 1:** Strike the old decisions about face sign-in and admins with `~~...~~` and add the new ones below them; delete none. Remove the urgent notes about old passwords and the public repo: the owner says the passwords were fake and the repo is already private.
- [x] **Step 2:** `README.md` and `SECURITY.md` say what face sign-in does, what is stored, and that it does not stop every fake. The threshold was tested with invented 3D heads only; the owner measures it with a real camera.
- [x] **Step 3:** `npm run check:secrets` → clean. Commit `docs: face sign-in and what is left for the owner`
