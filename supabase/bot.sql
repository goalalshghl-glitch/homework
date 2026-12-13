
create extension if not exists pgcrypto with schema extensions;

create table if not exists public.bot_tokens(
  token_hash text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now());
alter table public.bot_tokens enable row level security;

create table if not exists public.bot_config(
  key text primary key, value text not null);
alter table public.bot_config enable row level security;

-- كل شي البوت أضافه قبل، عشان لو حذفته من الدفتر ما يرجع يضيفه
create table if not exists public.bot_seen(
  user_id uuid not null references auth.users(id) on delete cascade,
  key text not null,
  primary key (user_id, key));
alter table public.bot_seen enable row level security;

create table if not exists public.push_subs(
  endpoint text primary key,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  sub jsonb not null,
  created_at timestamptz not null default now());
alter table public.push_subs enable row level security;
drop policy if exists "push_select_own" on public.push_subs;
drop policy if exists "push_insert_own" on public.push_subs;
drop policy if exists "push_update_own" on public.push_subs;
drop policy if exists "push_delete_own" on public.push_subs;
create policy "push_select_own" on public.push_subs for select to authenticated using ((select auth.uid())=user_id);
create policy "push_insert_own" on public.push_subs for insert to authenticated with check ((select auth.uid())=user_id);
create policy "push_update_own" on public.push_subs for update to authenticated using ((select auth.uid())=user_id) with check ((select auth.uid())=user_id);
create policy "push_delete_own" on public.push_subs for delete to authenticated using ((select auth.uid())=user_id);

create or replace function public.bot_uid(p_token text) returns uuid
language plpgsql security definer set search_path = public, extensions as $$
declare uid uuid;
begin
  select user_id into uid from public.bot_tokens where token_hash = encode(extensions.digest(p_token,'sha256'),'hex');
  if uid is null then raise exception 'bad token' using errcode='28000'; end if;
  return uid;
end $$;

-- كل اللي يحتاجه البوت: المواد، معرفات اللي أضافها قبل، اشتراكات الإشعار، ومفاتيح VAPID
create or replace function public.bot_context(p_token text) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare uid uuid := public.bot_uid(p_token);
begin
  return jsonb_build_object(
    'subjects', (select data->'list' from public.docs where user_id=uid and col='settings' and id='subjects'),
    'known',    (select coalesce(jsonb_agg(key),'[]'::jsonb) from public.bot_seen where user_id=uid),
    'subs',     (select coalesce(jsonb_agg(jsonb_build_object('endpoint',endpoint,'sub',sub)),'[]'::jsonb) from public.push_subs where user_id=uid),
    'vapid',    (select jsonb_object_agg(key,value) from public.bot_config where key like 'vapid_%'));
end $$;

-- يضيف العناصر الجديدة بس (ما يغيّر شي عدّلته أنت)، ويرجّع اللي انضاف فعلاً
create or replace function public.bot_add(p_token text, p_items jsonb, p_subjects jsonb default null) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare uid uuid := public.bot_uid(p_token); added jsonb;
begin
  if p_subjects is not null and jsonb_typeof(p_subjects)='array' and jsonb_array_length(p_subjects)>0 then
    insert into public.docs(user_id,col,id,data,updated_at) values (uid,'settings','subjects',jsonb_build_object('list',p_subjects),now())
    on conflict (user_id,col,id) do update set data=excluded.data, updated_at=now();
  end if;
  with ins as (
    insert into public.docs(user_id,col,id,data,updated_at)
    select uid, i->>'col', i->>'id', i->'data', now()
    from jsonb_array_elements(coalesce(p_items,'[]'::jsonb)) i
    where i->>'col' in ('homework','exams') and i->>'id' like 'm-%'
      and not exists (select 1 from public.bot_seen s where s.user_id=uid and s.key=(i->>'col')||'/'||(i->>'id'))
    on conflict (user_id,col,id) do nothing
    returning col,id,data)
  select coalesce(jsonb_agg(jsonb_build_object('col',col,'id',id,'data',data)),'[]'::jsonb) into added from ins;
  insert into public.bot_seen(user_id,key)
    select uid,(i->>'col')||'/'||(i->>'id') from jsonb_array_elements(coalesce(p_items,'[]'::jsonb)) i
    where i->>'col' in ('homework','exams') and i->>'id' like 'm-%'
  on conflict do nothing;
  return added;
end $$;

create or replace function public.bot_drop_sub(p_token text, p_endpoint text) returns void
language plpgsql security definer set search_path = public, extensions as $$
declare uid uuid := public.bot_uid(p_token);
begin delete from public.push_subs where user_id=uid and endpoint=p_endpoint; end $$;

revoke all on function public.bot_uid(text) from public, anon, authenticated;
revoke all on function public.bot_context(text) from public, authenticated;
revoke all on function public.bot_add(text,jsonb,jsonb) from public, authenticated;
revoke all on function public.bot_drop_sub(text,text) from public, authenticated;
grant execute on function public.bot_context(text) to anon;
grant execute on function public.bot_add(text,jsonb,jsonb) to anon;
grant execute on function public.bot_drop_sub(text,text) to anon;

-- المستخدم ينشئ مفتاح البوت بنفسه من الموقع
create or replace function public.set_bot_token(p_hash text) returns void
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid();
begin
  if uid is null then raise exception 'not signed in' using errcode='28000'; end if;
  if p_hash !~ '^[0-9a-f]{64}$' then raise exception 'bad hash'; end if;
  delete from public.bot_tokens where user_id = uid;
  insert into public.bot_tokens(token_hash, user_id) values (p_hash, uid);
end $$;
revoke all on function public.set_bot_token(text) from public, anon;
grant execute on function public.set_bot_token(text) to authenticated;

-- تذكير ترتيب الجدول: دالة tt-reminder (Edge Function) + pg_cron الساعة ٨:٣٩ الليل (١٧:٣٩ UTC) من السبت للأربعاء
-- select cron.schedule('tt-reminder', '39 17 * * 6,0,1,2,3', $$ select public.send_push(); $$);
