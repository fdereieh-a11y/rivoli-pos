import { useState } from 'react'
import { Brand } from '../components/Brand'
import { ConnectionStatus } from '../components/ConnectionStatus'

type Props = { onExit: () => void }
type Role = 'employee' | 'owner'

const ownerSections = [
  'ملخص المبيعات', 'الأرباح', 'المصروفات', 'المخزون', 'المنتجات', 'سجل الفواتير',
  'المرتجعات', 'المستخدمون', 'العملات وأسعار الصرف', 'سجل التدقيق', 'الإعدادات',
]

/** معاينة شكل الشاشات فقط. الأزرار غير فعّالة ولا توجد أي أرقام. */
export function Preview({ onExit }: Props) {
  const [role, setRole] = useState<Role>('employee')
  return (
    <div className="shell">
      <header className="topbar">
        <Brand size="sm" />
        <ConnectionStatus />
      </header>
      <p className="demo-banner" role="note">
        معاينة للتصميم فقط — لا توجد بيانات، والأزرار غير مفعّلة بعد.
      </p>
      <div className="tabs" role="tablist" aria-label="نوع المستخدم">
        <button role="tab" aria-selected={role === 'employee'} className="tab" onClick={() => setRole('employee')}>
          الموظف
        </button>
        <button role="tab" aria-selected={role === 'owner'} className="tab" onClick={() => setRole('owner')}>
          المالك
        </button>
      </div>

      {role === 'employee' ? (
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
      ) : (
        <section className="grid" aria-label="لوحة المالك">
          {ownerSections.map((s) => (
            <button key={s} className="tile" disabled>
              <span className="tile__title">{s}</span>
              <span className="tile__hint">قريباً</span>
            </button>
          ))}
        </section>
      )}

      <button className="btn btn--ghost btn--block exit" onClick={onExit}>رجوع لشاشة الدخول</button>
    </div>
  )
}
