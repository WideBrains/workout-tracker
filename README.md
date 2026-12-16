# Workout Tracker

An offline, local-first workout tracker for one person, built as an installable PWA for iPhone (Safari → Add to Home Screen) and hosted on GitHub Pages. No backend, no accounts, no analytics, no network requests: everything lives in IndexedDB on the phone.

- **Today**: picks today's workout from the weekday (Mon = Push A … Sat = Legs B, Sun = rest), shows targets and last session's numbers, missed-day banners, cardio/steps and body-weight quick log.
- **Log**: one exercise at a time, big steppers, pre-filled straight sets, warm-up/failure toggles, edit/delete/undo, rest timer that survives the phone locking, screen wake lock, double-progression hints and a finish summary with PRs.
- **Analytics**: weekly hard sets per muscle vs targets, weekly volume, per-exercise e1RM/top set/reps/volume with PR markers, consistency heatmap, body-weight trend with 7-day average and kg/week, cardio and steps.
- **Plan editor**: days and exercises are data, not code. Add, remove, reorder, edit, reset to default.
- **Backup**: JSON backup via the iOS share sheet (Mail, Files, iCloud), validated restore with preview and merge/replace, CSV export for Excel, reminder banner.

## Quick start

```bash
npm install
npm run dev        # http://localhost:5173
npm test           # Vitest unit tests
npm run build      # type-check + production build into dist/
```

`npm run icons` regenerates the app icons (pure Node, no dependencies).

## Deploy to GitHub Pages

1. Create a GitHub repository and push this project to `main`.
2. In the repository: **Settings → Pages → Build and deployment → Source: GitHub Actions**.
3. Every push to `main` runs `.github/workflows/deploy.yml`: install, run the tests, build with `BASE_PATH=/<repo-name>/`, publish `dist/`.
4. The app is at `https://<user>.github.io/<repo-name>/`.

For a user site (`<user>.github.io`) or a custom domain, set `BASE_PATH: /` in the workflow.

## Install on iPhone

1. Open the Pages URL in **Safari** (not Chrome; only Safari can install PWAs on iOS).
2. Tap **Share → Add to Home Screen → Add**.
3. Launch it from the Home Screen icon. It opens full screen with no browser bar.
4. Open it once while online, then it works fully offline (airplane mode included).
5. In **Settings → Storage**, check that *Persistent storage* says *granted* and *Installed to Home Screen* says *yes*.

Use the Home Screen app, not the Safari tab: they have **separate storage** on iOS. Data logged in a Safari tab is not visible in the installed app.

### Updates

When a new version is deployed, the app downloads it in the background and shows **“Update available — tap to refresh”** at the top. Nothing changes until you tap it, so code never switches mid-set. Every set is already saved, so refreshing mid-workout is safe. The app checks for updates each time it comes to the foreground.

## Weekly backup reminder with iOS Shortcuts (optional)

The app shows a banner on Today when the last backup is older than the interval in Settings (default 7 days). For a nudge even when you don't open the app:

1. Open **Shortcuts → Automation → + → Time of Day**, e.g. Sunday 10:00, Weekly. Choose **Run Immediately**.
2. Add the action **Show Notification**, text: “Back up your workouts”.
3. Add the action **Open App** and choose **Workouts** (the Home Screen web app appears in the app list), or **Open URLs** with your Pages URL.
4. In the app, tap **Back up now** on the banner (or Settings → Backup) and pick **Save to Files → iCloud Drive** or **Mail**.

Fully automatic backup isn't possible: an offline PWA can't send email or write to iCloud without you tapping the share sheet.

## iOS testing checklist

Run these on a real iPhone after installing to the Home Screen.

- [ ] **Offline**: turn on airplane mode, kill the app, reopen. Today, logging, analytics and settings all work.
- [ ] **Rest timer while locked**: log a set (timer starts), lock the phone for longer than the rest time, unlock. The timer shows the correct elapsed state (“Rest over +0:xx”), not a paused countdown.
- [ ] **Rest timer while app switching**: start a rest, switch to another app for 30 s, return. The remaining time dropped by 30 s.
- [ ] **Kill mid-workout**: log two sets, swipe the app away in the app switcher, reopen. Both sets are there, the Log tab returns to the workout, and the rest timer is still correct.
- [ ] **Wake lock**: during a workout, leave the phone on the bench with auto-lock at 30 s. The screen stays on. After finishing, normal auto-lock returns. (Requires iOS 16.4+.)
- [ ] **Inputs**: tapping the weight or reps number opens the numeric keypad and does **not** zoom the page. Decimal comma works for weight.
- [ ] **Safe areas**: nothing hides under the notch/Dynamic Island or the home indicator; the tab bar sits above the home indicator.
- [ ] **No bounce**: pulling down at the top of a screen does not rubber-band the whole app or trigger a refresh.
- [ ] **Storage persistence**: Settings → Storage shows *Persistent storage: granted*.
- [ ] **Backup → restore on a fresh install**: Back up now → Save to Files. Delete the Home Screen app (this deletes its data), reinstall, open Settings → Backup → Choose backup file. The preview shows the right counts and date range. Restore with *Replace all*. Workouts, plan, body weight and settings are back.
- [ ] **Merge**: restore an older backup with *Merge*. No duplicates, nothing lost.
- [ ] **CSV**: Export sessions CSV → open in Excel/Numbers. One row per set, columns parse correctly.
- [ ] **Update**: deploy a change, open the app. The “Update available” prompt appears; tapping it loads the new version.
- [ ] **Dark/light**: switch iOS appearance. The app follows.

## Decisions and assumptions

I made these choices without asking. Change them if they don't fit.

**Schedule**
- Weekdays come from the plan (`weekday` per day: 1 = Mon … 7 = Sun), so the mapping is editable. A day can be unassigned and picked manually.
- The week runs Monday–Sunday. A planned day is *done* if a session for it exists anywhere in that week. Doing Monday's workout on Tuesday via “Do it today instead” clears Monday's banner. Tuesday's own workout is still shown.
- “Skip it” records a skip for that day in that week only.
- On Sunday, missed days from the week are still offered.
- A workout left unfinished on an earlier date shows a banner on Today (Resume / Mark finished). The Log tab always opens the unfinished workout.

**Exercises and history**
- Each plan exercise has a slot `id` and a `movementId`. Slots that are the same movement on different days share a `movementId` (Lateral Raise on Push A and B, calf raises, pull-up negatives), so history, pre-fill and charts combine. The plan editor has a “History & progress shared with” picker.
- Every logged exercise stores a snapshot of name, muscle, targets, rest and equipment. Renaming, editing or deleting plan exercises never changes or breaks old logs, and weekly sets use the muscle at the time of logging.
- Equipment type (barbell / EZ bar / dumbbell / bodyweight) drives step sizes and caps. EZ bar uses the barbell step and the 60 kg cap. Push-ups, pull-up negatives, sliding leg curls, single-leg glute bridges, dead bugs, crunches and side planks are bodyweight.
- Leg days avoid hip hinges and loaded spinal flexion (back issues): the barbell Romanian deadlift became a sliding leg curl, barbell rollouts became dead bugs (Legs A), and the single-leg dumbbell RDL became a single-leg glute bridge (Legs B). Saved plans are updated once on the next launch (`PLAN_FIXES` in `src/domain/seed.ts`); past logs keep their old names.
- Exercises with “16kg” in the name start pre-filled at 16 kg. Others start at 0 kg the first time.
- “Push-Ups: max” is stored as AMRAP. Its progression hint is “beat your total reps”.
- Side plank seconds go in the reps field. Exercises whose unit note contains “sec” label it *Seconds* and step by 5.

**Logging**
- Pre-fill order: last working set in this session → first working set of the last session → plan start weight and bottom of the rep range.
- The previous session's progression hint shows on the first set, with a one-tap “Use 42.5 kg” button when it says to add weight.
- The rest timer stores an end timestamp in `localStorage` and computes `endsAt − Date.now()` on every tick and on `visibilitychange`, so it's correct after lock, app switch or kill. Warm-up sets rest at most 60 s. When it hits zero an alarm rings (loud pulses every 1.2 s, plus a Stop bar on every screen) until you tap Stop, Dismiss or Skip, start the next rest, or 5 minutes pass. It plays like media (`navigator.audioSession`, iOS 17+), so the silent switch doesn't mute it. iOS doesn't allow background sounds or notifications from a web app, so the screen stays awake while a rest runs and the alarm only rings while the app is on screen.
- Every set is written to IndexedDB in its own transaction as soon as you tap *Log set*.

**Progression (double progression)**
- Counts working sets at the heaviest weight logged. If at least the planned number of sets all reach the top of the rep range, it suggests weight + the exercise's increment hint (2.5 kg barbell, 1 kg dumbbell), capped at 60 kg barbell / 16 kg dumbbell. Both caps are editable in Settings.
- At the cap, it suggests tempo (3 s down, 1 s pause), single-arm/single-leg variants, or rest-pause instead.
- Fewer than the planned sets: “complete all sets first”. Otherwise: “keep the weight, add reps”.

**Analytics**
- Hard sets = all non-warm-up sets.
- e1RM uses Epley: `w × (1 + reps/30)`, and 1 rep = the weight itself.
- PRs compare against all earlier sessions, so the first session is a baseline, not a PR. Weighted lifts report weight/e1RM/volume PRs; bodyweight lifts report rep PRs.
- Body weight keeps one entry per day. The 7-day average is the mean of entries in the trailing 7 calendar days. The weekly rate compares the latest 7-day average with the one ~7 days earlier, scaled to kg/week. It flags loss faster than 1.2 kg/week (editable).
- Cardio is one entry per day (ride minutes, km, steps).

**Backup / restore**
- The backup is JSON with `format`, `schemaVersion`, `appVersion`, `exportedAt` and all tables. File name: `workout-backup-YYYY-MM-DD-HHMM.json`.
- *Back up now* uses `navigator.share({ files })`. If Safari says the tap “expired” during file preparation, the button turns into *Share file* for a second tap. If file sharing is unsupported, it downloads instead.
- Restore validates the format marker, schema version (rejects backups from a newer app) and the shape of every record, then shows counts and date range.
- *Merge* unions workouts, body weight, cardio and skips by id; **local wins** on conflicts. It keeps the local plan and settings.
- *Replace all* wipes and replaces everything, but keeps the newer `lastBackupAt`.
- A safety backup is offered before every restore; the restore button stays disabled until you make one or explicitly skip it.

**Platform**
- `HashRouter`, so GitHub Pages needs no SPA fallback, plus a Workbox `navigateFallback` for offline.
- The service worker uses `registerType: 'prompt'` with no `skipWaiting`/`clientsClaim`, so updates never apply silently.
- `navigator.storage.persist()` is called on every start.
- Pinch zoom is left enabled for accessibility. Zoom-on-focus is prevented by 16 px inputs, double-tap zoom by `touch-action: manipulation`, and bounce by `overscroll-behavior: none` with a fixed body and a scrolling `<main>`.
- Charts are hand-rolled SVG (no chart library), which keeps the bundle small and fully offline.

## Architecture

```
src/
  domain/          Pure TypeScript, no DOM/React. Unit-tested.
    types.ts         Data model
    seed.ts          Default plan, targets, settings, rules
    dates.ts         Local-calendar date helpers (YYYY-MM-DD)
    schedule.ts      Weekday → plan day, missed days, today status
    progression.ts   Double progression with caps and alternatives
    history.ts       Last performance, pre-fill, session creation
    analytics.ts     Volume, e1RM, weekly sets, PRs, body weight, cardio, calendar
    backup.ts        Backup format, validation, migration, preview, merge/replace
    csv.ts           CSV export
  db/
    db.ts            Dexie schema (versioned)
    repo.ts          All reads/writes; atomic per-set updates; export/restore
  ui/              React screens and components
    hooks.ts         Live queries, wake lock, rest timer store, today
    components.tsx   Stepper, fields, sheet, rest timer, hint, icons
    charts.tsx       SVG line/bar/target charts
    screens/         Today, Logger, LogIndex (history + summary), Analytics,
                     PlanEditor, Settings, Backup, ThemeSettings (accent override)
  styles/
    tokens.css       Design tokens (colour, type, spacing, radii)
    base.css         Components, built only on tokens
tests/             Vitest: schedule, progression, analytics, backup round-trip (incl. IndexedDB via fake-indexeddb)
```

### Changing the database schema

1. In `src/db/db.ts`, add a new `this.version(N).stores({...}).upgrade(tx => ...)` block below the existing one. Never edit old version blocks.
2. Bump `SCHEMA_VERSION` in `src/domain/backup.ts` to `N`.
3. Add a step in `migrateBackup()` so older backup files still restore.
4. Add a test.

### Visual design

Chalk: monochrome. Chalk white (`#f4f4f0`) on pure black (`#000000`) in dark mode, near-black on light grey in light mode, with neutral grey surfaces and rounded, borderless panels. Colour appears only where it means something: red for failure, amber when rest is over or something needs attention, green for cardio. Primary buttons are white in dark mode and black in light mode. The app icon is a chalk-white dumbbell on black.

The layout reads like a training notebook rather than a dashboard:

- **Type:** Archivo, self-hosted (one ~90 KB variable font, SIL OFL, precached so it works offline). Text uses normal width; weights, reps, timers and stats use the condensed width, which is the one loud element in the UI.
- **Today:** the day name, a Mon–Sun week strip (done, in progress, missed, skipped, rest), then one table of exercises with the target on the right and last time's numbers under it. Ride, steps and body weight are three tiles that open a sheet. "Train a different day" and the training rules also open sheets.
- **Logging** is full-screen (no tab bar). Sets are rows in a table beside last time's set at the same position; the next set is highlighted and shows what you're about to log. Steppers, toggles, undo, the rest timer and Log/Prev/Next sit in a dock at the bottom of the screen. A bar of segments at the top shows progress per exercise; tap one to jump. The rest timer is always in the dock: it starts by itself after each set (if enabled), or tap Start to run this exercise's rest. If you leave the logging screen while resting, a countdown banner sits above the tab bar and takes you back to that exercise; the alarm rings wherever you are in the app.
- **Summary and history** use the same table rows; history is grouped by month.
- **Settings** are grouped sections with switches, like iOS Settings.

### Restyling

All colours, fonts, sizes, spacing and radii are CSS custom properties in `src/styles/tokens.css`. Settings → Appearance can override individual tokens at runtime. Components in `base.css` use only tokens.
