# Ardents Fantazy

A free, fantasy-league style points app for our scout group. Leaders give points for uniform, punctuality, help and good behaviour, and take attendance. Every equipier sees a live ranking on their phone, with a podium for the round and for the whole season.

It runs entirely on free tiers: a static website on Cloudflare Pages and a Supabase database. No server to maintain.

> The screenshots below use made-up demo names. No real equipier data is in this repository.

## Screenshots

### On a phone

| Login | Round of the day | Overall |
|:---:|:---:|:---:|
| <img src="docs/screenshots/01-login.png" width="220" alt="Login screen"> | <img src="docs/screenshots/02-round.png" width="220" alt="Ranking for one meeting, with podium"> | <img src="docs/screenshots/03-overall.png" width="220" alt="Overall ranking with podium"> |

| Equipier profile | Give points (leader) | Attendance (leader) |
|:---:|:---:|:---:|
| <img src="docs/screenshots/04-profile.png" width="220" alt="Equipier profile"> | <img src="docs/screenshots/05-leader-give.png" width="220" alt="Leader gives points to selected equipiers"> | <img src="docs/screenshots/06-leader-attendance.png" width="220" alt="Leader marks attendance"> |

| Edit equipier (leader) | Rules (leader) |
|:---:|:---:|
| <img src="docs/screenshots/07-leader-edit.png" width="220" alt="Edit an equipier, with leaders-only fields"> | <img src="docs/screenshots/08-leader-rules.png" width="220" alt="Edit rules and points"> |

| Home (leader) | Chefs (leader) | Chef page (equipiers) |
|:---:|:---:|:---:|
| <img src="docs/screenshots/12-leader-home.png" width="220" alt="Leader home: reunion date, theme, timetable, notes and chefs attendance"> | <img src="docs/screenshots/13-leader-chefs.png" width="220" alt="Leaders arrange the chefs, with the Chef du Légion pinned first"> | <img src="docs/screenshots/14-chefs-equipier.png" width="220" alt="Equipiers see each chef's photo, role and phone"> |

### On a computer

The same app adapts to wide screens.

<img src="docs/screenshots/09-wide-ranking.png" width="760" alt="Ranking on a computer">

<img src="docs/screenshots/10-wide-leader-give.png" width="760" alt="Leader dashboard on a computer">

<img src="docs/screenshots/11-wide-data-sheet.png" width="760" alt="Printable data sheet">

## What it does

**For equipiers** (one shared login)
- **Round of the day** and **Overall** views, each showing a podium with only the top 3 and their points. Everyone else is listed A to Z, with no rank and no points beside their name
- Points still show inside each equipier's profile (without a rank number)
- Browse all equipiers and filter by grade (6ème primaire, 1ère préparatoire, 2ème préparatoire)
- Profiles with photo, age, school, phone and attendance summary
- **Chef** page: each chef's photo, role and phone (tap to call), with the Chef du Légion pinned first, in the order the leaders chose. Notes and attendance are never shown
- Works on phones and computers
- Arabic and English: text is written and aligned right-to-left or left-to-right automatically, depending on the letters

**For leaders** (one shared leaders login)
- **Home** (opens first): the reunion date with a countdown, the **Chef du Réunion** (the chef chosen for that reunion, different each time), the *Sous Theme* (title of the reunion), a **Reunion description**, **Partie, Jeux, Moyen** (circles you add as you like, each with an optional Material box and an optional Explication box), an editable timetable (a real table: from, to, Charge, Chef du Charge, 12-hour times), **Notes**, the equipiers present, late, excused and absent, and the **Chefs attendance** for the Reunion and for the Preparation day. Everything saves automatically for that reunion date (or with the **Save** button), and past reunions keep their history
- **Export the reunion as an A4 PDF file** (date, Chef du Réunion, Sous Theme, description, timetable, Partie/Jeux/Moyen, notes). It downloads a real PDF named `Reunion-DATE.pdf` with the Légion header, page margins and page numbers, and looks the same on a phone and on a computer
- **Chefs**: photo, phone, role and a private note for each chef, plus attendance statistics (attended, late, excused, absent) for the Preparation day and the Reunion. The **Chef du Légion** is pinned first, has a description instead of a note, and is left out of the attendance count. Arrange the order with the arrows
- **Year plan** (*campagne d'année*): the campaign name and description, 1. Habillage, 2. Sous Thème (Voir, Réfléchir, Agir, Évaluer, each with as many circles as you like, every circle with a Method block and an Explication block), 3. Projects during the year, 4. Plan de rétention, 5. Plan d'augmentation and 6. Plan de motivation des chefs. Circles can be added, reordered with the arrows and removed, and the whole plan downloads as an A4 PDF file (`Year-plan.pdf`)
- **Give points** to several equipiers at once, for any date, with an Undo for mistakes
- **Attendance**: present, excused or absent, plus a late flag with minutes and reason. Present equipiers get the Attendance points automatically
- **Equipiers**: add, edit, deactivate or delete; search; birthdays; photos from the camera, gallery or a computer
- **Leaders-only fields**: parents' phones, food allergies, medicine, excuse and late reasons, and a private note. Equipiers can never see these
- **Rules**: change points, turn rules on or off, add or delete rules. Changing a rule only affects points given from then on
- **Menu order**: Home, Equipiers, Attendance, Give points, Rules, Ranking, Chefs, Year plan, Data export
- **Data export**: a CSV download and a printable data sheet for camps and trips

**For the sub-leader** (a separate, read-only login)
- **Home**: reunion date, Chef du Réunion, Sous Theme, Reunion description, timetable, Partie/Jeux/Moyen and Notes only, with the PDF export
- **Chefs**: photo, name, role, phone and each chef's attendance numbers, never the notes or the Chef du Légion description
- **Year plan**: sections 1 to 5, without the Plan de motivation des chefs
- Nothing can be edited, and every other page sends the sub-leader back to Home. The limits are enforced in the database, not just hidden on the page

## How points work

- Each rule has a name and a number of points (it can be negative).
- Giving a rule stores the points at that moment, so editing a rule later never changes the past.
- Attendance is its own system. Marking someone present creates an Attendance award from the active Attendance rule. Lateness does not change points.
- A round is one meeting date. "Round of the day" ranks the points given on that date. "Overall" ranks everything. Leaders see the full ranking with every rank and total; equipiers see the podium only.

## Privacy and security

The website itself is public code, so security lives in the database:

- **Row Level Security** on every table. Equipiers can read names, grades and points. Only the leaders account can write anything or read the private tables
- Anonymous visitors get nothing
- Photos are in a **private** storage bucket and shown through short-lived signed links, so only logged-in people can see them
- The browser only ever holds the Supabase *publishable* key. The secret key is never used or stored here
- Private fields are in a separate table (`equipier_private`) that equipiers cannot read, instead of hidden fields in a shared one
- Home and the full chef records (`chefs`, `reunions`, `timetable_rows`, `chef_attendance`) are leaders-only. Equipiers read chefs only through a small view (`chef_directory`) that exposes just name, role, phone, photo and order
- The **Year plan** tables (`year_plan`, `year_plan_items`) are leaders-only too
- The **sub-leader** is listed in a private `subleaders` table and gets read-only access to the reunion, timetable and year plan (without the motivation circles), plus two limited chef views (`chef_sub_directory`, `chef_sub_attendance`) that leave out notes and descriptions

## Tech

- Plain HTML, CSS and JavaScript, no build step
- [Supabase](https://supabase.com): Postgres, Auth, Row Level Security, Storage
- [Cloudflare Pages](https://pages.cloudflare.com): hosting, redeployed automatically on every push
- GitHub Actions: weekly database backup and a daily keep-alive

## Project structure

```
index.html          page shell
css/style.css       all styles (phone first, wide-screen layout from 900px)
js/config.js        Supabase address and publishable key
js/rtl.js           automatic right-to-left / left-to-right text for Arabic and English
js/pdf.js           builds the A4 pages and saves them as a real PDF file (same on every device)
js/app.js           login (equipier, leader, sub-leader), ranking, equipier list, profiles, chef page
js/leader.js        leader dashboard (home, chefs, year plan, give points, attendance, equipiers, rules, data export) and the read-only sub-leader view
vendor/             Supabase client, html2canvas and jsPDF (PDF export), copied here so there is no CDN dependency
assets/             logos
db/                 SQL scripts, run in order in the Supabase SQL Editor (12 Home and Chefs, 13 theme, 14 Chef du Légion, 15 chef directory, 16 and 17 Year plan, 18 sub-leader, 19 reunion description, 20 chef of the reunion, 21 Partie/Jeux/Moyen)
docs/screenshots/   images used in this README
.github/workflows/  backup.yml and keepalive.yml
```

## Running your own copy

1. Create a Supabase project, then run the scripts in `db/` in numeric order in the **SQL Editor**.
2. In **Authentication, Users**, create two accounts with *Auto confirm* on: one shared login for equipiers and one for leaders. Add the leaders account to the `leaders` table.
   For a sub-leader, create a third account the same way, run `db/18_subleader.sql`, then add it to the `subleaders` table: `insert into public.subleaders (user_id) select id from auth.users where email = '...';`. The sub-leader signs in from the Leader tab.
3. Put your project address, publishable key and the equipiers login email in `js/config.js`.
4. Push the repo to GitHub, then in Cloudflare create a **Pages** project from it. Leave the build command empty and use the repository root as the output directory.
5. Optional, for backups: add a repository secret `SUPABASE_DB_URL` (the *Session pooler* connection string) and keep the two workflows in `.github/workflows/`.

## Backups

- **Weekly**: every Friday GitHub dumps the database and keeps the file for 90 days (Actions tab, then the run, then Artifacts)
- **Daily keep-alive**: calls a tiny `ping()` function so the free Supabase plan does not pause the project
- Photos are not part of the dump. Re-upload them if they are ever lost
- Keep a **backup branch** as a safety net: `git push origin main:backup-YYYY-MM-DD` saves the last committed version, and `git checkout backup-YYYY-MM-DD -- .` restores it if a change goes wrong
- Backups contain private data. Keep the repository private and delete downloaded copies when done

## Making changes

Edit the files, then `git add -A`, `git commit` and `git push`. Cloudflare redeploys by itself in about a minute. Data changes (points, equipiers, rules) save straight to the database and need no deploy.

---

Built for the Ardents Toujours scout group by Mohamed.
