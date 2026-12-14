import { useState } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { Brand } from '../components/Brand'
import { ConnectionStatus } from '../components/ConnectionStatus'
import type { Profile } from '../lib/auth'
import type { Product } from '../lib/products'
import { Users } from './Users'
import { Lookup } from './Lookup'
import { Products } from './Products'
import { ProductForm } from './ProductForm'
import { ProductDetail } from './ProductDetail'

type Props = { sb: SupabaseClient; profile: Profile; onSignOut: () => void }

type View =
  | { name: 'home' }
  | { name: 'users' }
  | { name: 'lookup'; camera?: boolean }
  | { name: 'products' }
  | { name: 'newProduct' }
  | { name: 'product'; product: Product }

const ownerSoon = [
  'ملخص المبيعات', 'الأرباح', 'المصروفات', 'سجل الفواتير',
  'المرتجعات', 'العملات وأسعار الصرف', 'سجل التدقيق', 'الإعدادات',
]

/** الشاشة الرئيسية بعد الدخول. ما يظهر هنا للتنقل فقط؛ الصلاحيات الفعلية في قاعدة البيانات. */
export function Home({ sb, profile, onSignOut }: Props) {
  const [view, setView] = useState<View>({ name: 'home' })
  const isOwner = profile.role === 'owner'
  const home = () => setView({ name: 'home' })
  const openProduct = (p: Product) => setView({ name: 'product', product: p })

  let body
  switch (view.name) {
    case 'users':
      body = isOwner ? <Users sb={sb} me={profile} onBack={home} /> : null
      break
    case 'lookup':
      body = <Lookup sb={sb} isOwner={isOwner} onBack={home} startWithCamera={view.camera}
        onOpenProduct={isOwner ? openProduct : undefined} />
      break
    case 'products':
      body = isOwner ? <Products sb={sb} onBack={home} onNew={() => setView({ name: 'newProduct' })} onOpen={openProduct} /> : null
      break
    case 'newProduct':
      body = isOwner ? <ProductForm sb={sb} onSaved={openProduct} onCancel={() => setView({ name: 'products' })} /> : null
      break
    case 'product':
      body = isOwner ? <ProductDetail sb={sb} product={view.product} onBack={() => setView({ name: 'products' })} /> : null
      break
    default:
      body = isOwner ? (
        <section className="grid" aria-label="لوحة المالك">
          <button className="tile tile--active" onClick={() => setView({ name: 'products' })}>
            <span className="tile__title">المنتجات والمخزون</span>
            <span className="tile__hint">إضافة، باركود، كميات</span>
          </button>
          <button className="tile tile--active" onClick={() => setView({ name: 'lookup', camera: true })}>
            <span className="tile__title">مسح الباركود</span>
            <span className="tile__hint">كاميرا أو قارئ</span>
          </button>
          <button className="tile tile--active" onClick={() => setView({ name: 'users' })}>
            <span className="tile__title">المستخدمون</span>
            <span className="tile__hint">تفعيل وتعطيل الحسابات</span>
          </button>
          {ownerSoon.map((s) => (
            <button key={s} className="tile" disabled>
              <span className="tile__title">{s}</span>
              <span className="tile__hint">قريباً</span>
            </button>
          ))}
        </section>
      ) : (
        <section className="grid grid--employee" aria-label="شاشة الموظف">
          <button className="tile tile--primary" disabled>
            <span className="tile__title">بيع جديد</span>
            <span className="tile__hint">المرحلة الثالثة</span>
          </button>
          <button className="tile tile--active" onClick={() => setView({ name: 'lookup', camera: true })}>
            <span className="tile__title">مسح الباركود</span>
            <span className="tile__hint">الاسم والسعر والكمية</span>
          </button>
          <button className="tile tile--active" onClick={() => setView({ name: 'lookup' })}>
            <span className="tile__title">بحث عن منتج</span>
            <span className="tile__hint">بالاسم أو الباركود</span>
          </button>
          <button className="tile" disabled>
            <span className="tile__title">مبيعات اليوم</span>
            <span className="tile__hint">المرحلة الثالثة</span>
          </button>
        </section>
      )
  }

  return (
    <div className="shell">
      <header className="topbar">
        <Brand size="sm" />
        <ConnectionStatus />
      </header>
      <div className="whoami">
        <span>
          {profile.full_name} — <strong>{isOwner ? 'المالك' : 'الموظف'}</strong>
        </span>
        <button className="btn btn--ghost btn--sm" onClick={onSignOut}>خروج</button>
      </div>
      {body}
    </div>
  )
}
