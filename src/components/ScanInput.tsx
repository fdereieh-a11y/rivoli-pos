import { useRef, useState, type FormEvent } from 'react'
import { normalizeBarcode } from '../lib/products'

type Props = {
  onCode: (code: string) => void
  onCamera?: () => void
  autoFocus?: boolean
  label?: string
}

/**
 * خانة الباركود. قارئ Bluetooth يعمل كلوحة مفاتيح: يكتب الرقم ثم Enter،
 * فتُرسل القراءة تلقائياً. ويمكن الكتابة يدوياً ثم الضغط على "بحث".
 */
export function ScanInput({ onCode, onCamera, autoFocus = true, label = 'الباركود' }: Props) {
  const [value, setValue] = useState('')
  const ref = useRef<HTMLInputElement>(null)

  function submit(e: FormEvent) {
    e.preventDefault()
    const code = normalizeBarcode(value)
    if (!code) return
    onCode(code)
    setValue('')
    ref.current?.focus()
  }

  return (
    <form className="scan" onSubmit={submit}>
      <label className="field scan__field">
        <span className="field__label">{label}</span>
        <input
          ref={ref}
          className="field__input"
          dir="ltr"
          inputMode="text"
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="none"
          spellCheck={false}
          enterKeyHint="search"
          autoFocus={autoFocus}
          placeholder="امسح أو اكتب الباركود"
          value={value}
          onChange={(e) => setValue(e.target.value)}
        />
      </label>
      <div className="scan__actions">
        <button type="submit" className="btn btn--gold">بحث</button>
        {onCamera && (
          <button type="button" className="btn" onClick={onCamera}>📷 الكاميرا</button>
        )}
      </div>
    </form>
  )
}
