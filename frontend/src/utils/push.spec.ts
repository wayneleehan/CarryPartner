import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { apiMode } from '@/api/mode'
import { deletePushSubscription, getPushStatus, savePushSubscription } from '@/api/push'
import { disablePush, enablePush, getPushState, registerServiceWorker, releasePushSubscription, shouldRegisterServiceWorker } from './push'

vi.mock('@/api/mode', () => ({ apiMode: vi.fn(() => 'supabase') }))
vi.mock('@/api/push', () => ({
  savePushSubscription: vi.fn().mockResolvedValue({ count: 1 }),
  deletePushSubscription: vi.fn().mockResolvedValue({ count: 0 }),
  getPushStatus: vi.fn().mockResolvedValue({ count: 0 }),
}))

const UA_ANDROID = 'Mozilla/5.0 (Linux; Android 14) Chrome/120'
const UA_IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Safari/604.1'

const keyBuf = (n: number): ArrayBuffer => new Uint8Array([n, n, n]).buffer
function fakeSub(endpoint = 'https://push.test/e') {
  return {
    endpoint,
    getKey: (name: string) => (name === 'p256dh' ? keyBuf(1) : keyBuf(2)),
    unsubscribe: vi.fn().mockResolvedValue(true),
  }
}

interface Env {
  ua?: string
  standalone?: boolean
  permission?: NotificationPermission
  withApis?: boolean
  existingSub?: ReturnType<typeof fakeSub> | null
  requestResult?: NotificationPermission
}

function setup(env: Env = {}) {
  const { ua = UA_ANDROID, standalone = false, permission = 'default', withApis = true, existingSub = null } = env
  const subscribe = vi.fn().mockResolvedValue(fakeSub('https://push.test/new'))
  const pushManager = { getSubscription: vi.fn().mockResolvedValue(existingSub), subscribe }
  const reg = { pushManager }
  const register = vi.fn().mockResolvedValue(reg)
  const sw = { register, ready: Promise.resolve(reg), getRegistration: vi.fn().mockResolvedValue(reg) }
  Object.defineProperty(navigator, 'userAgent', { configurable: true, value: ua })
  Object.defineProperty(navigator, 'maxTouchPoints', { configurable: true, value: 0 })
  Object.defineProperty(navigator, 'standalone', { configurable: true, value: standalone })
  if (withApis) {
    Object.defineProperty(navigator, 'serviceWorker', { configurable: true, value: sw })
    vi.stubGlobal('PushManager', class {})
    vi.stubGlobal('Notification', { permission, requestPermission: vi.fn().mockResolvedValue(env.requestResult ?? 'granted') })
  } else {
    Reflect.deleteProperty(navigator, 'serviceWorker')
    vi.stubGlobal('PushManager', undefined)
    Reflect.deleteProperty(window, 'PushManager')
    Reflect.deleteProperty(window, 'Notification')
  }
  return { register, subscribe, pushManager, sw }
}

beforeEach(() => {
  vi.mocked(apiMode).mockReturnValue('supabase')
  vi.mocked(savePushSubscription).mockClear()
  vi.mocked(deletePushSubscription).mockClear()
  vi.mocked(getPushStatus).mockReset().mockResolvedValue({ count: 0 })
  vi.stubEnv('VITE_VAPID_PUBLIC_KEY', 'BPublicKeyForTestsOnly_-AAAA')
})
afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})

describe('service worker 註冊條件', () => {
  it('supabase 模式且瀏覽器支援 → 註冊 base + sw.js，scope 為 base', async () => {
    const { register } = setup()
    expect(shouldRegisterServiceWorker()).toBe(true)
    await registerServiceWorker()
    expect(register).toHaveBeenCalledWith(`${import.meta.env.BASE_URL}sw.js`, { scope: import.meta.env.BASE_URL })
  })

  it.each(['mock', 'http'] as const)('%s 模式不註冊', async (mode) => {
    const { register } = setup()
    vi.mocked(apiMode).mockReturnValue(mode)
    expect(shouldRegisterServiceWorker()).toBe(false)
    expect(await registerServiceWorker()).toBeNull()
    expect(register).not.toHaveBeenCalled()
  })

  it('瀏覽器不支援 service worker → 不註冊、不拋錯', async () => {
    setup({ withApis: false })
    expect(shouldRegisterServiceWorker()).toBe(false)
    expect(await registerServiceWorker()).toBeNull()
  })

  it('註冊失敗不拋錯', async () => {
    const { register } = setup()
    register.mockRejectedValue(new Error('boom'))
    expect(await registerServiceWorker()).toBeNull()
  })
})

describe('getPushState', () => {
  it('不支援的瀏覽器 → unsupported', async () => {
    setup({ withApis: false })
    expect(await getPushState()).toBe('unsupported')
  })

  it('沒有設定 VAPID 公鑰 → unsupported', async () => {
    setup()
    vi.stubEnv('VITE_VAPID_PUBLIC_KEY', '')
    expect(await getPushState()).toBe('unsupported')
  })

  it('iOS 非主畫面 → ios-needs-install（即使沒有 PushManager）', async () => {
    setup({ ua: UA_IPHONE, standalone: false, withApis: false })
    expect(await getPushState()).toBe('ios-needs-install')
  })

  it('iOS 主畫面模式 → 依權限判斷', async () => {
    setup({ ua: UA_IPHONE, standalone: true })
    expect(await getPushState()).toBe('off')
  })

  it('權限被拒 → denied', async () => {
    setup({ permission: 'denied' })
    expect(await getPushState()).toBe('denied')
  })

  it('已授權但沒有訂閱 → off；有訂閱 → on 並同步到後端', async () => {
    setup({ permission: 'granted' })
    expect(await getPushState()).toBe('off')
    setup({ permission: 'granted', existingSub: fakeSub() })
    expect(await getPushState()).toBe('on')
    expect(savePushSubscription).toHaveBeenCalledWith(expect.objectContaining({ endpoint: 'https://push.test/e' }))
  })

  it('mock 模式依 mock 訂閱數', async () => {
    vi.mocked(apiMode).mockReturnValue('mock')
    expect(await getPushState()).toBe('off')
    vi.mocked(getPushStatus).mockResolvedValue({ count: 1 })
    expect(await getPushState()).toBe('on')
  })
})

describe('enablePush', () => {
  it('授權 → 註冊 sw、subscribe、存到後端、回 on', async () => {
    const { subscribe, register } = setup({ requestResult: 'granted' })
    expect(await enablePush()).toBe('on')
    expect(register).toHaveBeenCalled()
    expect(subscribe).toHaveBeenCalledWith(expect.objectContaining({ userVisibleOnly: true }))
    expect(savePushSubscription).toHaveBeenCalledWith(expect.objectContaining({ endpoint: 'https://push.test/new', p256dh: 'AQEB', auth: 'AgIC' }))
  })

  it('使用者拒絕 → denied，不訂閱', async () => {
    const { subscribe } = setup({ requestResult: 'denied' })
    expect(await enablePush()).toBe('denied')
    expect(subscribe).not.toHaveBeenCalled()
    expect(savePushSubscription).not.toHaveBeenCalled()
  })

  it('使用者關閉提示未選擇 → off', async () => {
    setup({ requestResult: 'default' })
    expect(await enablePush()).toBe('off')
  })

  it('iOS 非主畫面 → ios-needs-install，不要求權限', async () => {
    setup({ ua: UA_IPHONE })
    expect(await enablePush()).toBe('ios-needs-install')
    expect(Notification.requestPermission).not.toHaveBeenCalled()
  })

  it('mock 模式只記錄狀態', async () => {
    vi.mocked(apiMode).mockReturnValue('mock')
    expect(await enablePush()).toBe('on')
    expect(savePushSubscription).toHaveBeenCalledTimes(1)
  })
})

describe('disablePush', () => {
  it('取消瀏覽器訂閱並刪除後端紀錄', async () => {
    const sub = fakeSub()
    setup({ permission: 'granted', existingSub: sub })
    expect(await disablePush()).toBe('off')
    expect(deletePushSubscription).toHaveBeenCalledWith('https://push.test/e')
    expect(sub.unsubscribe).toHaveBeenCalled()
  })

  it('mock 模式只記錄狀態', async () => {
    vi.mocked(apiMode).mockReturnValue('mock')
    expect(await disablePush()).toBe('off')
    expect(deletePushSubscription).toHaveBeenCalledTimes(1)
  })
})

describe('releasePushSubscription', () => {
  it('刪後端紀錄再取消瀏覽器訂閱', async () => {
    const sub = fakeSub()
    setup({ permission: 'granted', existingSub: sub })
    await releasePushSubscription()
    expect(deletePushSubscription).toHaveBeenCalledWith('https://push.test/e')
    expect(sub.unsubscribe).toHaveBeenCalled()
  })

  it('後端刪除失敗仍取消瀏覽器訂閱，且不拋錯', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    vi.mocked(deletePushSubscription).mockRejectedValueOnce(new Error('401'))
    const sub = fakeSub()
    setup({ permission: 'granted', existingSub: sub })
    await expect(releasePushSubscription()).resolves.toBeUndefined()
    expect(sub.unsubscribe).toHaveBeenCalled()
    warn.mockRestore()
  })

  it('取消訂閱失敗不拋錯', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    const sub = fakeSub()
    sub.unsubscribe.mockRejectedValue(new Error('x'))
    setup({ permission: 'granted', existingSub: sub })
    await expect(releasePushSubscription()).resolves.toBeUndefined()
    warn.mockRestore()
  })

  it('沒有訂閱、不支援、mock 模式 → 什麼都不做', async () => {
    setup({ permission: 'granted', existingSub: null })
    await releasePushSubscription()
    setup({ withApis: false })
    await releasePushSubscription()
    vi.mocked(apiMode).mockReturnValue('mock')
    setup({ permission: 'granted', existingSub: fakeSub() })
    await releasePushSubscription()
    expect(deletePushSubscription).not.toHaveBeenCalled()
  })
})
