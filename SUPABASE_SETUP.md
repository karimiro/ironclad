# Account & cloud sync setup (Supabase + Google)

Ironclad works fully without an account. This guide adds **optional** sign-in
with Google or a one-time email link, plus a private cloud backup that follows
you across devices.

You only do this once. Total time: about 15 minutes.

- [ ] 1. Create a Supabase project
- [ ] 2. Create the database table
- [ ] 3. Turn on Google sign-in
- [ ] 4. Allow your app URLs
- [ ] 5. Add the two values to the app
- [ ] 6. Test it
- [ ] 7. Add the same values to Vercel

> **What is safe to share?** The two values you put in the app
> (`VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`) are public by design. They
> are protected by Row Level Security: each account can only read and write its
> own row. Never put the `service_role` / secret key in the app or in the repo.

---

## 1. Create a Supabase project

1. Go to [supabase.com](https://supabase.com) and sign in.
2. Click **New project**.
3. Pick an organization, a name (for example `ironclad`), a strong database
   password (save it somewhere safe) and the region closest to you.
4. Wait a minute or two until the project finishes provisioning.

## 2. Create the database table

1. In your project, open **SQL Editor** in the left sidebar.
2. Click **New query**.
3. Open [`supabase/schema.sql`](./supabase/schema.sql) from this repo, copy all
   of it, paste it into the editor and press **Run**.
4. You should see "Success. No rows returned". Running it again is safe.

This creates `public.tracker_states` with Row Level Security, so a signed-in
user can only access their own snapshot.

## 3. Turn on Google sign-in

Skip this step if you only want email links. Email sign-in works without any of
this once step 2 is done.

### 3a. Google Cloud — create the OAuth client

1. Open [console.cloud.google.com](https://console.cloud.google.com) and create
   a project (or select an existing one).
2. Go to **APIs & Services → OAuth consent screen**:
   - User type: **External**.
   - App name: `Ironclad`, your email as support email, your email as developer
     contact.
   - Scopes: keep the defaults (`email`, `profile`, `openid`).
   - Test users: add your own Google address while the app is in testing mode.
3. Go to **APIs & Services → Credentials → Create credentials → OAuth client ID**:
   - Application type: **Web application**.
   - Name: `Ironclad web`.
   - **Authorized redirect URIs** — add exactly this, replacing `<project-ref>`
     with your Supabase project reference (the part before `.supabase.co` in
     your project URL):

     ```
     https://<project-ref>.supabase.co/auth/v1/callback
     ```

   - Click **Create** and copy the **Client ID** and **Client secret**.

### 3b. Supabase — paste the client into the Google provider

1. In Supabase, go to **Authentication → Sign In / Providers → Google**.
2. Turn **Enable Sign In with Google** on.
3. Paste the **Client ID** and **Client secret** from Google.
4. Click **Save**.

## 4. Allow your app URLs

Supabase only sends people back to URLs you allow.

1. In Supabase go to **Authentication → URL Configuration**.
2. **Site URL**: your main address, for example
   `https://ironclad-yourname.vercel.app` (or `http://localhost:5173` while
   testing).
3. **Redirect URLs** — add each one you use, one per line:

   ```
   http://localhost:5173
   http://localhost:5173/
   http://localhost:4173
   http://localhost:4173/
   https://your-app.vercel.app
   https://your-app.vercel.app/
   ```

   Vercel preview deployments use URLs like
   `https://ironclad-git-branch-yourname.vercel.app`. Add any preview URL you
   want to sign in from, or add a wildcard such as
   `https://ironclad-*.vercel.app/**`.

4. Click **Save**.

## 5. Add the two values to the app

1. In Supabase go to **Project Settings → API**.
2. Copy the **Project URL** and the **anon / publishable key**.
3. In the project folder, copy `.env.example` to `.env` and fill it in:

   ```dotenv
   VITE_SUPABASE_URL=https://<project-ref>.supabase.co
   VITE_SUPABASE_ANON_KEY=<the long anon / publishable key>
   ```

4. Restart the dev server (`npm run dev`). Vite only reads env files at start.

When both values are present, the account card appears in **Settings** and on
the welcome screen. When they are missing, the app stays local-only and hides
all account UI.

## 6. Test it

1. Open the app, go to **Settings → Account & sync**.
2. Click **Continue with Google** (or request an email link).
3. After signing in you should see your name/email and a green **Synced** pill.
4. Add a journal entry, then open the app in another browser or on your phone
   (same deployed URL), sign in with the same account, and confirm the entry is
   there.
5. Optional: in Supabase → **Table Editor → tracker_states** you should see one
   row for your user.

### Email links in development

Supabase's built-in email service is rate limited and meant for testing. If the
link does not arrive:

- Check spam.
- Wait a minute between requests.
- For real use, configure your own SMTP under **Authentication → Emails** or
  use Google sign-in.

## 7. Add the same values to Vercel

Vite reads env values at **build** time, so adding them is not enough — you must
redeploy.

1. Open your project on [vercel.com](https://vercel.com).
2. **Settings → Environment Variables**.
3. Add both names with the same values, for **Production**, **Preview** and
   **Development**:

   | Name | Value |
   | --- | --- |
   | `VITE_SUPABASE_URL` | `https://<project-ref>.supabase.co` |
   | `VITE_SUPABASE_ANON_KEY` | your anon / publishable key |

4. Go to **Deployments → … → Redeploy** (or push a new commit).
5. Add the deployed URL to Supabase **Authentication → URL Configuration**
   (step 4) if you have not already.

---

## How syncing behaves

- **Local first.** Every change is saved on the device immediately. The cloud
  copy is a backup and merge target, never a blocker.
- **No rollback.** Syncing can only raise the protected high-water mark, never
  lower it. The timer cannot jump backwards because of a sync.
- **Union, not overwrite.** Journal entries and resets from both sides are
  combined. For the same journal day, the most recently edited entry wins.
- **Settings** (name, theme) come from the copy updated most recently.
- **Erase wins.** If you erase everything while signed in, a wipe timestamp is
  saved in the snapshot. Other devices clear on their next sync instead of
  pushing old history back. Entries you create after the erase are kept.
- **Sign out** removes the local copy after confirmation, so a shared browser
  starts fresh. Your data stays in your account and comes back when you sign in
  again.
- **New device.** A fresh install that signs in adopts the account copy.

## Troubleshooting

| What you see | What to do |
| --- | --- |
| No account card in Settings | Env values are missing or the dev server was not restarted. Check `.env`, then restart `npm run dev`. |
| "Google sign-in is not enabled for this project yet" | Finish step 3 (enable Google in Supabase). |
| `redirect_uri_mismatch` from Google | The Google redirect URI must be exactly `https://<project-ref>.supabase.co/auth/v1/callback`. |
| Sign-in returns to the app but you stay signed out | Add the exact app URL to Supabase **Redirect URLs** (step 4), including `http://localhost:5173`. |
| "Cloud sync is not set up yet: the tracker_states table is missing" | Run `supabase/schema.sql` (step 2). |
| "Cloud sync was blocked by database permissions" | Re-run `supabase/schema.sql` to restore the RLS policies and grants. |
| "Too many sign-in emails requested" | Built-in email rate limit. Wait a few minutes or set up SMTP. |
| Account card works locally but not on Vercel | Add the env values in Vercel and **redeploy** (step 7). |
| Everything works but data does not appear on another device | Both devices must be signed in to the **same** account, and the app must be online at least once. |

## Removing cloud sync again

Delete the two env values (locally and in Vercel) and redeploy. The app returns
to local-only mode; the account card disappears and existing local data stays
untouched. You can also delete the project in Supabase to remove all cloud
copies.
