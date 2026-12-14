-- اختبارات المرحلة الثالثة (بعد 0004_products_test.sql)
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

set role authenticated;
select set_config('request.jwt.claim.sub', :owner, false);
create temp table p as select id, name, qty_on_hand from products;
grant all on p to authenticated;
-- منتج بالدولار لاختبار خلط العملات، ومنتج بكمية 1 لاختبار آخر قطعة
select public.create_product('حقيبة مستوردة', null, 40, 'USD', 20, 3, null, '00000000-0000-0000-0000-0000000000c1');
select public.create_product('شال قطعة أخيرة', null, 60, 'ILS', 25, 1, null, '00000000-0000-0000-0000-0000000000c2');
select public.update_product((select id from products where name='تنورة طويلة'), 'تنورة طويلة', '6291041500213', 95, 'ILS', 40, 1, true);
select public.adjust_stock((select id from products where name='تنورة طويلة'), 4, 'restock', null, gen_random_uuid());

-- ===== الموظف يبيع =====
select set_config('request.jwt.claim.sub', :emp, false);
create temp table s1 as select * from public.create_sale(
  jsonb_build_array(jsonb_build_object('product_id', (select id from products where name='فستان سهرة'), 'qty', 1),
                    jsonb_build_object('product_id', (select id from products where name='تنورة طويلة'), 'qty', 2),
                    jsonb_build_object('product_id', (select id from products where name='فستان سهرة'), 'qty', 1)),
  'ILS', 'cash', 0, 'ملاحظة', null, null, '00000000-0000-0000-0000-0000000000d1');
select pg_temp.assert((select total from s1) = 250*2 + 95*2, 'total computed from DB prices (duplicate lines merged)');
select pg_temp.assert((select invoice_no ~ '^R-\d{6}$' from s1), 'readable invoice number');
select pg_temp.assert((select qty_on_hand from products where name='فستان سهرة') = 4, 'stock deducted once per unit');
select pg_temp.assert((select count(*) from sale_items where sale_id = (select id from s1)) = 2, 'employee sees today invoice items');

-- إعادة نفس الطلب
select pg_temp.assert((public.create_sale(
  jsonb_build_array(jsonb_build_object('product_id', (select id from products where name='فستان سهرة'), 'qty', 1)),
  'ILS', 'cash', 0, null, null, null, '00000000-0000-0000-0000-0000000000d1')).id = (select id from s1), 'same request returns same invoice');
select pg_temp.assert((select qty_on_hand from products where name='فستان سهرة') = 4, 'retry does not deduct again');

select pg_temp.expect_error($$select public.create_sale(jsonb_build_array(jsonb_build_object('product_id', (select id from products where name='فستان سهرة'), 'qty', 50)), 'ILS', 'cash', 0, null, null, null, gen_random_uuid())$$, 'cannot sell more than stock');
select pg_temp.expect_error($$select public.create_sale(jsonb_build_array(jsonb_build_object('product_id', (select id from products where name='حقيبة مستوردة'), 'qty', 1), jsonb_build_object('product_id', (select id from products where name='فستان سهرة'), 'qty', 1)), 'ILS', 'cash', 0, null, null, null, gen_random_uuid())$$, 'mixed currencies rejected');
select pg_temp.expect_error($$select public.create_sale(jsonb_build_array(jsonb_build_object('product_id', (select id from products where name='فستان سهرة'), 'qty', 1)), 'ILS', 'cash', 10, null, null, null, gen_random_uuid())$$, 'employee discount blocked by default');
select pg_temp.expect_error($$select public.create_sale('[]'::jsonb, 'ILS', 'cash', 0, null, null, null, gen_random_uuid())$$, 'empty invoice rejected');
select pg_temp.expect_error($$select public.create_sale(jsonb_build_array(jsonb_build_object('product_id', (select id from products where name='فستان سهرة'), 'qty', 0)), 'ILS', 'cash', 0, null, null, null, gen_random_uuid())$$, 'zero qty rejected');
select pg_temp.assert((select count(*) from sale_item_costs) = 0, 'employee cannot read cost of goods sold');
select pg_temp.expect_error($$select public.cancel_sale((select id from s1), 'غلط')$$, 'employee cannot cancel');
select pg_temp.expect_error($$update sales set total = 1$$, 'no direct edit of invoices');
select pg_temp.expect_error($$delete from sales$$, 'no delete of invoices');

-- دفع عند الاستلام
create temp table s2 as select * from public.create_sale(
  jsonb_build_array(jsonb_build_object('product_id', (select id from products where name='تنورة طويلة'), 'qty', 1)),
  'ILS', 'cod', 0, null, 'زبونة', '0590000000', gen_random_uuid());
select pg_temp.assert((select status from payments where sale_id = (select id from s2)) = 'pending', 'COD recorded as pending, not cash');

-- ===== المالك =====
select set_config('request.jwt.claim.sub', :owner, false);
select pg_temp.assert((select count(*) from sale_item_costs where unit_cost is not null) = 3, 'owner sees cost snapshots');
select public.confirm_payment((select id from payments where sale_id = (select id from s2)));
select pg_temp.assert((select status from payments where sale_id = (select id from s2)) = 'received', 'owner confirms COD collection');

-- فاتورة قديمة: الموظف لا يراها، المالك يراها
reset role;
update sales set created_at = now() - interval '2 days' where id = (select id from s2);
set role authenticated;
select set_config('request.jwt.claim.sub', :emp, false);
select pg_temp.assert(not exists (select 1 from sales where id = (select id from s2)), 'employee cannot see previous days invoices');
select pg_temp.assert(not exists (select 1 from sale_items where sale_id = (select id from s2)), 'employee cannot see previous days items');
select pg_temp.assert(not exists (select 1 from payments where sale_id = (select id from s2)), 'employee cannot see previous days payments');
select set_config('request.jwt.claim.sub', :owner, false);
select pg_temp.assert(exists (select 1 from sales where id = (select id from s2)), 'owner sees all days');

-- خصم المالك وإعداد خصم الموظف
select pg_temp.assert((public.create_sale(jsonb_build_array(jsonb_build_object('product_id', (select id from products where name='فستان سهرة'), 'qty', 1)), 'ILS', 'bank_transfer', 50, null, null, null, gen_random_uuid())).total = 200, 'owner can discount');
select public.update_store_settings(10);
select set_config('request.jwt.claim.sub', :emp, false);
select pg_temp.assert((public.create_sale(jsonb_build_array(jsonb_build_object('product_id', (select id from products where name='فستان سهرة'), 'qty', 1)), 'ILS', 'cash', 25, null, null, null, gen_random_uuid())).total = 225, 'employee discount within 10% allowed');
select pg_temp.expect_error($$select public.create_sale(jsonb_build_array(jsonb_build_object('product_id', (select id from products where name='فستان سهرة'), 'qty', 1)), 'ILS', 'cash', 26, null, null, null, gen_random_uuid())$$, 'employee discount above 10% rejected');
select pg_temp.expect_error($$select public.update_store_settings(100)$$, 'employee cannot change settings');

-- إلغاء يعيد المخزون
select set_config('request.jwt.claim.sub', :owner, false);
create temp table before_cancel as select qty_on_hand from products where name='فستان سهرة';
select public.cancel_sale((select id from s1), 'خطأ في الإدخال');
select pg_temp.assert((select qty_on_hand from products where name='فستان سهرة') = (select qty_on_hand from before_cancel) + 2, 'cancel returns stock');
select pg_temp.assert((select status from sales where id=(select id from s1)) = 'cancelled', 'invoice kept as cancelled (not deleted)');
select pg_temp.assert((select status from payments where sale_id=(select id from s1)) = 'cancelled', 'cancelled payment not counted');
select pg_temp.assert((select count(*) from audit_logs where action in ('sale.create','sale.cancel','payment.confirm')) >= 5, 'sales audited');

-- متجر آخر
select set_config('request.jwt.claim.sub', :other, false);
select pg_temp.assert((select count(*) from sales) = 0, 'other store sees no Rivoli sales');
select pg_temp.expect_error($$select public.create_sale(jsonb_build_array(jsonb_build_object('product_id', (select id from products limit 1), 'qty', 1)), 'ILS', 'cash', 0, null, null, null, gen_random_uuid())$$, 'other store cannot sell Rivoli products');
reset role;
