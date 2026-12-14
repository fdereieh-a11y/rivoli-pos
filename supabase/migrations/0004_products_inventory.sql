-- RIVOLI POS — المرحلة الثانية: المنتجات والباركود والمخزون وسجل التدقيق
-- مبادئ:
--  * الكتابة على المنتجات والمخزون فقط عبر دوال (RPC) تتحقق من أن المستخدم مالك.
--  * تكلفة الشراء في جدول مستقل لا يراه إلا المالك (RLS يعمل على الصفوف لا الأعمدة).
--  * كل تغيير في الكمية = حركة مخزون مسجلة + سطر في سجل التدقيق.
--  * لا كمية سالبة أبداً (قيد في الجدول + فحص داخل الدالة).
--  * request_id يمنع تكرار العملية عند الضغط المتكرر أو إعادة المحاولة.

create sequence if not exists public.product_code_seq;

do $$ begin
  create type public.currency_code as enum ('ILS', 'USD', 'JOD');
exception when duplicate_object then null; end $$;

create table if not exists public.products (
  id              uuid primary key default gen_random_uuid(),
  store_id        uuid not null references public.stores(id) on delete restrict,
  internal_code   text not null,
  barcode         text not null check (barcode ~ '^[A-Za-z0-9\-]{4,64}$'),
  name            text not null check (length(trim(name)) between 1 and 120),
  sale_price      numeric(12,2) not null check (sale_price >= 0),
  price_currency  public.currency_code not null default 'ILS',
  qty_on_hand     integer not null default 0 check (qty_on_hand >= 0),
  low_stock_at    integer check (low_stock_at is null or low_stock_at >= 0),
  is_active       boolean not null default true,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  unique (store_id, barcode),
  unique (store_id, internal_code)
);
create index if not exists products_store_name on public.products (store_id, lower(name));

create table if not exists public.product_costs (
  product_id  uuid primary key references public.products(id) on delete cascade,
  store_id    uuid not null references public.stores(id),
  unit_cost   numeric(12,2) not null check (unit_cost >= 0),
  currency    public.currency_code not null default 'ILS',
  updated_at  timestamptz not null default now()
);

create table if not exists public.inventory_movements (
  id          uuid primary key default gen_random_uuid(),
  store_id    uuid not null references public.stores(id),
  product_id  uuid not null references public.products(id) on delete restrict,
  qty_change  integer not null check (qty_change <> 0),
  qty_after   integer not null check (qty_after >= 0),
  reason      text not null check (reason in ('initial','restock','count_correction','damaged','lost','sale','return','other')),
  note        text,
  request_id  uuid not null unique,
  created_by  uuid not null references auth.users(id),
  created_at  timestamptz not null default now()
);
create index if not exists inventory_movements_product on public.inventory_movements (product_id, created_at desc);

create table if not exists public.audit_logs (
  id          bigint generated always as identity primary key,
  store_id    uuid not null references public.stores(id),
  actor_id    uuid references auth.users(id),
  action      text not null,
  entity      text not null,
  entity_id   uuid,
  details     jsonb not null default '{}'::jsonb,
  created_at  timestamptz not null default now()
);
create index if not exists audit_logs_store_time on public.audit_logs (store_id, created_at desc);

drop trigger if exists products_touch on public.products;
create trigger products_touch before update on public.products
  for each row execute function public.touch_updated_at();

-- ========== RLS ==========
alter table public.products            enable row level security;
alter table public.product_costs       enable row level security;
alter table public.inventory_movements enable row level security;
alter table public.audit_logs          enable row level security;
alter table public.products            force row level security;
alter table public.product_costs       force row level security;
alter table public.inventory_movements force row level security;
alter table public.audit_logs          force row level security;

revoke all on public.products, public.product_costs, public.inventory_movements, public.audit_logs from anon, authenticated;
-- قراءة فقط من التطبيق؛ الكتابة عبر الدوال أدناه
grant select on public.products, public.product_costs, public.inventory_movements, public.audit_logs to authenticated;

drop policy if exists products_select on public.products;
create policy products_select on public.products for select to authenticated
  using (store_id = public.my_store_id() and (is_active or public.is_owner()));

drop policy if exists product_costs_owner on public.product_costs;
create policy product_costs_owner on public.product_costs for select to authenticated
  using (public.is_owner() and store_id = public.my_store_id());

drop policy if exists movements_owner on public.inventory_movements;
create policy movements_owner on public.inventory_movements for select to authenticated
  using (public.is_owner() and store_id = public.my_store_id());

drop policy if exists audit_owner on public.audit_logs;
create policy audit_owner on public.audit_logs for select to authenticated
  using (public.is_owner() and store_id = public.my_store_id());

-- ========== دوال مساعدة ==========
create or replace function public.require_owner()
returns uuid language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_owner() then
    raise exception 'هذه العملية للمالك فقط' using errcode = '42501';
  end if;
  return public.my_store_id();
end $$;

-- باركود EAN-13 داخلي يبدأ بـ 200 (نطاق مخصص للاستخدام داخل المتجر)
create or replace function public.ean13_from_seq(n bigint)
returns text language plpgsql immutable as $$
declare
  body text := '200' || lpad(n::text, 9, '0');
  s int := 0; i int;
begin
  for i in 1..12 loop
    s := s + substr(body, i, 1)::int * case when i % 2 = 0 then 3 else 1 end;
  end loop;
  return body || ((10 - s % 10) % 10)::text;
end $$;

create or replace function public.write_audit(p_store uuid, p_action text, p_entity text, p_id uuid, p_details jsonb)
returns void language sql security definer set search_path = public as $$
  insert into public.audit_logs (store_id, actor_id, action, entity, entity_id, details)
  values (p_store, auth.uid(), p_action, p_entity, p_id, coalesce(p_details, '{}'::jsonb));
$$;
revoke all on function public.write_audit(uuid, text, text, uuid, jsonb) from public, anon, authenticated;

-- ========== إنشاء منتج ==========
create or replace function public.create_product(
  p_name text, p_barcode text, p_sale_price numeric, p_currency public.currency_code,
  p_unit_cost numeric, p_initial_qty integer, p_low_stock_at integer, p_request_id uuid
) returns public.products
language plpgsql security definer set search_path = public as $$
declare
  v_store uuid := public.require_owner();
  v_seq bigint;
  v_row public.products;
  v_barcode text := nullif(trim(coalesce(p_barcode, '')), '');
begin
  if p_request_id is null then raise exception 'request_id مطلوب'; end if;
  -- إعادة المحاولة بنفس الطلب ترجع المنتج نفسه ولا تنشئ نسخة ثانية
  select p.* into v_row from public.products p
    join public.audit_logs a on a.entity_id = p.id
   where a.action = 'product.create' and a.details->>'request_id' = p_request_id::text;
  if found then return v_row; end if;

  if coalesce(p_initial_qty, 0) < 0 then raise exception 'الكمية لا يمكن أن تكون سالبة'; end if;
  if v_barcode is not null and exists (select 1 from public.products where store_id = v_store and barcode = v_barcode) then
    raise exception 'الباركود مستخدم لصنف آخر' using errcode = '23505';
  end if;

  v_seq := nextval('public.product_code_seq');
  insert into public.products (store_id, internal_code, barcode, name, sale_price, price_currency, qty_on_hand, low_stock_at)
  values (v_store, 'R' || lpad(v_seq::text, 5, '0'), coalesce(v_barcode, public.ean13_from_seq(v_seq)),
          trim(p_name), p_sale_price, coalesce(p_currency, 'ILS'), coalesce(p_initial_qty, 0), p_low_stock_at)
  returning * into v_row;

  if p_unit_cost is not null then
    insert into public.product_costs (product_id, store_id, unit_cost, currency)
    values (v_row.id, v_store, p_unit_cost, coalesce(p_currency, 'ILS'));
  end if;

  if coalesce(p_initial_qty, 0) > 0 then
    insert into public.inventory_movements (store_id, product_id, qty_change, qty_after, reason, note, request_id, created_by)
    values (v_store, v_row.id, p_initial_qty, p_initial_qty, 'initial', 'الكمية الافتتاحية', gen_random_uuid(), auth.uid());
  end if;

  perform public.write_audit(v_store, 'product.create', 'product', v_row.id, jsonb_build_object(
    'request_id', p_request_id, 'name', v_row.name, 'barcode', v_row.barcode,
    'sale_price', v_row.sale_price, 'currency', v_row.price_currency, 'qty', v_row.qty_on_hand,
    'unit_cost', p_unit_cost));
  return v_row;
end $$;

-- ========== تعديل منتج (بدون الكمية) ==========
create or replace function public.update_product(
  p_id uuid, p_name text, p_barcode text, p_sale_price numeric, p_currency public.currency_code,
  p_unit_cost numeric, p_low_stock_at integer, p_is_active boolean
) returns public.products
language plpgsql security definer set search_path = public as $$
declare
  v_store uuid := public.require_owner();
  v_old public.products;
  v_new public.products;
  v_old_cost numeric;
  v_barcode text := nullif(trim(coalesce(p_barcode, '')), '');
begin
  select * into v_old from public.products where id = p_id and store_id = v_store for update;
  if not found then raise exception 'المنتج غير موجود'; end if;
  if v_barcode is null then raise exception 'الباركود مطلوب'; end if;
  if exists (select 1 from public.products where store_id = v_store and barcode = v_barcode and id <> p_id) then
    raise exception 'الباركود مستخدم لصنف آخر' using errcode = '23505';
  end if;
  select unit_cost into v_old_cost from public.product_costs where product_id = p_id;

  update public.products set name = trim(p_name), barcode = v_barcode, sale_price = p_sale_price,
    price_currency = p_currency, low_stock_at = p_low_stock_at, is_active = p_is_active
  where id = p_id returning * into v_new;

  if p_unit_cost is null then
    delete from public.product_costs where product_id = p_id;
  else
    insert into public.product_costs (product_id, store_id, unit_cost, currency)
    values (p_id, v_store, p_unit_cost, p_currency)
    on conflict (product_id) do update set unit_cost = excluded.unit_cost, currency = excluded.currency, updated_at = now();
  end if;

  perform public.write_audit(v_store, 'product.update', 'product', p_id, jsonb_build_object(
    'before', jsonb_build_object('name', v_old.name, 'barcode', v_old.barcode, 'sale_price', v_old.sale_price,
      'currency', v_old.price_currency, 'is_active', v_old.is_active, 'unit_cost', v_old_cost, 'low_stock_at', v_old.low_stock_at),
    'after', jsonb_build_object('name', v_new.name, 'barcode', v_new.barcode, 'sale_price', v_new.sale_price,
      'currency', v_new.price_currency, 'is_active', v_new.is_active, 'unit_cost', p_unit_cost, 'low_stock_at', v_new.low_stock_at)));
  return v_new;
end $$;

-- ========== تعديل المخزون (ذري، بدون سالب، بدون تكرار) ==========
create or replace function public.adjust_stock(
  p_product uuid, p_delta integer, p_reason text, p_note text, p_request_id uuid
) returns public.inventory_movements
language plpgsql security definer set search_path = public as $$
declare
  v_store uuid := public.require_owner();
  v_prod public.products;
  v_mov public.inventory_movements;
begin
  if p_request_id is null then raise exception 'request_id مطلوب'; end if;
  select * into v_mov from public.inventory_movements where request_id = p_request_id;
  if found then return v_mov; end if;   -- نفس الطلب وصل مرتين

  if p_delta is null or p_delta = 0 then raise exception 'أدخل كمية غير صفرية'; end if;
  if p_reason not in ('restock','count_correction','damaged','lost','other') then
    raise exception 'سبب غير مسموح لتعديل يدوي';
  end if;
  if p_reason in ('count_correction','damaged','lost','other') and length(trim(coalesce(p_note,''))) = 0 then
    raise exception 'اكتب سبب التعديل في الملاحظة';
  end if;

  select * into v_prod from public.products where id = p_product and store_id = v_store for update;
  if not found then raise exception 'المنتج غير موجود'; end if;
  if v_prod.qty_on_hand + p_delta < 0 then
    raise exception 'لا يمكن أن يصبح المخزون سالباً (المتوفر %)', v_prod.qty_on_hand using errcode = '23514';
  end if;

  update public.products set qty_on_hand = qty_on_hand + p_delta where id = p_product;
  insert into public.inventory_movements (store_id, product_id, qty_change, qty_after, reason, note, request_id, created_by)
  values (v_store, p_product, p_delta, v_prod.qty_on_hand + p_delta, p_reason, nullif(trim(p_note), ''), p_request_id, auth.uid())
  returning * into v_mov;

  perform public.write_audit(v_store, 'stock.adjust', 'product', p_product, jsonb_build_object(
    'delta', p_delta, 'before', v_prod.qty_on_hand, 'after', v_mov.qty_after, 'reason', p_reason, 'note', p_note));
  return v_mov;
end $$;

revoke all on function public.require_owner() from public, anon;
revoke all on function public.create_product(text, text, numeric, public.currency_code, numeric, integer, integer, uuid) from public, anon;
revoke all on function public.update_product(uuid, text, text, numeric, public.currency_code, numeric, integer, boolean) from public, anon;
revoke all on function public.adjust_stock(uuid, integer, text, text, uuid) from public, anon;
grant execute on function public.require_owner() to authenticated;
grant execute on function public.create_product(text, text, numeric, public.currency_code, numeric, integer, integer, uuid) to authenticated;
grant execute on function public.update_product(uuid, text, text, numeric, public.currency_code, numeric, integer, boolean) to authenticated;
grant execute on function public.adjust_stock(uuid, integer, text, text, uuid) to authenticated;
