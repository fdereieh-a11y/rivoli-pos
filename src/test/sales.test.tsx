import { describe, expect, it, vi } from 'vitest'
import { render, screen, fireEvent, act } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { Product } from '../lib/products'
import {
  addToCart, cartCurrencies, cartSubtotal, dayRangeUtc, setQty, summarize, todayInZone, type Sale as SaleT,
} from '../lib/sales'
import { Sale } from '../pages/Sale'
import { useScannerCapture } from '../lib/useScannerCapture'

const dress: Product = {
  id: 'p1', internal_code: 'R00001', barcode: '2000000000015', name: 'فستان سهرة',
  sale_price: 250, price_currency: 'ILS', qty_on_hand: 2, low_stock_at: null, is_active: true,
}
const scarf: Product = { ...dress, id: 'p2', barcode: '2000000000022', name: 'شال', sale_price: 35.5, qty_on_hand: 5 }
const usdBag: Product = { ...dress, id: 'p3', barcode: '2000000000039', name: 'شنطة', sale_price: 40, price_currency: 'USD', qty_on_hand: 3 }

function fakeSb(products: Product[], opts: { maxPct?: number; rpcError?: string } = {}) {
  const rpc = vi.fn(async (_fn: string, args: Record<string, unknown>) => {
    if (opts.rpcError) return { data: null, error: { message: opts.rpcError } }
    return {
      data: { id: 's1', invoice_no: 'R-000001', status: 'approved', currency: args.p_currency, subtotal: 0, discount: args.p_discount, total: 535.5, payment_method: args.p_payment_method },
      error: null,
    }
  })
  const sb = {
    rpc,
    from: (table: string) => {
      let code = ''
      const q = {
        select: () => q, order: () => q, limit: () => q, or: () => Promise.resolve({ data: products, error: null }),
        eq: (_c: string, v: string) => { code = v; return q },
        maybeSingle: async () => table === 'stores'
          ? { data: { timezone: 'Asia/Hebron', employee_max_discount_pct: opts.maxPct ?? 0 }, error: null }
          : { data: products.find((p) => p.barcode === code) ?? null, error: null },
      }
      return q
    },
  }
  return { sb: sb as unknown as SupabaseClient, rpc }
}

const sale = (o: Partial<SaleT>): SaleT => ({
  id: 'x', invoice_no: 'R-1', status: 'approved', currency: 'ILS', subtotal: 0, discount: 0, total: 0,
  payment_method: 'cash', customer_name: null, customer_phone: null, note: null, created_at: '', created_by: '', cancel_reason: null, ...o,
})

describe('cart helpers', () => {
  it('same product increments quantity instead of a new line', () => {
    let c = addToCart([], dress)
    c = addToCart(c, dress)
    c = addToCart(c, scarf)
    expect(c.map((l) => [l.product.id, l.qty])).toEqual([['p1', 2], ['p2', 1]])
    expect(cartSubtotal(c)).toBe(535.5)
    expect(setQty(c, 'p1', 0).length).toBe(1)
  })
  it('detects mixed currencies', () => {
    expect(cartCurrencies(addToCart(addToCart([], dress), usdBag))).toEqual(['ILS', 'USD'])
  })
})

describe('store day in timezone', () => {
  it('converts a Hebron day to a UTC range', () => {
    // 2026-12-14 في الشتاء = UTC+2
    expect(dayRangeUtc('2026-12-14', 'Asia/Hebron')).toEqual({ from: '2026-12-13T22:00:00.000Z', to: '2026-12-14T22:00:00.000Z' })
    // الصيف = UTC+3
    expect(dayRangeUtc('2026-07-01', 'Asia/Hebron').from).toBe('2026-06-30T21:00:00.000Z')
  })
  it('today follows the store clock, not UTC', () => {
    expect(todayInZone('Asia/Hebron', new Date('2026-12-14T23:30:00Z'))).toBe('2026-12-15')
  })
})

describe('summary', () => {
  it('never adds different currencies, skips cancelled, separates pending COD', () => {
    const s = summarize([
      sale({ id: 'a', total: 100 }),
      sale({ id: 'b', total: 50, payment_method: 'cod' }),
      sale({ id: 'c', total: 20, currency: 'USD', payment_method: 'bank_transfer' }),
      sale({ id: 'd', total: 999, status: 'cancelled' }),
    ], [{ sale_id: 'b', status: 'pending' }])
    expect(s.count).toBe(3)
    expect(s.cancelled).toBe(1)
    expect(s.byCurrency.ILS).toEqual({ total: 150, byMethod: { cash: 100, cod: 50 }, pendingCod: 50 })
    expect(s.byCurrency.USD.total).toBe(20)
  })
})

describe('Sale screen', () => {
  it('scan two items, approve once, shows invoice number; double click = one request', async () => {
    const { sb, rpc } = fakeSb([dress, scarf])
    render(<Sale sb={sb} onBack={() => {}} onOpenSale={() => {}} />)
    await userEvent.type(screen.getByLabelText('الباركود'), '2000000000015{Enter}')
    await screen.findByText('فستان سهرة')
    await userEvent.type(screen.getByLabelText('الباركود'), '2000000000022{Enter}')
    await screen.findByText('شال')
    expect(screen.getByText('285.50 ₪')).toBeInTheDocument()
    const btn = screen.getByRole('button', { name: 'اعتماد البيع' })
    await act(async () => { fireEvent.click(btn); fireEvent.click(btn) })
    expect(await screen.findByText('R-000001', { selector: '.done__no' })).toBeInTheDocument()
    expect(rpc).toHaveBeenCalledTimes(1)
    const args = rpc.mock.calls[0][1]
    expect(args.p_items).toEqual([{ product_id: 'p1', qty: 1 }, { product_id: 'p2', qty: 1 }])
    expect(args.p_currency).toBe('ILS')
  })

  it('cannot add more than stock', async () => {
    const { sb } = fakeSb([dress])
    render(<Sale sb={sb} onBack={() => {}} onOpenSale={() => {}} />)
    for (let i = 0; i < 3; i++) await userEvent.type(screen.getByLabelText('الباركود'), '2000000000015{Enter}')
    expect(await screen.findByRole('alert')).toHaveTextContent('المتوفر 2')
    expect(screen.getByLabelText('كمية فستان سهرة')).toHaveTextContent('2')
  })

  it('blocks mixed currencies', async () => {
    const { sb, rpc } = fakeSb([dress, usdBag])
    render(<Sale sb={sb} onBack={() => {}} onOpenSale={() => {}} />)
    await userEvent.type(screen.getByLabelText('الباركود'), '2000000000015{Enter}')
    await userEvent.type(screen.getByLabelText('الباركود'), '2000000000039{Enter}')
    expect(await screen.findByText(/عملات مختلفة/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'اعتماد البيع' })).toBeDisabled()
    expect(rpc).not.toHaveBeenCalled()
  })

  it('seller can change the price; only changed prices are sent; no discount / COD', async () => {
    const { sb, rpc } = fakeSb([dress, scarf])
    render(<Sale sb={sb} onBack={() => {}} onOpenSale={() => {}} />)
    await userEvent.type(screen.getByLabelText('الباركود'), '2000000000015{Enter}')
    await userEvent.type(screen.getByLabelText('الباركود'), '2000000000022{Enter}')
    await screen.findByText('شال')
    expect(screen.queryByLabelText(/خصم/)).toBeNull()
    expect(screen.queryByRole('radio', { name: 'عند الاستلام' })).toBeNull()
    await userEvent.click(screen.getByLabelText('تعديل سعر فستان سهرة'))
    const input = screen.getByLabelText('سعر فستان سهرة')
    await userEvent.clear(input); await userEvent.type(input, '0{Enter}')
    expect(screen.getByRole('alert')).toHaveTextContent('أكبر من صفر')
    await userEvent.clear(input); await userEvent.type(input, '220{Enter}')
    expect(screen.getByText('255.50 ₪')).toBeInTheDocument()   // 220 + 35.5
    await userEvent.click(screen.getByRole('button', { name: 'اعتماد البيع' }))
    await screen.findByText('R-000001', { selector: '.done__no' })
    expect(rpc.mock.calls[0][1].p_items).toEqual([{ product_id: 'p1', qty: 1, unit_price: 220 }, { product_id: 'p2', qty: 1 }])
    expect(rpc.mock.calls[0][1].p_discount).toBe(0)
    const wa = screen.getByRole('link', { name: 'واتساب' }).getAttribute('href')!
    const text = decodeURIComponent(wa.split('text=')[1])
    expect(text).toContain('R-000001')
    expect(text).toContain('فستان سهرة × 1 = 220.00 ₪')
    expect(text).toContain('الإجمالي')
  })

  it('server error keeps the cart and shows the message', async () => {
    const { sb } = fakeSb([dress], { rpcError: 'لا توجد كمية كافية من "فستان سهرة" (المتوفر 0).' })
    render(<Sale sb={sb} onBack={() => {}} onOpenSale={() => {}} />)
    await userEvent.type(screen.getByLabelText('الباركود'), '2000000000015{Enter}')
    await userEvent.click(await screen.findByRole('button', { name: 'اعتماد البيع' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('المتوفر 0')
    expect(screen.getByText('فستان سهرة')).toBeInTheDocument()
  })
})

function Capture({ onCode }: { onCode: (c: string) => void }) { useScannerCapture(onCode); return <input aria-label="other" /> }

describe('global scanner capture', () => {
  it('fast keystrokes + Enter outside inputs = a scan', () => {
    const onCode = vi.fn()
    render(<Capture onCode={onCode} />)
    for (const k of '2000000000015') fireEvent.keyDown(window, { key: k })
    fireEvent.keyDown(window, { key: 'Enter' })
    expect(onCode).toHaveBeenCalledWith('2000000000015')
  })
  it('ignores typing inside inputs', () => {
    const onCode = vi.fn()
    render(<Capture onCode={onCode} />)
    const input = screen.getByLabelText('other')
    for (const k of '123456') fireEvent.keyDown(input, { key: k })
    fireEvent.keyDown(input, { key: 'Enter' })
    expect(onCode).not.toHaveBeenCalled()
  })
})
