## Run it locally

The app runs on your Mac with a local copy of Supabase (database, sign-in and file storage) in Docker. Nothing is sent to the cloud. You need about 5 GB of free disk space for the Docker images.

### 1. Install the tools (once)

| Tool                | How to install                                                                   | Check         |
| ------------------- | -------------------------------------------------------------------------------- | ------------- |
| Node.js 22 or newer | [nodejs.org](https://nodejs.org) (LTS), or `brew install node`                   | `node -v`     |
| pnpm 10             | `corepack enable` (comes with Node)                                              | `pnpm -v`     |
| Docker Desktop      | [docker.com](https://www.docker.com/products/docker-desktop/), then open it once | `docker info` |

Google Chrome is optional. It is only needed to make the ESG Passport PDF.

### 2. Install the project (once)

```bash
cd ~/Documents/"ESG CRM"
pnpm install
```

### 3. Start the database

Open Docker Desktop first, then:

```bash
pnpm db:start      # first time: downloads the Supabase images, takes a few minutes
pnpm db:migrate    # creates all tables (safe to run again; it only adds what is missing)
pnpm db:seed       # optional: fictional demo companies and users
```

`pnpm db:start` ends by printing the local addresses and keys. You can see them again any time with `pnpm dlx supabase@2 status`.

### 4. Set the app's settings (once)

```bash
cp apps/web/.env.example apps/web/.env.local
```

Open `apps/web/.env.local` and fill in:

- `NEXT_PUBLIC_SUPABASE_ANON_KEY`: the **anon key** (also called _Publishable key_) from `supabase status`.
- `SUPABASE_SERVICE_ROLE_KEY`: the **service_role key** (also called _Secret key_). Needed for billing pages.
- `CHROMIUM_PATH=/Applications/Google Chrome.app/Contents/MacOS/Google Chrome` if you want passport PDFs.

Leave the Claude and Stripe keys empty. Without a Claude key, payments that the built-in rules can't sort wait in the review queue. Without Stripe, the 14-day trial works but nobody can pay.

### 5. Start the app

```bash
pnpm dev
```

Open <http://localhost:3000>. The app opens in Bulgarian; switch to English at the top right.

- **New account:** click _Създаване на профил_ (_Create account_). No email confirmation is needed locally.
- **Demo data** (after `pnpm db:seed`): sign in as `ivana.petrova@example.com` with password `Demo-Password-2026`. All demo users in `packages/db/seed/data.ts` use the same password.

### Useful local pages

| Address                                | What it is                                            |
| -------------------------------------- | ----------------------------------------------------- |
| <http://localhost:3000>                | The app                                               |
| <http://localhost:3000/bg/methodology> | Public ESG score methodology                          |
| <http://127.0.0.1:54323>               | Supabase Studio: browse the database tables           |
| <http://127.0.0.1:54324>               | Mailpit: emails the app "sends" locally (magic links) |

### Stop, restart, start over

```bash
# Stop the app: Ctrl+C in its terminal
pnpm db:stop                     # stops the database; your data is kept
pnpm db:start && pnpm dev        # next time

# Start over with an empty database (deletes all local data):
pnpm dlx supabase@2 db reset && pnpm db:migrate && pnpm db:seed
```

### Checks before a change

```bash
pnpm lint && pnpm typecheck && pnpm format:check
pnpm i18n:check      # Bulgarian and English texts match
pnpm db:check        # database changes never break existing data
TEST_DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:54322/postgres pnpm test
pnpm storybook       # UI components at http://localhost:6006
```

The database tests create and delete their own temporary databases, so pointing them at the local Supabase is safe. Without `TEST_DATABASE_URL` they are skipped.

### If something goes wrong

| Problem                                           | Fix                                                                                                 |
| ------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| `Cannot connect to the Docker daemon`             | Open Docker Desktop and wait until it says it is running.                                           |
| `port 54322 is already allocated`                 | Another Supabase project is running. Stop it with `pnpm dlx supabase@2 stop --all`.                 |
| `port 3000 is in use`                             | Run `pnpm --filter @esg/web dev -p 3001` and open <http://localhost:3001>.                          |
| You can't sign in, or pages show an API key error | The anon key in `.env.local` doesn't match `supabase status`. Copy it again and restart `pnpm dev`. |
| A page fails with "relation does not exist"       | Run `pnpm db:migrate`.                                                                              |
| Passport PDF fails                                | Set `CHROMIUM_PATH` (step 4) and restart `pnpm dev`.                                                |

More detail: [packages/db/MIGRATIONS.md](packages/db/MIGRATIONS.md) for database changes, [TODO.md](TODO.md) for what is not done yet.
