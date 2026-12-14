-- اختبارات المرحلة الثانية (تُشغَّل بعد 0001_rls_test.sql الذي ينشئ المستخدمين)
\set owner '''11111111-1111-1111-1111-111111111111'''
\set emp   '''22222222-2222-2222-2222-222222222222'''
\set other '''33333333-3333-3333-3333-333333333333'''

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

-- فعّل الموظف من جديد (اختبار 0001 عطّله)
update public.profiles set is_active = true where id = :emp;

-- ===== المالك =====
set role authenticated;
select set_config('request.jwt.claim.sub', :owner, false);

select pg_temp.assert(public.ean13_from_seq(1) = '2000000000015', 'EAN-13 check digit is correct');

create temp table t (k text primary key, v uuid);
grant all on t to authenticated;
insert into t select 'dress', (public.create_product('فستان سهرة', null, 250, 'ILS', 120, 5, 2, '00000000-0000-0000-0000-0000000000a1')).id;
select pg_temp.assert((select barcode ~ '^200\d{10}$' from products where id = (select v from t where k='dress')), 'auto barcode generated (EAN-13, 200 prefix)');
select pg_temp.assert((select internal_code ~ '^R\d{5}$' from products where id = (select v from t where k='dress')), 'internal code generated');
select pg_temp.assert((select count(*) from inventory_movements where product_id = (select v from t where k='dress') and reason='initial') = 1, 'initial stock movement recorded');

-- إعادة نفس الطلب لا تنشئ منتجاً ثانياً
select pg_temp.assert((public.create_product('فستان سهرة', null, 250, 'ILS', 120, 5, 2, '00000000-0000-0000-0000-0000000000a1')).id = (select v from t where k='dress'), 'create_product is idempotent');
select pg_temp.assert((select count(*) from products where name = 'فستان سهرة') = 1, 'no duplicate product');

insert into t select 'skirt', (public.create_product('تنورة', '6291041500213', 90, 'ILS', null, 0, null, '00000000-0000-0000-0000-0000000000a2')).id;
select pg_temp.assert((select barcode from products where id = (select v from t where k='skirt')) = '6291041500213', 'manual barcode kept');
select pg_temp.expect_error($$select public.create_product('نسخة', '6291041500213', 10, 'ILS', null, 0, null, gen_random_uuid())$$, 'duplicate barcode rejected');
select pg_temp.expect_error($$select public.create_product('سالب', null, 10, 'ILS', null, -1, null, gen_random_uuid())$$, 'negative initial qty rejected');

-- تعديل المخزون
select pg_temp.assert((public.adjust_stock((select v from t where k='dress'), 3, 'restock', null, '00000000-0000-0000-0000-0000000000b1')).qty_after = 8, 'restock adds stock');
select pg_temp.assert((public.adjust_stock((select v from t where k='dress'), 3, 'restock', null, '00000000-0000-0000-0000-0000000000b1')).qty_after = 8, 'same adjust request applied once');
select pg_temp.assert((select qty_on_hand from products where id = (select v from t where k='dress')) = 8, 'stock is 8 not 11');
select pg_temp.expect_error($$select public.adjust_stock((select v from t where k='dress'), -9, 'damaged', 'تالف', gen_random_uuid())$$, 'stock cannot go negative');
select pg_temp.expect_error($$select public.adjust_stock((select v from t where k='dress'), -1, 'damaged', '', gen_random_uuid())$$, 'reduction needs a note');
select pg_temp.expect_error($$select public.adjust_stock((select v from t where k='dress'), -1, 'sale', 'x', gen_random_uuid())$$, 'manual adjust cannot pretend to be a sale');
select pg_temp.assert((public.adjust_stock((select v from t where k='dress'), -2, 'damaged', 'خياطة مفتوقة', gen_random_uuid())).qty_after = 6, 'damaged reduces stock with note');

-- لا كتابة مباشرة على الجداول، حتى للمالك
select pg_temp.expect_error($$update products set qty_on_hand = 100$$, 'owner cannot update qty directly');
select pg_temp.expect_error($$insert into inventory_movements (store_id, product_id, qty_change, qty_after, reason, request_id, created_by) values (public.my_store_id(), (select v from t where k='dress'), 1, 1, 'other', gen_random_uuid(), auth.uid())$$, 'no direct movement insert');
select pg_temp.expect_error($$delete from audit_logs$$, 'audit log cannot be deleted');

-- تعديل المنتج يُسجَّل
select public.update_product((select v from t where k='skirt'), 'تنورة طويلة', '6291041500213', 95, 'ILS', 40, 1, true);
select pg_temp.assert((select count(*) from audit_logs where action='product.update' and entity_id=(select v from t where k='skirt')) = 1, 'product update audited');
select pg_temp.assert((select count(*) from audit_logs where action='stock.adjust') = 2, 'stock adjustments audited');
select pg_temp.expect_error($$select public.update_product((select v from t where k='skirt'), 'x', (select barcode from products where id=(select v from t where k='dress')), 1, 'ILS', null, null, true)$$, 'update to duplicate barcode rejected');
select pg_temp.assert((select count(*) from product_costs) = 2, 'owner sees costs');

-- صنف موقوف
select public.update_product((select v from t where k='skirt'), 'تنورة طويلة', '6291041500213', 95, 'ILS', 40, 1, false);

-- ===== الموظف =====
select set_config('request.jwt.claim.sub', :emp, false);
select pg_temp.assert((select count(*) from products) = 1, 'employee sees only active products');
select pg_temp.assert((select name from products where barcode = (select barcode from products limit 1)) = 'فستان سهرة', 'employee can look up by barcode');
select pg_temp.assert((select count(*) from product_costs) = 0, 'employee cannot see costs');
select pg_temp.assert((select count(*) from inventory_movements) = 0, 'employee cannot see movements');
select pg_temp.assert((select count(*) from audit_logs) = 0, 'employee cannot see audit log');
select pg_temp.expect_error($$select public.create_product('x', null, 1, 'ILS', null, 0, null, gen_random_uuid())$$, 'employee cannot create product');
select pg_temp.expect_error($$select public.adjust_stock((select id from products limit 1), 5, 'restock', null, gen_random_uuid())$$, 'employee cannot adjust stock');
select pg_temp.expect_error($$select public.update_product((select id from products limit 1), 'x', '12345', 1, 'ILS', null, null, true)$$, 'employee cannot edit product');
select pg_temp.expect_error($$update products set sale_price = 1$$, 'employee cannot update directly');

-- ===== متجر آخر =====
select set_config('request.jwt.claim.sub', :other, false);
select pg_temp.assert((select count(*) from products) = 0, 'other store sees no Rivoli products');
select pg_temp.expect_error($$select public.adjust_stock('00000000-0000-0000-0000-000000000000'::uuid, 1, 'restock', null, gen_random_uuid())$$, 'other owner cannot touch Rivoli stock');
reset role;
