-- RIVOLI POS — المرحلة الأولى: المتاجر والمستخدمون والأدوار
-- يُشغَّل مرة واحدة في Supabase > SQL Editor.
-- التصميم يسمح بمتاجر أخرى مستقبلاً (store_id)، لكن الآن متجر واحد فقط: Rivoli.

create extension if not exists pgcrypto;

-- الأدوار: مالك أو موظف
do $$ begin
  create type public.app_role as enum ('owner', 'employee');
exception when duplicate_object then null; end $$;

-- المتاجر
create table if not exists public.stores (
  id          uuid primary key default gen_random_uuid(),
  code        text not null unique check (code ~ '^[a-z0-9_-]{2,32}$'),
  name        text not null,
  timezone    text not null default 'Asia/Hebron',
  created_at  timestamptz not null default now()
);

-- ملف المستخدم: كل حساب دخول (auth.users) له ملف واحد بدور ومتجر
create table if not exists public.profiles (
  id          uuid primary key references auth.users(id) on delete cascade,
  store_id    uuid not null references public.stores(id) on delete restrict,
  full_name   text not null,
  username    text not null,
  role        public.app_role not null,
  is_active   boolean not null default true,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (store_id, username)
);

-- مالك واحد فقط لكل متجر في هذه المرحلة
create unique index if not exists profiles_one_owner_per_store
  on public.profiles (store_id) where role = 'owner';

-- دوال مساعدة (security definer حتى لا تدخل السياسات في حلقة على profiles)
create or replace function public.my_profile()
returns public.profiles
language sql stable security definer set search_path = public
as $$ select * from public.profiles where id = auth.uid() and is_active $$;

create or replace function public.my_store_id()
returns uuid
language sql stable security definer set search_path = public
as $$ select store_id from public.profiles where id = auth.uid() and is_active $$;

create or replace function public.is_owner()
returns boolean
language sql stable security definer set search_path = public
as $$ select exists (
  select 1 from public.profiles where id = auth.uid() and is_active and role = 'owner'
) $$;

revoke all on function public.my_profile(), public.my_store_id(), public.is_owner() from public;
grant execute on function public.my_profile(), public.my_store_id(), public.is_owner() to authenticated;

-- تحديث updated_at تلقائياً
create or replace function public.touch_updated_at()
returns trigger language plpgsql as $$
begin new.updated_at := now(); return new; end $$;

drop trigger if exists profiles_touch on public.profiles;
create trigger profiles_touch before update on public.profiles
  for each row execute function public.touch_updated_at();

-- المالك لا يستطيع تعطيل نفسه أو تغيير دوره أو متجره (حماية من القفل الذاتي)
create or replace function public.guard_profile_update()
returns trigger language plpgsql as $$
begin
  if new.id = auth.uid() and (new.role <> old.role or new.is_active <> old.is_active or new.store_id <> old.store_id) then
    raise exception 'لا يمكنك تغيير دورك أو تعطيل حسابك بنفسك';
  end if;
  if new.store_id <> old.store_id then
    raise exception 'لا يمكن نقل المستخدم إلى متجر آخر';
  end if;
  return new;
end $$;

drop trigger if exists profiles_guard on public.profiles;
create trigger profiles_guard before update on public.profiles
  for each row execute function public.guard_profile_update();

-- ========== صلاحيات الصفوف (RLS) ==========
alter table public.stores   enable row level security;
alter table public.profiles enable row level security;
alter table public.stores   force row level security;
alter table public.profiles force row level security;

-- لا شيء لزوار غير مسجلين
revoke all on public.stores, public.profiles from anon;
grant select on public.stores to authenticated;
grant select, update on public.profiles to authenticated;

-- المتجر: كل مستخدم فعّال يرى متجره فقط
drop policy if exists stores_select_own on public.stores;
create policy stores_select_own on public.stores
  for select to authenticated using (id = public.my_store_id());

-- الملفات: كل مستخدم فعّال يرى ملفه؛ المالك يرى ملفات متجره
drop policy if exists profiles_select on public.profiles;
create policy profiles_select on public.profiles
  for select to authenticated
  using (
    (id = auth.uid() and is_active)
    or (public.is_owner() and store_id = public.my_store_id())
  );

-- التعديل للمالك فقط وضمن متجره (مثل تعطيل حساب الموظف)
drop policy if exists profiles_update_owner on public.profiles;
create policy profiles_update_owner on public.profiles
  for update to authenticated
  using (public.is_owner() and store_id = public.my_store_id())
  with check (store_id = public.my_store_id());

-- لا توجد سياسة insert/delete: إنشاء الحسابات وحذفها يتم من لوحة Supabase فقط
-- (حسب docs/SUPABASE_SETUP.md)، وليس من التطبيق.

-- المتجر الأول
insert into public.stores (code, name) values ('rivoli', 'Rivoli')
on conflict (code) do nothing;
