import { useEffect, useRef, useState } from 'react'
import { normalizeBarcode } from '../lib/products'
import type { DecodeHintType as HintType } from '@zxing/library'

type Props = { onCode: (code: string) => void; onClose: () => void }

/** مسح الباركود بكاميرا الجهاز (iPhone/iPad/Android). يحتاج إذن الكاميرا و HTTPS. */
export function CameraScanner({ onCode, onClose }: Props) {
  const videoRef = useRef<HTMLVideoElement>(null)
  const [error, setError] = useState('')
  const doneRef = useRef(false)

  useEffect(() => {
    let stop: (() => void) | null = null
    let cancelled = false
    ;(async () => {
      if (!navigator.mediaDevices?.getUserMedia) {
        setError('هذا المتصفح لا يدعم الكاميرا. استخدم خانة الباركود أو قارئ Bluetooth.')
        return
      }
      try {
        const { BrowserMultiFormatReader } = await import('@zxing/browser')
        const { BarcodeFormat, DecodeHintType } = await import('@zxing/library')
        // لازم تحديد الأنواع صراحة؛ بدونها لا يقرأ المكتبة شيئاً (تم اكتشافه بالاختبار)
        const hints = new Map<HintType, unknown>([
          [DecodeHintType.POSSIBLE_FORMATS, [
            BarcodeFormat.EAN_13, BarcodeFormat.EAN_8, BarcodeFormat.UPC_A, BarcodeFormat.UPC_E,
            BarcodeFormat.CODE_128, BarcodeFormat.CODE_39, BarcodeFormat.ITF, BarcodeFormat.QR_CODE,
          ]],
        ])
        const reader = new BrowserMultiFormatReader(hints, { delayBetweenScanAttempts: 150 })
        // القراءة قد تصل قبل أن ينتهي تشغيل الكاميرا، لذلك نحفظ أداة الإيقاف في متغير يُملأ لاحقاً
        let controls: { stop: () => void } | null = null
        let stopWhenReady = false
        controls = await reader.decodeFromConstraints(
          { video: { facingMode: { ideal: 'environment' } }, audio: false },
          videoRef.current!,
          (result) => {
            if (result && !doneRef.current) {
              doneRef.current = true
              navigator.vibrate?.(80)
              if (controls) controls.stop()
              else stopWhenReady = true
              onCode(normalizeBarcode(result.getText()))
            }
          },
        )
        if (cancelled || stopWhenReady) controls.stop()
        else stop = () => controls?.stop()
      } catch (e) {
        const name = (e as { name?: string }).name
        setError(
          name === 'NotAllowedError'
            ? 'تم رفض إذن الكاميرا. اسمح للموقع باستخدام الكاميرا من إعدادات المتصفح.'
            : name === 'NotFoundError'
              ? 'لا توجد كاميرا في هذا الجهاز.'
              : 'تعذّر تشغيل الكاميرا.',
        )
      }
    })()
    return () => {
      cancelled = true
      stop?.()
    }
  }, [onCode])

  return (
    <div className="camera" role="dialog" aria-label="مسح بالكاميرا">
      <div className="camera__box">
        {error ? (
          <p className="notice" role="alert">{error}</p>
        ) : (
          <>
            <div className="camera__stage">
              <video ref={videoRef} className="camera__video" playsInline muted />
              <div className="camera__frame" aria-hidden="true" />
            </div>
            <p className="muted small">وجّه الكاميرا نحو الباركود</p>
          </>
        )}
        <button className="btn btn--block" onClick={onClose}>إغلاق</button>
      </div>
    </div>
  )
}
