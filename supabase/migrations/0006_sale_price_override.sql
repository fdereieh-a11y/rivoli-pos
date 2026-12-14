-- RIVOLI POS — المرحلة الثالثة (تعديل بطلب المالك)
-- 1) البائع (المالك أو الموظف) يقدر يغيّر سعر القطعة داخل الفاتورة.
--    السعر الأصلي يُحفظ في sale_items.list_price، والتعديل يُسجَّل في سجل التدقيق.
-- 2) الخصم غير مستخدم في الواجهة (يبقى 0)؛ الحماية في قاعدة البيانات كما هي.
-- تشغيله أكثر من مرة آمن.

alter table public.sale_items add column if not exists list_price numeric(12,2);

create or replace function public.create_sale(
  p_items jsonb,                  -- [{"product_id": "...", "qty": 2, "unit_price": 230}, ...] (unit_price اختياري)
  p_currency public.currency_code,
  p_payment_method public.payment_method,
  p_discount numeric,
  p_note text,
  p_customer_name text,
  p_customer_phone text,
  p_request_id uuid,
  p_client_created_at timestamptz default null
) returns public.sales
language plpgsql security definer set search_path = public as $$
declare
  v_store uuid := public.my_store_id();
  v_owner boolean := public.is_owner();
  v_sale public.sales;
  v_item record;
  v_prod public.products;
  v_cost public.product_costs;
  v_subtotal numeric(12,2) := 0;
  v_discount numeric(12,2) := round(coalesce(p_discount, 0), 2);
  v_max_pct numeric;
  v_si_id uuid;
  v_seq bigint;
  v_lines jsonb := '[]'::jsonb;
  v_price numeric(12,2);
begin
  if v_store is null then raise exception 'الحساب غير مفعّل' using errcode = '42501'; end if;
  if p_request_id is null then raise exception 'request_id مطلوب'; end if;

  -- نفس الفاتورة وصلت مرتين (ضغط مكرر / إعادة محاولة): أرجع الأولى
  select * into v_sale from public.sales where request_id = p_request_id;
  if found then
    if v_sale.store_id <> v_store then raise exception 'طلب غير صالح'; end if;
    return v_sale;
  end if;

  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'الفاتورة فارغة';
  end if;
  if v_discount < 0 then raise exception 'الخصم لا يمكن أن يكون سالباً'; end if;

  -- تجميع الأسطر المكررة لنفس المنتج، وقفل الصفوف بترتيب ثابت لمنع الجمود
  for v_item in
    select (e->>'product_id')::uuid as product_id, sum((e->>'qty')::int) as qty,
           min((e->>'unit_price')::numeric) as unit_price,
           count(distinct coalesce(e->>'unit_price', '')) as n_prices
      from jsonb_array_elements(p_items) e
     group by 1 order by 1
  loop
    if v_item.qty is null or v_item.qty <= 0 then raise exception 'كمية غير صحيحة'; end if;
    if v_item.n_prices > 1 then raise exception 'نفس الصنف مكرر بسعرين مختلفين في الفاتورة'; end if;
    if v_item.unit_price is not null and (v_item.unit_price <= 0 or v_item.unit_price > 1000000) then
      raise exception 'سعر غير صحيح' using errcode = '22023';
    end if;
    select * into v_prod from public.products
     where id = v_item.product_id and store_id = v_store for update;
    if not found or not v_prod.is_active then
      raise exception 'صنف غير متاح للبيع' using errcode = 'P0002';
    end if;
    if v_prod.price_currency <> p_currency then
      raise exception 'عملة الصنف "%" (%) تختلف عن عملة الفاتورة. لا يمكن خلط العملات حالياً.', v_prod.name, v_prod.price_currency;
    end if;
    if v_prod.qty_on_hand < v_item.qty then
      raise exception 'الكمية غير متوفرة: "%" — المطلوب % والمتوفر %', v_prod.name, v_item.qty, v_prod.qty_on_hand
        using errcode = '23514';
    end if;
    v_price := round(coalesce(v_item.unit_price, v_prod.sale_price), 2);
    v_subtotal := v_subtotal + v_price * v_item.qty;
    v_lines := v_lines || jsonb_build_object('product_id', v_prod.id, 'qty', v_item.qty, 'unit_price', v_price,
                                             'list_price', v_prod.sale_price);
  end loop;

  if v_discount > v_subtotal then raise exception 'الخصم أكبر من قيمة الفاتورة'; end if;
  if not v_owner and v_discount > 0 then
    select employee_max_discount_pct into v_max_pct from public.stores where id = v_store;
    if v_discount > round(v_subtotal * v_max_pct / 100, 2) then
      raise exception 'الخصم أكبر من المسموح للموظف (% ٪)', v_max_pct using errcode = '42501';
    end if;
  end if;

  v_seq := nextval('public.invoice_seq');
  insert into public.sales (store_id, invoice_no, currency, subtotal, discount, total, payment_method,
                            customer_name, customer_phone, note, created_by, client_created_at, request_id)
  values (v_store, 'R-' || lpad(v_seq::text, 6, '0'), p_currency, v_subtotal, v_discount, v_subtotal - v_discount,
          p_payment_method, nullif(trim(p_customer_name), ''), nullif(trim(p_customer_phone), ''),
          nullif(trim(p_note), ''), auth.uid(), p_client_created_at, p_request_id)
  returning * into v_sale;

  for v_item in select (e->>'product_id')::uuid as product_id, (e->>'qty')::int as qty,
                      (e->>'unit_price')::numeric as unit_price from jsonb_array_elements(v_lines) e
  loop
    update public.products set qty_on_hand = qty_on_hand - v_item.qty
     where id = v_item.product_id returning * into v_prod;
    insert into public.sale_items (sale_id, store_id, product_id, name, barcode, unit_price, list_price, qty, line_total)
    values (v_sale.id, v_store, v_prod.id, v_prod.name, v_prod.barcode, v_item.unit_price, v_prod.sale_price,
            v_item.qty, v_item.unit_price * v_item.qty)
    returning id into v_si_id;
    select * into v_cost from public.product_costs where product_id = v_prod.id;
    insert into public.sale_item_costs (sale_item_id, store_id, unit_cost, currency)
    values (v_si_id, v_store, v_cost.unit_cost, v_cost.currency);
    insert into public.inventory_movements (store_id, product_id, qty_change, qty_after, reason, note, request_id, created_by)
    values (v_store, v_prod.id, -v_item.qty, v_prod.qty_on_hand, 'sale', v_sale.invoice_no, gen_random_uuid(), auth.uid());
  end loop;

  insert into public.payments (sale_id, store_id, method, amount, currency, status, received_at)
  values (v_sale.id, v_store, p_payment_method, v_sale.total, p_currency,
          case when p_payment_method = 'cod' then 'pending'::public.payment_status else 'received' end,
          case when p_payment_method = 'cod' then null else now() end);

  perform public.write_audit(v_store, 'sale.create', 'sale', v_sale.id, jsonb_build_object(
    'invoice_no', v_sale.invoice_no, 'total', v_sale.total, 'currency', v_sale.currency,
    'discount', v_sale.discount, 'method', v_sale.payment_method, 'items', v_lines,
    'price_changed', exists (select 1 from jsonb_array_elements(v_lines) e
                              where (e->>'unit_price')::numeric <> (e->>'list_price')::numeric)));
  return v_sale;
end $$;

