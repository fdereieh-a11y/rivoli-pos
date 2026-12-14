import type { SupabaseClient } from '@supabase/supabase-js'
import { arabicDbError, type Currency, type Product } from './products'

export type PaymentMethod = 'cash' | 'bank_transfer' | 'cod'
export const PAYMENT_METHODS: { code: PaymentMethod; label: string }[] = [
  { code: 'cash', label: 'نقداً' },
  { code: 'bank_transfer', label: 'تحويل بنكي' },
  { code: 'cod', label: 'عند الاستلام' },
]
/** طرق الدفع المتاحة في شاشة البيع حالياً. التوصيل/عند الاستلام يُربط لاحقاً؛ طلبات الأونلاين تُسجَّل كبيع عادي. */
export const SELLABLE_METHODS = PAYMENT_METHODS.filter((m) => m.code !== 'cod')
export const STATUS_LABELS: Record<string, string> = {
  approved: 'معتمدة', cancelled: 'ملغاة', partially_returned: 'مرتجع جزئي', returned: 'مرتجع كامل', conflict: 'تعارض مزامنة',
}
export const PAYMENT_STATUS_LABELS: Record<string, string> = { received: 'محصّل', pending: 'قيد التحصيل', cancelled: 'ملغى' }

/** price: سعر البيع الفعلي إذا غيّره البائع؛ بدونه يُستخدم سعر المنتج. */
export type CartLine = { product: Product; qty: number; price?: number }

export const linePrice = (l: CartLine) => l.price ?? l.product.sale_price
export const priceChanged = (l: CartLine) => l.price !== undefined && l.price !== l.product.sale_price

export function setPrice(cart: CartLine[], productId: string, price: number | undefined): CartLine[] {
  return cart.map((l) => (l.product.id === productId ? { ...l, price } : l))
}

export type Sale = {
  id: string
  invoice_no: string
  status: string
  currency: Currency
  subtotal: number
  discount: number
  total: number
  payment_method: PaymentMethod
  customer_name: string | null
  customer_phone: string | null
  note: string | null
  created_at: string
  created_by: string
  cancel_reason: string | null
}
export type SaleItem = { id: string; product_id: string; name: string; barcode: string; unit_price: number; list_price: number | null; qty: number; line_total: number; returned_qty: number }
export type Payment = { id: string; method: PaymentMethod; amount: number; currency: Currency; status: string; received_at: string | null }

const SALE_COLS = 'id, invoice_no, status, currency, subtotal, discount, total, payment_method, customer_name, customer_phone, note, created_at, created_by, cancel_reason'

/** إضافة صنف للسلة: نفس الصنف يزيد الكمية بدل سطر جديد. */
export function addToCart(cart: CartLine[], product: Product, qty = 1): CartLine[] {
  const i = cart.findIndex((l) => l.product.id === product.id)
  if (i === -1) return [...cart, { product, qty }]
  return cart.map((l, j) => (j === i ? { ...l, qty: l.qty + qty } : l))
}

export function setQty(cart: CartLine[], productId: string, qty: number): CartLine[] {
  if (qty <= 0) return cart.filter((l) => l.product.id !== productId)
  return cart.map((l) => (l.product.id === productId ? { ...l, qty } : l))
}

export function cartSubtotal(cart: CartLine[]): number {
  return Math.round(cart.reduce((s, l) => s + linePrice(l) * l.qty, 0) * 100) / 100
}

/** عملات السلة. أكثر من عملة = لا يمكن الاعتماد حتى تفعيل أسعار الصرف. */
export function cartCurrencies(cart: CartLine[]): Currency[] {
  return [...new Set(cart.map((l) => l.product.price_currency))]
}

export type SaleInput = {
  cart: CartLine[]
  currency: Currency
  method: PaymentMethod
  discount: number
  note: string
  customerName: string
  customerPhone: string
}

export async function createSale(sb: SupabaseClient, input: SaleInput, requestId: string): Promise<Sale> {
  const { data, error } = await sb.rpc('create_sale', {
    p_items: input.cart.map((l) => (priceChanged(l)
      ? { product_id: l.product.id, qty: l.qty, unit_price: l.price }
      : { product_id: l.product.id, qty: l.qty })),
    p_currency: input.currency,
    p_payment_method: input.method,
    p_discount: input.discount,
    p_note: input.note,
    p_customer_name: input.customerName,
    p_customer_phone: input.customerPhone,
    p_request_id: requestId,
    p_client_created_at: new Date().toISOString(),
  })
  if (error) throw new Error(arabicDbError(error))
  return data as Sale
}

export async function getStoreSettings(sb: SupabaseClient): Promise<{ timezone: string; employee_max_discount_pct: number }> {
  const { data } = await sb.from('stores').select('timezone, employee_max_discount_pct').maybeSingle()
  return {
    timezone: (data as { timezone?: string } | null)?.timezone ?? 'Asia/Hebron',
    employee_max_discount_pct: Number((data as { employee_max_discount_pct?: number } | null)?.employee_max_discount_pct ?? 0),
  }
}

/** بداية ونهاية يوم بتوقيت المتجر (تاريخ YYYY-MM-DD) كتوقيت UTC. */
export function dayRangeUtc(day: string, timezone: string): { from: string; to: string } {
  const offsetAt = (d: Date) => {
    const parts = new Intl.DateTimeFormat('en-US', { timeZone: timezone, hour12: false, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' })
      .formatToParts(d).reduce<Record<string, string>>((a, p) => ({ ...a, [p.type]: p.value }), {})
    const asUtc = Date.UTC(+parts.year, +parts.month - 1, +parts.day, +parts.hour % 24, +parts.minute, +parts.second)
    return asUtc - d.getTime()
  }
  const [y, m, dd] = day.split('-').map(Number)
  const guess = new Date(Date.UTC(y, m - 1, dd))
  const start = new Date(guess.getTime() - offsetAt(guess))
  const nextGuess = new Date(Date.UTC(y, m - 1, dd + 1))
  const end = new Date(nextGuess.getTime() - offsetAt(nextGuess))
  return { from: start.toISOString(), to: end.toISOString() }
}

export function todayInZone(timezone: string, now = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now)
}

/** فواتير فترة (RLS يقصر الموظف على اليوم مهما طلب). البحث برقم الفاتورة أو الباركود أو اسم الصنف. */
export async function listSales(sb: SupabaseClient, fromDay: string, toDay: string, timezone: string, q = ''): Promise<Sale[]> {
  const from = dayRangeUtc(fromDay, timezone).from
  const to = dayRangeUtc(toDay, timezone).to
  let query = sb.from('sales').select(SALE_COLS).gte('created_at', from).lt('created_at', to)
    .order('created_at', { ascending: false }).limit(500)
  const t = q.trim().replace(/[%_,()]/g, ' ')
  if (t) {
    const { data: hits, error: e1 } = await sb.from('sale_items').select('sale_id')
      .or(`barcode.eq.${t},name.ilike.%${t}%`).limit(500)
    if (e1) throw new Error(arabicDbError(e1))
    const ids = [...new Set((hits ?? []).map((h: { sale_id: string }) => h.sale_id))]
    query = ids.length
      ? query.or(`invoice_no.ilike.%${t}%,id.in.(${ids.join(',')})`)
      : query.ilike('invoice_no', `%${t}%`)
  }
  const { data, error } = await query
  if (error) throw new Error(arabicDbError(error))
  return (data as Sale[]) ?? []
}

export async function getSaleDetail(sb: SupabaseClient, id: string) {
  const [s, i, p] = await Promise.all([
    sb.from('sales').select(SALE_COLS).eq('id', id).maybeSingle(),
    sb.from('sale_items').select('id, product_id, name, barcode, unit_price, list_price, qty, line_total, returned_qty').eq('sale_id', id),
    sb.from('payments').select('id, method, amount, currency, status, received_at').eq('sale_id', id),
  ])
  if (s.error) throw new Error(arabicDbError(s.error))
  return { sale: s.data as Sale | null, items: (i.data as SaleItem[]) ?? [], payments: (p.data as Payment[]) ?? [] }
}

export async function getSaleAudit(sb: SupabaseClient, id: string) {
  const { data } = await sb.from('audit_logs').select('action, details, created_at').eq('entity_id', id).order('created_at')
  return (data as { action: string; details: Record<string, unknown>; created_at: string }[]) ?? []
}

export async function cancelSale(sb: SupabaseClient, id: string, reason: string) {
  const { error } = await sb.rpc('cancel_sale', { p_sale: id, p_reason: reason })
  if (error) throw new Error(arabicDbError(error))
}

export async function confirmPayment(sb: SupabaseClient, paymentId: string) {
  const { error } = await sb.rpc('confirm_payment', { p_payment: paymentId })
  if (error) throw new Error(arabicDbError(error))
}

export type Summary = {
  count: number
  cancelled: number
  byCurrency: Record<string, { total: number; byMethod: Record<string, number>; pendingCod: number }>
}

/** ملخص: لا تُجمع عملات مختلفة معاً، والملغاة لا تدخل، والدفع عند الاستلام غير المحصّل منفصل. */
export function summarize(sales: Sale[], payments: { sale_id: string; status: string }[] = []): Summary {
  const pending = new Set(payments.filter((p) => p.status === 'pending').map((p) => p.sale_id))
  const out: Summary = { count: 0, cancelled: 0, byCurrency: {} }
  for (const s of sales) {
    if (s.status === 'cancelled') { out.cancelled++; continue }
    out.count++
    const c = (out.byCurrency[s.currency] ??= { total: 0, byMethod: {}, pendingCod: 0 })
    c.total = Math.round((c.total + Number(s.total)) * 100) / 100
    c.byMethod[s.payment_method] = Math.round(((c.byMethod[s.payment_method] ?? 0) + Number(s.total)) * 100) / 100
    if (s.payment_method === 'cod' && pending.has(s.id)) {
      c.pendingCod = Math.round((c.pendingCod + Number(s.total)) * 100) / 100
    }
  }
  return out
}

export async function paymentsFor(sb: SupabaseClient, saleIds: string[]) {
  if (!saleIds.length) return []
  const { data } = await sb.from('payments').select('sale_id, status').in('sale_id', saleIds)
  return (data as { sale_id: string; status: string }[]) ?? []
}
