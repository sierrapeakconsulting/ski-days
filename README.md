# Ski Days

A phone app for logging family ski days (Sarah, Dave, Terra, Vander · Downhill or XC) and tallying them by season.

## How it's built (the architecture)

```
 Your phone                         GitHub (free)                 Supabase (free)
┌──────────────────────┐   loads   ┌──────────────────┐          ┌───────────────────────┐
│ Home-screen app      │ ◄──────── │ GitHub Pages     │          │ Login (Auth)          │
│  index.html / app.js │           │ hosts the files  │          │ Database (Postgres)   │
│  outbox + cache      │ ────────────────────────────────────────►│  ski_days, ski_outings│
└──────────────────────┘   reads/writes over the internet (API)  │  security rules (RLS) │
                                    ┌──────────────────┐  ping   │  heartbeat + ping()   │
                                    │ GitHub Actions   │ ──────► │                       │
                                    │ every 3 days     │         └───────────────────────┘
                                    └──────────────────┘
```

| Layer | What it is here | Why |
|---|---|---|
| **Frontend** | `index.html`, `styles.css`, `app.js` | The screens. Runs entirely in your phone's browser. |
| **Config** | `config.js` | Settings kept apart from code: database address, key, family names, season start. |
| **Hosting** | GitHub Pages | Free static web hosting. Gives the app a web address. |
| **Database** | Supabase (Postgres) | Your data lives off the phone, so a lost phone loses nothing. |
| **Auth + security** | Supabase login + Row Level Security | The app key is public by design; the database only lets a signed-in user read or write. |
| **Offline** | Outbox in `app.js` + `sw.js` | Ski areas have bad signal. Saves land on the phone first and sync when signal returns. The service worker keeps the app's files on the phone so it opens offline. |
| **Scheduled job** | `.github/workflows/keep-alive.yml` | Pings the database every 3 days so the free project isn't paused. |

**Data model:** two tables.
- `ski_days` — who skied: one row per person per day (`ski_date`, `person`, `activity` = `downhill` or `xc`). A person can have only one entry per day, so re-saving a day updates it rather than duplicating it.
- `ski_outings` — about the day: one row per day (`resort`, `powder`, `note`). Kept separate because these describe the day, not each person.

Anything you'll want to count (resort, powder) is its own field; everything else goes in the free-text note. "With or without kids" isn't stored at all; it's worked out from who skied.

## Setup (about 20 minutes, one time)

### 1. Supabase: create the database
0. **Coming back after a break?** Open your project in Supabase. If it says **Paused**, tap **Restore project** and wait a few minutes.
1. In Supabase, create a **New project** named `ski-days`. Pick a region near you (West US). Save the database password somewhere; the app doesn't use it.
2. Open **SQL Editor → New query**, paste all of `supabase/schema.sql`, and tap **Run**. You should see "Success." It's safe to run again if you're not sure whether you already did.
3. **Authentication → Users → Add user → Create new user**: enter your email and a password, and tick **Auto Confirm User**. This is the login you'll use in the app.
4. **Important:** go to **Authentication → Sign In / Providers** and turn **off** "Allow new users to sign up". Otherwise a stranger could create their own login and see your data.
5. Find your **Project URL** and **publishable key** (in **Project Settings → API Keys**, or the **Connect** button). Keep that page open.

### 2. GitHub: put the app online
1. Create a **New repository** named `ski-days`, set to **Public**, and tick **Add a README** so it isn't empty.
2. **Add file → Upload files**, then select every file in the folder: `index.html`, `styles.css`, `app.js`, `config.js`, `sw.js`, `manifest.webmanifest`, `icon-192.png`, `icon-512.png`, `README.md`. Tap **Commit changes**.
3. Open `config.js` on GitHub, tap the pencil (edit), paste your Project URL and publishable key between the quotes, and commit.
4. **Settings → Pages**: under "Build and deployment," choose **Deploy from a branch**, branch **main**, folder **/ (root)**, then **Save**. After a minute or two, your app is live at `https://YOUR-USERNAME.github.io/ski-days/`.

### 3. Keep-alive job
1. **Add file → Create new file**. Name it exactly `.github/workflows/keep-alive.yml` (the slashes create the folders) and paste in the contents of that file. Commit.
2. Go to the **Actions** tab, open **Keep Supabase awake**, tap **Run workflow**, and check that it turns green.

### 4. On your phone
1. Open your app's address in **Safari**, tap **Share → Add to Home Screen**.
2. Open it from the home-screen icon and sign in once. (The home-screen app keeps its own login, separate from Safari.)

## Using it
- **Log:** opens on today. Tap **Everyone Downhill** or **Everyone XC**, adjust anyone who did something different or stayed home (—), optionally tap a resort, **Powder day**, or type a note, then **Save**. Use ‹ › to log a past day.
- **Tally:** per-person counts by season (Jul–Jun) or calendar year, powder days, Dave with/without kids, days by resort, plus **Download as spreadsheet**.
- **History:** every logged day with resort, ❄️ and note; tap one to edit it.
- An orange **"waiting to sync"** badge means saves are on the phone but haven't reached the database yet. They send automatically when you have signal.

## Changing things later
- **Add or rename a person:** edit `people` in `config.js`. Past rows keep the old name, so rename with care.
- **Resort buttons:** edit `resorts` in `config.js`. A resort typed under "Other…" becomes a button automatically.
- **Season dates:** edit `seasonStartMonth` in `config.js`.
- **App not showing an update?** Close and reopen it twice. The first open fetches the new files, and the next open uses them.
