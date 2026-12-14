-- RIVOLI POS — setup_user يقبل بريداً كاملاً أو اسم مستخدم
--   select public.setup_user('fathi@gmail.com', 'فتحي', 'owner');
--   select public.setup_user('rivoli1', 'الموظف', 'employee');   -- = rivoli1@rivoli-pos.internal

create or replace function public.setup_user(p_username text, p_full_name text, p_role public.app_role)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_login text := trim(p_username);
  v_email text;
  v_user  uuid;
  v_store uuid;
begin
  if position('@' in v_login) > 0 then
    if v_login !~ '^[^\s@]+@[^\s@]+\.[^\s@]+$' then
      raise exception 'البريد غير صالح: %', v_login;
    end if;
    v_email := lower(v_login);
  else
    if v_login !~ '^[A-Za-z0-9._-]{3,32}$' then
      raise exception 'اسم المستخدم غير صالح: %', v_login;
    end if;
    v_email := lower(v_login) || '@rivoli-pos.internal';
  end if;

  select id into v_user from auth.users where lower(email) = v_email;
  if v_user is null then
    raise exception 'لا يوجد حساب دخول بالبريد %. أنشئه أولاً من Authentication > Users', v_email;
  end if;
  select id into v_store from public.stores where code = 'rivoli';

  insert into public.profiles (id, store_id, full_name, username, role)
  values (v_user, v_store, trim(p_full_name), v_login, p_role)
  on conflict (id) do update
    set full_name = excluded.full_name, username = excluded.username, role = excluded.role, is_active = true;

  return 'تم: ' || v_login || ' (' || p_role || ')';
end $$;

revoke all on function public.setup_user(text, text, public.app_role) from public, anon, authenticated;
