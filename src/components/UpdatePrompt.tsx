import { useEffect } from 'react'
import { useRegisterSW } from 'virtual:pwa-register/react'

/** يظهر عند توفر نسخة جديدة من التطبيق، أو عند جاهزيته للعمل دون إنترنت. */
export function UpdatePrompt() {
  const {
    needRefresh: [needRefresh, setNeedRefresh],
    offlineReady: [offlineReady, setOfflineReady],
    updateServiceWorker,
  } = useRegisterSW()

  // رسالة "جاهز دون إنترنت" تختفي وحدها حتى لا تغطي الأزرار
  useEffect(() => {
    if (!offlineReady) return
    const t = setTimeout(() => setOfflineReady(false), 4000)
    return () => clearTimeout(t)
  }, [offlineReady, setOfflineReady])

  if (!needRefresh && !offlineReady) return null
  return (
    <>
    <div className="toast-spacer" aria-hidden="true" />
    <div className="toast" role="alert">
      <span>{needRefresh ? 'نسخة جديدة متوفرة.' : 'التطبيق جاهز للفتح دون إنترنت.'}</span>
      {needRefresh && (
        <button className="btn btn--gold btn--sm" onClick={() => updateServiceWorker(true)}>
          تحديث
        </button>
      )}
      <button
        className="btn btn--ghost btn--sm"
        onClick={() => {
          setNeedRefresh(false)
          setOfflineReady(false)
        }}
      >
        إغلاق
      </button>
    </div>
    </>
  )
}
