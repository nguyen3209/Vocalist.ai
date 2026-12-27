-- =============================================================================
-- Vocalist.ai (Dark English Studio) — Supabase PostgreSQL Schema
-- Separate logical tables + strict Row Level Security (RLS).
--
-- Security model:
--   - Frontend (`anon` key): SELECT only.
--   - Vercel Serverless API routes (`service_role` key): ALL writes & AI calls,
--     guarded by VOCALIST_API_SECRET / session token check before execution.
-- =============================================================================

create extension if not exists "pgcrypto";

-- 1. Unlearned vocabulary pool (imported or queued for study)
create table if not exists public.vocab_unlearned (
  id uuid primary key default gen_random_uuid(),
  word text not null unique,
  ipa text not null default '',
  meaning_vi text not null,
  context text not null default '',
  part_of_speech text not null default '',
  source text not null default 'manual',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 2. Forgotten / missed vocabulary (prioritized in the Mandatory Review Gate)
create table if not exists public.vocab_forgotten (
  id uuid primary key default gen_random_uuid(),
  word text not null unique,
  ipa text not null default '',
  meaning_vi text not null,
  context text not null default '',
  part_of_speech text not null default '',
  source text not null default 'review',
  miss_count integer not null default 1,
  last_error text not null default '',
  last_fix text not null default '',
  last_missed_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 3. Mastered vocabulary (promoted after passing review gate or 2 non-consecutive quiz passes)
create table if not exists public.vocab_mastered (
  id uuid primary key default gen_random_uuid(),
  word text not null unique,
  ipa text not null default '',
  meaning_vi text not null,
  context text not null default '',
  part_of_speech text not null default '',
  source text not null default 'study',
  mastered_at timestamptz not null default now(),
  last_reviewed_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 4. Review history for non-consecutive pass tracking and honest analytics
-- Rule: Moving a word from study queue -> vocab_mastered requires 2 non-consecutive
-- correct checks (i.e. at least 2 distinct quiz rounds/sessions or separated checks
-- without an intervening failure; failure resets the streak).
create table if not exists public.review_history (
  id uuid primary key default gen_random_uuid(),
  word text not null,
  session_id text not null,
  exercise_type text not null, -- gate | audio | meaning | ipa | partial | context | cloze
  is_correct boolean not null,
  user_answer text not null default '',
  expected_answer text not null default '',
  feedback text not null default '',
  created_at timestamptz not null default now()
);

create index if not exists idx_review_history_word_created
  on public.review_history (lower(word), created_at desc);

create index if not exists idx_review_history_created
  on public.review_history (created_at desc);

-- 5. Speaking practice dialogues & Q&A logs (honest scores + critiques)
create table if not exists public.speaking_dialogues (
  id uuid primary key default gen_random_uuid(),
  mode text not null check (mode in ('shadowing_roleplay', 'topic_qa')),
  title text not null,
  prompt_text text not null default '',
  user_transcript text not null default '',
  ai_feedback jsonb not null default '{}'::jsonb,
  overall_score numeric(5, 2) null check (overall_score is null or (overall_score >= 0 and overall_score <= 100)),
  pronunciation_score numeric(5, 2) null check (pronunciation_score is null or (pronunciation_score >= 0 and pronunciation_score <= 100)),
  intonation_score numeric(5, 2) null check (intonation_score is null or (intonation_score >= 0 and intonation_score <= 100)),
  completed boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists idx_speaking_dialogues_created
  on public.speaking_dialogues (created_at desc);

-- Case-insensitive uniqueness helper indexes
create unique index if not exists idx_vocab_unlearned_word_lower on public.vocab_unlearned (lower(word));
create unique index if not exists idx_vocab_forgotten_word_lower on public.vocab_forgotten (lower(word));
create unique index if not exists idx_vocab_mastered_word_lower on public.vocab_mastered (lower(word));

-- =============================================================================
-- Row Level Security (RLS)
-- Read-only for `anon` key. Writes MUST use `service_role` on Vercel API routes.
-- =============================================================================
alter table public.vocab_unlearned enable row level security;
alter table public.vocab_forgotten enable row level security;
alter table public.vocab_mastered enable row level security;
alter table public.review_history enable row level security;
alter table public.speaking_dialogues enable row level security;

drop policy if exists "anon_read_vocab_unlearned" on public.vocab_unlearned;
create policy "anon_read_vocab_unlearned"
  on public.vocab_unlearned for select
  to anon, authenticated
  using (true);

drop policy if exists "anon_read_vocab_forgotten" on public.vocab_forgotten;
create policy "anon_read_vocab_forgotten"
  on public.vocab_forgotten for select
  to anon, authenticated
  using (true);

drop policy if exists "anon_read_vocab_mastered" on public.vocab_mastered;
create policy "anon_read_vocab_mastered"
  on public.vocab_mastered for select
  to anon, authenticated
  using (true);

drop policy if exists "anon_read_review_history" on public.review_history;
create policy "anon_read_review_history"
  on public.review_history for select
  to anon, authenticated
  using (true);

drop policy if exists "anon_read_speaking_dialogues" on public.speaking_dialogues;
create policy "anon_read_speaking_dialogues"
  on public.speaking_dialogues for select
  to anon, authenticated
  using (true);

-- Explicit reminder: Do NOT add INSERT/UPDATE/DELETE policies for `anon` here.
-- All mutations are performed server-side via Vercel `/api/*` using `SUPABASE_SERVICE_ROLE_KEY`.
