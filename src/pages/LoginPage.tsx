import { useEffect, useState, type FormEvent } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'

import {
  Button,
  Card,
  PageHeader,
  StatusPill,
  TextInput,
} from '../components/ui'
import { safeInternalPath } from '../auth/authRedirects'
import {
  activeAccountSlot,
  activeDeviceAccount,
  deviceLogin,
  listDeviceAccounts,
  switchDeviceAccount,
} from '../auth/deviceAccounts'
import { useAuth } from '../auth/useAuth'
import { getAuthenticationEnvironmentLabel } from '../auth/supabaseConfig'

type LoginErrors = {
  email?: string
  password?: string
}

const validEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

function validateLogin(email: string, password: string): LoginErrors {
  const errors: LoginErrors = {}

  if (!email.trim()) {
    errors.email = 'Enter your email address.'
  } else if (!validEmail.test(email)) {
    errors.email = 'Enter a valid email address.'
  }

  if (!password) {
    errors.password = 'Enter your password.'
  }

  return errors
}

export function LoginPage() {
  const { signIn, state } = useAuth()
  const location = useLocation()
  const navigate = useNavigate()
  const [accountLogin] = useState(deviceLogin)
  const [registeredAccount] = useState(activeDeviceAccount)
  const [email, setEmail] = useState(registeredAccount?.email ?? '')
  const otherAccounts = listDeviceAccounts().filter(
    ({ slot }) => slot !== activeAccountSlot,
  )
  const [password, setPassword] = useState('')
  const [errors, setErrors] = useState<LoginErrors>({})
  const [submitError, setSubmitError] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)

  useEffect(() => {
    if (state.status !== 'signed-in') return

    navigate(safeInternalPath(location.state), { replace: true })
  }, [location.state, navigate, state.status])

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()

    const nextErrors = validateLogin(email, password)
    setErrors(nextErrors)
    setSubmitError('')

    if (Object.keys(nextErrors).length > 0) {
      return
    }

    if (
      registeredAccount &&
      registeredAccount.email.toLowerCase() !== email.trim().toLowerCase()
    ) {
      setSubmitError(
        'Enter the email for this account, or return to switch accounts.',
      )
      return
    }
    const existing = otherAccounts.find(
      (account) => account.email.toLowerCase() === email.trim().toLowerCase(),
    )
    if (accountLogin?.mode === 'add' && existing) {
      switchDeviceAccount(existing.slot)
      return
    }

    setIsSubmitting(true)
    await signIn(email, password)
    setIsSubmitting(false)
  }

  return (
    <section
      aria-labelledby="login-title"
      className="auth-page mx-auto flex w-full max-w-md flex-1 items-center"
    >
      <Card className="w-full p-8 sm:p-10">
        <PageHeader
          description="Sign in to continue your sustainable progress."
          title="Welcome back."
          titleId="login-title"
        >
          <StatusPill>{getAuthenticationEnvironmentLabel()}</StatusPill>
        </PageHeader>

        {accountLogin?.mode === 'switch' && state.status === 'signed-out' ? (
          <p role="status" className="mt-4 text-sm">
            Sign in again to continue with this account.
          </p>
        ) : null}
        {accountLogin?.previous &&
        accountLogin.previous.slot !== activeAccountSlot ? (
          <Button
            className="mt-4"
            variant="ghost"
            onClick={() => switchDeviceAccount(accountLogin.previous!.slot)}
          >
            Return to {accountLogin.previous.name}
          </Button>
        ) : null}
        {otherAccounts.some(
          ({ slot }) => slot !== accountLogin?.previous?.slot,
        ) ? (
          <div className="mt-4 flex flex-wrap gap-2">
            {otherAccounts
              .filter(({ slot }) => slot !== accountLogin?.previous?.slot)
              .map((account) => (
                <Button
                  key={account.slot}
                  variant="ghost"
                  onClick={() => switchDeviceAccount(account.slot)}
                >
                  Switch to {account.name}
                </Button>
              ))}
          </div>
        ) : null}

        {registeredAccount ? (
          <Button
            className="mt-4"
            variant="ghost"
            onClick={() => switchDeviceAccount('new')}
          >
            Add account
          </Button>
        ) : null}

        <form
          aria-label="Login form"
          className="mt-8 space-y-5"
          noValidate
          onSubmit={handleSubmit}
        >
          <TextInput
            autoComplete="email"
            error={errors.email}
            id="login-email"
            label="Email"
            onChange={(event) => setEmail(event.target.value)}
            type="email"
            value={email}
          />
          <TextInput
            autoComplete="current-password"
            error={errors.password}
            id="login-password"
            label="Password"
            onChange={(event) => setPassword(event.target.value)}
            type="password"
            value={password}
          />

          {state.status === 'error' || submitError ? (
            <p aria-live="polite" className="text-sm text-danger-800">
              {state.status === 'error' ? state.error : submitError}
            </p>
          ) : null}
          {state.status === 'signed-in' ? (
            <p aria-live="polite" className="text-sm text-forest-700">
              Signed in successfully.
            </p>
          ) : null}
          {(location.state as { passwordReset?: boolean } | null)
            ?.passwordReset ? (
            <p aria-live="polite" className="text-sm text-forest-700">
              Your password was updated. Sign in with your new password.
            </p>
          ) : null}

          <Button className="w-full" disabled={isSubmitting} type="submit">
            {isSubmitting ? 'Signing in…' : 'Sign in'}
          </Button>
        </form>

        <p className="mt-6 text-sm leading-6 text-ink-muted">
          Need an account?{' '}
          <Link
            className="text-forest-700 underline"
            state={location.state}
            to="/register"
          >
            Create one
          </Link>
        </p>
        <nav
          aria-label="Authentication links"
          className="mt-6 flex flex-col items-start gap-4"
        >
          <Link
            className="inline-block text-sm text-forest-700 underline"
            to="/forgot-password"
          >
            Forgot your password?
          </Link>
          <Link
            className="inline-block text-sm text-forest-700 underline"
            to="/"
          >
            Back to home
          </Link>
        </nav>
      </Card>
    </section>
  )
}
