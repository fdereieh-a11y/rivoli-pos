import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { SupabaseClient } from '@supabase/supabase-js'
import { formatMoney, isLowStock, normalizeBarcode, type Product } from '../lib/products'
import { validateProductForm } from '../pages/ProductForm'
import { ScanInput } from '../components/ScanInput'
import { Lookup } from '../pages/Lookup'

const dress: Product = {
  id: 'p1', internal_code: 'R00001', barcode: '2000000000015', name: 'فستان سهرة',
  sale_price: 250, price_currency: 'ILS', qty_on_hand: 1, low_stock_at: 2, is_active: true,
}

function fakeSb(products: Product[]) {
  const rpc = vi.fn()
  const sb = {
    rpc,
    from: () => {
      let code = ''
      const q = {
        select: () => q, order: () => q, limit: () => q, or: () => Promise.resolve({ data: products, error: null }),
        eq: (_c: string, v: string) => { code = v; return q },
        maybeSingle: async () => ({ data: products.find((p) => p.barcode === code) ?? null, error: null }),
      }
      return q
    },
  }
  return { sb: sb as unknown as SupabaseClient, rpc }
}

describe('helpers', () => {
  it('formats money with currency symbol', () => {
    expect(formatMoney(250, 'ILS')).toBe('250.00 ₪')
    expect(formatMoney(10.5, 'USD')).toBe('10.50 $')
  })
  it('flags low stock', () => {
    expect(isLowStock({ qty_on_hand: 2, low_stock_at: 2 })).toBe(true)
    expect(isLowStock({ qty_on_hand: 3, low_stock_at: 2 })).toBe(false)
    expect(isLowStock({ qty_on_hand: 0, low_stock_at: null })).toBe(false)
  })
  it('cleans scanner input', () => {
    expect(normalizeBarcode(' 2000000000015\r\n')).toBe('2000000000015')
  })
})

describe('product form validation', () => {
  const ok = { name: 'فستان', barcode: '', price: '250', cost: '', qty: '3', low: '' }
  it('accepts a new product with empty barcode (auto)', () => expect(validateProductForm(ok, true)).toEqual({}))
  it('requires a barcode when editing', () => expect(validateProductForm(ok, false).barcode).toBeDefined())
  it('rejects bad values', () => {
    const e = validateProductForm({ name: '', barcode: 'ab', price: '-1', cost: 'x', qty: '1.5', low: '-2' }, true)
    expect(Object.keys(e).sort()).toEqual(['barcode', 'cost', 'low', 'name', 'price', 'qty'])
  })
  it('accepts comma decimals', () => expect(validateProductForm({ ...ok, price: '99,5' }, true)).toEqual({}))
})

describe('ScanInput (Bluetooth scanner types then presses Enter)', () => {
  it('submits on Enter and clears', async () => {
    const onCode = vi.fn()
    render(<ScanInput onCode={onCode} />)
    const input = screen.getByLabelText('الباركود')
    await userEvent.type(input, '2000000000015{Enter}')
    expect(onCode).toHaveBeenCalledWith('2000000000015')
    expect(input).toHaveValue('')
  })
  it('ignores empty input', async () => {
    const onCode = vi.fn()
    render(<ScanInput onCode={onCode} />)
    await userEvent.type(screen.getByLabelText('الباركود'), '   {Enter}')
    expect(onCode).not.toHaveBeenCalled()
  })
})

describe('Lookup', () => {
  it('shows name, price and quantity after scanning', async () => {
    const { sb } = fakeSb([dress])
    render(<Lookup sb={sb} isOwner={false} onBack={() => {}} />)
    await userEvent.type(screen.getByLabelText('الباركود'), '2000000000015{Enter}')
    const card = await screen.findByLabelText('منتج فستان سهرة')
    expect(card).toHaveTextContent('250.00 ₪')
    expect(card).toHaveTextContent('الكمية: 1')
    expect(card).toHaveTextContent('منخفضة')
  })

  it('unknown barcode shows a clear message and creates nothing', async () => {
    const { sb, rpc } = fakeSb([dress])
    render(<Lookup sb={sb} isOwner onBack={() => {}} />)
    await userEvent.type(screen.getByLabelText('الباركود'), '999999{Enter}')
    expect(await screen.findByRole('alert')).toHaveTextContent('غير مسجّل. لم يتم إنشاء أي منتج')
    expect(rpc).not.toHaveBeenCalled()
  })

  it('employee sees no details button (no cost access)', async () => {
    const { sb } = fakeSb([dress])
    render(<Lookup sb={sb} isOwner={false} onBack={() => {}} />)
    await userEvent.type(screen.getByLabelText('الباركود'), '2000000000015{Enter}')
    await screen.findByLabelText('منتج فستان سهرة')
    expect(screen.queryByText('تفاصيل')).toBeNull()
    expect(screen.queryByText(/التكلفة/)).toBeNull()
  })
})
