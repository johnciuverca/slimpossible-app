import { Link, useNavigate } from 'react-router-dom'
import { useEffect, useRef, useState } from 'react'

import { Button, FeedbackPanel } from '../components/ui'
import { UnsavedChangesDialog } from '../components/UnsavedChangesDialog'
import { safeProfileDisplayName } from './profileName'
import { switchDeviceAccount } from './deviceAccounts'
import { DeviceAccountOptions } from './DeviceAccountOptions'
import { useAuth } from './useAuth'
import { trapDialogFocus } from '../components/dialogFocus'
import { ProfileNameForm } from './ProfileNameForm'
import { ProfileEmailForm } from './ProfileEmailForm'
import { ProfilePasswordForm } from './ProfilePasswordForm'
import { ProfileAvatarForm } from './ProfileAvatarForm'
import { ProfileAvatarImage } from './ProfileAvatarImage'
import type { ProfileAvatarPresetId } from './profileAvatar'

export function AuthSessionUI() {
  const { retrySession, signOut, state, supportsDeviceAccounts } = useAuth()
  const navigate = useNavigate()

  async function handleLogout() {
    await signOut()
    if (supportsDeviceAccounts) switchDeviceAccount('new')
    else navigate('/login', { replace: true })
  }

  if (state.status === 'loading') {
    return (
      <div
        aria-busy="true"
        aria-live="polite"
        className="flex items-center gap-2 text-xs text-ink-muted"
      >
        <span className="rounded-full border border-forest-700/25 bg-forest-50 px-2 py-0.5 font-bold uppercase tracking-wide text-forest-800">
          Loading
        </span>
        <span>Checking session…</span>
      </div>
    )
  }

  if (state.status === 'error') {
    return (
      <div className="flex flex-wrap items-center gap-3">
        <FeedbackPanel className="p-2" tone="error">
          {state.error}
        </FeedbackPanel>
        <Button onClick={retrySession} variant="secondary">
          Retry
        </Button>
      </div>
    )
  }

  if (state.status === 'signed-in') {
    return (
      <AccountControl
        key={`${state.user.id}:${state.user.email}`}
        name={
          safeProfileDisplayName(state.user.displayName, state.user.email) ||
          'Your account'
        }
        email={state.user.email}
        displayName={
          safeProfileDisplayName(state.user.displayName, state.user.email) ?? ''
        }
        profileError={state.profileError}
        onLogout={handleLogout}
      />
    )
  }

  return (
    <Link
      className="rounded-sm text-sm font-semibold text-forest-800 underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-forest-700"
      to="/login"
    >
      Log in
    </Link>
  )
}

function AccountControl({
  name,
  displayName,
  email,
  profileError,
  onLogout,
}: {
  name: string
  displayName: string
  email: string
  profileError?: string
  onLogout: () => Promise<void>
}) {
  const { getProfileAvatar, supportsDeviceAccounts } = useAuth()
  const [avatarUrl, setAvatarUrl] = useState<string>()
  const [avatarPreset, setAvatarPreset] =
    useState<ProfileAvatarPresetId | null>(null)
  const avatarRetry = useRef(false)
  const [avatarDirty, setAvatarDirty] = useState(false)
  const [avatarSaving, setAvatarSaving] = useState(false)
  const [profile, setProfile] = useState(false)
  const [usernameDirty, setUsernameDirty] = useState(false)
  const [usernameSaving, setUsernameSaving] = useState(false)
  const [emailDirty, setEmailDirty] = useState(false)
  const [emailSaving, setEmailSaving] = useState(false)
  const [passwordDirty, setPasswordDirty] = useState(false)
  const [passwordSaving, setPasswordSaving] = useState(false)
  const [confirmProfileDismiss, setConfirmProfileDismiss] = useState(false)
  const menu = useRef<HTMLDetailsElement>(null)
  const [menuOpen, setMenuOpen] = useState(false)
  const sheet = useRef<HTMLDialogElement>(null)
  const [sheetOpen, setSheetOpen] = useState(false)
  useEffect(() => {
    if (sheetOpen && !sheet.current?.open) sheet.current?.showModal()
  }, [sheetOpen])
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const refresh = () => {
      void getProfileAvatar?.()
        .then((avatar) => {
          setAvatarUrl(avatar?.signedUrl)
          setAvatarPreset(avatar?.presetId ?? null)
          avatarRetry.current = false
        })
        .catch(() => {
          setAvatarUrl(undefined)
          setAvatarPreset(null)
        })
    }
    refresh()
    const timer = window.setInterval(refresh, 4 * 60 * 1000)
    window.addEventListener('profile-avatar-updated', refresh)
    return () => {
      window.clearInterval(timer)
      window.removeEventListener('profile-avatar-updated', refresh)
    }
  }, [getProfileAvatar])
  useEffect(() => {
    const closeOnOutsidePointer = (event: PointerEvent) => {
      if (
        menu.current?.open &&
        event.target instanceof Node &&
        !menu.current.contains(event.target)
      ) {
        menu.current.open = false
      }
    }
    document.addEventListener('pointerdown', closeOnOutsidePointer)
    return () =>
      document.removeEventListener('pointerdown', closeOnOutsidePointer)
  }, [])
  useEffect(() => {
    if (!profile) return
    const element = dialog.current
    element?.showModal()
    element?.querySelector<HTMLButtonElement>('[data-profile-close]')?.focus()
    return () => element?.close()
  }, [profile])
  useEffect(() => {
    if (
      confirmProfileDismiss &&
      !usernameDirty &&
      !usernameSaving &&
      !emailDirty &&
      !emailSaving &&
      !passwordDirty &&
      !passwordSaving &&
      !avatarDirty &&
      !avatarSaving
    )
      setConfirmProfileDismiss(false)
  }, [
    confirmProfileDismiss,
    emailDirty,
    emailSaving,
    passwordDirty,
    passwordSaving,
    avatarDirty,
    avatarSaving,
    usernameDirty,
    usernameSaving,
  ])
  const close = () => {
    setConfirmProfileDismiss(false)
    setUsernameDirty(false)
    setUsernameSaving(false)
    setEmailDirty(false)
    setEmailSaving(false)
    setPasswordDirty(false)
    setPasswordSaving(false)
    setAvatarDirty(false)
    setAvatarSaving(false)
    dialog.current?.close()
    setProfile(false)
    menu.current?.querySelector('summary')?.focus()
  }
  const requestClose = () => {
    if (
      usernameDirty ||
      usernameSaving ||
      emailDirty ||
      emailSaving ||
      passwordDirty ||
      passwordSaving ||
      avatarDirty ||
      avatarSaving
    ) {
      setConfirmProfileDismiss(true)
      return
    }
    close()
  }
  const options = (
    <>
      {supportsDeviceAccounts ? (
        <DeviceAccountOptions
          name={name}
          activePhoto={avatarUrl}
          activePreset={avatarPreset}
        />
      ) : null}
      <Button
        aria-label="Profile"
        className="w-full justify-start"
        variant="ghost"
        onClick={() => {
          menu.current?.removeAttribute('open')
          sheet.current?.close()
          setProfile(true)
        }}
      >
        Profile
      </Button>
      <Button
        aria-label="Log out"
        className="w-full justify-start"
        onClick={() => {
          sheet.current?.close()
          void onLogout()
        }}
        variant="ghost"
      >
        Log out
      </Button>
    </>
  )
  return (
    <>
      <details
        ref={menu}
        onToggle={(event) => setMenuOpen(event.currentTarget.open)}
        className="account-control relative"
        onKeyDown={(event) => {
          if (event.key === 'Escape') {
            event.preventDefault()
            if (menu.current) menu.current.open = false
            menu.current?.querySelector('summary')?.focus()
          }
        }}
      >
        <summary
          aria-label={`Profile and account for ${name}`}
          title="Profile and account"
          onClick={(event) => {
            if (
              !supportsDeviceAccounts ||
              !window.matchMedia('(max-width: 640px)').matches
            )
              return
            event.preventDefault()
            setSheetOpen(true)
          }}
          className="flex min-h-11 cursor-pointer items-center gap-3 rounded-xl border border-line px-3 py-2 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-forest-700"
        >
          <span className="account-avatar" aria-hidden="true">
            {avatarUrl ? (
              <img
                src={avatarUrl}
                alt=""
                className="h-full w-full rounded-full object-cover"
                onError={() => {
                  if (avatarRetry.current) return
                  avatarRetry.current = true
                  setAvatarUrl(undefined)
                  window.setTimeout(() => {
                    void getProfileAvatar?.()
                      .then((avatar) => {
                        setAvatarUrl(avatar?.signedUrl)
                        setAvatarPreset(avatar?.presetId ?? null)
                      })
                      .catch(() => {
                        setAvatarUrl(undefined)
                        setAvatarPreset(null)
                      })
                  }, 0)
                }}
              />
            ) : avatarPreset ? (
              <ProfileAvatarImage
                avatarId={avatarPreset}
                className="h-full w-full rounded-full"
              />
            ) : (
              name.charAt(0).toUpperCase()
            )}
          </span>
          <span className="account-name min-w-0 truncate">{name}</span>
          <span className="account-chevron" aria-hidden="true">
            <svg viewBox="0 0 12 10" width="12" height="10" fill="none">
              <path
                d="m2 3 4 4 4-4"
                stroke="currentColor"
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth="1.6"
              />
            </svg>
          </span>
        </summary>
        <div
          className={`account-options absolute right-0 z-30 mt-2 rounded-xl border border-line bg-panel p-2 shadow-panel ${supportsDeviceAccounts ? 'device-account-dropdown' : 'w-44'}`}
        >
          {!sheetOpen && (!supportsDeviceAccounts || menuOpen) ? options : null}
        </div>
      </details>
      {sheetOpen ? (
        <dialog
          aria-label="Profile and accounts"
          className="device-account-sheet border border-line bg-panel p-3 text-ink backdrop:bg-black/60"
          ref={sheet}
          onKeyDown={trapDialogFocus}
          onClose={() => {
            setSheetOpen(false)
            menu.current?.querySelector('summary')?.focus()
          }}
        >
          <Button
            className="float-right"
            variant="ghost"
            onClick={() => sheet.current?.close()}
          >
            Close
          </Button>
          {options}
        </dialog>
      ) : null}
      {profile ? (
        <dialog
          ref={dialog}
          aria-labelledby="account-profile-title"
          className="m-auto w-[calc(100%_-_2rem)] max-w-md rounded-2xl border border-line bg-panel p-6 text-ink shadow-panel backdrop:bg-black/60"
          onKeyDown={trapDialogFocus}
          onClick={(event) => {
            if (event.target !== event.currentTarget) return
            const bounds = event.currentTarget.getBoundingClientRect()
            const outside =
              event.clientX < bounds.left ||
              event.clientX > bounds.right ||
              event.clientY < bounds.top ||
              event.clientY > bounds.bottom
            if (outside) requestClose()
          }}
          onCancel={(event) => {
            if (event.target !== event.currentTarget) return
            event.preventDefault()
            requestClose()
          }}
        >
          <h2 id="account-profile-title" className="text-2xl font-bold">
            Profile
          </h2>
          <ProfileAvatarForm
            onDirtyChange={setAvatarDirty}
            onSavingChange={setAvatarSaving}
          />
          {profileError ? (
            <p className="mt-4 text-sm text-danger-800" role="status">
              {profileError}
            </p>
          ) : null}
          <ProfileNameForm
            displayName={displayName}
            onDirtyChange={setUsernameDirty}
            onSavingChange={setUsernameSaving}
          />
          <ProfileEmailForm
            email={email}
            onDirtyChange={setEmailDirty}
            onSavingChange={setEmailSaving}
          />
          <ProfilePasswordForm
            onDirtyChange={setPasswordDirty}
            onSavingChange={setPasswordSaving}
          />
          <Button data-profile-close onClick={requestClose}>
            Close Profile
          </Button>
        </dialog>
      ) : null}
      {confirmProfileDismiss ? (
        <UnsavedChangesDialog
          saving={
            usernameSaving || emailSaving || passwordSaving || avatarSaving
          }
          onStay={() => setConfirmProfileDismiss(false)}
          onDiscard={close}
        />
      ) : null}
    </>
  )
}
