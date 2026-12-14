-- RIVOLI POS — المرحلة الثالثة: المبيعات والفواتير والمدفوعات
-- * البيع يُعتمد بدالة ذرية واحدة create_sale: تقفل صفوف المنتجات، تتحقق من الكمية، تخصم،
--   وتسجل الفاتورة والأصناف والحركة والدفع والتدقيق — أو لا شيء.
-- * الأسعار تُؤخذ من قاعدة البيانات وليس من الجهاز.
-- * تكلفة البضاعة المباعة تُحفظ لحظة البيع في جدول لا يراه إلا المالك.
-- * الموظف يرى فواتير اليوم فقط (بتوقيت المتجر)، والمالك يرى الكل.
-- * لا خلط عملات في فاتورة واحدة حتى تُفعَّل أسعار الصرف (المرحلة الخامسة).

alter table public.stores add column if not exists employee_max_discount_pct numeric(5,2) not null default 0
  check (employee_max_discount_pct between 0 and 100);

alter table public.inventory_movements drop constraint if exists inventory_movements_reason_check;
alter table public.inventory_movements add constraint inventory_movements_reason_check
  check (reason in ('initial','restock','count_correction','damaged','lost','sale','sale_cancel','return','other'));

create sequence if not exists public.invoice_seq;

do $$ begin
  create type public.sale_status as enum ('approved','cancelled','partially_returned','returned','conflict');
exception when duplicate_object then null; end $$;
do $$ begin
  create type public.payment_method as enum ('cash','bank_transfer','cod');
exception when duplicate_object then null; end $$;
do $$ begin
  create type public.payment_status as enum ('received','pending','cancelled');
exception when duplicate_object then null; end $$;

create table if not exists public.sales (
  id               uuid primary key default gen_random_uuid(),
  store_id         uuid not null references public.stores(id),
  invoice_no       text not null,
  status           public.sale_status not null default 'approved',
  currency         public.currency_code not null,
  subtotal         numeric(12,2) not null check (subtotal >= 0),
  discount         numeric(12,2) not null default 0 check (discount >= 0),
  total            numeric(12,2) not null check (total >= 0),
  payment_method   public.payment_method not null,
  customer_name    text,
  customer_phone   text,
  note             text,
  created_by       uuid not null references auth.users(id),
  created_at       timestamptz not null default now(),
  client_created_at timestamptz,
  request_id       uuid not null unique,
  cancelled_at     timestamptz,
  cancelled_by     uuid references auth.users(id),
  cancel_reason    text,
  unique (store_id, invoice_no),
  check (total = subtotal - discount)
);
create index if not exists sales_store_time on public.sales (store_id, created_at desc);

create table if not exists public.sale_items (
  id          uuid primary key default gen_random_uuid(),
  sale_id     uuid not null references public.sales(id) on delete restrict,
  store_id    uuid not null references public.stores(id),
  product_id  uuid not null references public.products(id),
  name        text not null,
  barcode     text not null,
  unit_price  numeric(12,2) not null check (unit_price >= 0),
  qty         integer not null check (qty > 0),
  line_total  numeric(12,2) not null,
  returned_qty integer not null default 0 check (returned_qty >= 0 and returned_qty <= qty)
);
create index if not exists sale_items_sale on public.sale_items (sale_id);
create index if not exists sale_items_barcode on public.sale_items (store_id, barcode);

create table if not exists public.sale_item_costs (
  sale_item_id uuid primary key references public.sale_items(id) on delete restrict,
  store_id     uuid not null references public.stores(id),
  unit_cost    numeric(12,2),           -- null = التكلفة غير مسجلة (يظهر الربح "غير مكتمل")
  currency     public.currency_code
);

create table if not exists public.payments (
  id           uuid primary key default gen_random_uuid(),
  sale_id      uuid not null references public.sales(id) on delete restrict,
  store_id     uuid not null references public.stores(id),
  method       public.payment_method not null,
  amount       numeric(12,2) not null check (amount >= 0),
  currency     public.currency_code not null,
  status       public.payment_status not null,
  created_at   timestamptz not null default now(),
  received_at  timestamptz,
  confirmed_by uuid references auth.users(id)
);
create index if not exists payments_sale on public.payments (sale_id);

-- ========== "اليوم" بتوقيت المتجر ==========
create or replace function public.store_today(p_store uuid)
returns date language sql stable security definer set search_path = public as $$
  select (now() at time zone timezone)::date from public.stores where id = p_store
$$;

create or replace function public.is_store_today(p_store uuid, p_ts timestamptz)
returns boolean language sql stable security definer set search_path = public as $$
  select (p_ts at time zone s.timezone)::date = (now() at time zone s.timezone)::date
  from public.stores s where s.id = p_store
$$;

create or replace function public.can_see_sale(p_store uuid, p_created timestamptz)
returns boolean language sql stable security definer set search_path = public as $$
  select p_store = public.my_store_id() and (public.is_owner() or public.is_store_today(p_store, p_created))
$$;

-- ========== RLS ==========
alter table public.sales           enable row level security;
alter table public.sale_items      enable row level security;
alter table public.sale_item_costs enable row level security;
alter table public.payments        enable row level security;
alter table public.sales           force row level security;
alter table public.sale_items      force row level security;
alter table public.sale_item_costs force row level security;
alter table public.payments        force row level security;

revoke all on public.sales, public.sale_items, public.sale_item_costs, public.payments from anon, authenticated;
grant select on public.sales, public.sale_items, public.sale_item_costs, public.payments to authenticated;

drop policy if exists sales_select on public.sales;
create policy sales_select on public.sales for select to authenticated
  using (public.can_see_sale(store_id, created_at));

drop policy if exists sale_items_select on public.sale_items;
create policy sale_items_select on public.sale_items for select to authenticated
  using (exists (select 1 from public.sales s where s.id = sale_id));   -- يخضع لسياسة sales

drop policy if exists payments_select on public.payments;
create policy payments_select on public.payments for select to authenticated
  using (exists (select 1 from public.sales s where s.id = sale_id));

drop policy if exists sale_item_costs_owner on public.sale_item_costs;
create policy sale_item_costs_owner on public.sale_item_costs for select to authenticated
  using (public.is_owner() and store_id = public.my_store_id());

-- الموظف يحتاج قراءة سقف الخصم فقط؛ stores مقروء أصلاً لمستخدمي المتجر

-- ========== اعتماد البيع ==========
create or replace function public.create_sale(
  p_items jsonb,                  -- [{"product_id": "...", "qty": 2}, ...]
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
    select (e->>'product_id')::uuid as product_id, sum((e->>'qty')::int) as qty
      from jsonb_array_elements(p_items) e
     group by 1 order by 1
  loop
    if v_item.qty is null or v_item.qty <= 0 then raise exception 'كمية غير صحيحة'; end if;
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
    v_subtotal := v_subtotal + v_prod.sale_price * v_item.qty;
    v_lines := v_lines || jsonb_build_object('product_id', v_prod.id, 'qty', v_item.qty);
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

  for v_item in select (e->>'product_id')::uuid as product_id, (e->>'qty')::int as qty from jsonb_array_elements(v_lines) e
  loop
    update public.products set qty_on_hand = qty_on_hand - v_item.qty
     where id = v_item.product_id returning * into v_prod;
    insert into public.sale_items (sale_id, store_id, product_id, name, barcode, unit_price, qty, line_total)
    values (v_sale.id, v_store, v_prod.id, v_prod.name, v_prod.barcode, v_prod.sale_price, v_item.qty, v_prod.sale_price * v_item.qty)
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
    'discount', v_sale.discount, 'method', v_sale.payment_method, 'items', v_lines));
  return v_sale;
end $$;

-- ========== إلغاء فاتورة (المالك، مع سبب) ==========
create or replace function public.cancel_sale(p_sale uuid, p_reason text)
returns public.sales
language plpgsql security definer set search_path = public as $$
declare
  v_store uuid := public.require_owner();
  v_sale public.sales;
  v_it record;
  v_after int;
begin
  if length(trim(coalesce(p_reason, ''))) < 3 then raise exception 'اكتب سبب الإلغاء'; end if;
  select * into v_sale from public.sales where id = p_sale and store_id = v_store for update;
  if not found then raise exception 'الفاتورة غير موجودة'; end if;
  if v_sale.status = 'cancelled' then return v_sale; end if;
  if v_sale.status <> 'approved' then raise exception 'لا يمكن إلغاء فاتورة عليها مرتجع'; end if;

  for v_it in select * from public.sale_items where sale_id = p_sale order by product_id loop
    update public.products set qty_on_hand = qty_on_hand + v_it.qty where id = v_it.product_id
      returning qty_on_hand into v_after;
    insert into public.inventory_movements (store_id, product_id, qty_change, qty_after, reason, note, request_id, created_by)
    values (v_store, v_it.product_id, v_it.qty, v_after, 'sale_cancel', v_sale.invoice_no, gen_random_uuid(), auth.uid());
  end loop;

  update public.payments set status = 'cancelled' where sale_id = p_sale;
  update public.sales set status = 'cancelled', cancelled_at = now(), cancelled_by = auth.uid(), cancel_reason = trim(p_reason)
   where id = p_sale returning * into v_sale;
  perform public.write_audit(v_store, 'sale.cancel', 'sale', p_sale, jsonb_build_object('reason', trim(p_reason), 'invoice_no', v_sale.invoice_no));
  return v_sale;
end $$;

-- ========== تأكيد تحصيل الدفع عند الاستلام ==========
create or replace function public.confirm_payment(p_payment uuid)
returns public.payments
language plpgsql security definer set search_path = public as $$
declare
  v_store uuid := public.require_owner();
  v_pay public.payments;
begin
  select * into v_pay from public.payments where id = p_payment and store_id = v_store for update;
  if not found then raise exception 'الدفعة غير موجودة'; end if;
  if v_pay.status = 'received' then return v_pay; end if;
  if v_pay.status = 'cancelled' then raise exception 'الفاتورة ملغاة'; end if;
  update public.payments set status = 'received', received_at = now(), confirmed_by = auth.uid()
   where id = p_payment returning * into v_pay;
  perform public.write_audit(v_store, 'payment.confirm', 'sale', v_pay.sale_id, jsonb_build_object('amount', v_pay.amount, 'currency', v_pay.currency));
  return v_pay;
end $$;

-- ========== إعدادات المتجر ==========
create or replace function public.update_store_settings(p_employee_max_discount_pct numeric)
returns public.stores
language plpgsql security definer set search_path = public as $$
declare
  v_store uuid := public.require_owner();
  v_old numeric;
  v_row public.stores;
begin
  select employee_max_discount_pct into v_old from public.stores where id = v_store;
  update public.stores set employee_max_discount_pct = p_employee_max_discount_pct where id = v_store returning * into v_row;
  perform public.write_audit(v_store, 'settings.update', 'store', v_store,
    jsonb_build_object('employee_max_discount_pct', jsonb_build_object('before', v_old, 'after', p_employee_max_discount_pct)));
  return v_row;
end $$;

revoke all on function public.create_sale(jsonb, public.currency_code, public.payment_method, numeric, text, text, text, uuid, timestamptz) from public, anon;
revoke all on function public.cancel_sale(uuid, text) from public, anon;
revoke all on function public.confirm_payment(uuid) from public, anon;
revoke all on function public.update_store_settings(numeric) from public, anon;
revoke all on function public.store_today(uuid), public.is_store_today(uuid, timestamptz), public.can_see_sale(uuid, timestamptz) from public, anon;
grant execute on function public.create_sale(jsonb, public.currency_code, public.payment_method, numeric, text, text, text, uuid, timestamptz) to authenticated;
grant execute on function public.cancel_sale(uuid, text) to authenticated;
grant execute on function public.confirm_payment(uuid) to authenticated;
grant execute on function public.update_store_settings(numeric) to authenticated;
grant execute on function public.store_today(uuid), public.is_store_today(uuid, timestamptz), public.can_see_sale(uuid, timestamptz) to authenticated;
