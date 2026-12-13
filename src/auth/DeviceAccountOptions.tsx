import { useState } from 'react'
import { Button } from '../components/ui'
import { createSupabaseBrowserClient } from '../data/supabase/client'
import {
  activeAccountSlot,
  forgetDeviceAccount,
  listDeviceAccounts,
  switchDeviceAccount,
  type DeviceAccount,
} from './deviceAccounts'

export function DeviceAccountOptions({ name }: { name: string }) {
  const [accounts, setAccounts] = useState(listDeviceAccounts)
  const [managing, setManaging] = useState(false)
  const [confirm, setConfirm] = useState<DeviceAccount>()
  const [removing, setRemoving] = useState(false)
  const [error, setError] = useState('')
  const savedActive = accounts.find(({ slot }) => slot === activeAccountSlot)
  const active = {
    slot: activeAccountSlot,
    name,
    email: savedActive?.email ?? '',
  }
  const others = accounts.filter(({ slot }) => slot !== activeAccountSlot)

  async function remove(account: DeviceAccount) {
    setRemoving(true)
    setError('')
    try {
      const result = createSupabaseBrowserClient(undefined, account.slot)
      if (result.state !== 'configured') throw new Error(result.message)
      const { error: signOutError } = await result.client.auth.signOut({
        scope: 'local',
      })
      if (signOutError) throw signOutError
      forgetDeviceAccount(account.slot)
      if (account.slot === activeAccountSlot) {
        switchDeviceAccount(others[0]?.slot ?? 'new')
        return
      }
      setAccounts(listDeviceAccounts())
      setConfirm(undefined)
    } catch {
      setError('Could not remove this account. Try again.')
    } finally {
      setRemoving(false)
    }
  }

  return (
    <section aria-label={managing ? 'Manage accounts' : 'Switch account'}>
      <h2 className="px-2 py-2 text-base font-bold">
        {managing ? 'Manage accounts' : 'Switch account'}
      </h2>
      <ul className="space-y-1">
        {[active, ...others].map((account) => {
          const selected = account.slot === activeAccountSlot
          const identity = (
            <>
              <span className="device-account-avatar" aria-hidden="true">
                {account.name.charAt(0).toUpperCase()}
              </span>
              <span className="min-w-0 flex-1 wrap-anywhere">
                <span className="block font-bold">{account.name}</span>
                {selected ? (
                  <span className="block text-xs">Active</span>
                ) : null}
              </span>
            </>
          )
          return (
            <li key={account.slot}>
              {selected || managing ? (
                <div
                  className={`device-account-row${selected ? ' is-active' : ''}`}
                >
                  {identity}
                  {selected ? <span aria-hidden="true">✓</span> : null}
                </div>
              ) : (
                <button
                  className="device-account-row w-full text-left hover:bg-page focus-visible:outline-2"
                  disabled={removing}
                  onClick={() => switchDeviceAccount(account.slot)}
                  type="button"
                >
                  {identity}
                  <span aria-hidden="true">›</span>
                </button>
              )}
              {managing ? (
                <Button
                  aria-label={`Remove ${account.name} from this device`}
                  className="w-full justify-start"
                  disabled={removing}
                  onClick={() => setConfirm(account)}
                  variant="ghost"
                >
                  Remove from this device
                </Button>
              ) : null}
            </li>
          )
        })}
      </ul>
      {confirm ? (
        <div className="space-y-2 border-t border-line p-2">
          <p>Remove {confirm.name} from this device?</p>
          <div className="flex flex-wrap gap-2">
            <Button disabled={removing} onClick={() => void remove(confirm)}>
              {removing ? 'Removing…' : 'Remove account'}
            </Button>
            <Button
              disabled={removing}
              onClick={() => setConfirm(undefined)}
              variant="ghost"
            >
              Cancel
            </Button>
          </div>
        </div>
      ) : null}
      {error ? (
        <p role="alert" className="p-2">
          {error}
        </p>
      ) : null}
      <div className="mt-2 border-t border-line pt-2">
        {managing ? (
          <Button
            className="w-full justify-start"
            disabled={removing}
            onClick={() => {
              setManaging(false)
              setConfirm(undefined)
              setError('')
            }}
            variant="ghost"
          >
            Back to accounts
          </Button>
        ) : (
          <>
            <Button
              className="w-full justify-start"
              onClick={() => switchDeviceAccount('new')}
              variant="ghost"
            >
              <span aria-hidden="true">＋</span> Add account
            </Button>
            <Button
              className="w-full justify-start"
              onClick={() => {
                setAccounts(listDeviceAccounts())
                setManaging(true)
              }}
              variant="ghost"
            >
              <span aria-hidden="true">⚙</span> Manage accounts
            </Button>
          </>
        )}
      </div>
    </section>
  )
}
