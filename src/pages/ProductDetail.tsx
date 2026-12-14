import { useCallback, useEffect, useState, type FormEvent } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import {
  REASONS, adjustStock, formatMoney, getCost, getMovements, newRequestId, type Movement, type Product,
} from '../lib/products'
import { ProductCard } from './Lookup'
import { ProductForm } from './ProductForm'

type Props = { sb: SupabaseClient; product: Product; onBack: () => void }

const MANUAL_REASONS = ['restock', 'count_correction', 'damaged', 'lost', 'other'] as const

/** للمالك: تفاصيل المنتج، التكلفة، تعديل المخزون مع السبب، وسجل الحركة. */
export function ProductDetail({ sb, product: initial, onBack }: Props) {
  const [product, setProduct] = useState(initial)
  const [cost, setCost] = useState<number | null>(null)
  const [movements, setMovements] = useState<Movement[] | null>(null)
  const [editing, setEditing] = useState(false)

  const [direction, setDirection] = useState<'in' | 'out'>('in')
  const [qty, setQty] = useState('')
  const [reason, setReason] = useState<string>('restock')
  const [note, setNote] = useState('')
  const [requestId, setRequestId] = useState(newRequestId)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')
  const [err, setErr] = useState('')

  const reload = useCallback(async () => {
    setCost(await getCost(sb, product.id))
    try { setMovements(await getMovements(sb, product.id)) } catch { setMovements([]) }
    const { data } = await sb.from('products')
      .select('id, internal_code, barcode, name, sale_price, price_currency, qty_on_hand, low_stock_at, is_active')
      .eq('id', product.id).maybeSingle()
    if (data) setProduct(data as Product)
  }, [sb, product.id])

  useEffect(() => { void reload() }, [reload])

  async function submitAdjust(e: FormEvent) {
    e.preventDefault()
    if (busy) return
    setErr('')
    setMsg('')
    const n = Number(qty)
    if (!Number.isInteger(n) || n <= 0) { setErr('أدخل كمية صحيحة أكبر من صفر.'); return }
    if (reason !== 'restock' && !note.trim()) { setErr('اكتب سبب التعديل في الملاحظة.'); return }
    const delta = direction === 'in' ? n : -n
    setBusy(true)
    try {
      const m = await adjustStock(sb, product.id, delta, reason, note, requestId)
      setMsg(`تم. الكمية الآن ${m.qty_after}.`)
      setQty('')
      setNote('')
      setRequestId(newRequestId())
      await reload()
    } catch (e2) {
      setErr((e2 as Error).message)
    } finally {
      setBusy(false)
    }
  }

  if (editing) {
    return (
      <ProductForm
        sb={sb}
        product={product}
        initialCost={cost}
        onSaved={(p) => { setProduct(p); setEditing(false); void reload() }}
        onCancel={() => setEditing(false)}
      />
    )
  }

  return (
    <section aria-label="تفاصيل المنتج">
      <div className="section-head">
        <h2>تفاصيل المنتج</h2>
        <button className="btn btn--ghost btn--sm" onClick={onBack}>رجوع</button>
      </div>
      <ProductCard p={product} isOwner />
      <p className="muted">
        التكلفة: {cost == null ? 'غير مسجلة' : formatMoney(cost, product.price_currency)}
      </p>
      <button className="btn btn--block" onClick={() => setEditing(true)}>تعديل بيانات المنتج</button>

      <form className="card adjust" onSubmit={submitAdjust} noValidate>
        <h3>تعديل المخزون</h3>
        <div className="tabs" role="radiogroup" aria-label="نوع التعديل">
          <button type="button" role="radio" aria-checked={direction === 'in'} className="tab"
            onClick={() => { setDirection('in'); setReason('restock') }}>إضافة +</button>
          <button type="button" role="radio" aria-checked={direction === 'out'} className="tab"
            onClick={() => { setDirection('out'); setReason('damaged') }}>إنقاص −</button>
        </div>
        <div className="two-col">
          <label className="field">
            <span className="field__label">الكمية</span>
            <input className="field__input" dir="ltr" inputMode="numeric" value={qty} onChange={(e) => setQty(e.target.value)} />
          </label>
          <label className="field">
            <span className="field__label">السبب</span>
            <select className="field__input" value={reason} onChange={(e) => setReason(e.target.value)}>
              {MANUAL_REASONS.filter((r) => direction === 'in' ? r !== 'damaged' && r !== 'lost' : r !== 'restock')
                .map((r) => <option key={r} value={r}>{REASONS[r]}</option>)}
            </select>
          </label>
        </div>
        <label className="field">
          <span className="field__label">ملاحظة {reason === 'restock' ? '(اختياري)' : '(مطلوبة)'}</span>
          <input className="field__input" value={note} onChange={(e) => setNote(e.target.value)} />
        </label>
        {err && <p className="notice" role="alert">{err}</p>}
        {msg && <p className="notice notice--ok" role="status">{msg}</p>}
        <button type="submit" className="btn btn--gold btn--block" disabled={busy}>
          {busy ? 'جارٍ الحفظ…' : 'حفظ التعديل'}
        </button>
      </form>

      <h3>سجل حركة المخزون</h3>
      {!movements ? <p className="muted">جارٍ التحميل…</p> : movements.length === 0 ? <p className="muted">لا توجد حركات.</p> : (
        <ul className="list">
          {movements.map((m) => (
            <li key={m.id} className="list__row">
              <div>
                <div className="list__title">{REASONS[m.reason] ?? m.reason}</div>
                <div className="muted small">{new Date(m.created_at).toLocaleString('ar', { dateStyle: 'short', timeStyle: 'short' })}{m.note ? ` · ${m.note}` : ''}</div>
              </div>
              <span className={`badge ${m.qty_change > 0 ? 'badge--ok' : 'badge--off'}`} dir="ltr">
                {m.qty_change > 0 ? '+' : ''}{m.qty_change} → {m.qty_after}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
