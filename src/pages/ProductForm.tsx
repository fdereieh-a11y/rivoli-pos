import { useState, type FormEvent } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { CameraScanner } from '../components/CameraScanner'
import {
  BARCODE_PATTERN, CURRENCIES, createProduct, newRequestId, normalizeBarcode, updateProduct,
  type Currency, type Product,
} from '../lib/products'

type Props = {
  sb: SupabaseClient
  product?: Product
  initialCost?: number | null
  onSaved: (p: Product) => void
  onCancel: () => void
}

type Errors = Partial<Record<'name' | 'barcode' | 'price' | 'cost' | 'qty' | 'low', string>>

function num(v: string): number | null {
  const t = v.trim().replace(',', '.')
  if (!t) return null
  const n = Number(t)
  return Number.isFinite(n) ? n : NaN
}

export function validateProductForm(f: { name: string; barcode: string; price: string; cost: string; qty: string; low: string }, isNew: boolean): Errors {
  const e: Errors = {}
  if (!f.name.trim()) e.name = 'أدخل اسم المنتج.'
  const bc = normalizeBarcode(f.barcode)
  if (!isNew && !bc) e.barcode = 'الباركود مطلوب.'
  if (bc && !BARCODE_PATTERN.test(bc)) e.barcode = 'الباركود يقبل أرقاماً وأحرفاً إنجليزية فقط (4 خانات على الأقل).'
  const price = num(f.price)
  if (price === null || Number.isNaN(price) || price < 0) e.price = 'أدخل سعر بيع صحيحاً.'
  const cost = num(f.cost)
  if (cost !== null && (Number.isNaN(cost) || cost < 0)) e.cost = 'التكلفة غير صحيحة.'
  if (isNew) {
    const q = num(f.qty)
    if (q !== null && (!Number.isInteger(q) || q < 0)) e.qty = 'الكمية عدد صحيح موجب.'
  }
  const low = num(f.low)
  if (low !== null && (!Number.isInteger(low) || low < 0)) e.low = 'حد التنبيه عدد صحيح موجب.'
  return e
}

/** إضافة أو تعديل منتج (للمالك). الكمية لا تُعدّل هنا بل من "تعديل المخزون". */
export function ProductForm({ sb, product, initialCost, onSaved, onCancel }: Props) {
  const isNew = !product
  const [name, setName] = useState(product?.name ?? '')
  const [barcode, setBarcode] = useState(product?.barcode ?? '')
  const [price, setPrice] = useState(product ? String(product.sale_price) : '')
  const [currency, setCurrency] = useState<Currency>(product?.price_currency ?? 'ILS')
  const [cost, setCost] = useState(initialCost != null ? String(initialCost) : '')
  const [qty, setQty] = useState('')
  const [low, setLow] = useState(product?.low_stock_at != null ? String(product.low_stock_at) : '')
  const [active, setActive] = useState(product?.is_active ?? true)
  const [errors, setErrors] = useState<Errors>({})
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [camera, setCamera] = useState(false)
  // معرّف ثابت لهذه الإضافة: إعادة الإرسال لا تنشئ منتجاً ثانياً
  const [requestId] = useState(newRequestId)

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (busy) return
    const errs = validateProductForm({ name, barcode, price, cost, qty, low }, isNew)
    setErrors(errs)
    if (Object.keys(errs).length) return
    setBusy(true)
    setError('')
    const input = {
      name: name.trim(),
      barcode: normalizeBarcode(barcode),
      sale_price: num(price)!,
      currency,
      unit_cost: num(cost),
      low_stock_at: num(low),
    }
    try {
      const saved = isNew
        ? await createProduct(sb, { ...input, initial_qty: num(qty) ?? 0 }, requestId)
        : await updateProduct(sb, product!.id, { ...input, is_active: active })
      onSaved(saved)
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const field = (label: string, key: keyof Errors, input: React.ReactNode) => (
    <label className="field">
      <span className="field__label">{label}</span>
      {input}
      {errors[key] && <span className="field__error">{errors[key]}</span>}
    </label>
  )

  return (
    <section aria-label={isNew ? 'إضافة منتج' : 'تعديل منتج'}>
      <div className="section-head">
        <h2>{isNew ? 'إضافة منتج' : 'تعديل المنتج'}</h2>
        <button className="btn btn--ghost btn--sm" onClick={onCancel}>رجوع</button>
      </div>
      <form onSubmit={submit} noValidate className="card">
        {field('اسم المنتج', 'name',
          <input className="field__input" value={name} onChange={(e) => setName(e.target.value)} aria-invalid={!!errors.name} />)}
        {field(isNew ? 'الباركود (اتركه فارغاً لتوليده تلقائياً)' : 'الباركود', 'barcode',
          <div className="row-form row-form--tight">
            <input className="field__input" dir="ltr" value={barcode} onChange={(e) => setBarcode(e.target.value)}
              autoCapitalize="none" autoCorrect="off" spellCheck={false} aria-invalid={!!errors.barcode} aria-label="الباركود" />
            <button type="button" className="btn" onClick={() => setCamera(true)} aria-label="مسح بالكاميرا">📷</button>
          </div>)}
        <div className="two-col">
          {field('سعر البيع', 'price',
            <input className="field__input" dir="ltr" inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} aria-invalid={!!errors.price} />)}
          <label className="field">
            <span className="field__label">العملة</span>
            <select className="field__input" value={currency} onChange={(e) => setCurrency(e.target.value as Currency)}>
              {CURRENCIES.map((c) => <option key={c.code} value={c.code}>{c.label} ({c.symbol})</option>)}
            </select>
          </label>
        </div>
        {field('تكلفة الشراء للقطعة (يراها المالك فقط، اختياري)', 'cost',
          <input className="field__input" dir="ltr" inputMode="decimal" value={cost} onChange={(e) => setCost(e.target.value)} aria-invalid={!!errors.cost} />)}
        <div className="two-col">
          {isNew && field('الكمية الافتتاحية', 'qty',
            <input className="field__input" dir="ltr" inputMode="numeric" value={qty} onChange={(e) => setQty(e.target.value)} placeholder="0" aria-invalid={!!errors.qty} />)}
          {field('تنبيه عند انخفاض الكمية إلى (اختياري)', 'low',
            <input className="field__input" dir="ltr" inputMode="numeric" value={low} onChange={(e) => setLow(e.target.value)} aria-invalid={!!errors.low} />)}
        </div>
        {!isNew && (
          <label className="check">
            <input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} />
            المنتج فعّال (يظهر للموظف ويمكن بيعه)
          </label>
        )}
        {error && <p className="notice" role="alert">{error}</p>}
        <button type="submit" className="btn btn--gold btn--block" disabled={busy} aria-busy={busy}>
          {busy ? 'جارٍ الحفظ…' : 'حفظ'}
        </button>
      </form>
      {camera && (
        <CameraScanner
          onCode={(c) => { setBarcode(c); setCamera(false) }}
          onClose={() => setCamera(false)}
        />
      )}
    </section>
  )
}
