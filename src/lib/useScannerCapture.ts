import { useEffect, useRef } from 'react'

/**
 * يلتقط قراءة قارئ الباركود (USB/Bluetooth يعمل كلوحة مفاتيح) حتى لو لم يكن المؤشر في خانة.
 * القارئ يكتب بسرعة كبيرة (أقل من ~50ms بين الأحرف) ثم Enter، بعكس الكتابة اليدوية.
 */
export function useScannerCapture(onCode: (code: string) => void, enabled = true) {
  const buf = useRef('')
  const last = useRef(0)
  const cb = useRef(onCode)
  cb.current = onCode

  useEffect(() => {
    if (!enabled) return
    function onKey(e: KeyboardEvent) {
      const t = e.target as HTMLElement | null
      // إذا كان المستخدم يكتب في خانة، نتركها تتعامل بنفسها
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) return
      const now = e.timeStamp || performance.now()
      if (now - last.current > 80) buf.current = ''
      last.current = now
      if (e.key === 'Enter') {
        if (buf.current.length >= 4) {
          e.preventDefault()
          cb.current(buf.current)
        }
        buf.current = ''
      } else if (e.key.length === 1) {
        buf.current += e.key
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [enabled])
}
