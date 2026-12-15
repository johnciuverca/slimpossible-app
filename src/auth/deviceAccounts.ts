import { getSupabaseConfiguration } from './supabaseConfig'
import type { AuthUser } from './context'

export type DeviceAccount = {
  slot: string
  email: string
  name: string
}

const configuration = getSupabaseConfiguration()
const namespace =
  configuration.state === 'configured'
    ? `slimpossible.accounts.${configuration.url}.`
    : undefined
const validSlot = (slot: string) =>
  slot === 'default' || /^[a-f0-9-]{36}$/.test(slot)

function readAccount(key: string): DeviceAccount | undefined {
  try {
    const value = JSON.parse(localStorage.getItem(key) ?? 'null')
    if (
      value &&
      typeof value.slot === 'string' &&
      validSlot(value.slot) &&
      key === namespace + value.slot &&
      typeof value.email === 'string' &&
      typeof value.name === 'string'
    )
      return value
  } catch {
    // Invalid or unavailable browser storage is treated as empty.
  }
  return undefined
}

export function listDeviceAccounts(): DeviceAccount[] {
  if (!namespace) return []
  try {
    return Object.keys(localStorage)
      .filter((key) => key.startsWith(namespace))
      .flatMap((key) => readAccount(key) ?? [])
  } catch {
    return []
  }
}

function initializeSlot() {
  const fallback = { slot: 'default', login: null, previous: null } as const
  if (!namespace || typeof window === 'undefined') return fallback
  try {
    const url = new URL(window.location.href)
    const previous = sessionStorage.getItem(namespace + 'active') ?? 'default'
    const requested = url.searchParams.get('accountSlot')
    if (!requested) {
      return {
        slot: validSlot(previous) ? previous : 'default',
        login: sessionStorage.getItem(namespace + 'login'),
        previous: sessionStorage.getItem(namespace + 'previous'),
      }
    }

    url.searchParams.delete('accountSlot')
    window.history.replaceState(window.history.state, '', url)
    if (requested !== 'new' && !readAccount(namespace + requested)) {
      return { ...fallback, slot: validSlot(previous) ? previous : 'default' }
    }

    const slot = requested === 'new' ? crypto.randomUUID() : requested
    const login = requested === 'new' ? 'add' : 'switch'
    sessionStorage.setItem(namespace + 'active', slot)
    sessionStorage.setItem(namespace + 'login', login)
    sessionStorage.setItem(namespace + 'previous', previous)
    return { slot, login, previous }
  } catch {
    return fallback
  }
}

// A document and all repositories it starts keep the same auth storage slot.
const active = initializeSlot()
if (namespace && typeof window !== 'undefined') {
  window.addEventListener('pagehide', (event) => {
    if (event.persisted) document.documentElement.hidden = true
  })
  window.addEventListener('pageshow', (event) => {
    if (!event.persisted) return
    const slot = sessionStorage.getItem(namespace + 'active') ?? 'default'
    if (slot !== active.slot) window.location.reload()
    else document.documentElement.hidden = false
  })
}
export const activeAccountSlot = active.slot
export const deviceAccountsEnabled = Boolean(namespace)

export function activeDeviceAccount() {
  return namespace ? readAccount(namespace + activeAccountSlot) : undefined
}

export function switchDeviceAccount(slot: string) {
  window.location.replace(`/login?accountSlot=${encodeURIComponent(slot)}`)
}

export function deviceLogin() {
  if (!namespace || !active.login) return null
  try {
    if (!sessionStorage.getItem(namespace + 'login')) return null
    return {
      mode: active.login,
      account: readAccount(namespace + active.slot),
      previous: active.previous
        ? readAccount(namespace + active.previous)
        : undefined,
    }
  } catch {
    return null
  }
}

export function rememberDeviceAccount(user: AuthUser) {
  if (!namespace || !user.id) return
  try {
    const account: DeviceAccount = {
      slot: active.slot,
      email: user.email,
      name: user.displayName || user.email,
    }
    const key = namespace + active.slot
    const encoded = JSON.stringify(account)
    if (localStorage.getItem(key) !== encoded)
      localStorage.setItem(key, encoded)
    sessionStorage.removeItem(namespace + 'login')
    sessionStorage.removeItem(namespace + 'previous')
  } catch {
    // Normal sign-in also works when browser storage is unavailable.
  }
}

export function forgetDeviceAccount(slot: string) {
  if (namespace) localStorage.removeItem(namespace + slot)
}
