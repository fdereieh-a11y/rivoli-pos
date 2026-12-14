import { formatMoney, type Currency } from './products'
import { PAYMENT_METHODS, type PaymentMethod } from './sales'

/** بيانات المحل على الفاتورة. عدّلها هنا إذا تغيّر العنوان أو الرقم. */
export const STORE_INFO = {
  name: 'RIVOLI',
  lines: ['نابلس – سوق الذهب', 'المركز التجاري – مقابل فندق الياسمين'],
  whatsapp: '+972 566 110 650',
  instagram: '@RIVOLI_FASHION',
}

export type ReceiptData = {
  invoiceNo: string
  createdAt: string
  currency: Currency
  method: PaymentMethod
  total: number
  lines: { name: string; qty: number; unitPrice: number }[]
}

export function formatReceiptDate(iso: string, timeZone = 'Asia/Hebron') {
  return new Date(iso).toLocaleString('ar-EG-u-nu-latn', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })
}

/** نص الفاتورة لرسالة واتساب. */
export function receiptText(r: ReceiptData): string {
  const method = PAYMENT_METHODS.find((m) => m.code === r.method)?.label ?? ''
  return [
    `*${STORE_INFO.name}*`,
    `فاتورة رقم ${r.invoiceNo}`,
    formatReceiptDate(r.createdAt),
    '',
    ...r.lines.map((l) => `• ${l.name} × ${l.qty} = ${formatMoney(l.unitPrice * l.qty, r.currency)}`),
    '',
    `*الإجمالي: ${formatMoney(r.total, r.currency)}*`,
    `طريقة الدفع: ${method}`,
    '',
    'شكراً لتسوقكم معنا',
    ...STORE_INFO.lines,
    `واتساب ${STORE_INFO.whatsapp}`,
    STORE_INFO.instagram,
  ].join('\n')
}

/** رابط واتساب: يفتح التطبيق لاختيار جهة الاتصال مع نص الفاتورة جاهز. */
export function whatsappUrl(r: ReceiptData): string {
  return `https://wa.me/?text=${encodeURIComponent(receiptText(r))}`
}
