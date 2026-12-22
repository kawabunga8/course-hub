# Course Hub — Setup Guide

Course Hub is the central student and course data app for the RCS apps. It runs
on this laptop against the local `supabase-local/shared` stack. The original
cloud Supabase project is no longer used, and the Vercel site is paused.

For what the app owns, see `CLAUDE.md`. For who writes what, see
`ARCHITECTURE.md` §5. For the state of the whole suite, see
`local-stack/STATUS.md`.

The quickest way to run everything is the Course Hub icon from `rcs-launcher`.
The steps below do the same by hand.

## Step 1 — Start the shared stack

```bash
colima start
cd ~/Repos-folder/supabase-local/shared && supabase start
```

The stack already holds the schema and data, so there is no setup SQL to run.
New files in `supabase/migrations/` are applied by hand; see `AGENTS.md`,
"Migrations".

## Step 2 — Check each app's `.env.local`

`supabase-local/shared/KEYS.md` says where the key values are kept. Never commit
an `.env.local`.

| App | Supabase URL | Key variables |
|---|---|---|
| course-hub | `http://127.0.0.1:54421` | `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SECRET_KEY` (or `SUPABASE_SERVICE_ROLE_KEY`) |
| toc-dayplans | `http://127.0.0.1:54421` | `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` |
| rcs-report-card-tool | `http://127.0.0.1:54421` | `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `NEXT_PUBLIC_HUB_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` |
| group-maker | `http://127.0.0.1:54421` | `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_DEFAULT_KEY`, `SUPABASE_SECRET_KEY` |
| KawaHoot | `http://127.0.0.1:54521` (its own stack) | `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_DEFAULT_KEY`, `SUPABASE_SECRET_KEY`; see `supabase-local/kawahoot/KEYS.md` |

Course Hub also needs `COURSE_HUB_API_KEY` (or per-app `COURSE_HUB_API_KEYS`).
Apps that call its API send a matching `COURSE_HUB_API_KEY` to port 3005. The
address is `COURSE_HUB_URL`, except in the Report Card Tool, where `.env.local`
sets `NEXT_PUBLIC_COURSE_HUB_URL`.

## Step 3 — Run Course Hub

```bash
cd ~/Repos-folder/course-hub
npm install                  # first time only
npm run dev -- --port 3005   # the port the other apps expect
```

Open http://localhost:3005 and sign in with your staff account.

## Adding students

Use **Import CSV** on the Students page. It accepts `first_name` and `last_name`
columns, or a `full_name` column (split on the first space).

## How it connects

```
Course Hub ──writes──▶ shared local database (54421)
                         │
                         ├─ Report Card Tool   reads tables directly, and the API
                         ├─ TOC Day Plans      reads tables directly, and the API for attendance
                         └─ Course Hub API (3005)
                              ├─ Group Maker
                              ├─ KawaHoot
                              └─ Student Feedback
```

Only Course Hub writes students, enrollments and courses.
