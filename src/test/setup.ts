import '@testing-library/jest-dom/vitest'
import { vi } from 'vitest'

// خدمة PWA غير متاحة في بيئة الاختبار
vi.mock('virtual:pwa-register/react', () => ({
  useRegisterSW: () => ({
    needRefresh: [false, () => {}],
    offlineReady: [false, () => {}],
    updateServiceWorker: () => {},
  }),
}))

import { afterEach } from 'vitest'
import { cleanup } from '@testing-library/react'
afterEach(() => cleanup())
