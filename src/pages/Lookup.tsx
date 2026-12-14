import { useCallback, useState } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { ScanInput } from '../components/ScanInput'
import { CameraScanner } from '../components/CameraScanner'
import { findByBarcode, formatMoney, isLowStock, searchProducts, type Product } from '../lib/products'

type Props = {
  sb: SupabaseClient
  isOwner: boolean
  onBack: () => void
  onOpenProduct?: (p: Product) => void
  startWithCamera?: boolean
}

/** مسح أو بحث عن منتج: يعرض الاسم والسعر والكمية. لا ينشئ منتجاً تلقائياً أبداً. */
export function Lookup({ sb, isOwner, onBack, onOpenProduct, startWithCamera }: Props) {
  const [camera, setCamera] = useState(!!startWithCamera)
  const [found, setFound] = useState<Product | null>(null)
  const [notFound, setNotFound] = useState('')
  const [results, setResults] = useState<Product[] | null>(null)
  const [query, setQuery] = useState('')
  const [error, setError] = useState('')

  const lookup = useCallback(async (code: string) => {
    setCamera(false)
    setError('')
    setNotFound('')
    setFound(null)
    setResults(null)
    try {
      const p = await findByBarcode(sb, code)
      if (p) setFound(p)
      else setNotFound(code)
    } catch (e) {
      setError((e as Error).message)
    }
  }, [sb])

  async function search() {
    setError('')
    setFound(null)
    setNotFound('')
    try {
      setResults(await searchProducts(sb, query))
    } catch (e) {
      setError((e as Error).message)
    }
  }

  return (
    <section aria-label="البحث عن منتج">
      <div className="section-head">
        <h2>مسح / بحث عن منتج</h2>
        <button className="btn btn--ghost btn--sm" onClick={onBack}>رجوع</button>
      </div>

      <ScanInput onCode={lookup} onCamera={() => setCamera(true)} />

      {error && <p className="notice" role="alert">{error}</p>}
      {notFound && (
        <p className="notice notice--warn" role="alert">
          الباركود <bdi dir="ltr">{notFound}</bdi> غير مسجّل. لم يتم إنشاء أي منتج.
        </p>
      )}
      {found && <ProductCard p={found} isOwner={isOwner} onOpen={onOpenProduct} />}

      <form className="row-form" onSubmit={(e) => { e.preventDefault(); void search() }}>
        <label className="field grow">
          <span className="field__label">بحث بالاسم</span>
          <input className="field__input" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="مثال: فستان" />
        </label>
        <button type="submit" className="btn">بحث</button>
      </form>

      {results && (
        results.length === 0 ? <p className="muted">لا توجد نتائج.</p> : (
          <ul className="list">
            {results.map((p) => (
              <li key={p.id}><ProductCard p={p} isOwner={isOwner} onOpen={onOpenProduct} compact /></li>
            ))}
          </ul>
        )
      )}

      {camera && <CameraScanner onCode={lookup} onClose={() => setCamera(false)} />}
    </section>
  )
}

export function ProductCard({ p, isOwner, onOpen, compact }: {
  p: Product; isOwner: boolean; onOpen?: (p: Product) => void; compact?: boolean
}) {
  const low = isLowStock(p)
  return (
    <div className={`product-card ${compact ? 'product-card--compact' : ''}`} aria-label={`منتج ${p.name}`}>
      <div className="product-card__main">
        <div className="product-card__name">{p.name}{!p.is_active && <span className="badge badge--off"> موقوف</span>}</div>
        <div className="muted small" dir="ltr">{p.barcode} · {p.internal_code}</div>
      </div>
      <div className="product-card__price">{formatMoney(p.sale_price, p.price_currency)}</div>
      <div className={`product-card__qty ${p.qty_on_hand === 0 ? 'is-out' : low ? 'is-low' : ''}`}>
        الكمية: <strong>{p.qty_on_hand}</strong>
        {p.qty_on_hand === 0 ? ' · نفدت' : low ? ' · منخفضة' : ''}
      </div>
      {isOwner && onOpen && (
        <button className="btn btn--sm" onClick={() => onOpen(p)}>تفاصيل</button>
      )}
    </div>
  )
}
