import { useCallback, useEffect, useState } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { searchProducts, type Product } from '../lib/products'
import { ProductCard } from './Lookup'

type Props = { sb: SupabaseClient; onBack: () => void; onNew: () => void; onOpen: (p: Product) => void }

/** للمالك: قائمة المنتجات مع البحث وفلتر المخزون المنخفض. */
export function Products({ sb, onBack, onNew, onOpen }: Props) {
  const [items, setItems] = useState<Product[] | null>(null)
  const [query, setQuery] = useState('')
  const [lowOnly, setLowOnly] = useState(false)
  const [error, setError] = useState('')

  const load = useCallback(async (q: string) => {
    setError('')
    try { setItems(await searchProducts(sb, q, 200)) } catch (e) { setError((e as Error).message) }
  }, [sb])

  useEffect(() => { void load('') }, [load])

  const shown = (items ?? []).filter((p) => !lowOnly || (p.low_stock_at != null && p.qty_on_hand <= p.low_stock_at) || p.qty_on_hand === 0)

  return (
    <section aria-label="المنتجات">
      <div className="section-head">
        <h2>المنتجات والمخزون</h2>
        <button className="btn btn--ghost btn--sm" onClick={onBack}>رجوع</button>
      </div>
      <button className="btn btn--gold btn--block" onClick={onNew}>+ إضافة منتج</button>
      <form className="row-form" onSubmit={(e) => { e.preventDefault(); void load(query) }}>
        <label className="field grow">
          <span className="field__label">بحث (اسم، باركود، كود)</span>
          <input className="field__input" value={query} onChange={(e) => setQuery(e.target.value)} />
        </label>
        <button type="submit" className="btn">بحث</button>
      </form>
      <label className="check">
        <input type="checkbox" checked={lowOnly} onChange={(e) => setLowOnly(e.target.checked)} />
        المنخفض والنافد فقط
      </label>
      {error && <p className="notice" role="alert">{error}</p>}
      {!items ? <p className="muted">جارٍ التحميل…</p> : shown.length === 0 ? (
        <p className="muted">{items.length === 0 ? 'لا توجد منتجات بعد. ابدأ بإضافة منتج.' : 'لا توجد نتائج.'}</p>
      ) : (
        <ul className="list">
          {shown.map((p) => <li key={p.id}><ProductCard p={p} isOwner onOpen={onOpen} compact /></li>)}
        </ul>
      )}
    </section>
  )
}
