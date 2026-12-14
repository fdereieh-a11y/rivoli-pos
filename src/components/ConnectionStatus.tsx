import { useOnline } from '../lib/useOnline'

/**
 * حالة الاتصال. في المراحل القادمة ستُضاف حالات المزامنة:
 * بانتظار المزامنة / تمت المزامنة / فشلت المزامنة.
 */
export function ConnectionStatus() {
  const online = useOnline()
  return (
    <span className={`status ${online ? 'status--ok' : 'status--off'}`} role="status" aria-live="polite">
      <span className="status__dot" aria-hidden="true" />
      {online ? 'متصل' : 'غير متصل'}
    </span>
  )
}
