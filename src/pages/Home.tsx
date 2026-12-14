import { useState } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { Brand } from '../components/Brand'
import { ConnectionStatus } from '../components/ConnectionStatus'
import type { Profile } from '../lib/auth'
import { Users } from './Users'

type Props = { sb: SupabaseClient; profile: Profile; onSignOut: () => void }

const ownerSections = [
  'ملخص المبيعات', 'الأرباح', 'المصروفات', 'المخزون', 'المنتجات', 'سجل الفواتير',
  'المرتجعات', 'العملات وأسعار الصرف', 'سجل التدقيق', 'الإعدادات',
]

/** الشاشة الرئيسية بعد الدخول. ما يظهر هنا للتنقل فقط؛ الصلاحيات الفعلية في قاعدة البيانات. */
export function Home({ sb, profile, onSignOut }: Props) {
  const [view, setView] = useState<'home' | 'users'>('home')
  const isOwner = profile.role === 'owner'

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

      {view === 'users' && isOwner ? (
        <Users sb={sb} me={profile} onBack={() => setView('home')} />
      ) : isOwner ? (
        <section className="grid" aria-label="لوحة المالك">
          <button className="tile tile--active" onClick={() => setView('users')}>
            <span className="tile__title">المستخدمون</span>
            <span className="tile__hint">تفعيل وتعطيل الحسابات</span>
          </button>
          {ownerSections.map((s) => (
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
          <button className="tile" disabled>
            <span className="tile__title">مسح الباركود</span>
            <span className="tile__hint">المرحلة الثانية</span>
          </button>
          <button className="tile" disabled>
            <span className="tile__title">مبيعات اليوم</span>
            <span className="tile__hint">المرحلة الثالثة</span>
          </button>
          <button className="tile" disabled>
            <span className="tile__title">بحث في فواتير اليوم</span>
            <span className="tile__hint">المرحلة الثالثة</span>
          </button>
        </section>
      )}
    </div>
  )
}
