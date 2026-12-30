# Pro Shop Schedule

A staff scheduling app for the pro shop. Staff open the link on any phone with no sign-in, tap their name once, and see their shifts, lunch times and who they're working with. They can ask for swaps, time off or open shifts. Managers sign in with a password to edit the schedule and approve requests, and every change shows up for everyone right away.

- **Frontend:** React (Vite), hosted on Netlify
- **Backend:** Supabase (Postgres database, manager sign-in, live updates)

The total setup takes about 20 minutes, with no coding.

---

## 1. Set up Supabase (about 10 min)

1. Go to [supabase.com](https://supabase.com), sign up, and click **New project**. Pick a name (e.g. `proshop-schedule`), set a database password (save it somewhere), and choose the region closest to you.
2. When the project is ready, open **SQL Editor → New query**.
3. Open `supabase/schema.sql` from this folder, paste the whole thing in, and click **Run**. It should say "Success".
4. Make a new query, paste in all of `supabase/seed.sql`, and click **Run**. This loads your 14 staff, the shift times and lunch slots, and the December 2026 schedule.
5. Make a new query, paste in all of `supabase/managers.sql`, and click **Run**. This marks JLee (Jenny), STaylor (Shaw) and EKeeler as the managers. Then do the same with `supabase/rules.sql` (standing scheduling rules) `supabase/stations.sql` (mid shifts and stations) and `supabase/leads.sql` (who can take Open 1 and Close 10).
6. **Create the manager passwords.** Open **Authentication → Users → Add user → Create new user**. Enter the manager's email and a password, tick **Auto Confirm User**, and click **Create user**. Do this for each of the three emails. To reset a password later, delete the user here and create it again.
7. **Turn off sign-ups.** Open **Authentication → Sign In / Providers** and switch off **Allow new users to sign up**. This keeps anyone else from creating an account.
8. Click **Connect** at the top of the project and copy two values for the next step:
   - **Project URL**, which looks like `https://abcd1234.supabase.co`. Copy only that part, with nothing after `.co`.
   - **Publishable key** (`sb_publishable_…`) or the legacy **anon public** key. This one is safe to put in the website. Never use the `service_role` or `sb_secret_` key there.

## 2. Deploy to Netlify (about 5 min)

**Option A: drag and drop (no GitHub needed)**

1. Install [Node.js](https://nodejs.org) (the LTS version) on your computer.
2. In this folder, copy `.env.example` to a new file named `.env` and paste in your two Supabase values.
3. Open a terminal in this folder and run:
   ```
   npm install
   npm run build
   ```
4. Go to [app.netlify.com/drop](https://app.netlify.com/drop) and drag the new **`dist`** folder onto the page. You'll get a live link right away.

**Option B: connect GitHub (recommended, because it updates automatically)**

1. Put this folder in a GitHub repository.
2. In Netlify: **Add new site → Import an existing project →** pick the repo. Netlify reads the build settings from `netlify.toml`.
3. Before deploying, open **Site configuration → Environment variables** and add:
   - `VITE_SUPABASE_URL` = your Project URL
   - `VITE_SUPABASE_ANON_KEY` = your anon public key
4. Deploy. Every time you push a change to GitHub, the site rebuilds.

## 3. Share it with staff

Send staff the Netlify link. The first time they open it, they tap their name, and their phone remembers it.

**Save it to the home screen.** Open the link on the phone, then use Share → **Add to Home Screen** (iPhone) or ⋮ → **Add to Home screen** (Android). It then opens like an app.

---

## How it works

| Who | Can do |
|---|---|
| Anyone with the link (staff) | See the full schedule (names and shifts, never emails). Send swap, time-off and pickup requests. No sign-in. |
| Managers (signed in) | Everything above, plus edit any shift, edit day events and closures, approve or deny requests, add or remove staff, and create new months. |

These rules are enforced by the database (Supabase row-level security), not just hidden in the app. Without a manager password, nobody can change the schedule.

**Keep in mind:** because staff don't sign in, anyone who has the link can see the schedule, and could send a request under someone else's name. Requests only change anything once a manager approves them, so check that a request makes sense before approving it.

**Adding a manager later:** Month tab → Staff → tap their name (or *Add a person*) → set the role to Manager and enter their email. Then create their password in Supabase under **Authentication → Users**.

**Approving requests:**
- **Swap:** the two people's shifts on that day trade places.
- **Time off:** the person is set to Off, and their shift is listed as **needing cover**.
- **Pickup:** someone who is off that day offers to take a shift that needs cover. On approval, they get it.

**Conflict checks:** the Month tab lists every double-booked slot and every shift without a slot number, and outlines them in red on the grid.

**Building a month:**
1. Month tab → *Start a new month*. It's created as a **draft**, so staff can't see it yet.
2. Fill in Jenny's and Shaw's shifts by hand (they aren't in the equal share).
3. Click **Fill draft…**. Set how many opens and closes each weekday needs (it starts from last month's pattern; change it as daylight and staffing change), then fill. It never overwrites a shift that's already set, follows everyone's rules, skips approved time off, and evens out shifts week by week and then across the month.
4. Adjust by hand. The grid shows a **Week** count row after each week and a **Month** row at the bottom; counts outside the even range are highlighted. Cells that break someone's rule get an amber outline and are listed under "things to fix". You can still keep a rule break when you need to.
5. Click **Publish**. Staff see it right away.

**Printing or sharing:** on a published month, the Month tab has **Download Excel** and **Download calendar** buttons (staff and managers). The Excel file prints landscape on one page, with shift times and lunch order at the bottom. The calendar file (.ics) has one event per shift, titled with the person's name and timed from the shift (e.g. Open 1 = 6:00 AM–2:00 PM), plus all-day events for tournaments and closures.

**Shifts:** opens run 6:00–2:00, mids 8:00–4:00 and closes 9:00–5:30. The shift number sets lunch order: lunches go out two at a time, 45 minutes apart. **O1 runs the golf shop opening procedure and C10 runs the closing procedure**; anyone unticked for "Can run the opening or closing procedure" (Jeremy and Abelino) is never placed on them.

**Stations are switched off for now.** The station setup is still saved (`shift_types.station_am` / `station_pm`). To bring stations back, set `SHOW_STATIONS = true` in `src/lib/schedule.js` and rebuild.

**Checks on every day:** nobody over 5 days in a week, at least 4 closers, no more than 2 people at lunch at the same time, nobody on O1 or C10 who can't run those procedures, and everyone's personal rules. Anything off shows up under "things to fix".

**Requests for upcoming schedules** (Requests tab → *Add request*, managers only): when someone asks for days off, a week off, or only opens or only closes on certain days, add it here, even before that month exists. Fill draft follows these requests, the grid shows requested days off as striped cells, and any shift that goes against a request is listed under "things to fix".

**Scheduling rules** (Month tab → Staff → tap a name): days off every week, opens only / closes only, which stations they can work, and whether they count toward the equal share. Current rules: Jeremy and Abelino work opens only, never O1 or C10, with Sundays off; Shaw has Wednesdays off; Jenny and Shaw aren't in the equal share.

## Staff photos

Managers add a photo from Month → manager tools → tap a person → **Add photo**. Staff (who don't sign in)
can see photos on the Day view but can't upload or change them. One-time setup: run
`supabase/photos.sql` in The Quarry's Supabase project (SQL Editor). Until then the app works as before,
without photos.

## Changing shift times or lunch slots

Edit the `shift_types` table in Supabase (**Table Editor → shift_types**). Changes show up in the app right away.

## Run it on your own computer

```
cp .env.example .env    # then fill in your two values
npm install
npm run dev             # opens at http://localhost:5173
```

## Files

```
supabase/schema.sql    tables, security rules, approval logic, live updates
supabase/seed.sql      staff, shift times, December 2026 schedule
supabase/managers.sql  which emails are managers
supabase/rules.sql     standing scheduling rules (days off, opens/closes only, equal share)
supabase/stations.sql  mid shifts and the station for each shift number (stations hidden for now)
supabase/leads.sql     O1 / C10 lead shifts and who can't take them
src/App.jsx            manager sign-in, name picker, header, tabs
src/views/             My shifts, Day, Month, Requests, Login, dialogs
src/lib/               date and shift helpers, rules and Fill draft, data loading and live updates
netlify.toml           build settings for Netlify
```

## Known issues in the December data

These were loaded exactly as they appear in the PDF, so they show as conflicts in the app until a manager fixes them:

- Double-booked: Dec 6 Open 3, Dec 9 Open 5, Dec 19 Open 1, Dec 22 Close 8, Dec 23 Open 2, Dec 26 Close 10, Dec 28 Close 9, Dec 29 Close 10
- No slot number: Abelino is just "Open" from Dec 21 on, and Jeremy is just "Close" on Dec 23
