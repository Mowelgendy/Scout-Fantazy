# Scout Fantazy (project handoff)

Fantasy-league style points app for a scout group (~40 equipiers, 6 leaders, Egypt).
Owner: Mohamed (computer engineer, learning while building; wants step-by-step, phase by phase, direct and structured).

## Stack (free tiers, no custom backend)
- Static HTML/JS (vanilla) hosted on Cloudflare Pages, deployed from this private GitHub repo.
- Supabase (project "Fantazy Ardents", West EU): Postgres 17, Auth, PostgREST, Storage (private photo bucket).
- Project URL: https://dbmgogjchgwhwumvcegm.supabase.co
- Publishable key (public by design, safe in the page): sb_publishable_Z4NXR2Ck11kb0g74XMzF-g_zdM9IYJ1
- NEVER put the secret / service_role key in this repo or the page.

## Decisions
- No patrols/teams. Individual ranking only. Grades: '6ème primaire', '1ère préparatoire', '2ème préparatoire'.
- Two shared logins: one for all equipiers (read-only), one for all leaders (read/write). Accounts are created by hand in the Supabase dashboard (auto-confirm), no signup flow.
- Equipier side shows: photo, name, age, birth date, school, grade, own phone, description, attendance COUNTS, rankings.
- Leaders only: father/mother phone, food allergies, medicine, per-day attendance, excuse and late reasons.
- Rankings: "Round of the day" (selectable date) and "Overall", each with a podium (top 3, round photos) and a list. Ties share a rank.
- Attendance is separate: present / absent_excused / absent_unexcused + late flag. A DB trigger creates the attendance award automatically. Lateness has no effect on points.
- Leaders also see upcoming birthdays and equipier counts per grade (click a grade to list them).
- Backups plan (phase 9): weekly GitHub Actions pg_dump, daily keep-alive ping (free plan pauses after 7 days idle), monthly Drive copy, CSV export button, printable emergency sheet.

## Database (done, phases 2-3; all tested)
Tables: equipiers, equipier_private, rules, attendance, attendance_private, awards, leaders.
Views (security_invoker, except attendance_summary): leaderboard, round_points, equipier_profiles, attendance_summary, grade_counts, upcoming_birthdays.
Function is_leader(); trigger attendance_award -> sync_attendance_award().
RLS: members read equipiers/rules/awards; leaders-only: equipier_private, attendance, attendance_private; leaders write everything. anon has no access.
"Automatically expose new tables" is OFF: any new table/view needs explicit GRANTs + RLS policies.
Award notes are visible to equipiers: never put private text in them.
Currently contains FAKE test data (12 equipiers) to delete in phase 9.

## Status
Phases 0-3 done (database + security, tested). Phase 4 done (equipier side: login, ranking, podium, profiles, equipiers; responsive phone + PC). Run locally: `python -m http.server 8000`. Design approved (canvas 'Ardents Fantazy Design'); palette: Ardents orange #FF7900, flame black #1A1411, heart red #A63628, paper #FBF6F0; fonts Barlow Condensed + Inter. Run db/07_round_dates.sql in Supabase (done). Next: deploy to Cloudflare Pages, then phase 5 leader dashboard (responsive).

## Plan (phases)
4 Equipier side | 5 Leader dashboard | 6 Photos | 7 Safety tools + branding (CSV export, emergency sheet, logo/palette, language, real rules) | 8 Deploy (Cloudflare Pages) + phone testing | 9 Backups, keep-alive, delete test data, real data, training.
Reference demo: scout-points.html (approved interactive demo published earlier as an artifact; UI is the design target).

## Decided 2026-11-12
- Interface language: English only (LTR).
- Rules/points: fully editable by leaders in the dashboard (add, edit, deactivate). Ship 5 sample manual rules plus the automatic Attendance rule; real ones get added later.
- Design first: before building the UI, produce the design (Design artifact) from the user's logo, the scout logo and extra elements, and get approval. Do not build screens before the design is approved.

## Open inputs from the user
Logo, scout logo and extra design elements (coming from the user).
