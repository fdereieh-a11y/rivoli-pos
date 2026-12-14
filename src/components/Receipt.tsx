import { formatMoney } from '../lib/products'
import { PAYMENT_METHODS } from '../lib/sales'
import { STORE_INFO, formatReceiptDate, whatsappUrl, type ReceiptData } from '../lib/receipt'

/** الفاتورة المطبوعة: مخفية على الشاشة، وتظهر وحدها عند الطباعة. */
export function PrintableReceipt({ r }: { r: ReceiptData }) {
  return (
    <div className="receipt" aria-hidden="true">
      <div className="receipt__brand">{STORE_INFO.name}</div>
      <div className="receipt__center">{STORE_INFO.lines.map((l) => <div key={l}>{l}</div>)}</div>
      <hr />
      <div className="receipt__row"><span>فاتورة</span><span dir="ltr">{r.invoiceNo}</span></div>
      <div className="receipt__row"><span>التاريخ</span><span>{formatReceiptDate(r.createdAt)}</span></div>
      <hr />
      {r.lines.map((l, i) => (
        <div key={i} className="receipt__item">
          <div>{l.name}</div>
          <div className="receipt__row"><span>{l.qty} × {formatMoney(l.unitPrice, r.currency)}</span><span>{formatMoney(l.unitPrice * l.qty, r.currency)}</span></div>
        </div>
      ))}
      <hr />
      <div className="receipt__row receipt__total"><span>الإجمالي</span><span>{formatMoney(r.total, r.currency)}</span></div>
      <div className="receipt__row"><span>الدفع</span><span>{PAYMENT_METHODS.find((m) => m.code === r.method)?.label}</span></div>
      <hr />
      <div className="receipt__center">
        <div>شكراً لتسوقكم معنا</div>
        <div dir="ltr">WhatsApp {STORE_INFO.whatsapp}</div>
        <div dir="ltr">{STORE_INFO.instagram}</div>
      </div>
    </div>
  )
}

/** زرّا الطباعة وواتساب. */
export function ReceiptActions({ r }: { r: ReceiptData }) {
  return (
    <>
      <div className="two-col receipt-actions">
        <button type="button" className="btn" onClick={() => window.print()}>🖨️ طباعة</button>
        <a className="btn btn--wa" href={whatsappUrl(r)} target="_blank" rel="noopener noreferrer">واتساب</a>
      </div>
      <PrintableReceipt r={r} />
    </>
  )
}
