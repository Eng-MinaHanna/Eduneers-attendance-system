# Eduneers Attendance System

Arabic RTL progressive web app (PWA) for EDUNEERS — attendance, grades and
follow-up for engineering training groups.

## What it does

- **QR / manual attendance** (`index.html`) — scan student QR codes with the
  camera, enter a code manually (Arabic numerals supported), live dashboard,
  analytics, user management and broadcast mail.
- **Batch attendance** (`index.html` batch view and `batch-attendance.html`) —
  record attendance + behaviour (5 points) for a whole group at once from an
  Excel file, a published Google Sheet CSV, or codes typed manually. After a
  run, the results report can be downloaded as CSV
  (`batch-attendance-lecture-<lecture>-<YYYY-MM-DD>.csv`, UTF-8 with BOM so
  Excel opens Arabic correctly).
- **Grades** (`grades.html`) — student dashboard, lookup by code, Top 5
  leaderboard, grading, quizzes, tasks and bonuses.
- **Other pages** — `feedback.html`, `TasksForAll.html`, `Quizes.html`,
  `BonusForAll.html`, `Certificates.html`, `Comparison.html`,
  `GradesSpecific.html`.

## Pages / files

| File | Purpose |
| --- | --- |
| `index.html` / `index.js` / `index.css` | Attendance app (scanner, manual, dashboard, mail, users, batch view) |
| `grades.html` / `grades.js` / `grades.css` | Grades system |
| `batch-attendance.html` / `batch-attendance.js` | Standalone batch attendance page (same logic as the batch view in `index.html`) |
| `config.js` | **All backend URLs in one place** — see below |
| `sidebar.js` | Shared sidebar navigation |
| `sw.js` | Service worker (PWA, local files only) |
| `manifest.json` | PWA manifest (relative paths, works under a subpath) |

## How to run locally

```bash
cd Eduneers-attendance-system
python3 -m http.server 8000
```

Then open http://localhost:8000/index.html

Use plain HTTP, not `file://` — the camera/QR scanner and the service
worker need `http://` or `https://`. No build step and no dependencies to
install; the pages load Chart.js, html5-qrcode, Google Sign-In and
particles.js from CDNs at runtime.

## Changing the backend URLs

Edit **`config.js` only**. It defines `window.EDUNEERS_CONFIG` with the four
Google Apps Script deployments (`CENTRAL_LINKS_API`, `ATTENDANCE_API_URL`,
`GRADES_API_URL`, `LOGIN_API_URL`). `index.js`, `grades.js` and
`batch-attendance.js` read those values and fall back to the same hardcoded
URLs if `config.js` fails to load. Do not edit the URLs in the other files.

## Known limitations

- The backend is Google Apps Script (Google Sheets). If a deployment URL
  changes, update `config.js`.
- Auth and roles are enforced **server-side** by the Apps Script backends.
  The role stored in `localStorage` only controls which menus are shown in
  the UI — it is not a security boundary on its own.
- Attendance data is cached in the browser only for the offline queue
  (`localStorage`). The service worker never caches
  `script.google.com` responses, so attendance is always fetched live.
- The background-sync handler in `sw.js` is still a stub; offline records
  are synced by the app's own `syncOfflineData()` flow in `index.js`.
