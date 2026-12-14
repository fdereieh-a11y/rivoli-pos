-- اختبارات الصلاحيات للمرحلة الأولى
\set owner   '''11111111-1111-1111-1111-111111111111'''
\set emp     '''22222222-2222-2222-2222-222222222222'''
\set other   '''33333333-3333-3333-3333-333333333333'''

insert into auth.users values (:owner, 'o@test'), (:emp, 'e@test'), (:other, 'x@test');
insert into public.stores (code, name) values ('other', 'Other Store');
insert into public.profiles (id, store_id, full_name, username, role)
select :owner, id, 'Owner', 'owner', 'owner' from stores where code = 'rivoli';
insert into public.profiles (id, store_id, full_name, username, role)
select :emp, id, 'Emp', 'emp', 'employee' from stores where code = 'rivoli';
insert into public.profiles (id, store_id, full_name, username, role)
select :other, id, 'Other', 'other', 'owner' from stores where code = 'other';

create function pg_temp.assert(ok boolean, msg text) returns void language plpgsql as $$
begin if not ok then raise exception 'FAIL: %', msg; end if; raise notice 'ok: %', msg; end $$;

-- مالك ثانٍ لنفس المتجر ممنوع
do $$ begin
  insert into auth.users values ('44444444-4444-4444-4444-444444444444', 'z@test');
  insert into public.profiles (id, store_id, full_name, username, role)
  select '44444444-4444-4444-4444-444444444444', id, 'Z', 'z', 'owner' from stores where code = 'rivoli';
  raise exception 'FAIL: second owner allowed';
exception when unique_violation then raise notice 'ok: second owner blocked'; end $$;

-- زائر غير مسجل لا يرى شيئاً
set role anon;
do $$ begin
  perform 1 from public.profiles; raise exception 'FAIL: anon read profiles';
exception when insufficient_privilege then raise notice 'ok: anon blocked'; end $$;
reset role;

-- الموظف
set role authenticated;
select set_config('request.jwt.claim.sub', :emp, false);
select pg_temp.assert((select count(*) from profiles) = 1, 'employee sees only own profile');
select pg_temp.assert((select count(*) from stores) = 1, 'employee sees only own store');
select pg_temp.assert(not public.is_owner(), 'employee is not owner');
update profiles set role = 'owner' where id = :emp;
reset role;
select pg_temp.assert((select role from profiles where id = :emp) = 'employee', 'employee cannot promote self');
set role authenticated;
select set_config('request.jwt.claim.sub', :emp, false);
do $$ begin
  insert into profiles (id, store_id, full_name, username, role)
  values ('55555555-5555-5555-5555-555555555555', public.my_store_id(), 'x', 'x', 'employee');
  raise exception 'FAIL: employee inserted profile';
exception when insufficient_privilege then raise notice 'ok: employee cannot create users'; end $$;

-- المالك
select set_config('request.jwt.claim.sub', :owner, false);
select pg_temp.assert((select count(*) from profiles) = 2, 'owner sees own store users only');
select pg_temp.assert(not exists (select 1 from profiles where username = 'other'), 'owner cannot see other store');
update profiles set is_active = false where id = :emp;
reset role;
select pg_temp.assert((select not is_active from profiles where id = :emp), 'owner can disable employee');
set role authenticated;
select set_config('request.jwt.claim.sub', :owner, false);
do $$ begin
  update profiles set is_active = false where id = auth.uid();
  raise exception 'FAIL: owner disabled self';
exception when raise_exception then
  if sqlerrm like 'FAIL%' then raise; end if;
  raise notice 'ok: owner cannot disable self';
end $$;
update profiles set full_name = 'hacked' where username = 'other';
reset role;
select pg_temp.assert((select full_name from profiles where username = 'other') = 'Other', 'owner cannot edit other store');

-- الموظف المعطّل لا يرى شيئاً
set role authenticated;
select set_config('request.jwt.claim.sub', :emp, false);
select pg_temp.assert((select count(*) from profiles) = 0, 'disabled employee sees nothing');
select pg_temp.assert((select count(*) from stores) = 0, 'disabled employee sees no store');
reset role;

-- ===== 0002 setup_user =====
insert into auth.users values ('66666666-6666-6666-6666-666666666666', 'new.emp@rivoli-pos.internal');
select pg_temp.assert(public.setup_user('New.Emp', 'جديد', 'employee') like 'تم:%', 'setup_user links account');
select pg_temp.assert((select role from profiles where username = 'New.Emp') = 'employee', 'setup_user sets role');
do $$ begin
  perform public.setup_user('missing', 'x', 'employee'); raise exception 'FAIL: missing user linked';
exception when raise_exception then
  if sqlerrm like 'FAIL%' then raise; end if; raise notice 'ok: setup_user rejects unknown account'; end $$;
set role authenticated;
select set_config('request.jwt.claim.sub', '11111111-1111-1111-1111-111111111111', false);
do $$ begin
  perform public.setup_user('New.Emp', 'x', 'owner'); raise exception 'FAIL: app user could call setup_user';
exception when insufficient_privilege then raise notice 'ok: app users cannot call setup_user'; end $$;
reset role;

-- ===== 0003 email login =====
insert into auth.users values ('77777777-7777-7777-7777-777777777777', 'boss@example.com');
select pg_temp.assert(public.setup_user('Boss@Example.com', 'ب', 'employee') like 'تم:%', 'setup_user accepts a full email');
