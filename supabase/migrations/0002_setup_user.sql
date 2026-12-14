-- RIVOLI POS — أداة ربط حساب دخول بملف مستخدم (تُشغَّل من SQL Editor فقط)
-- الاستخدام بعد إنشاء المستخدم في Authentication > Users:
--   select public.setup_user('F.dereieh', 'فتحي', 'owner');
--   select public.setup_user('rivoli1', 'اسم الموظف', 'employee');

create or replace function public.setup_user(p_username text, p_full_name text, p_role public.app_role)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_email text := lower(trim(p_username)) || '@rivoli-pos.internal';
  v_user  uuid;
  v_store uuid;
begin
  if trim(p_username) !~ '^[A-Za-z0-9._-]{3,32}$' then
    raise exception 'اسم المستخدم غير صالح: %', p_username;
  end if;
  select id into v_user from auth.users where lower(email) = v_email;
  if v_user is null then
    raise exception 'لا يوجد حساب دخول بالبريد %. أنشئه أولاً من Authentication > Users', v_email;
  end if;
  select id into v_store from public.stores where code = 'rivoli';

  insert into public.profiles (id, store_id, full_name, username, role)
  values (v_user, v_store, trim(p_full_name), trim(p_username), p_role)
  on conflict (id) do update
    set full_name = excluded.full_name, username = excluded.username, role = excluded.role, is_active = true;

  return 'تم: ' || trim(p_username) || ' (' || p_role || ')';
end $$;

-- ممنوع على التطبيق؛ فقط من لوحة Supabase
revoke all on function public.setup_user(text, text, public.app_role) from public, anon, authenticated;
