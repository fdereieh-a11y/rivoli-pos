import { useCallback, useRef, useState } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { ScanInput } from '../components/ScanInput'
import { CameraScanner } from '../components/CameraScanner'
import { useOnline } from '../lib/useOnline'
import { useScannerCapture } from '../lib/useScannerCapture'
import {
  CURRENCIES, findByBarcode, formatMoney, newRequestId, searchProducts, type Currency, type Product,
} from '../lib/products'
import {
  PAYMENT_METHODS, SELLABLE_METHODS, addToCart, cartCurrencies, cartSubtotal, createSale, linePrice, priceChanged,
  setPrice, setQty, type CartLine, type PaymentMethod, type Sale as SaleT,
} from '../lib/sales'
import { ReceiptActions } from '../components/Receipt'
import type { ReceiptData } from '../lib/receipt'

type Props = { sb: SupabaseClient; onBack: () => void; onOpenSale: (id: string) => void }

/** شاشة البيع: مسح/بحث ← سلة ← عملة وطريقة دفع ← اعتماد مرة واحدة. */
export function Sale({ sb, onBack, onOpenSale }: Props) {
  const online = useOnline()
  const [cart, setCart] = useState<CartLine[]>([])
  const [method, setMethod] = useState<PaymentMethod>('cash')
  const [note, setNote] = useState('')
  const [editing, setEditing] = useState<string | null>(null)
  const [priceDraft, setPriceDraft] = useState('')
  const [camera, setCamera] = useState(false)
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<Product[] | null>(null)
  const [msg, setMsg] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const inFlight = useRef(false)
  const [done, setDone] = useState<{ sale: SaleT; receipt: ReceiptData } | null>(null)
  // معرّف ثابت لهذه الفاتورة: الضغط المكرر أو إعادة المحاولة لا ينشئ فاتورة ثانية
  const [requestId, setRequestId] = useState(newRequestId)

  const add = useCallback((p: Product) => {
    setError('')
    if (!p.is_active) { setError(`"${p.name}" موقوف ولا يمكن بيعه.`); return }
    setCart((c) => {
      const inCart = c.find((l) => l.product.id === p.id)?.qty ?? 0
      if (inCart + 1 > p.qty_on_hand) {
        setError(`لا توجد كمية كافية من "${p.name}" (المتوفر ${p.qty_on_hand}).`)
        return c
      }
      setMsg(`أُضيف: ${p.name}`)
      return addToCart(c, p)
    })
  }, [])

  const scan = useCallback(async (code: string) => {
    setCamera(false)
    setMsg('')
    setError('')
    try {
      const p = await findByBarcode(sb, code)
      if (p) add(p)
      else setError(`الباركود ${code} غير مسجّل.`)
    } catch (e) {
      setError((e as Error).message)
    }
  }, [sb, add])

  useScannerCapture(scan, !done && !camera)

  async function search() {
    setError('')
    try { setResults(await searchProducts(sb, query, 20)) } catch (e) { setError((e as Error).message) }
  }

  const currencies = cartCurrencies(cart)
  const currency: Currency = currencies[0] ?? 'ILS'
  const total = cartSubtotal(cart)
  const blocked = !cart.length || currencies.length > 1 || editing !== null || !online || busy

  function startEdit(l: CartLine) {
    setEditing(l.product.id)
    setPriceDraft(String(linePrice(l)))
  }
  function commitPrice(l: CartLine) {
    const n = Number(priceDraft.replace(',', '.'))
    if (!priceDraft.trim() || Number.isNaN(n) || n <= 0) { setError('أدخل سعراً صحيحاً أكبر من صفر.'); return }
    setError('')
    const rounded = Math.round(n * 100) / 100
    setCart((c) => setPrice(c, l.product.id, rounded === l.product.sale_price ? undefined : rounded))
    setEditing(null)
  }

  async function approve() {
    if (blocked || inFlight.current) return
    inFlight.current = true
    setBusy(true)
    setError('')
    try {
      const sale = await createSale(sb, { cart, currency, method, discount: 0, note, customerName: '', customerPhone: '' }, requestId)
      setDone({
        sale,
        receipt: {
          invoiceNo: sale.invoice_no, createdAt: sale.created_at ?? new Date().toISOString(), currency: sale.currency,
          method: sale.payment_method, total: Number(sale.total),
          lines: cart.map((l) => ({ name: l.product.name, qty: l.qty, unitPrice: linePrice(l) })),
        },
      })
    } catch (e) {
      // لا نحذف السلة: البائع يرى السبب ويعدّل
      setError((e as Error).message)
    } finally {
      inFlight.current = false
      setBusy(false)
    }
  }

  function newSale() {
    setCart([]); setNote(''); setEditing(null)
    setMethod('cash'); setMsg(''); setError(''); setResults(null); setQuery('')
    setDone(null); setRequestId(newRequestId())
  }

  if (done) {
    const { sale: d } = done
    return (
      <section aria-label="تم البيع" className="done">
        <div className="card done__card">
          <div className="done__check" aria-hidden="true">✓</div>
          <h2>تم اعتماد البيع</h2>
          <p className="done__no" dir="ltr">{d.invoice_no}</p>
          <p className="done__total">{formatMoney(d.total, d.currency)}</p>
          <p className="muted">{PAYMENT_METHODS.find((m) => m.code === d.payment_method)?.label}</p>
          <ReceiptActions r={done.receipt} />
          <button className="btn btn--gold btn--block" onClick={newSale} autoFocus>بيع جديد</button>
          <button className="btn btn--block" onClick={() => onOpenSale(d.id)}>عرض الفاتورة</button>
          <button className="btn btn--ghost btn--block" onClick={onBack}>الرئيسية</button>
        </div>
      </section>
    )
  }

  return (
    <section aria-label="بيع جديد" className="sale">
      <div className="section-head">
        <h2>بيع جديد</h2>
        <button className="btn btn--ghost btn--sm" onClick={onBack}>رجوع</button>
      </div>

      {!online && (
        <p className="notice notice--warn" role="alert">
          لا يوجد اتصال. اعتماد البيع يحتاج إنترنت حالياً (البيع دون إنترنت في المرحلة الرابعة).
        </p>
      )}

      <ScanInput onCode={scan} onCamera={() => setCamera(true)} />
      <form className="row-form" onSubmit={(e) => { e.preventDefault(); void search() }}>
        <label className="field grow">
          <span className="field__label">بحث يدوي بالاسم</span>
          <input className="field__input" value={query} onChange={(e) => setQuery(e.target.value)} />
        </label>
        <button type="submit" className="btn">بحث</button>
      </form>
      {results && (
        <ul className="list list--pick">
          {results.length === 0 && <li className="muted">لا توجد نتائج.</li>}
          {results.map((p) => (
            <li key={p.id}>
              <button className="pick" onClick={() => { add(p); setResults(null); setQuery('') }} disabled={p.qty_on_hand === 0}>
                <span>{p.name}</span>
                <span className="muted">{formatMoney(p.sale_price, p.price_currency)} · متوفر {p.qty_on_hand}</span>
              </button>
            </li>
          ))}
        </ul>
      )}

      {msg && !error && <p className="notice notice--ok" role="status">{msg}</p>}
      {error && <p className="notice notice--warn" role="alert">{error}</p>}

      <div className="cart" aria-label="أصناف الفاتورة">
        {cart.length === 0 ? <p className="muted cart__empty">امسح أول قطعة لبدء الفاتورة.</p> : cart.map((l) => (
          <div key={l.product.id} className="cart__line">
            <div className="cart__name">
              <div>{l.product.name}</div>
              {editing === l.product.id ? (
                <form className="row-form" onSubmit={(e) => { e.preventDefault(); commitPrice(l) }}>
                  <input className="field__input price-input" dir="ltr" inputMode="decimal" autoFocus
                    aria-label={`سعر ${l.product.name}`} value={priceDraft} onChange={(e) => setPriceDraft(e.target.value)} />
                  <button type="submit" className="btn btn--sm btn--gold">تم</button>
                  <button type="button" className="btn btn--sm btn--ghost" onClick={() => { setEditing(null); setError('') }}>إلغاء</button>
                </form>
              ) : (
                <div className="small">
                  <button type="button" className="price-btn" aria-label={`تعديل سعر ${l.product.name}`} onClick={() => startEdit(l)}>
                    {formatMoney(linePrice(l), l.product.price_currency)} للقطعة ✎
                  </button>
                  {priceChanged(l) && <span className="old-price"> {formatMoney(l.product.sale_price, l.product.price_currency)}</span>}
                </div>
              )}
            </div>
            <div className="qty" role="group" aria-label={`كمية ${l.product.name}`}>
              <button className="qty__btn" aria-label="نقص" onClick={() => setCart((c) => setQty(c, l.product.id, l.qty - 1))}>−</button>
              <span className="qty__val" aria-live="polite">{l.qty}</span>
              <button className="qty__btn" aria-label="زيادة" disabled={l.qty >= l.product.qty_on_hand}
                onClick={() => setCart((c) => setQty(c, l.product.id, l.qty + 1))}>+</button>
            </div>
            <div className="cart__total">{formatMoney(linePrice(l) * l.qty, l.product.price_currency)}</div>
            <button className="cart__remove" aria-label={`حذف ${l.product.name}`} onClick={() => setCart((c) => setQty(c, l.product.id, 0))}>✕</button>
          </div>
        ))}
      </div>

      {currencies.length > 1 && (
        <p className="notice notice--warn" role="alert">
          الفاتورة فيها أصناف بعملات مختلفة ({currencies.map((c) => CURRENCIES.find((x) => x.code === c)?.label).join('، ')}).
          اعمل فاتورة منفصلة لكل عملة إلى أن تُفعَّل أسعار الصرف.
        </p>
      )}

      <div className="card checkout">
        <div className="field">
          <span className="field__label">طريقة الدفع</span>
          <div className="seg seg--2" role="radiogroup" aria-label="طريقة الدفع">
            {SELLABLE_METHODS.map((m) => (
              <button key={m.code} type="button" role="radio" aria-checked={method === m.code}
                className="seg__btn" onClick={() => setMethod(m.code)}>{m.label}</button>
            ))}
          </div>
        </div>
        <label className="field">
          <span className="field__label">ملاحظة (اختياري)</span>
          <input className="field__input" value={note} onChange={(e) => setNote(e.target.value)} />
        </label>
        <div className="totals">
          <div className="totals__grand">
            <span>الإجمالي</span>
            <strong>{formatMoney(total, currency)}</strong>
          </div>
        </div>
        <button className="btn btn--gold btn--block btn--xl" onClick={approve} disabled={blocked} aria-busy={busy}>
          {busy ? 'جارٍ الاعتماد…' : 'اعتماد البيع'}
        </button>
      </div>

      {camera && <CameraScanner onCode={scan} onClose={() => setCamera(false)} />}
    </section>
  )
}
