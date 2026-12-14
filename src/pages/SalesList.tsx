import { useCallback, useEffect, useState } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { CURRENCIES, formatMoney, type Currency } from '../lib/products'
import {
  PAYMENT_METHODS, STATUS_LABELS, getStoreSettings, listSales, paymentsFor, summarize, todayInZone,
  type Sale, type Summary,
} from '../lib/sales'

type Props = { sb: SupabaseClient; isOwner: boolean; onBack: () => void; onOpen: (id: string) => void }

const methodLabel = (m: string) => PAYMENT_METHODS.find((x) => x.code === m)?.label ?? m

/** مبيعات اليوم (الموظف) أو سجل الفواتير بفترة (المالك). RLS يقصر الموظف على اليوم في كل الأحوال. */
export function SalesList({ sb, isOwner, onBack, onOpen }: Props) {
  const [tz, setTz] = useState<string | null>(null)
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [q, setQ] = useState('')
  const [sales, setSales] = useState<Sale[] | null>(null)
  const [summary, setSummary] = useState<Summary | null>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    void getStoreSettings(sb).then((s) => {
      const today = todayInZone(s.timezone)
      setTz(s.timezone); setFrom(today); setTo(today)
    })
  }, [sb])

  const load = useCallback(async () => {
    if (!tz || !from || !to) return
    setError('')
    try {
      const list = await listSales(sb, from, to, tz, q)
      setSales(list)
      setSummary(summarize(list, await paymentsFor(sb, list.filter((s) => s.payment_method === 'cod').map((s) => s.id))))
    } catch (e) {
      setError((e as Error).message)
    }
  }, [sb, tz, from, to, q])

  useEffect(() => { void load() }, [tz, from, to]) // eslint-disable-line react-hooks/exhaustive-deps

  const title = isOwner ? 'سجل الفواتير' : 'مبيعات اليوم'
  return (
    <section aria-label={title}>
      <div className="section-head">
        <h2>{title}</h2>
        <button className="btn btn--ghost btn--sm" onClick={onBack}>رجوع</button>
      </div>

      {isOwner && (
        <div className="two-col">
          <label className="field"><span className="field__label">من</span>
            <input type="date" className="field__input" value={from} max={to} onChange={(e) => setFrom(e.target.value)} /></label>
          <label className="field"><span className="field__label">إلى</span>
            <input type="date" className="field__input" value={to} min={from} onChange={(e) => setTo(e.target.value)} /></label>
        </div>
      )}
      <form className="row-form" onSubmit={(e) => { e.preventDefault(); void load() }}>
        <label className="field grow">
          <span className="field__label">بحث برقم الفاتورة أو الباركود أو اسم الصنف</span>
          <input className="field__input" value={q} onChange={(e) => setQ(e.target.value)} />
        </label>
        <button type="submit" className="btn">بحث</button>
      </form>

      {error && <p className="notice notice--warn" role="alert">{error}</p>}

      {summary && (
        <div className="card summary" aria-label="الملخص">
          <div className="summary__head">
            <span>{summary.count} فاتورة</span>
            {summary.cancelled > 0 && <span className="muted">{summary.cancelled} ملغاة (غير محسوبة)</span>}
          </div>
          {Object.keys(summary.byCurrency).length === 0 && <p className="muted">لا توجد مبيعات.</p>}
          {Object.entries(summary.byCurrency).map(([cur, v]) => (
            <div key={cur} className="summary__cur">
              <div className="summary__total">
                <span>{CURRENCIES.find((c) => c.code === cur)?.label}</span>
                <strong>{formatMoney(v.total, cur as Currency)}</strong>
              </div>
              <div className="muted small">
                {Object.entries(v.byMethod).map(([m, amt]) => `${methodLabel(m)}: ${formatMoney(amt, cur as Currency)}`).join(' · ')}
              </div>
              {v.pendingCod > 0 && <div className="badge badge--warn">غير محصّل (عند الاستلام): {formatMoney(v.pendingCod, cur as Currency)}</div>}
            </div>
          ))}
        </div>
      )}

      <ul className="list">
        {sales?.map((s) => (
          <li key={s.id}>
            <button className={`sale-row ${s.status === 'cancelled' ? 'sale-row--cancelled' : ''}`} onClick={() => onOpen(s.id)}>
              <span className="sale-row__no" dir="ltr">{s.invoice_no}</span>
              <span className="muted small">{new Date(s.created_at).toLocaleString('ar', { timeZone: tz ?? undefined, hour: '2-digit', minute: '2-digit', day: 'numeric', month: 'numeric' })}</span>
              <span>{methodLabel(s.payment_method)}</span>
              <strong>{formatMoney(s.total, s.currency)}</strong>
              {s.status !== 'approved' && <span className="badge">{STATUS_LABELS[s.status] ?? s.status}</span>}
            </button>
          </li>
        ))}
      </ul>
    </section>
  )
}
