# Putting Old Pueblo Tournaments on Vercel (free Hobby plan)

This is your Grok app with the Grok-only pieces taken out. It keeps the live
Best Coast Pairings pulls, because they run on Vercel's server.

You need three free accounts: GitHub (holds the code), Vercel (runs the site),
and Neon (the database, added from inside Vercel).

## 1. Put the code on GitHub
1. Sign in at github.com and create a new **private** repository, for example
   `old-pueblo`. Leave every "add a README / .gitignore / license" box unticked.
2. On the empty repository page, choose **uploading an existing file**.
3. Unzip `old-pueblo-vercel.zip`, open the `old-pueblo-vercel` folder, select
   everything inside it (97 files in all, nothing hidden), and drag it onto the
   page in one go. Commit. Do this from a computer: a phone browser can't
   upload folders.

## 2. Create the Vercel project
1. Sign up at vercel.com with **Continue with GitHub** and pick the **Hobby** plan.
2. **Add New → Project**, then import the `old-pueblo` repository.
3. Leave the build settings as they are. **Don't deploy yet** if it lets you
   wait. If it deploys straight away and fails, that's expected: there's no
   database yet.

## 3. Add the database
1. In the project, open **Storage → Create Database → Neon** (Postgres).
2. Pick the **Free** plan and a US region, then connect it to this project.
   Vercel adds `DATABASE_URL` for you.

## 4. Add two settings
In **Settings → Environment Variables**, add these for Production:

| Name | Value |
|---|---|
| `BETTER_AUTH_SECRET` | Any long random string, 32+ characters. Mash the keyboard, or use a password generator. Keep it secret. |
| `BETTER_AUTH_URL` | Your site's address, e.g. `https://old-pueblo.vercel.app` (shown on the project page). No slash at the end. |

## 5. Deploy
**Deployments → Redeploy** (or push any change). The build creates the database
tables on its own. Then open your site.

## 6. First sign-in
Choose **Create account** and sign up with an email and a password (8+ characters).
Google and X sign-in were Grok's own service, so they're gone. Email and
password replace them.

## Good to know
- **Each account has its own desk.** That's how the Grok version worked too.
  If several organizers or judges need the same tournaments, share one
  organizer login between them. Any number of devices can be signed in to
  it at once, and each one refreshes the desk every 5 seconds while the app
  is open.
- **Free plan limits:** Vercel Hobby is for personal, non-commercial use.
  Neon's free plan has 0.5 GB of storage, far more than a tournament desk needs.
- **BCP:** the BCP pulls use the private connection BCP's own website uses.
  If BCP changes it, the pull can break until the code is updated.
- **Making changes later:** bring this code to a chat with Claude. Once the
  repository is on GitHub, Claude can work on it there directly.
