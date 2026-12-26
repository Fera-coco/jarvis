# JARVIS

Fera's personal AI command centre. A Next.js PWA with a living 3D mind, XP rewards, and a live link to Claude.

## Stack

- Next.js 15 (App Router), TypeScript, Tailwind CSS 4
- Three.js for the 3D mind
- Supabase (project `jarvis`, ref `lvumoopabihysbdfmpxz`) for auth, data and realtime
- Anthropic API for the in-app assistant (server only, optional)
- PWA: web manifest, icons, service worker (`public/sw.js`)

## Data

Tables: `projects`, `tasks`, `notes`, `study_sessions`, `important_dates`, `messages`, `plan_cells` (the yearly 3x3 plan: area 0-7, slot 8 is the area name, 0-7 its actions).
Every table has row level security, so you only ever see your own rows.
Sign-up is locked to Fera's two emails by a trigger on `auth.users`.

## Claude sync

Any Claude chat with the Supabase connector (JARVIS org) can tick tasks off:

```sql
update public.tasks set done = true, done_by = 'claude', done_at = now() where id = '<task id>';
```

The app listens with Supabase Realtime, so the change appears live with a "by Claude" badge and still earns XP.

## Environment

Copy `.env.example` to `.env.local`.

| Variable | Where | Notes |
| --- | --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | client | public |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | client | public, protected by RLS |
| `ANTHROPIC_API_KEY` | server only | optional. Without it the assistant says it's off |
| `ANTHROPIC_MODEL` | server only | default `claude-sonnet-5-5` |

## Run

```bash
npm install
npm run dev
```

## Install on iPhone

Open the site in Safari, tap Share, then Add to Home Screen.
