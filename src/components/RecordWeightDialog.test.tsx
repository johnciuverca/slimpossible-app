import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { RecordWeightDialog } from './RecordWeightDialog'
import { createPersistence } from '../data/persistence'
import type { PersonalWorkspace } from '../data/usePersonalWorkspace'
import { createChallengeFixture } from '../models/fixtures'

const group = createChallengeFixture({ id: 'eligible', name: 'Eligible group' })
function workspace(
  state: 'loading' | 'ready',
  groups = [group],
): PersonalWorkspace {
  return {
    ownerKey: 'synthetic-author',
    userId: 'user-alex',
    persistence: createPersistence({
      status: 'signed-out',
      user: null,
      error: null,
    }),
    personal: { key: '', state: 'ready', data: [], error: '' },
    contexts: {
      key: '',
      state,
      data: { challenges: groups, participants: [] },
      error: '',
    },
    groups: state === 'ready' ? groups : [],
    refresh: vi.fn(),
  }
}
afterEach(cleanup)

it('keeps a losing create draft and tells the user how to resolve the conflict', async () => {
  const readyWorkspace = workspace('ready')
  if (readyWorkspace.persistence.mode === 'unavailable')
    throw new Error('Expected local persistence')
  const onSaved = vi.fn()
  vi.spyOn(
    readyWorkspace.persistence.repositories.personalWeighIns,
    'save',
  ).mockResolvedValue({
    state: 'error',
    error: { kind: 'request', code: '23505', message: 'Date already exists' },
  })
  render(
    <RecordWeightDialog
      workspace={readyWorkspace}
      onClose={vi.fn()}
      onSaved={onSaved}
      initialValues={{
        date: '2026-11-20',
        weightKg: '82',
        note: 'Losing draft',
      }}
    />,
  )

  fireEvent.submit(screen.getByRole('form', { name: 'Personal weigh-in form' }))

  expect(await screen.findByRole('alert')).toHaveTextContent(
    'Choose another date or open the saved entry to edit it.',
  )
  expect(screen.getByLabelText('Date')).toHaveValue('2026-11-20')
  expect(screen.getByLabelText('Weight in kg')).toHaveValue('82')
  expect(screen.getByLabelText('Private note (optional)')).toHaveValue(
    'Losing draft',
  )
  expect(screen.getByRole('checkbox')).toBeChecked()
  expect(onSaved).not.toHaveBeenCalled()
})

it('defaults on the first ready group snapshot once and preserves opt-out across reloads', () => {
  const props = { onClose: vi.fn(), onSaved: vi.fn() }
  const { rerender } = render(
    <RecordWeightDialog {...props} workspace={workspace('loading')} />,
  )
  expect(screen.queryByRole('checkbox')).toBeNull()
  rerender(<RecordWeightDialog {...props} workspace={workspace('ready')} />)
  expect(screen.getByRole('checkbox')).toBeChecked()
  fireEvent.click(screen.getByRole('checkbox'))
  fireEvent.change(screen.getByLabelText('Weight in kg'), {
    target: { value: '82' },
  })
  rerender(<RecordWeightDialog {...props} workspace={workspace('loading')} />)
  rerender(<RecordWeightDialog {...props} workspace={workspace('ready')} />)
  expect(screen.getByRole('checkbox')).not.toBeChecked()
  rerender(
    <RecordWeightDialog
      {...props}
      workspace={workspace('ready', [
        createChallengeFixture({
          id: 'replacement',
          name: 'Replacement group',
        }),
      ])}
    />,
  )
  expect(screen.getByRole('checkbox')).not.toBeChecked()
})

it('does not default a private edit when its group choices arrive later', () => {
  const entry = {
    id: 'private',
    date: '2026-11-20',
    weightKg: 82,
    sharedChallengeIds: [],
  }
  const props = { entry, onClose: vi.fn(), onSaved: vi.fn() }
  const { rerender } = render(
    <RecordWeightDialog {...props} workspace={workspace('loading')} />,
  )
  rerender(<RecordWeightDialog {...props} workspace={workspace('ready')} />)
  expect(screen.getByRole('checkbox')).not.toBeChecked()
})

it('offers deletion inside an existing entry editor with the established confirmation', () => {
  const entry = {
    id: 'saved-entry',
    date: '2026-11-20',
    weightKg: 82,
    sharedChallengeIds: ['eligible'],
  }
  const props = {
    entry,
    onClose: vi.fn(),
    onSaved: vi.fn(),
    onDeleted: vi.fn(),
  }
  render(<RecordWeightDialog {...props} workspace={workspace('ready')} />)

  fireEvent.click(screen.getByRole('button', { name: /^Delete$/ }))

  const confirmation = screen.getByRole('dialog', { name: 'Delete weight?' })
  expect(confirmation).toHaveTextContent('82 kg recorded 2026-11-20')
  expect(confirmation).toHaveTextContent('removes it from ALL shared groups')
  fireEvent.click(within(confirmation).getByRole('button', { name: 'Cancel' }))
  expect(props.onDeleted).not.toHaveBeenCalled()
})
