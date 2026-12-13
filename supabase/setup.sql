-- دفتر الواجبات: جدول المزامنة
-- الصقه كامل في Supabase ← SQL Editor ← New query، واضغط Run.
-- آمن لو شغلته أكثر من مرة.

create table if not exists public.docs (
  user_id    uuid not null default auth.uid() references auth.users(id) on delete cascade,
  col        text not null,          -- homework / exams / syllabus / timetable / settings
  id         text not null,
  data       jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  primary key (user_id, col, id)
);

-- كل مستخدم يشوف ويعدّل بياناته هو بس
alter table public.docs enable row level security;

drop policy if exists "docs_select_own" on public.docs;
drop policy if exists "docs_insert_own" on public.docs;
drop policy if exists "docs_update_own" on public.docs;
drop policy if exists "docs_delete_own" on public.docs;

create policy "docs_select_own" on public.docs for select to authenticated
  using ((select auth.uid()) = user_id);
create policy "docs_insert_own" on public.docs for insert to authenticated
  with check ((select auth.uid()) = user_id);
create policy "docs_update_own" on public.docs for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "docs_delete_own" on public.docs for delete to authenticated
  using ((select auth.uid()) = user_id);

-- التحديث المباشر بين الأجهزة
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'docs'
  ) then
    alter publication supabase_realtime add table public.docs;
  end if;
end $$;
