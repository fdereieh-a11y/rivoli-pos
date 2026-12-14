import type { SupabaseClient } from '@supabase/supabase-js'

export type Currency = 'ILS' | 'USD' | 'JOD'
export const CURRENCIES: { code: Currency; label: string; symbol: string }[] = [
  { code: 'ILS', label: 'شيكل', symbol: '₪' },
  { code: 'USD', label: 'دولار', symbol: '$' },
  { code: 'JOD', label: 'دينار', symbol: 'د.أ' },
]

export type Product = {
  id: string
  internal_code: string
  barcode: string
  name: string
  sale_price: number
  price_currency: Currency
  qty_on_hand: number
  low_stock_at: number | null
  is_active: boolean
}

export type Movement = {
  id: string
  qty_change: number
  qty_after: number
  reason: string
  note: string | null
  created_at: string
}

export const REASONS: Record<string, string> = {
  initial: 'كمية افتتاحية',
  restock: 'إضافة بضاعة',
  count_correction: 'تصحيح جرد',
  damaged: 'تالف',
  lost: 'مفقود',
  sale: 'بيع',
  return: 'مرتجع',
  other: 'أخرى',
}

const COLS = 'id, internal_code, barcode, name, sale_price, price_currency, qty_on_hand, low_stock_at, is_active'

export function formatMoney(amount: number, currency: Currency): string {
  const sym = CURRENCIES.find((c) => c.code === currency)?.symbol ?? currency
  return `${Number(amount).toFixed(2)} ${sym}`
}

export function isLowStock(p: Pick<Product, 'qty_on_hand' | 'low_stock_at'>): boolean {
  return p.low_stock_at != null && p.qty_on_hand <= p.low_stock_at
}

/** ينظف قراءة الماسح: يزيل المسافات وأحرف التحكم التي ترسلها بعض القارئات. */
export function normalizeBarcode(raw: string): string {
  return raw.replace(/[\s\u0000-\u001f]/g, '').trim()
}

export const BARCODE_PATTERN = /^[A-Za-z0-9-]{4,64}$/

/** رسالة عربية مفهومة من خطأ قاعدة البيانات. */
export function arabicDbError(err: { message?: string; code?: string } | null | undefined): string {
  if (typeof navigator !== 'undefined' && !navigator.onLine) return 'لا يوجد اتصال بالإنترنت.'
  const m = err?.message || ''
  if (/[؀-ۿ]/.test(m)) return m // رسائلنا من قاعدة البيانات عربية أصلاً
  if (err?.code === '23505') return 'الباركود مستخدم لصنف آخر.'
  if (err?.code === '42501') return 'ليس لديك صلاحية لهذه العملية.'
  return 'تعذّر تنفيذ العملية. حاول مرة أخرى.'
}

export async function findByBarcode(sb: SupabaseClient, code: string): Promise<Product | null> {
  const { data, error } = await sb.from('products').select(COLS).eq('barcode', code).maybeSingle()
  if (error) throw new Error(arabicDbError(error))
  return (data as Product) ?? null
}

export async function searchProducts(sb: SupabaseClient, q: string, limit = 50): Promise<Product[]> {
  let query = sb.from('products').select(COLS).order('name').limit(limit)
  const t = q.trim()
  if (t) {
    const safe = t.replace(/[%_,()]/g, ' ')
    query = query.or(`name.ilike.%${safe}%,barcode.eq.${safe},internal_code.ilike.%${safe}%`)
  }
  const { data, error } = await query
  if (error) throw new Error(arabicDbError(error))
  return (data as Product[]) ?? []
}

export async function getCost(sb: SupabaseClient, productId: string): Promise<number | null> {
  const { data } = await sb.from('product_costs').select('unit_cost').eq('product_id', productId).maybeSingle()
  return data ? Number((data as { unit_cost: number }).unit_cost) : null
}

export async function getMovements(sb: SupabaseClient, productId: string): Promise<Movement[]> {
  const { data, error } = await sb
    .from('inventory_movements')
    .select('id, qty_change, qty_after, reason, note, created_at')
    .eq('product_id', productId)
    .order('created_at', { ascending: false })
    .limit(50)
  if (error) throw new Error(arabicDbError(error))
  return (data as Movement[]) ?? []
}

export type ProductInput = {
  name: string
  barcode: string
  sale_price: number
  currency: Currency
  unit_cost: number | null
  low_stock_at: number | null
}

export async function createProduct(
  sb: SupabaseClient, input: ProductInput & { initial_qty: number }, requestId: string,
): Promise<Product> {
  const { data, error } = await sb.rpc('create_product', {
    p_name: input.name, p_barcode: input.barcode || null, p_sale_price: input.sale_price,
    p_currency: input.currency, p_unit_cost: input.unit_cost, p_initial_qty: input.initial_qty,
    p_low_stock_at: input.low_stock_at, p_request_id: requestId,
  })
  if (error) throw new Error(arabicDbError(error))
  return data as Product
}

export async function updateProduct(
  sb: SupabaseClient, id: string, input: ProductInput & { is_active: boolean },
): Promise<Product> {
  const { data, error } = await sb.rpc('update_product', {
    p_id: id, p_name: input.name, p_barcode: input.barcode, p_sale_price: input.sale_price,
    p_currency: input.currency, p_unit_cost: input.unit_cost, p_low_stock_at: input.low_stock_at,
    p_is_active: input.is_active,
  })
  if (error) throw new Error(arabicDbError(error))
  return data as Product
}

export async function adjustStock(
  sb: SupabaseClient, productId: string, delta: number, reason: string, note: string, requestId: string,
): Promise<Movement> {
  const { data, error } = await sb.rpc('adjust_stock', {
    p_product: productId, p_delta: delta, p_reason: reason, p_note: note, p_request_id: requestId,
  })
  if (error) throw new Error(arabicDbError(error))
  return data as Movement
}

export function newRequestId(): string {
  return crypto.randomUUID()
}
