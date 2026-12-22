# Connect the sample Supabase backend

This is the step-by-step for Kevin. The app already syncs when two environment variables are set. With both left empty, it stays exactly as it is now: everything on the phone, nothing sent to a server.

The database in this repository is for the **labelled Lodwar sample only**. Do not load real TUWASCO records, staff names, customer names, account numbers or national ID numbers until TUWASCO has a data processing agreement under Kenya’s Data Protection Act 2019.

## What you have to do yourself

Nobody else can do these. They need your Supabase and GitHub accounts.

1. Create a free Supabase project and choose the region.
2. Run the migrations, then the sample seed.
3. Create the staff users (or keep the three sample logins below for a demo).
4. Add two GitHub Actions secrets, and the same two values as GitHub Pages environment variables, so a published build can sign in.
5. Do not put the service role key in GitHub, in Pages, or in the app.

The anon key is the public browser key. The service role key bypasses row level security. It stays in the Supabase dashboard.

## 1. Create the project

1. Sign in at [supabase.com](https://supabase.com) and create a project. The free tier is enough for this sample.
2. Choose the region deliberately. Prefer a region you can name in the processing note (for example EU). Do not accept a United States default without deciding it. Kenya’s Data Protection Act 2019 restricts transfer of personal data outside Kenya unless a safeguard is in place. This sample has no personal data, but the region you pick is the one a later live system would inherit. The later option is to self-host Supabase on a server TUWASCO controls, using the same `supabase/` migrations.
3. In Authentication → Providers → Email, leave email login on. Turn **off** public sign-up so strangers cannot create accounts. For a demo, you can leave “Confirm email” off so a password login works immediately. For anything beyond the sample, turn confirmation on.
4. In Authentication → URL configuration, set the Site URL to the Pages address (`https://kevinlo44-sys.github.io/turkana-water-platform/`) when you publish, or `http://127.0.0.1:5173` while you are on a laptop. Add the same address under redirect URLs. The app uses a hash for its pages (`/#/faults`) and the sign-in link uses the query string, so the Site URL should not include `#`.

## 2. Run the migrations and the sample seed

The SQL lives in `supabase/migrations/` and `supabase/seed.sql`. The seed is generated from `src/sample/lodwar.ts` (`npm run db:seed-sql` rewrites it). It loads zones, assets, faults, production readings, balances and permits, and nothing else.

**From your laptop** (Supabase CLI installed, and the project linked):

```bash
supabase link --project-ref YOUR_PROJECT_REF
supabase db push
```

Then open the Supabase SQL editor and run `supabase/seed.sql` once. `db push` applies migrations. It does not load the seed onto the hosted database.

**Or paste both files into the SQL editor**, migration first, then seed.

The seed creates three sample accounts. The password for each is `sample-password`. The addresses use `.invalid`, so they cannot receive real mail:

| Email | Role |
| --- | --- |
| manager@sample.invalid | manager |
| field1@sample.invalid | field_staff |
| field2@sample.invalid | field_staff |

A manager can read and edit every row. Field staff can read every row, and can create and edit only the faults, production readings and payments they created. Field staff can add and update pump status records. Only managers can approve, merge or reject SMS reports. Anonymous requests get nothing. Deletes are soft (`deleted_at`). `updated_at` decides which copy wins when two phones edit the same record.

Photos go in the private Storage bucket `fault-photos`, not in the fault row.

## 3. Create real users later

When TUWASCO is ready for named accounts, still do not type personal operational data into this project.

1. Authentication → Users → Add user. Use the person’s work email and a password, or invite them.
2. Table Editor → `profiles`. Set `role` to `field_staff` or `manager`. New users become `field_staff` unless you set the role.
3. Turn public sign-up off if it is not already.

Magic-link sign-in is on the same screen as the password form (“Email me a sign-in link”). It only works for an email that already has an account when public sign-up is off.

## 4. GitHub secrets and Pages

The browser build reads only:

- `VITE_SUPABASE_URL` — Project Settings → API → Project URL
- `VITE_SUPABASE_ANON_KEY` — Project Settings → API → `anon` `public` key

In the GitHub repository: Settings → Secrets and variables → Actions → New repository secret. Create those two names. The Pages workflow passes them into `npm run build` when it deploys `main`. If the secrets are missing, the published site stays local-only, which is safe.

For a laptop demo of the connected app, copy `.env.example` to `.env.local` and fill the same two values. Do not commit `.env.local`.

Restart `npm run dev` after changing the file. The sign-in screen appears only when both values are set. A second banner then says the connected server holds the Lodwar sample only.

## 5. What the phones do

Signed-in phones keep the on-device copy and queue edits. When the signal returns, the app pulls changes since the last sync, then sends the queue. The later `updated_at` wins. The losing edit is listed under Conflicts on Data tools, with both times. Sync now shows the last sync time, the pending count and any errors. A failed send is retried with a short backoff. Fault photos upload to Storage.

The Field / Manager switch in the header is still only a layout switch. The account role is what the database enforces.

## Data-protection position

- This backend is for sample data. The banner in the app says so.
- Do not upload a real TUWASCO extract, a staff list, a customer list or photographs of people.
- Hosted Supabase is a processor. Using it for personal data needs a processing agreement, a chosen region, and a lawful basis under the Data Protection Act 2019. Until that agreement exists, keep real records off this project.
- A later deployment can self-host the same migrations on a server TUWASCO runs, so the data stays on infrastructure the utility controls. That is the path if a foreign region is not acceptable.
- The anon key is public by design. Row level security is what stops a signed-out visitor reading rows. Never ship the service role key.

## Check it locally

GitHub Actions starts the Supabase CLI on every pull request, applies the migrations and seed, then checks that field staff cannot edit another person’s fault, that an anonymous request cannot read the sample burst, and that two browsers can sync one new fault. You do not need Docker on your own machine to use the hosted project.
