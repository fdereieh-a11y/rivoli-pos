import { useCallback, useEffect, useState } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { formatMoney } from '../lib/products'
import { ReceiptActions } from '../components/Receipt'
import {
  PAYMENT_METHODS, PAYMENT_STATUS_LABELS, STATUS_LABELS, cancelSale, confirmPayment, getSaleAudit, getSaleDetail,
  type Payment, type Sale, type SaleItem,
} from '../lib/sales'

type Props = { sb: SupabaseClient; id: string; isOwner: boolean; onBack: () => void }

const ACTIONS: Record<string, string> = {
  'sale.create': 'إنشاء الفاتورة', 'sale.cancel': 'إلغاء الفاتورة', 'payment.confirm': 'تأكيد التحصيل',
}

export function InvoiceDetail({ sb, id, isOwner, onBack }: Props) {
  const [sale, setSale] = useState<Sale | null>(null)
  const [items, setItems] = useState<SaleItem[]>([])
  const [payments, setPayments] = useState<Payment[]>([])
  const [audit, setAudit] = useState<{ action: string; details: Record<string, unknown>; created_at: string }[]>([])
  const [loaded, setLoaded] = useState(false)
  const [cancelling, setCancelling] = useState(false)
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    try {
      const d = await getSaleDetail(sb, id)
      setSale(d.sale); setItems(d.items); setPayments(d.payments)
      if (isOwner) setAudit(await getSaleAudit(sb, id))
    } catch (e) { setError((e as Error).message) }
    setLoaded(true)
  }, [sb, id, isOwner])
  useEffect(() => { void load() }, [load])

  async function run(fn: () => Promise<void>) {
    if (busy) return
    setBusy(true); setError('')
    try { await fn(); await load(); setCancelling(false); setReason('') } catch (e) { setError((e as Error).message) }
    setBusy(false)
  }

  const back = <button className="btn btn--ghost btn--sm" onClick={onBack}>رجوع</button>
  if (!loaded) return <section><div className="section-head"><h2>الفاتورة</h2>{back}</div><p className="muted">جارٍ التحميل…</p></section>
  if (!sale) return <section><div className="section-head"><h2>الفاتورة</h2>{back}</div><p className="notice notice--warn">الفاتورة غير متاحة.</p></section>

  return (
    <section aria-label={`فاتورة ${sale.invoice_no}`}>
      <div className="section-head"><h2 dir="ltr">{sale.invoice_no}</h2>{back}</div>
      {error && <p className="notice notice--warn" role="alert">{error}</p>}

      <div className="card">
        <div className="kv"><span>الحالة</span><strong>{STATUS_LABELS[sale.status] ?? sale.status}</strong></div>
        <div className="kv"><span>التاريخ</span><span>{new Date(sale.created_at).toLocaleString('ar')}</span></div>
        <div className="kv"><span>طريقة الدفع</span><span>{PAYMENT_METHODS.find((m) => m.code === sale.payment_method)?.label}</span></div>
        {sale.customer_name && <div className="kv"><span>الزبونة</span><span>{sale.customer_name}</span></div>}
        {sale.customer_phone && <div className="kv"><span>الهاتف</span><span dir="ltr">{sale.customer_phone}</span></div>}
        {sale.note && <div className="kv"><span>ملاحظة</span><span>{sale.note}</span></div>}
        {sale.cancel_reason && <div className="kv"><span>سبب الإلغاء</span><span>{sale.cancel_reason}</span></div>}
      </div>

      <ul className="list">
        {items.map((i) => (
          <li key={i.id} className="item-row">
            <span>{i.name} <span className="muted small" dir="ltr">{i.barcode}</span></span>
            <span className="muted">{i.qty} × {formatMoney(i.unit_price, sale.currency)}
              {i.list_price != null && Number(i.list_price) !== Number(i.unit_price) && <>
                {' '}<span className="old-price">{formatMoney(i.list_price, sale.currency)}</span>{' '}
                <span className="badge badge--warn">سعر معدّل</span>
              </>}
            </span>
            <strong>{formatMoney(i.line_total, sale.currency)}</strong>
          </li>
        ))}
      </ul>

      <div className="card totals">
        {Number(sale.discount) > 0 && <>
          <div className="kv"><span>قبل الخصم</span><span>{formatMoney(sale.subtotal, sale.currency)}</span></div>
          <div className="kv"><span>الخصم</span><span>{formatMoney(sale.discount, sale.currency)}</span></div>
        </>}
        <div className="totals__grand"><span>الإجمالي</span><strong>{formatMoney(sale.total, sale.currency)}</strong></div>
      </div>

      {sale.status !== 'cancelled' && (
        <ReceiptActions r={{
          invoiceNo: sale.invoice_no, createdAt: sale.created_at, currency: sale.currency, method: sale.payment_method,
          total: Number(sale.total), lines: items.map((i) => ({ name: i.name, qty: i.qty, unitPrice: Number(i.unit_price) })),
        }} />
      )}

      {payments.map((p) => (
        <div key={p.id} className="card kv">
          <span>دفعة {PAYMENT_METHODS.find((m) => m.code === p.method)?.label}: {formatMoney(p.amount, p.currency)}</span>
          <span className={`badge ${p.status === 'pending' ? 'badge--warn' : ''}`}>{PAYMENT_STATUS_LABELS[p.status] ?? p.status}</span>
          {isOwner && p.status === 'pending' && sale.status !== 'cancelled' && (
            <button className="btn btn--sm btn--gold" disabled={busy} onClick={() => run(() => confirmPayment(sb, p.id))}>تأكيد التحصيل</button>
          )}
        </div>
      ))}

      {isOwner && sale.status === 'approved' && (
        cancelling ? (
          <div className="card">
            <label className="field">
              <span className="field__label">سبب الإلغاء (إلزامي)</span>
              <input className="field__input" value={reason} onChange={(e) => setReason(e.target.value)} autoFocus />
            </label>
            <p className="muted small">الإلغاء يرجع القطع للمخزون ويُسجَّل في سجل التدقيق. الفاتورة لا تُحذف.</p>
            <div className="two-col">
              <button className="btn btn--danger" disabled={busy || reason.trim().length < 3}
                onClick={() => run(() => cancelSale(sb, sale.id, reason.trim()))}>تأكيد الإلغاء</button>
              <button className="btn btn--ghost" onClick={() => { setCancelling(false); setReason('') }}>تراجع</button>
            </div>
          </div>
        ) : (
          <button className="btn btn--danger btn--block" onClick={() => setCancelling(true)}>إلغاء الفاتورة</button>
        )
      )}

      {isOwner && audit.length > 0 && (
        <div className="card">
          <h3>سجل العمليات</h3>
          <ul className="list list--plain">
            {audit.map((a, i) => (
              <li key={i} className="muted small">{new Date(a.created_at).toLocaleString('ar')} — {ACTIONS[a.action] ?? a.action}
                {typeof a.details?.reason === 'string' ? ` (${a.details.reason})` : ''}</li>
            ))}
          </ul>
        </div>
      )}
    </section>
  )
}
