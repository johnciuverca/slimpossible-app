import { useEffect, useState } from 'react'
import { Button } from '../components/ui'
import { createSupabaseBrowserClient } from '../data/supabase/client'
import {
  activeAccountSlot,
  forgetDeviceAccount,
  listDeviceAccounts,
  switchDeviceAccount,
  type DeviceAccount,
} from './deviceAccounts'

import { createSupabaseAuthGateway } from './supabaseAuth'
import type { ProfileAvatarState } from './context'
import type { ProfileAvatarPresetId } from './profileAvatar'
import { ProfileAvatarImage } from './ProfileAvatarImage'

function AccountAvatar({
  account,
  selected,
  activePhoto,
  activePreset,
}: {
  account: DeviceAccount
  selected: boolean
  activePhoto?: string
  activePreset: ProfileAvatarPresetId | null
}) {
  const { slot, email, name } = account
  const [avatar, setAvatar] = useState<ProfileAvatarState>()
  const [failedPhoto, setFailedPhoto] = useState<string>()
  useEffect(() => {
    if (selected) return
    let current = true
    const gateway = createSupabaseAuthGateway(slot)
    void gateway
      .getSession()
      .then(async (user) => {
        if (!current || user?.email.toLowerCase() !== email.toLowerCase())
          return
        const photo = await gateway.getProfileAvatar?.(user)
        if (current) setAvatar(photo)
      })
      .catch(() => undefined)
    return () => {
      current = false
    }
  }, [email, selected, slot])
  const photo = selected ? activePhoto : avatar?.signedUrl
  const preset = selected ? activePreset : avatar?.presetId

  return (
    <span className="device-account-avatar" aria-hidden="true">
      {photo && photo !== failedPhoto ? (
        <img
          src={photo}
          alt=""
          draggable={false}
          onError={() => setFailedPhoto(photo)}
        />
      ) : preset ? (
        <ProfileAvatarImage
          avatarId={preset}
          className="size-full object-cover"
        />
      ) : (
        name.charAt(0).toUpperCase()
      )}
    </span>
  )
}

export function DeviceAccountOptions({
  name,
  activePhoto,
  activePreset,
  onClose,
}: {
  name: string
  activePhoto?: string
  activePreset: ProfileAvatarPresetId | null
  onClose?: () => void
}) {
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
      <div
        className={
          onClose
            ? 'mb-2 flex items-center justify-between gap-3 px-2'
            : undefined
        }
      >
        <h2 className={`text-base font-bold${onClose ? '' : ' px-2 py-2'}`}>
          {managing ? 'Manage accounts' : 'Switch account'}
        </h2>
        {onClose ? (
          <Button
            className="min-h-11 min-w-11 shrink-0"
            variant="ghost"
            onClick={onClose}
          >
            Close
          </Button>
        ) : null}
      </div>
      <ul className="space-y-1">
        {[active, ...others].map((account) => {
          const selected = account.slot === activeAccountSlot
          const identity = (
            <>
              <AccountAvatar
                account={account}
                selected={selected}
                activePhoto={activePhoto}
                activePreset={activePreset}
              />
              <span className="min-w-0 flex-1 wrap-anywhere">
                <span className="device-account-name block font-bold">
                  {account.name}
                </span>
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
                  aria-current={selected ? 'true' : undefined}
                  className={`device-account-row${selected ? ' is-active' : ''}`}
                >
                  {identity}
                </div>
              ) : (
                <button
                  className="device-account-row w-full text-left hover:bg-page focus-visible:outline-2"
                  disabled={removing}
                  onClick={() => switchDeviceAccount(account.slot)}
                  type="button"
                >
                  {identity}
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
              Add account{' '}
              <span aria-hidden="true" className="ml-1">
                ＋
              </span>
            </Button>
            <Button
              className="w-full justify-start"
              onClick={() => {
                setAccounts(listDeviceAccounts())
                setManaging(true)
              }}
              variant="ghost"
            >
              Manage accounts{' '}
              <span aria-hidden="true" className="ml-1">
                ⚙
              </span>
            </Button>
          </>
        )}
      </div>
    </section>
  )
}
