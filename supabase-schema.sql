-- Chạy đoạn SQL này trong Supabase Dashboard -> SQL Editor -> New query -> Run
create table if not exists public.user_progress (
  user_id uuid primary key references auth.users(id) on delete cascade,
  completed_ids jsonb not null default '[]'::jsonb,
  last_book_id text,
  last_view_format text not null default 'html',
  pdf_pages jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

alter table public.user_progress enable row level security;

drop policy if exists "Users can view own progress" on public.user_progress;
create policy "Users can view own progress"
  on public.user_progress for select
  using (auth.uid() = user_id);

drop policy if exists "Users can insert own progress" on public.user_progress;
create policy "Users can insert own progress"
  on public.user_progress for insert
  with check (auth.uid() = user_id);

drop policy if exists "Users can update own progress" on public.user_progress;
create policy "Users can update own progress"
  on public.user_progress for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);
