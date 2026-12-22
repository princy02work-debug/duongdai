-- Chạy đoạn SQL này trong Supabase Dashboard -> SQL Editor -> Run
-- 1. Bảng lưu tiến độ học theo từng tài khoản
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

-- 2. Bảng lưu ghi chú trực tiếp trên PDF & HTML (dữ liệu riêng cho từng tài khoản)
create table if not exists public.user_notes (
  id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  book_id text not null,
  book_title text not null,
  volume_title text not null,
  format text not null check (format in ('pdf', 'html')),
  page integer,
  x_pct double precision,
  y_pct double precision,
  color text not null default 'amber',
  content text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_user_notes_user_book on public.user_notes (user_id, book_id);

alter table public.user_notes enable row level security;

drop policy if exists "Users can view own notes" on public.user_notes;
create policy "Users can view own notes"
  on public.user_notes for select
  using (auth.uid() = user_id);

drop policy if exists "Users can insert own notes" on public.user_notes;
create policy "Users can insert own notes"
  on public.user_notes for insert
  with check (auth.uid() = user_id);

drop policy if exists "Users can update own notes" on public.user_notes;
create policy "Users can update own notes"
  on public.user_notes for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "Users can delete own notes" on public.user_notes;
create policy "Users can delete own notes"
  on public.user_notes for delete
  using (auth.uid() = user_id);
