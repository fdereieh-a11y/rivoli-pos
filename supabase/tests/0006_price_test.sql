-- اختبارات تعديل السعر داخل الفاتورة (بعد 0005_sales_test.sql)
\set owner '''11111111-1111-1111-1111-111111111111'''
\set emp   '''22222222-2222-2222-2222-222222222222'''

create or replace function pg_temp.assert(ok boolean, msg text) returns void language plpgsql as $$
begin if not ok then raise exception 'FAIL: %', msg; end if; raise notice 'ok: %', msg; end $$;
create or replace function pg_temp.expect_error(sql text, msg text) returns void language plpgsql as $$
begin
  execute sql;
  raise exception 'FAIL: expected error: %', msg;
exception when others then
  if sqlerrm like 'FAIL:%' then raise; end if;
  raise notice 'ok: % (%)', msg, sqlerrm;
end $$;

set role authenticated;
select set_config('request.jwt.claim.sub', :owner, false);
select public.adjust_stock((select id from products where name='تنورة طويلة'), 5, 'restock', null, gen_random_uuid());

-- الموظف يبيع بسعر معدّل
select set_config('request.jwt.claim.sub', :emp, false);
create temp table s6 as select * from public.create_sale(
  jsonb_build_array(jsonb_build_object('product_id', (select id from products where name='تنورة طويلة'), 'qty', 2, 'unit_price', 80)),
  'ILS', 'cash', 0, null, null, null, gen_random_uuid());
grant all on s6 to authenticated;
select pg_temp.assert((select total from s6) = 160, 'employee changed price: total uses the new price');
select pg_temp.assert((select unit_price from sale_items where sale_id = (select id from s6)) = 80, 'unit_price saved');
select pg_temp.assert((select list_price from sale_items where sale_id = (select id from s6)) = 95, 'original price kept in list_price');
select pg_temp.assert((select sale_price from products where name='تنورة طويلة') = 95, 'product price itself unchanged');

-- بدون unit_price = سعر المنتج
create temp table s7 as select * from public.create_sale(
  jsonb_build_array(jsonb_build_object('product_id', (select id from products where name='تنورة طويلة'), 'qty', 1)),
  'ILS', 'cash', 0, null, null, null, gen_random_uuid());
grant all on s7 to authenticated;
select pg_temp.assert((select total from s7) = 95, 'no override = catalog price');

select pg_temp.expect_error($$select public.create_sale(jsonb_build_array(jsonb_build_object('product_id', (select id from products where name='تنورة طويلة'), 'qty', 1, 'unit_price', 0)), 'ILS', 'cash', 0, null, null, null, gen_random_uuid())$$, 'zero price rejected');
select pg_temp.expect_error($$select public.create_sale(jsonb_build_array(jsonb_build_object('product_id', (select id from products where name='تنورة طويلة'), 'qty', 1, 'unit_price', -5)), 'ILS', 'cash', 0, null, null, null, gen_random_uuid())$$, 'negative price rejected');
select pg_temp.expect_error($$select public.create_sale(jsonb_build_array(
  jsonb_build_object('product_id', (select id from products where name='تنورة طويلة'), 'qty', 1, 'unit_price', 70),
  jsonb_build_object('product_id', (select id from products where name='تنورة طويلة'), 'qty', 1)), 'ILS', 'cash', 0, null, null, null, gen_random_uuid())$$, 'same item with two prices rejected');

-- المالك يرى التعديل في سجل التدقيق
select set_config('request.jwt.claim.sub', :owner, false);
select pg_temp.assert((select (details->>'price_changed')::boolean from audit_logs where entity_id = (select id from s6) and action = 'sale.create'), 'audit flags price change');
select pg_temp.assert(not (select (details->>'price_changed')::boolean from audit_logs where entity_id = (select id from s7) and action = 'sale.create'), 'audit: no change flagged when price untouched');
reset role;
