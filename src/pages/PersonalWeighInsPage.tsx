import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'

import { Button, Card, PageHeader, StatusPill } from '../components/ui'
import { WeightPageHeader } from '../components/WeightPageHeader'
import {
  EstimatedPersonalWeightRecordCard,
  PersonalWeightRecordCard,
} from '../components/PersonalWeightRecordCard'
import { DeleteWeightDialog } from '../components/DeleteWeightDialog'
import { usePersonalWorkspace } from '../data/usePersonalWorkspace'
import { notifyPersonalWeightChange } from '../data/personalWeightChanges'
import {
  PersonalWeighInEditor,
  type PersonalWeighInFormValues,
} from '../components/PersonalWeighInEditor'
import { useOptionalAuth } from '../auth/useAuth'
import { createPersistence } from '../data/persistence'
import type { Challenge } from '../models/challenge'
import {
  defaultNewWeighInShares,
  isEligibleSharingGroup,
} from '../models/groupSharingEligibility'
import { participantFixture } from '../models/fixtures'
import type { PersonalWeighIn } from '../models/personalWeighIn'
import {
  estimatedHistoryDatePage,
  interpolateMissingWeightsForDates,
} from '../models/estimatedWeighIns'
import {
  personalWeighInToday,
  parsePersonalWeighInWeight,
  validatePersonalWeighIn,
} from '../models/personalWeighIn'

const emptyForm: PersonalWeighInFormValues = {
  date: personalWeighInToday(),
  note: '',
  sharedChallengeIds: [],
  weightKg: '',
}

export function PersonalWeighInsPage() {
  const workspace = usePersonalWorkspace()
  const [deleteTarget, setDeleteTarget] = useState<{
    key: string
    entry: PersonalWeighIn
  } | null>(null)
  const { state: authState } = useOptionalAuth()
  const persistence = useMemo(() => createPersistence(authState), [authState])
  const userId =
    persistence.mode === 'remote'
      ? (authState.user?.id ?? '')
      : (authState.user?.id ?? participantFixture.userId)
  const requestKey = `${authState.user?.id ?? 'local'}:${persistence.mode}`
  const latestRequestKey = useRef(requestKey)
  latestRequestKey.current = requestKey

  const [entries, setEntries] = useState<PersonalWeighIn[]>([])
  const [groups, setGroups] = useState<Challenge[]>([])
  const [values, setValues] = useState(emptyForm)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [errors, setErrors] = useState<
    Partial<Record<keyof PersonalWeighInFormValues, string>>
  >({})
  const [isLoading, setIsLoading] = useState(true)
  const [isSaving, setIsSaving] = useState(false)
  const [loadError, setLoadError] = useState('')
  const [groupsError, setGroupsError] = useState('')
  const [submitError, setSubmitError] = useState('')
  const [sharesWarning, setSharesWarning] = useState('')
  const [success, setSuccess] = useState('')
  const [estimateNotice, setEstimateNotice] = useState('')
  const [historyPageIndex, setHistoryPageIndex] = useState(0)
  const editorRegion = useRef<HTMLDivElement>(null)
  const draftChanged = useRef(false)
  const [focusRevision, setFocusRevision] = useState(0)
  const historyPage = useMemo(
    () => estimatedHistoryDatePage(entries, historyPageIndex),
    [entries, historyPageIndex],
  )
  const actualByDate = useMemo(
    () => new Map(entries.map((entry) => [entry.date, entry])),
    [entries],
  )
  const estimatedByDate = useMemo(
    () =>
      new Map(
        interpolateMissingWeightsForDates(entries, historyPage.dates).map(
          (entry) => [entry.date, entry],
        ),
      ),
    [entries, historyPage.dates],
  )
  useEffect(() => {
    if (!focusRevision) return
    editorRegion.current?.scrollIntoView?.({
      block: 'start',
      behavior: 'instant',
    })
    editorRegion.current
      ?.querySelector<HTMLInputElement>('#personal-weigh-in-weight')
      ?.focus({ preventScroll: true })
  }, [focusRevision])

  useEffect(() => {
    let current = true
    setIsLoading(true)
    setIsSaving(false)
    setDeleteTarget(null)
    setEntries([])
    setGroups([])
    setValues(emptyForm)
    draftChanged.current = false
    setEditingId(null)
    setLoadError('')
    setGroupsError('')
    setSubmitError('')
    setSharesWarning('')
    setSuccess('')
    setEstimateNotice('')
    setHistoryPageIndex(0)

    async function load() {
      if (persistence.mode === 'unavailable') {
        if (current) {
          setLoadError(persistence.message)
          setIsLoading(false)
        }
        return
      }

      const [entriesResult, groupsResult, participantsResult] =
        await Promise.all([
          persistence.repositories.personalWeighIns.listForUser(userId),
          persistence.repositories.challenges.listVisibleToUser(userId),
          persistence.repositories.participants.listForUser(userId),
        ])
      if (!current) return
      if (entriesResult.state === 'error') {
        setLoadError(entriesResult.error.message)
      } else if (entriesResult.state === 'success') {
        setEntries(entriesResult.data)
      }
      if (
        groupsResult.state === 'error' ||
        participantsResult.state === 'error'
      ) {
        setGroupsError(
          'Group choices could not be loaded. You can still save privately.',
        )
      } else if (groupsResult.state === 'success') {
        const eligibleGroups = groupsResult.data.filter((challenge) =>
          isEligibleSharingGroup(challenge, userId, participantsResult.data),
        )
        setGroups(eligibleGroups)
        if (!draftChanged.current) {
          setValues((current) => ({
            ...current,
            sharedChallengeIds: defaultNewWeighInShares(
              eligibleGroups,
              entriesResult.state === 'success' ? entriesResult.data : [],
            ),
          }))
        }
      }
      setIsLoading(false)
    }

    void load()
    return () => {
      current = false
    }
  }, [persistence, requestKey, userId])

  function updateValue(
    field: keyof PersonalWeighInFormValues,
    value: string | string[],
  ) {
    draftChanged.current = true
    setValues((current) =>
      field === 'sharedChallengeIds'
        ? { ...current, sharedChallengeIds: Array.isArray(value) ? value : [] }
        : { ...current, [field]: String(value) },
    )
    setErrors((current) => ({ ...current, [field]: undefined }))
    setSubmitError('')
    setSuccess('')
  }

  function startEditing(entry: PersonalWeighIn) {
    if (groupsError && entry.sharedChallengeIds.length > 0) {
      setSubmitError(
        'Group choices could not be verified. Reload before editing a shared entry; its existing shares have not changed.',
      )
      return
    }
    const eligibleIds = new Set(groups.map(({ id }) => id))
    const unavailableShares = entry.sharedChallengeIds.some(
      (id) => !eligibleIds.has(id),
    )
    setEditingId(entry.id)
    setEstimateNotice('')
    setFocusRevision((value) => value + 1)
    draftChanged.current = false
    setValues({
      date: entry.date,
      note: entry.note ?? '',
      sharedChallengeIds: entry.sharedChallengeIds.filter((id) =>
        eligibleIds.has(id),
      ),
      weightKg: String(entry.weightKg),
    })
    setSubmitError('')
    setSharesWarning(
      unavailableShares
        ? 'A previous group share is no longer eligible. Saving will remove that unavailable share.'
        : '',
    )
    setErrors({})
    setSuccess('')
    editorRegion.current?.scrollIntoView?.({
      block: 'start',
      behavior: 'instant',
    })
    editorRegion.current
      ?.querySelector<HTMLInputElement>('#personal-weigh-in-weight')
      ?.focus({ preventScroll: true })
  }

  function cancelEditing() {
    draftChanged.current = false
    setEditingId(null)
    setEstimateNotice('')
    setValues({
      ...emptyForm,
      sharedChallengeIds: defaultNewWeighInShares(groups, entries),
    })
    setErrors({})
    setSubmitError('')
    setSharesWarning('')
    setSuccess('')
  }

  function startEstimate(estimate: { date: string; weightKg: number }) {
    draftChanged.current = true
    setEditingId(null)
    setValues({
      date: estimate.date,
      note: '',
      sharedChallengeIds: defaultNewWeighInShares(groups, entries),
      weightKg: String(estimate.weightKg),
    })
    setErrors({})
    setSubmitError('')
    setSharesWarning('')
    setSuccess('')
    setEstimateNotice(
      'Estimated from your surrounding saved weigh-ins. Saving adds a real weigh-in; review the optional group checkboxes before saving.',
    )
    setFocusRevision((value) => value + 1)
  }

  function recordWeight() {
    setFocusRevision((value) => value + 1)
    // The header action resumes unfinished input rather than replacing it.
    if (!draftChanged.current) {
      const todayEntry = entries.find(
        ({ date }) => date === personalWeighInToday(),
      )
      if (todayEntry) startEditing(todayEntry)
      else cancelEditing()
    }
    editorRegion.current?.scrollIntoView?.({
      block: 'start',
      behavior: 'instant',
    })
    editorRegion.current
      ?.querySelector<HTMLInputElement>('#personal-weigh-in-weight')
      ?.focus({ preventScroll: true })
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (persistence.mode === 'unavailable' || !userId) {
      setSubmitError(
        persistence.mode === 'unavailable'
          ? persistence.message
          : 'A signed-in user is required to save a weigh-in.',
      )
      return
    }
    const existingEntry = entries.find((entry) =>
      editingId ? entry.id === editingId : entry.date === values.date,
    )
    if (groupsError && existingEntry?.sharedChallengeIds.length) {
      setSubmitError(
        'Group choices could not be verified. Reload before correcting a shared entry; its existing shares have not changed.',
      )
      return
    }
    if (!editingId && existingEntry) {
      setSubmitError(
        'An entry already exists for that date. Edit the saved record to preserve its note and sharing.',
      )
      return
    }
    const input = {
      ...(editingId ? { id: editingId } : {}),
      date: values.date,
      note: values.note.trim() || undefined,
      sharedChallengeIds: values.sharedChallengeIds,
      weightKg: parsePersonalWeighInWeight(values.weightKg) ?? Number.NaN,
    }
    const validation = validatePersonalWeighIn(input)
    if (!validation.success) {
      const next: typeof errors = {}
      validation.issues.forEach(({ field, message }) => {
        if (field !== 'id') next[field] = message
      })
      setErrors(next)
      setSubmitError('Please correct the highlighted fields before saving.')
      setSuccess('')
      return
    }

    if (
      sharesWarning &&
      !window.confirm(
        'Save this correction and remove shares to groups that are no longer eligible?',
      )
    )
      return
    setIsSaving(true)
    setSubmitError('')
    setSuccess('')
    const saveResult = await persistence.repositories.personalWeighIns.save(
      userId,
      validation.data,
    )
    if (latestRequestKey.current !== requestKey) return
    setIsSaving(false)
    if (saveResult.state === 'error') {
      setSubmitError(
        saveResult.error.code === '23505'
          ? 'A weigh-in already exists for that date. Edit that entry instead.'
          : saveResult.error.message,
      )
      return
    }
    if (saveResult.state === 'empty') {
      setSubmitError('That weigh-in could not be saved.')
      return
    }
    const reloaded =
      await persistence.repositories.personalWeighIns.listForUser(userId)
    if (latestRequestKey.current !== requestKey) return
    if (reloaded.state === 'success') setEntries(reloaded.data)
    else if (reloaded.state === 'empty') setEntries([])
    setEditingId(null)
    draftChanged.current = false
    setSharesWarning('')
    setValues({
      ...emptyForm,
      sharedChallengeIds: defaultNewWeighInShares(
        groups,
        reloaded.state === 'success' ? reloaded.data : [],
      ),
    })
    setErrors({})
    notifyPersonalWeightChange(userId)
    setSuccess(
      persistence.mode === 'remote'
        ? 'Personal weigh-in saved.'
        : 'Personal weigh-in saved in this browser.',
    )
    setEstimateNotice('')
    setEstimateNotice('')
  }

  return (
    <section
      aria-labelledby="personal-weigh-ins-title"
      className="mx-auto w-full max-w-6xl space-y-4"
    >
      <WeightPageHeader
        action={
          <Button
            data-weight-owner={workspace.ownerKey}
            disabled={isLoading || !!loadError || isSaving}
            onClick={recordWeight}
          >
            Record weight
          </Button>
        }
      >
        <PageHeader title="Weigh-ins" titleId="personal-weigh-ins-title">
          <StatusPill>
            {persistence.mode === 'remote'
              ? 'Remote data'
              : persistence.mode === 'local'
                ? 'Local storage'
                : 'Remote unavailable'}
          </StatusPill>
        </PageHeader>
      </WeightPageHeader>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1.1fr)_minmax(280px,0.9fr)]">
        <div ref={editorRegion} className="min-w-0 scroll-mt-6">
          <Card className="p-4">
            <h2 className="mb-4 text-lg font-bold text-ink">
              {editingId ? 'Edit weigh-in' : 'Record weight'}
            </h2>
            {groupsError ? (
              <p className="mb-4 text-sm text-amber-800" role="status">
                {groupsError}
              </p>
            ) : null}
            {estimateNotice ? (
              <p className="mb-4 text-sm text-ink-muted" role="status">
                {estimateNotice}
              </p>
            ) : null}
            {loadError ? (
              <p className="mb-4 text-sm text-red-700" role="alert">
                {loadError}
              </p>
            ) : null}
            {isLoading ? (
              <p aria-live="polite" role="status">
                Loading your personal weigh-ins…
              </p>
            ) : !loadError ? (
              <PersonalWeighInEditor
                key={editingId ?? 'new'}
                errors={errors}
                groups={groups}
                isSaving={isSaving}
                onCancel={editingId ? cancelEditing : undefined}
                onChange={updateValue}
                onSubmit={handleSubmit}
                submitLabel={editingId ? 'Update weight' : 'Save weight'}
                values={values}
              />
            ) : null}
            {submitError ? (
              <p
                aria-live="polite"
                className="mt-5 text-sm text-red-700"
                role="alert"
              >
                {submitError}
              </p>
            ) : null}
            {sharesWarning ? (
              <p className="mt-5 text-sm text-amber-800" role="status">
                {sharesWarning}
              </p>
            ) : null}
            {success ? (
              <p
                aria-live="polite"
                className="mt-5 text-sm text-forest-800"
                role="status"
              >
                {success}
              </p>
            ) : null}
          </Card>
        </div>

        <Card aria-labelledby="personal-history-title" className="p-4">
          <h2
            className="text-lg font-bold text-ink"
            id="personal-history-title"
          >
            Your saved weigh-ins
          </h2>
          {isLoading ? (
            <p
              aria-live="polite"
              className="mt-5 text-sm text-ink-muted"
              role="status"
            >
              Loading saved weigh-ins…
            </p>
          ) : entries.length === 0 ? (
            <p className="mt-4 text-sm text-ink-muted">
              No saved weigh-ins yet.
            </p>
          ) : (
            <ul
              aria-label="Personal weigh-in history"
              className="mt-4 space-y-2"
            >
              {historyPage.dates.map((date) => {
                const entry = actualByDate.get(date)
                if (entry)
                  return (
                    <PersonalWeightRecordCard
                      key={entry.id}
                      entry={entry}
                      groupName={(id) =>
                        groups.find((group) => group.id === id)?.name ??
                        'an unavailable group'
                      }
                      onEdit={() => startEditing(entry)}
                      onDelete={() =>
                        setDeleteTarget({ key: workspace.ownerKey, entry })
                      }
                      disabled={isSaving}
                    />
                  )
                const estimate = estimatedByDate.get(date)
                return estimate ? (
                  <EstimatedPersonalWeightRecordCard
                    key={`estimated:${date}`}
                    date={date}
                    weightKg={estimate.weightKg}
                    onRecord={() => startEstimate(estimate)}
                  />
                ) : null
              })}
            </ul>
          )}
          {!isLoading && historyPage.pageCount > 1 ? (
            <nav
              aria-label="Personal weigh-in history pages"
              className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-3"
            >
              <button
                type="button"
                disabled={historyPage.pageIndex === 0}
                onClick={() =>
                  setHistoryPageIndex((page) => Math.max(0, page - 1))
                }
                className="min-h-11 rounded-lg border border-line px-3 text-sm font-semibold text-forest-800 disabled:opacity-50"
              >
                Newer dates
              </button>
              <span className="text-xs text-ink-muted" aria-live="polite">
                Dates {historyPage.firstPosition}–{historyPage.lastPosition} of{' '}
                {historyPage.totalDates} · newest first
              </span>
              <button
                type="button"
                disabled={historyPage.pageIndex >= historyPage.pageCount - 1}
                onClick={() => setHistoryPageIndex((page) => page + 1)}
                className="min-h-11 rounded-lg border border-line px-3 text-sm font-semibold text-forest-800 disabled:opacity-50"
              >
                Older dates
              </button>
            </nav>
          ) : null}
        </Card>
      </div>

      <Link
        className="inline-flex min-h-11 items-center text-sm font-semibold text-forest-800 underline"
        to="/dashboard"
      >
        Dashboard overview
      </Link>
      {deleteTarget?.key === workspace.ownerKey ? (
        <DeleteWeightDialog
          key={`${deleteTarget.key}:${deleteTarget.entry.id}`}
          workspace={workspace}
          entry={deleteTarget.entry}
          onClose={() => setDeleteTarget(null)}
          onDeleted={() => {
            const entry = deleteTarget.entry
            setDeleteTarget(null)
            setEntries((current) => current.filter(({ id }) => id !== entry.id))
            if (editingId === entry.id) cancelEditing()
            setSuccess('Weigh-in and its group shares were deleted.')
            workspace.refresh()
          }}
        />
      ) : null}
    </section>
  )
}
