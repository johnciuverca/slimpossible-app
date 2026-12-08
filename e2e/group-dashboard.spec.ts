import { expect, test, type Page } from '@playwright/test'
import { createHash } from 'node:crypto'

const ownGroupId = '11111111-1111-4111-8111-111111111111'
const secondGroupId = '22222222-2222-4222-8222-222222222222'
const viewerId = '33333333-3333-4333-8333-333333333333'
const otherViewerId = '44444444-4444-4444-8444-444444444444'
const memberKey = (group: string, viewer: string) =>
  createHash('md5').update(`${group}:${viewer}`).digest('hex')
const supabaseRestUrl = 'https://group-preview.supabase.co/rest/v1'
type TargetChangeControl = { hold?: boolean; release?: () => void }
type StartingWeightCorrectionControl = { hold?: boolean; release?: () => void }

function shiftDate(dateOnly: string, days: number) {
  const date = new Date(`${dateOnly}T00:00:00.000Z`)
  date.setUTCDate(date.getUTCDate() + days)
  return date.toISOString().slice(0, 10)
}

async function groupLink(page: Page, name: string) {
  const trigger = page.getByRole('button', { name: /^Choose group/ })
  if ((await trigger.getAttribute('aria-expanded')) !== 'true')
    await trigger.click()
  return page
    .locator('.group-switcher-panel')
    .getByRole('link', { name: name.replace(/^Group · /, ''), exact: true })
}

async function expandSeptember20Week(page: Page) {
  const marker = page
    .locator('circle[data-point-kind="weekly-summary"][data-date="2026-09-20"]')
    .first()
  await marker.press('Enter')
  await page.getByRole('button', { name: 'Expand week' }).press('Enter')
  await page.keyboard.press('Escape')
  await page.mouse.move(8, 8)
}

async function installGroupFixtures(
  page: Page,
  multiple = false,
  ownEntries = false,
  differentWeights = false,
  initialOwnWeight?: number,
  priorOwnWeight?: number,
  targetChangeControl?: TargetChangeControl,
  startingWeightCorrectionControl?: StartingWeightCorrectionControl,
  challengeOwnerId = 'e2e-owner',
  options: {
    privateEntryAtEstimatedDate?: boolean
    privateEntrySharedWithOtherGroup?: boolean
    duplicateEstimateOnSave?: boolean
    estimateShareOptOut?: boolean
    holdPersonalContexts?: boolean
    participantAvatars?: boolean
    finalizedWeeklyResultForPrimaryGroup?: boolean
    finalizedSunday?: string
    singleProvisionalLeader?: boolean
    weeklyResultMode?: 'finalized' | 'unfinished' | 'error' | 'pending'
    ownSundayRecorded?: boolean
    groupName?: string
    holdChallengeList?: boolean
  } = {},
) {
  const challengeId = ownEntries ? ownGroupId : 'e2e-challenge'
  const secondId = ownEntries ? secondGroupId : 'e2e-second-group'
  const requests: string[] = []
  let ownWeight: number | null =
    initialOwnWeight ?? (differentWeights ? 95.1 : 88.5)
  let ownEstimatedSaved = false
  let ownEstimatedSavedWeight: number | null = null
  let ownEstimatedSharedChallengeIds: string[] = []
  let privateEntryAtEstimatedDate = options.privateEntryAtEstimatedDate ?? false
  let privateEntryWeight = 84.25
  const privateEntryNote = 'Private date collision must stay private'
  let privateEntrySharedChallengeIds: string[] =
    options.privateEntrySharedWithOtherGroup ? [secondId] : []
  const releasePersonalContexts: (() => void)[] = []
  const releaseWeeklyResultStatus: (() => void)[] = []
  let personalContextsHeld = false
  let challengeListHeld = false
  const releaseChallengeLists: (() => void)[] = []
  let ownTarget = 80
  let ownStartingWeight = 100
  const estimatedOwnWeight = () => {
    const firstWeight = differentWeights ? 9 : 90
    const finalWeight = ownWeight ?? (differentWeights ? 95.1 : 88.5)
    return (
      Math.round(
        (firstWeight + (finalWeight - firstWeight) / 2 + Number.EPSILON) * 20,
      ) / 20
    )
  }
  const privateEntry = () => ({
    id: 'disposable-own-private-entry',
    recorded_date: '2026-09-21',
    weight_kg: privateEntryWeight,
    note: privateEntryNote,
    shared_challenge_ids: privateEntrySharedChallengeIds,
  })
  page.on('request', (request) => requests.push(request.url()))

  await page.route(`${supabaseRestUrl}/**`, async (route) => {
    const request = route.request()
    const url = new URL(request.url())
    if (ownEntries && url.pathname === '/rest/v1/participants') {
      if (
        options.holdPersonalContexts &&
        url.searchParams.get('user_id') === `eq.${viewerId}`
      ) {
        personalContextsHeld = true
        await new Promise<void>((resolve) => {
          releasePersonalContexts.push(resolve)
        })
      }
      await route.fulfill({
        contentType: 'application/json',
        body: JSON.stringify([
          {
            id: 'own-membership',
            challenge_id: challengeId,
            user_id: viewerId,
            display_name: 'Own viewer',
            starting_weight_kg: ownStartingWeight,
            target_weight_kg: ownTarget,
            status: 'active',
            created_at: '2026-09-01T00:00:00Z',
            updated_at: '2026-09-01T00:00:00Z',
            joined_at: '2026-09-01T00:00:00Z',
          },
          {
            id: 'own-second-membership',
            challenge_id: secondId,
            user_id: viewerId,
            display_name: 'Own viewer',
            starting_weight_kg: 100,
            target_weight_kg: ownTarget,
            status: 'active',
            created_at: '2026-09-01T00:00:00Z',
            updated_at: '2026-09-01T00:00:00Z',
            joined_at: '2026-09-01T00:00:00Z',
          },
        ]),
      })
      return
    }
    const ownRow = () => ({
      id: 'disposable-own-entry',
      recorded_date: '2026-09-22',
      weight_kg: ownWeight,
      note: 'Author-only disposable private note',
      shared_challenge_ids: [challengeId, secondId],
    })
    if (
      ownEntries &&
      url.pathname === '/rest/v1/rpc/list_my_personal_weigh_ins'
    ) {
      await route.fulfill({
        contentType: 'application/json',
        body: JSON.stringify(
          ownWeight === null
            ? []
            : [
                ownRow(),
                ...(privateEntryAtEstimatedDate ? [privateEntry()] : []),
                ...(ownEstimatedSaved
                  ? [
                      {
                        id: 'disposable-own-estimated-entry',
                        recorded_date: '2026-09-21',
                        weight_kg: ownEstimatedSavedWeight,
                        note: '',
                        shared_challenge_ids: ownEstimatedSharedChallengeIds,
                      },
                    ]
                  : []),
                ...(priorOwnWeight === undefined
                  ? []
                  : [
                      {
                        ...ownRow(),
                        id: 'disposable-own-reached-target',
                        recorded_date: '2026-09-21',
                        weight_kg: priorOwnWeight,
                      },
                    ]),
                ...(differentWeights
                  ? [
                      {
                        ...ownRow(),
                        id: 'disposable-own-baseline',
                        recorded_date: '2026-09-20',
                        weight_kg: 9,
                      },
                    ]
                  : []),
              ],
        ),
      })
      return
    }
    if (url.pathname === '/rest/v1/rpc/change_my_group_target') {
      const body = request.postDataJSON() as {
        target_challenge_id: string
        target_target_weight_kg: number
      }
      expect(body.target_challenge_id).toBe(challengeId)
      if (targetChangeControl?.hold) {
        await new Promise<void>((resolve) => {
          targetChangeControl.release = resolve
        })
      }
      ownTarget = body.target_target_weight_kg
      await route.fulfill({
        contentType: 'application/json',
        body: JSON.stringify([
          {
            challenge_id: challengeId,
            starting_weight_kg: 100,
            target_weight_kg: ownTarget,
            previous_target_weight_kg: null,
            previous_target_achieved_on: null,
          },
        ]),
      })
      return
    }
    if (url.pathname === '/rest/v1/rpc/correct_my_enrollment_starting_weight') {
      const body = request.postDataJSON() as {
        target_challenge_id: string
        target_starting_weight_kg: number
      }
      expect(body).toEqual({
        target_challenge_id: challengeId,
        target_starting_weight_kg: 110,
      })
      if (startingWeightCorrectionControl?.hold) {
        await new Promise<void>((resolve) => {
          startingWeightCorrectionControl.release = resolve
        })
      }
      ownStartingWeight = body.target_starting_weight_kg
      await route.fulfill({
        contentType: 'application/json',
        body: JSON.stringify([
          {
            challenge_id: challengeId,
            starting_weight_kg: ownStartingWeight,
            target_weight_kg: ownTarget,
          },
        ]),
      })
      return
    }
    if (ownEntries && url.pathname === '/rest/v1/rpc/save_personal_weigh_in') {
      const body = request.postDataJSON() as {
        target_weigh_in_id: string | null
        target_recorded_date: string
        target_weight_kg: number
        target_note: string
        target_shared_challenge_ids: string[]
      }
      if (body.target_weigh_in_id === null) {
        expect(body.target_recorded_date).toBe('2026-09-21')
        expect(body.target_weight_kg).toBeCloseTo(estimatedOwnWeight())
        expect(body.target_note).toBeNull()
        expect(body.target_shared_challenge_ids).toEqual(
          options.estimateShareOptOut ? [] : [challengeId],
        )
        if (options.duplicateEstimateOnSave && !privateEntryAtEstimatedDate) {
          privateEntryAtEstimatedDate = true
          await route.fulfill({
            status: 409,
            contentType: 'application/json',
            body: JSON.stringify({
              code: '23505',
              message: 'duplicate key value violates unique constraint',
            }),
          })
          return
        }
        ownEstimatedSaved = true
        ownEstimatedSavedWeight = body.target_weight_kg
        ownEstimatedSharedChallengeIds = body.target_shared_challenge_ids
        await route.fulfill({
          contentType: 'application/json',
          body: JSON.stringify([
            {
              id: 'disposable-own-estimated-entry',
              recorded_date: '2026-09-21',
              weight_kg: ownEstimatedSavedWeight,
              note: '',
              shared_challenge_ids: ownEstimatedSharedChallengeIds,
            },
          ]),
        })
        return
      }
      if (body.target_weigh_in_id === 'disposable-own-private-entry') {
        expect(body.target_recorded_date).toBe('2026-09-21')
        expect(body.target_weight_kg).toBe(84.5)
        expect(body.target_note).toBe(privateEntryNote)
        expect(body.target_shared_challenge_ids).toEqual(
          options.privateEntrySharedWithOtherGroup
            ? [secondId, challengeId]
            : [challengeId],
        )
        privateEntryWeight = body.target_weight_kg
        privateEntrySharedChallengeIds = body.target_shared_challenge_ids
        await route.fulfill({
          contentType: 'application/json',
          body: JSON.stringify([privateEntry()]),
        })
        return
      }
      expect(body.target_weigh_in_id).toBe('disposable-own-entry')
      expect(body.target_recorded_date).toBe('2026-09-22')
      expect(body.target_note).toBe('Author-only disposable private note')
      expect(body.target_shared_challenge_ids).toEqual([challengeId, secondId])
      ownWeight = body.target_weight_kg
      await route.fulfill({
        contentType: 'application/json',
        body: JSON.stringify([ownRow()]),
      })
      return
    }
    if (
      ownEntries &&
      url.pathname === '/rest/v1/rpc/delete_personal_weigh_in'
    ) {
      expect(request.postDataJSON()).toEqual({
        target_weigh_in_id: 'disposable-own-entry',
      })
      ownWeight = null
      await route.fulfill({ contentType: 'application/json', body: 'true' })
      return
    }

    if (url.pathname === '/rest/v1/rpc/get_group_chart_history') {
      const { target_challenge_id } = request.postDataJSON() as {
        target_challenge_id: string
      }
      const name = target_challenge_id === challengeId ? 'Ava' : 'Jo'
      const ownKey =
        ownEntries || options.participantAvatars
          ? memberKey(target_challenge_id, viewerId)
          : 'opaque-member-a'
      const otherKey =
        ownEntries || options.participantAvatars
          ? memberKey(target_challenge_id, otherViewerId)
          : 'opaque-member-b'
      await route.fulfill({
        contentType: 'application/json',
        body: JSON.stringify([
          {
            member_key: ownKey,
            display_name: name,
            recorded_date: '2026-09-20',
            weight_kg: differentWeights ? 9 : 90,
            note: 'fixture private note must never render',
            email: 'private@example.invalid',
          },
          ...(ownEntries && ownWeight === null
            ? []
            : [
                {
                  member_key: ownKey,
                  display_name: name,
                  recorded_date: '2026-09-22',
                  weight_kg: ownEntries ? ownWeight : 88.5,
                },
                ...(ownEntries &&
                ownEstimatedSaved &&
                ownEstimatedSharedChallengeIds.includes(target_challenge_id)
                  ? [
                      {
                        member_key: ownKey,
                        display_name: name,
                        recorded_date: '2026-09-21',
                        weight_kg: estimatedOwnWeight(),
                      },
                    ]
                  : []),
                ...(ownEntries &&
                privateEntryAtEstimatedDate &&
                privateEntrySharedChallengeIds.includes(target_challenge_id)
                  ? [
                      {
                        member_key: ownKey,
                        display_name: name,
                        recorded_date: '2026-09-21',
                        weight_kg: privateEntryWeight,
                      },
                    ]
                  : []),
              ]),
          {
            member_key: otherKey,
            display_name: name,
            recorded_date: '2026-09-20',
            weight_kg: differentWeights ? 95.1 : 70,
          },
          {
            member_key: otherKey,
            display_name: name,
            recorded_date: '2026-09-21',
            weight_kg: differentWeights ? 105.25 : 71,
          },
          ...(differentWeights
            ? [99.95, 1000.5, 9, 80].map((weight, index) => ({
                member_key: `layout-readonly-${index}`,
                display_name: `Fixture member ${index + 1}`,
                recorded_date: '2026-09-22',
                weight_kg: weight,
              }))
            : []),
          ...(ownEntries
            ? [
                {
                  member_key: otherKey,
                  display_name: name,
                  recorded_date: '2026-09-22',
                  weight_kg: 88.5,
                },
              ]
            : []),
        ]),
      })
      return
    }

    if (url.pathname === '/rest/v1/challenges') {
      if (options.holdChallengeList) {
        challengeListHeld = true
        await new Promise<void>((resolve) => {
          releaseChallengeLists.push(resolve)
        })
      }
      await route.fulfill({
        contentType: 'application/json',
        body: JSON.stringify([
          {
            created_at: '2026-09-17T10:00:00.000Z',
            created_by: 'e2e-owner',
            description: null,
            end_date: '2026-12-01',
            id: challengeId,
            name: options.groupName ?? 'E2E authorized group',
            owner_id: challengeOwnerId,
            start_date: '2026-09-17',
            status: 'active',
            target_weight_kg: null,
            updated_at: '2026-09-17T10:00:00.000Z',
          },
          ...(multiple
            ? [
                {
                  created_at: '2026-09-17T10:00:00.000Z',
                  created_by: 'e2e-owner',
                  description: null,
                  end_date: '2026-12-01',
                  id: secondId,
                  name: 'Second authorized group',
                  owner_id: challengeOwnerId,
                  start_date: '2026-09-17',
                  status: 'active',
                  target_weight_kg: null,
                  updated_at: '2026-09-17T10:00:00.000Z',
                },
              ]
            : []),
        ]),
      })
      return
    }

    if (
      ownEntries &&
      url.pathname === '/rest/v1/rpc/get_group_weigh_in_history'
    ) {
      await route.fulfill({
        contentType: 'application/json',
        body: JSON.stringify([
          ...(ownWeight === null
            ? []
            : [
                {
                  display_name: 'Own member',
                  recorded_date: '2026-09-22',
                  weight_kg: ownWeight,
                  change_since_previous_kg: null,
                },
              ]),
          {
            display_name: 'Other member',
            recorded_date: '2026-09-22',
            weight_kg: 88.5,
            change_since_previous_kg: null,
            note: 'Other member private note must never render',
          },
        ]),
      })
      return
    }

    if (url.pathname === '/rest/v1/rpc/get_group_progress_summary') {
      const body = request.postDataJSON() as {
        target_challenge_id: string
        target_current_sunday: string
      }
      expect([challengeId, ...(multiple ? [secondId] : [])]).toContain(
        body.target_challenge_id,
      )
      await route.fulfill({
        contentType: 'application/json',
        body: JSON.stringify([
          {
            active_participant_count: 3,
            average_completion_percentage:
              body.target_challenge_id === challengeId ? 42.5 : 73.2,
            challenge_id: body.target_challenge_id,
            current_sunday: body.target_current_sunday,
            eligible_participant_count: 2,
            participants_with_progress_count: 2,
            participants_with_recorded_weight_count: 3,
            previous_sunday: shiftDate(body.target_current_sunday, -7),
            reached_target_count: 1,
            weekly_winner_count: 2,
            weekly_winner_names:
              body.target_challenge_id === challengeId
                ? ['Ava', 'Ben']
                : ['Jo', 'Kim'],
            private_note: 'fixture private note must never render',
            raw_weigh_ins: [{ weight_kg: 91.5 }],
          },
        ]),
      })
      return
    }

    if (url.pathname === '/rest/v1/rpc/get_group_weekly_result_display') {
      const body = request.postDataJSON() as {
        target_challenge_id: string
        target_sunday: string
      }
      expect([challengeId, ...(multiple ? [secondId] : [])]).toContain(
        body.target_challenge_id,
      )
      if (options.weeklyResultMode === 'pending') {
        await new Promise<void>((resolve) => {
          releaseWeeklyResultStatus.push(resolve)
        })
      }
      if (options.weeklyResultMode === 'error') {
        await route.fulfill({
          status: 503,
          contentType: 'application/json',
          body: JSON.stringify({
            message: 'Fixture weekly status unavailable',
          }),
        })
        return
      }
      const hasWeeklyResult =
        options.weeklyResultMode === 'finalized' ||
        options.weeklyResultMode === 'unfinished' ||
        options.finalizedWeeklyResultForPrimaryGroup === true
      const isFinalized =
        hasWeeklyResult &&
        options.weeklyResultMode !== 'unfinished' &&
        (!options.finalizedSunday ||
          body.target_sunday === options.finalizedSunday)
      const winnerNames =
        body.target_challenge_id === challengeId
          ? ['Ava', 'Ben']
          : ['Jo', 'Kim']
      await route.fulfill({
        contentType: 'application/json',
        body: JSON.stringify([
          {
            active_participant_count: hasWeeklyResult ? 3 : 0,
            recorded_participant_count: hasWeeklyResult
              ? isFinalized
                ? 2
                : 1
              : 0,
            eligible_participant_count: hasWeeklyResult ? 2 : 0,
            finalized_at: isFinalized
              ? `${body.target_sunday}T18:00:00.000Z`
              : null,
            result_outcome: hasWeeklyResult
              ? 'shared_winners'
              : 'no_eligible_candidates',
            result_state: isFinalized
              ? 'finalized'
              : hasWeeklyResult
                ? 'provisional'
                : 'disabled',
            sole_participant_name: null,
            winner_count: hasWeeklyResult ? 2 : 0,
            winner_details: hasWeeklyResult
              ? [
                  {
                    member_key: memberKey(body.target_challenge_id, viewerId),
                    display_name: winnerNames[0],
                  },
                  {
                    member_key: memberKey(
                      body.target_challenge_id,
                      otherViewerId,
                    ),
                    display_name: winnerNames[1],
                  },
                ]
              : [],
            winner_names: hasWeeklyResult ? winnerNames : [],
          },
        ]),
      })
      return
    }

    if (url.pathname === '/rest/v1/rpc/get_group_member_progress') {
      const body = request.postDataJSON() as { target_challenge_id: string }
      const ownKey = memberKey(body.target_challenge_id, viewerId)
      const otherKey = memberKey(body.target_challenge_id, otherViewerId)
      const ownCurrentWeight = ownWeight
      const ownRawSignedPercentage =
        ownCurrentWeight === null
          ? null
          : ownTarget === ownStartingWeight
            ? 100
            : ownCurrentWeight <= ownTarget
              ? 100
              : ((ownStartingWeight - ownCurrentWeight) /
                  (ownStartingWeight - ownTarget)) *
                100
      await route.fulfill({
        contentType: 'application/json',
        body: JSON.stringify([
          {
            member_key: ownKey,
            display_name: options.participantAvatars
              ? body.target_challenge_id === challengeId
                ? 'Ava'
                : 'Jo'
              : body.target_challenge_id === challengeId
                ? 'Same display name'
                : 'Second group member',
            ...(options.participantAvatars
              ? {
                  avatar_preset_id:
                    body.target_challenge_id === challengeId
                      ? 'female-03'
                      : 'female-04',
                }
              : {}),
            starting_weight_kg:
              body.target_challenge_id === challengeId
                ? ownStartingWeight
                : 100,
            target_weight_kg: ownTarget,
            latest_recorded_date: options.ownSundayRecorded
              ? '2026-11-22'
              : '2026-09-22',
            completion_percentage:
              body.target_challenge_id === challengeId
                ? Math.round(
                    ((ownStartingWeight - (ownWeight ?? 90)) /
                      (ownStartingWeight - ownTarget)) *
                      1000,
                  ) / 10
                : 50,
            signed_display_percentage:
              body.target_challenge_id === challengeId
                ? ownRawSignedPercentage === null
                  ? null
                  : Math.round(
                      Math.max(-100, Math.min(100, ownRawSignedPercentage)) *
                        10,
                    ) / 10
                : 50,
            negative_progress_capped:
              body.target_challenge_id === challengeId &&
              ownRawSignedPercentage !== null &&
              ownRawSignedPercentage < -100,
            progress_state: 'in_progress',
            reached_target_milestones: [
              {
                target_weight_kg: 90,
                achieved_on: '2026-09-10',
                state: 'reached',
              },
            ],
          },
          {
            member_key: otherKey,
            display_name: options.participantAvatars
              ? body.target_challenge_id === challengeId
                ? 'Ben'
                : 'Kim'
              : body.target_challenge_id === challengeId
                ? 'Same display name'
                : 'Second group member',
            ...(options.participantAvatars
              ? {
                  avatar_preset_id:
                    body.target_challenge_id === challengeId
                      ? 'male-02'
                      : 'male-05',
                }
              : {}),
            starting_weight_kg: 100,
            target_weight_kg: ownTarget,
            latest_recorded_date: '2026-09-22',
            completion_percentage: 50,
            signed_display_percentage: 50,
            negative_progress_capped: false,
            progress_state: 'in_progress',
            reached_target_milestones: [],
            private_note: 'hidden projection sentinel',
            raw_current_weight: 50,
          },
        ]),
      })
      return
    }

    if (
      url.pathname === '/rest/v1/rpc/get_provisional_group_leader_summary_v2'
    ) {
      const body = request.postDataJSON() as {
        target_challenge_id: string
        target_current_date: string
      }
      expect([challengeId, ...(multiple ? [secondId] : [])]).toContain(
        body.target_challenge_id,
      )
      const currentDate = new Date(`${body.target_current_date}T00:00:00.000Z`)
      const mondayOffset = (currentDate.getUTCDay() + 6) % 7
      const currentWeekStart = shiftDate(
        body.target_current_date,
        -mondayOffset,
      )
      const previousSunday = shiftDate(currentWeekStart, -1)
      const names = options.singleProvisionalLeader
        ? ['Ava']
        : body.target_challenge_id === challengeId
          ? ['Ava', 'Ben']
          : ['Jo', 'Kim']
      await route.fulfill({
        contentType: 'application/json',
        body: JSON.stringify([
          {
            active_participant_count: 3,
            challenge_id: body.target_challenge_id,
            current_week_end: shiftDate(currentWeekStart, 6),
            current_week_start: currentWeekStart,
            eligible_participant_count: names.length,
            leader_count: names.length,
            leader_change_kg: options.singleProvisionalLeader ? 0.2 : -0.5,
            leader_estimated_baselines: names.map((_, index) => index === 0),
            leader_latest_dates: names.map(() => body.target_current_date),
            leader_names: names,
            previous_sunday: previousSunday,
            state: 'leaders',
            leader_email: 'private@example.invalid',
            private_note: 'fixture leader note must never render',
            raw_history: [{ weight_kg: 91.5 }],
          },
        ]),
      })
      return
    }

    await route.fulfill({ status: 404, body: 'Unexpected fixture request' })
  })
  return Object.assign(requests, {
    personalContextsHeld: () => personalContextsHeld,
    challengeListHeld: () => challengeListHeld,
    releaseChallengeLists: () =>
      releaseChallengeLists.splice(0).forEach((release) => release()),
    releasePersonalContexts: () =>
      releasePersonalContexts.splice(0).forEach((release) => release()),
    releaseWeeklyResultStatus: () =>
      releaseWeeklyResultStatus.splice(0).forEach((release) => release()),
  })
}

for (const layout of [
  { label: 'desktop', width: 1280, hasTouch: false },
  { label: 'mobile', width: 390, hasTouch: false },
  { label: 'coarse pointer', width: 390, hasTouch: true },
]) {
  test(`Group Records values and pencil actions work on ${layout.label}`, async ({
    browser,
  }) => {
    const context = await browser.newContext({
      hasTouch: layout.hasTouch,
      colorScheme: 'dark',
      viewport: { width: layout.width, height: 700 },
    })
    try {
      const page = await context.newPage()
      await installGroupFixtures(page, true, true, true)
      await page.goto(
        `http://127.0.0.1:4174/e2e/fixtures/today-harness.html?scenario=group&selected=${ownGroupId}&user=${viewerId}`,
      )
      await page
        .getByRole('navigation', { name: 'Group sections' })
        .getByRole('link', { name: 'Records', exact: true })
        .click()
      const matrix = page.getByRole('table', {
        name: 'Shared group weight history',
      })
      await expect(
        matrix.getByRole('button', { name: /^Edit weight/ }),
      ).toHaveCount(2)
      const values = matrix.locator(
        'tbody td[data-record-cell] [data-record-value]',
      )
      await expect(values).toHaveCount(9)
      const dateHeader = matrix.getByRole('columnheader', {
        name: 'Recorded date',
      })
      const tableWidth = (await matrix.boundingBox())!.width
      expect((await dateHeader.boundingBox())!.width).toBeCloseTo(
        tableWidth * 0.18,
        0,
      )
      const memberColumnWidths = await matrix
        .getByRole('columnheader')
        .evaluateAll((headers) =>
          headers
            .slice(1)
            .map((header) => header.getBoundingClientRect().width),
        )
      expect(
        Math.max(...memberColumnWidths) - Math.min(...memberColumnWidths),
      ).toBeLessThan(1)
      await expect(
        matrix.getByRole('rowheader', { name: '2026-09-22' }).locator('time'),
      ).toHaveAttribute('title', '2026-09-22')
      const boxes = await values.evaluateAll((elements) =>
        elements.map((value) => {
          const cell = value.closest('td')!
          const cellBounds = cell.getBoundingClientRect()
          const valueBounds = value.getBoundingClientRect()
          const textRange = document.createRange()
          textRange.selectNodeContents(value)
          const textBounds = textRange.getBoundingClientRect()
          const comparison = cell.querySelector<HTMLElement>(
            '[data-record-comparison]',
          )!
          const comparisonBounds = comparison.getBoundingClientRect()
          const button = cell.querySelector<HTMLButtonElement>(
            '.group-record-edit-button',
          )
          const buttonBounds = button?.getBoundingClientRect()
          const iconBounds = button
            ?.querySelector('svg')
            ?.getBoundingClientRect()
          return {
            title: value.getAttribute('title'),
            text: value.textContent?.replace(/\s+/g, ' ').trim(),
            valueFits: value.scrollWidth <= value.clientWidth,
            valueTextRight: textBounds.right,
            valueCenterOffset: Math.abs(
              textBounds.left +
                textBounds.width / 2 -
                (cellBounds.left + cellBounds.width / 2),
            ),
            contentCenterOffset: Math.abs(
              (valueBounds.top + comparisonBounds.bottom) / 2 -
                (cellBounds.top + cellBounds.height / 2),
            ),
            isInsideButton: value.closest('button') !== null,
            rowHeight: cell.closest('tr')!.getBoundingClientRect().height,
            button:
              button && buttonBounds && iconBounds
                ? {
                    name: button.getAttribute('aria-label'),
                    width: buttonBounds.width,
                    height: buttonBounds.height,
                    rightInset: cellBounds.right - buttonBounds.right,
                    centerY: buttonBounds.top + buttonBounds.height / 2,
                    cellCenterY: cellBounds.top + cellBounds.height / 2,
                    iconWidth: iconBounds.width,
                    iconHeight: iconBounds.height,
                    iconCenterX: iconBounds.left + iconBounds.width / 2,
                    iconInsideTarget:
                      iconBounds.left >= buttonBounds.left &&
                      iconBounds.right <= buttonBounds.right &&
                      iconBounds.top >= buttonBounds.top &&
                      iconBounds.bottom <= buttonBounds.bottom,
                  }
                : null,
          }
        }),
      )
      expect(boxes.map((box) => box.text)).toEqual(
        expect.arrayContaining([
          '9 kg',
          '95.1 kg',
          '105.25 kg',
          '99.95 kg',
          '1,000.5 kg',
        ]),
      )
      expect(boxes.every((box) => box.title?.endsWith(' kg'))).toBe(true)
      expect(boxes.every((box) => !box.isInsideButton)).toBe(true)
      expect(boxes.every((box) => box.valueFits)).toBe(true)
      for (const box of boxes) {
        expect(box.valueCenterOffset).toBeLessThanOrEqual(2)
        expect(box.contentCenterOffset).toBeLessThanOrEqual(3)
        if (box.button) {
          expect(box.button.name).toMatch(
            /^Edit weight 2026-09-2[02] for Ava \(member 1\)$/,
          )
          expect(box.button.width).toBe(layout.width <= 600 ? 44 : 32)
          expect(box.button.height).toBeGreaterThanOrEqual(
            layout.width <= 600 ? 44 : 32,
          )
          expect(box.button.height).toBeLessThanOrEqual(
            layout.width <= 600 ? 46 : 34,
          )
          expect(box.button.iconInsideTarget).toBe(true)
          expect(box.button.iconCenterX).toBeGreaterThan(box.valueTextRight)
          expect(box.button.rightInset).toBeLessThanOrEqual(3)
          expect(
            Math.abs(box.button.centerY - box.button.cellCenterY),
          ).toBeLessThanOrEqual(2)
        }
      }
      const own = boxes.filter((box) => box.button)
      expect(own).toHaveLength(2)
      expect(boxes.filter((box) => !box.button)).toHaveLength(7)
      expect(Math.max(...own.map((box) => box.rowHeight))).toBeLessThanOrEqual(
        layout.width <= 600 ? 52 : 48,
      )
      const edit = matrix.getByRole('button', {
        name: /^Edit weight 2026-09-22 for Ava /,
      })
      const editedValue = edit
        .locator('xpath=ancestor::td')
        .locator('[data-record-value]')
      await editedValue.click()
      await expect(
        page.getByRole('dialog', { name: 'Edit weight', exact: true }),
      ).toHaveCount(0)
      await edit.locator('svg').click()
      const editDialog = page.getByRole('dialog', {
        name: 'Edit weight',
        exact: true,
      })
      await expect(editDialog.getByLabel('Weight in kg')).toHaveValue('95.1')
      await expect(
        editDialog.getByRole('button', { name: 'Delete' }),
      ).toBeVisible()
      await page.keyboard.press('Escape')
      const estimate = matrix.locator('[data-record-estimate]').filter({
        has: page.getByRole('button', { name: /^Record estimated weight/ }),
      })
      await expect(estimate).toHaveCount(1)
      await expect(
        estimate.locator('[data-record-estimate-value]'),
      ).toContainText('Estimated')
      await expect(
        estimate.locator('[data-record-estimate-value] span').last(),
      ).toContainText('kg')
      await expect(
        estimate.getByRole('button', { name: /^Record estimated weight/ }),
      ).toBeVisible()
      const estimateGeometry = await estimate.evaluate((element) => {
        const bounds = element.getBoundingClientRect()
        const value = element.querySelector('[data-record-estimate-value]')!
        const valueBounds = value.getBoundingClientRect()
        const valueStyle = getComputedStyle(value)
        const button = element.querySelector<HTMLButtonElement>(
          '[data-record-actions] button',
        )!
        const buttonBounds = button.getBoundingClientRect()
        return {
          centerOffset: Math.abs(
            valueBounds.left +
              valueBounds.width / 2 -
              (bounds.left + bounds.width / 2),
          ),
          valueDirection: valueStyle.flexDirection,
          buttonHeight: buttonBounds.height,
          buttonInsideValue: value.contains(button),
          buttonBelowValue: buttonBounds.top >= valueBounds.bottom,
        }
      })
      expect(estimateGeometry.centerOffset).toBeLessThanOrEqual(2)
      expect(estimateGeometry.valueDirection).toBe('column')
      expect(estimateGeometry.buttonHeight).toBeGreaterThanOrEqual(
        layout.width <= 600 ? 44 : 32,
      )
      expect(estimateGeometry.buttonInsideValue).toBe(false)
      expect(estimateGeometry.buttonBelowValue).toBe(true)
      const scroll = page.getByRole('region', {
        name: 'Scrollable shared group weights',
      })
      await scroll.scrollIntoViewIfNeeded()
      await scroll.screenshot({
        path: test.info().outputPath('group-records-grid.png'),
      })
      await scroll.evaluate((element) => {
        element.style.maxWidth = '320px'
      })
      expect(
        await scroll.evaluate(
          (element) => element.scrollWidth > element.clientWidth,
        ),
      ).toBe(true)
      await scroll.evaluate((element) => {
        element.scrollLeft = 30
      })
      await expect
        .poll(() => scroll.evaluate((element) => element.scrollLeft))
        .toBeGreaterThan(0)
      const date = matrix.getByRole('rowheader', { name: '2026-09-22' })
      const firstCard = date.locator('xpath=../td[1]/div')
      const dateBox = (await date.boundingBox())!
      const scrolledCardBox = (await firstCard.boundingBox())!
      expect(scrolledCardBox.x).toBeLessThan(dateBox.x + dateBox.width)
      expect(scrolledCardBox.x + scrolledCardBox.width).toBeGreaterThan(
        dateBox.x,
      )
      expect(
        await date.evaluate((element) => {
          const box = element.getBoundingClientRect()
          return [box.x + 8, box.x + box.width / 2, box.right - 8].every(
            (x) =>
              document
                .elementFromPoint(x, box.y + box.height / 2)
                ?.closest('th') === element,
          )
        }),
      ).toBe(true)
      const dateBackground = await date.evaluate(
        (element) => getComputedStyle(element).backgroundColor,
      )
      expect(dateBackground).not.toBe('rgba(0, 0, 0, 0)')
      expect(
        await date.evaluate((element) => getComputedStyle(element).color),
      ).toBe('rgb(241, 246, 250)')
      const corner = matrix.getByRole('columnheader', { name: 'Recorded date' })
      await expect
        .poll(() =>
          corner.evaluate(
            (element) => getComputedStyle(element).backgroundColor,
          ),
        )
        .toBe(dateBackground)
      expect(
        await corner.evaluate((element) => {
          const box = element.getBoundingClientRect()
          return (
            document
              .elementFromPoint(box.right - 8, box.y + box.height / 2)
              ?.closest('th') === element
          )
        }),
      ).toBe(true)
      await scroll.screenshot({
        path: test.info().outputPath('compact-scrolled-matrix.png'),
      })
    } finally {
      await context.close()
    }
  })
}

test('selected Group sections retain readable contrast in both color schemes', async ({
  page,
}) => {
  await installGroupFixtures(page, true)
  await page.goto('/e2e/fixtures/today-harness.html?scenario=group')
  for (const colorScheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme })
    for (const [section, selector] of [
      ['Overview', '.group-overview-metric dd'],
      ['Weekly results', '.group-overview-leader li span'],
      ['Charts', '.group-member-tab-active'],
    ]) {
      await page
        .getByRole('navigation', { name: 'Group sections' })
        .getByRole('link', { name: section, exact: true })
        .click()
      const target = page.locator(selector).first()
      await expect(target).toBeVisible()
      const ratio = await target.evaluate((element) => {
        const canvas = document.createElement('canvas')
        const context = canvas.getContext('2d')!
        const luminance = (color: string) => {
          context.fillStyle = color
          context.fillRect(0, 0, 1, 1)
          const [r, g, b] = [...context.getImageData(0, 0, 1, 1).data].map(
            (channel) => {
              const value = channel / 255
              return value <= 0.04045
                ? value / 12.92
                : ((value + 0.055) / 1.055) ** 2.4
            },
          )
          return 0.2126 * r + 0.7152 * g + 0.0722 * b
        }
        let background = element as Element | null
        while (
          background &&
          getComputedStyle(background).backgroundColor === 'rgba(0, 0, 0, 0)'
        )
          background = background.parentElement
        const values = [
          luminance(getComputedStyle(element).color),
          luminance(getComputedStyle(background!).backgroundColor),
        ].sort((a, b) => b - a)
        return (values[0] + 0.05) / (values[1] + 0.05)
      })
      expect(ratio, `${colorScheme} ${section}`).toBeGreaterThanOrEqual(4.5)
    }
  }
})

for (const width of [320, 390, 430, 1280, 1920]) {
  test(`weekly Group history expands and collapses at ${width}px`, async ({
    page,
  }, testInfo) => {
    await page.setViewportSize({ width, height: 900 })
    await page.clock.setFixedTime(new Date('2026-09-22T12:00:00Z'))
    await installGroupFixtures(page, true)
    await page.route(
      `${supabaseRestUrl}/rpc/get_group_chart_history`,
      async (route) => {
        await route.fulfill({
          contentType: 'application/json',
          body: JSON.stringify([
            {
              member_key: 'opaque-member-a',
              display_name: 'Ava',
              recorded_date: '2026-09-01',
              weight_kg: 90,
            },
            {
              member_key: 'opaque-member-a',
              display_name: 'Ava',
              recorded_date: '2026-09-02',
              weight_kg: 88,
            },
            {
              member_key: 'opaque-member-a',
              display_name: 'Ava',
              recorded_date: '2026-09-08',
              weight_kg: 89,
            },
            {
              member_key: 'opaque-member-a',
              display_name: 'Ava',
              recorded_date: '2026-09-09',
              weight_kg: 88,
            },
            {
              member_key: 'opaque-member-a',
              display_name: 'Ava',
              recorded_date: '2026-09-15',
              weight_kg: 88,
            },
            {
              member_key: 'opaque-member-b',
              display_name: 'Ben',
              recorded_date: '2026-09-08',
              weight_kg: 81,
            },
            {
              member_key: 'opaque-member-b',
              display_name: 'Ben',
              recorded_date: '2026-09-09',
              weight_kg: 82,
            },
            {
              member_key: 'opaque-member-b',
              display_name: 'Ben',
              recorded_date: '2026-09-22',
              weight_kg: 80,
            },
            {
              member_key: 'opaque-member-c',
              display_name: 'Cal',
              recorded_date: '2026-09-22',
              weight_kg: 76,
            },
            {
              member_key: 'opaque-member-d',
              display_name: 'Dee',
              recorded_date: '2026-09-22',
              weight_kg: 65,
            },
            {
              member_key: 'opaque-member-a',
              display_name: 'Ava',
              recorded_date: '2026-09-22',
              weight_kg: 87,
            },
          ]),
        })
      },
    )
    await page.goto('/e2e/fixtures/today-harness.html?scenario=group')
    const chart = page.getByRole('img', {
      name: 'Weight (kg) — shared group history',
    })
    const expectTrendStyles = async () => {
      await expect(chart).toBeVisible()
      await expect(chart.locator('[data-chart-trend]')).not.toHaveCount(0)
      await expect(chart.locator('[data-chart-reference]')).toHaveCount(0)
      await expect(
        chart.locator('[data-series="target-reference"]'),
      ).toHaveCount(0)
      // Navigation can replace the Overview SVG between the count check and read.
      // Retry the style snapshot as one assertion against the settled Charts SVG.
      await expect(async () => {
        const styles = await chart
          .locator('[data-chart-trend]')
          .evaluateAll((trends) =>
            trends.map((trend) => {
              const seriesId = trend.getAttribute('data-chart-series-id')
              const seriesLine = Array.from(
                trend
                  .closest('svg')!
                  .querySelectorAll('path[data-chart-series-id]'),
              ).find(
                (path) =>
                  path.getAttribute('data-chart-series-id') === seriesId,
              )
              return {
                seriesId,
                stroke: trend.getAttribute('stroke'),
                seriesStroke: seriesLine?.getAttribute('stroke'),
                opacity: trend.getAttribute('opacity'),
                dash: trend.getAttribute('stroke-dasharray'),
              }
            }),
          )
        expect(styles.length).toBeGreaterThan(0)
        for (const style of styles) {
          expect(style.seriesId).toBeTruthy()
          expect(style.stroke).toBe(style.seriesStroke)
          expect(style.opacity).toBe('0.32')
          expect(style.dash).toBeNull()
        }
      }).toPass({ timeout: 5000 })
    }
    await expectTrendStyles()
    const overviewRenderedHeight = await chart.evaluate(
      (svg) => svg.getBoundingClientRect().height,
    )
    await chart.screenshot({
      path: testInfo.outputPath(`group-comparison-chart-${width}.png`),
    })
    const expectVisibleCollapse = async (surface: string) => {
      const controls = page.getByRole('group', {
        name: 'Chart date range controls',
        exact: true,
      })
      const collapse = controls.getByRole('button', {
        name: 'Back to weekly averages',
        exact: true,
      })
      await expect(
        page.getByRole('button', {
          name: 'Back to weekly averages',
          exact: true,
        }),
      ).toHaveCount(1)
      await page
        .locator(
          'circle[data-series-id="opaque-member-b"][data-date="2026-09-22"]',
        )
        .evaluate((point) => point.scrollIntoView({ block: 'center' }))
      await expect(collapse).toBeInViewport()
      expect(
        await collapse.evaluate((button) => {
          const box = button.getBoundingClientRect()
          return (
            document
              .elementFromPoint(box.x + box.width / 2, box.y + box.height / 2)
              ?.closest('button') === button
          )
        }),
      ).toBe(true)
      const box = (await collapse.boundingBox())!
      expect(box.height).toBeGreaterThanOrEqual(width < 640 ? 44 : 36)
      expect(box.x).toBeGreaterThanOrEqual(0)
      expect(box.x + box.width).toBeLessThanOrEqual(width)
      await page.screenshot({
        path: testInfo.outputPath(`weekly-collapse-${surface}-${width}.png`),
      })
    }
    const summary = page.getByRole('button', {
      name: /Weekly average 89 kg/,
    })
    await expect(summary).toHaveCount(1)
    const originalX = await summary.getAttribute('cx')
    const originalColours = await page
      .locator('circle[data-visual-marker="weekly"]')
      .evaluateAll((points) =>
        points.map((point) => point.getAttribute('fill')),
      )
    await expect(summary).toHaveAttribute(
      'aria-label',
      /Weekly average 89 kg.*31\.08\.2026 – 06\.09\.2026/,
    )
    await expect(
      page.locator('circle[data-visual-marker="weekly"]').first(),
    ).toHaveAttribute('r', '7')
    await expect(
      page.locator('circle[data-visual-marker="daily"]').first(),
    ).toHaveAttribute('r', '3')
    const geometry = await page
      .locator('circle[data-series-id="opaque-member-a"][data-chart-point]')
      .evaluateAll((markers) =>
        markers.map((marker) => ({
          date: marker.getAttribute('data-date'),
          x:
            marker.getBoundingClientRect().x +
            marker.getBoundingClientRect().width / 2,
          width: marker.getBoundingClientRect().width,
        })),
      )
    const xs = [
      '2026-09-01',
      '2026-09-08',
      '2026-09-15',
      '2026-09-16',
      '2026-09-17',
    ].map((date) => geometry.find((marker) => marker.date === date)!.x)
    const spacing = xs[1] - xs[0]
    for (let index = 2; index < xs.length; index++)
      expect(xs[index] - xs[index - 1]).toBeCloseTo(spacing, 3)
    expect(
      Math.min(...geometry.map((marker) => marker.width)),
    ).toBeGreaterThanOrEqual(44)
    const aligned = await page
      .locator(
        'circle[data-point-kind="weekly-summary"][data-date="2026-09-08"]',
      )
      .evaluateAll((markers) =>
        markers.map((marker) => marker.getAttribute('cx')),
      )
    expect(new Set(aligned).size).toBe(1)
    // Sep 15 has only one actual date for Ava, so it remains a daily point.
    await expect(
      page.locator(
        'circle[data-point-kind="recorded"][data-series-id="opaque-member-a"][data-date="2026-09-15"]',
      ),
    ).toHaveCount(1)
    await expect(
      page.locator(
        'circle[data-point-kind="weekly-summary"][data-series-id="opaque-member-a"][data-date="2026-09-15"]',
      ),
    ).toHaveCount(0)
    console.log('compressed-slot-bounds', width, {
      xs,
      spacing,
      hitWidths: geometry.map((marker) => marker.width),
    })
    await summary.focus()
    const details = page.getByRole('tooltip')
    await expect(details).toContainText(/Weekly average \d+(?:\.\d+)? kg/)
    await expect(details).toContainText(/31\.08\.2026 – 06\.09\.2026/)
    await expect(details).not.toContainText(/recorded|weigh-in|Ava|Ben/i)
    await expect(details).not.toContainText(/Expand week/)
    await expect(details).toHaveCSS('white-space', 'normal')
    await expect(
      page.getByRole('group', {
        name: /Weekly average 89 kg.*31\.08\.2026 – 06\.09\.2026/,
      }),
    ).toBeVisible()
    const expandSummary = page.getByRole('button', {
      name: 'Expand week',
      exact: true,
    })
    const visibleExpandLabel = expandSummary.locator('span')
    await expect(visibleExpandLabel).toHaveClass(/bg-forest-800/)
    await expect(visibleExpandLabel).toHaveCSS('font-size', '8px')
    await expect(visibleExpandLabel).toHaveCSS(
      'background-color',
      'rgb(49, 219, 176)',
    )
    await expect(visibleExpandLabel).toHaveCSS('color', 'rgb(7, 43, 34)')
    const expandSummaryBox = (await expandSummary.boundingBox())!
    expect(expandSummaryBox.height).toBeGreaterThanOrEqual(
      width < 640 ? 44 : 36,
    )
    expect(expandSummaryBox.width).toBeLessThanOrEqual(140)
    const detailsBox = await details.boundingBox()
    expect(detailsBox!.x).toBeGreaterThanOrEqual(0)
    expect(detailsBox!.x + detailsBox!.width).toBeLessThanOrEqual(width)
    const [popoverBox, dateDetailsBox, actionLabelBox] = await Promise.all([
      page.getByRole('group', { name: /Chart point details/ }).boundingBox(),
      details.boundingBox(),
      visibleExpandLabel.boundingBox(),
    ])
    expect(popoverBox).not.toBeNull()
    expect(dateDetailsBox).not.toBeNull()
    expect(actionLabelBox).not.toBeNull()
    for (const box of [dateDetailsBox!, actionLabelBox!])
      expect(
        Math.abs(
          box.x + box.width / 2 - (popoverBox!.x + popoverBox!.width / 2),
        ),
      ).toBeLessThanOrEqual(1)
    await page.screenshot({
      path: testInfo.outputPath(`weekly-details-${width}.png`),
      fullPage: true,
    })
    await page.keyboard.press('Enter')
    const expandOverviewWeek = page.getByRole('button', {
      name: 'Expand week',
      exact: true,
    })
    await expect(expandOverviewWeek).toBeFocused()
    await page.keyboard.press('Enter')
    await expect(summary).toHaveCount(0)
    await expectVisibleCollapse('overview')
    await expect(
      page.locator(
        'circle[data-point-kind="recorded"][data-date="2026-09-01"]',
      ),
    ).toHaveCount(1)
    await page.getByRole('button', { name: 'Back to weekly averages' }).click()
    await expect(summary).toHaveCount(1)
    await expect(summary).toBeFocused()
    await expect(summary).toHaveAttribute('cx', originalX!)
    expect(
      await page
        .locator('circle[data-visual-marker="weekly"]')
        .evaluateAll((points) =>
          points.map((point) => point.getAttribute('fill')),
        ),
    ).toEqual(originalColours)
    const box = await summary.boundingBox()
    expect(box!.x).toBeGreaterThanOrEqual(0)
    expect(box!.x + box!.width).toBeLessThanOrEqual(width)
    await page.screenshot({
      path: testInfo.outputPath(`weekly-history-${width}.png`),
      fullPage: true,
    })
    const sharedWeek = page.locator(
      'circle[data-point-kind="weekly-summary"][data-series-id="opaque-member-a"][data-date="2026-09-08"]',
    )
    await sharedWeek.press('Enter')
    await page.keyboard.press('Enter')
    await expectVisibleCollapse('overview-shared')
    const expandedShared = page.locator(
      'circle[data-point-kind="recorded"][data-date="2026-09-08"]',
    )
    await expect(expandedShared).toHaveCount(2)
    expect(
      new Set(
        await expandedShared.evaluateAll((markers) =>
          markers.map((marker) => marker.getAttribute('cx')),
        ),
      ).size,
    ).toBe(1)
    await page.screenshot({
      path: testInfo.outputPath(`weekly-expanded-${width}.png`),
      fullPage: true,
    })
    await page.getByRole('button', { name: 'Back to weekly averages' }).click()
    await page.getByRole('link', { name: 'Charts', exact: true }).click()
    await expectTrendStyles()
    const chartsRenderedHeight = await chart.evaluate(
      (svg) => svg.getBoundingClientRect().height,
    )
    expect(
      Math.abs(chartsRenderedHeight - overviewRenderedHeight),
    ).toBeLessThanOrEqual(1)
    await expect(
      page.getByRole('tab', { name: 'All members', exact: true }),
    ).toHaveAttribute('aria-selected', 'true')
    await expect(summary).toHaveCount(1)
    const allMemberTickValues = await chart
      .locator('[data-chart-tick]')
      .evaluateAll((ticks) =>
        ticks.map((tick) => Number(tick.getAttribute('data-chart-tick'))),
      )
    expect(Math.min(...allMemberTickValues)).toBeLessThan(80)
    await expect(
      page.locator('path[data-series="weekly-summary-connection"]'),
    ).not.toHaveCount(0)
    const originalRangeStart = await page
      .getByRole('slider', { name: 'Visible range start' })
      .getAttribute('aria-valuenow')
    await page
      .getByRole('slider', { name: 'Visible range start' })
      .press('ArrowRight')
    await expect(summary).toHaveCount(0)
    const clippedPoint = page.locator(
      `circle[data-point-kind="${width <= 600 ? 'weekly-summary' : 'recorded'}"][data-series-id="opaque-member-a"][data-date="2026-09-02"]`,
    )
    await expect(clippedPoint).toHaveAttribute('data-value', '88')
    await clippedPoint.focus()
    const clippedTooltip = page.getByRole('tooltip')
    await expect(clippedTooltip).toContainText('88 kg')
    if (width <= 600)
      await expect(clippedTooltip).toContainText('Weekly average 88 kg')
    else await expect(clippedTooltip).not.toContainText('Weekly average')
    await page
      .getByRole('slider', { name: 'Visible range start' })
      .press('ArrowLeft')
    await expect(summary).toHaveAttribute('data-date', '2026-09-01')
    await expect(summary).toHaveAttribute('data-value', '89')
    await expect(
      page.getByRole('slider', { name: 'Visible range start' }),
    ).toHaveAttribute('aria-valuenow', originalRangeStart!)
    await page.screenshot({
      path: testInfo.outputPath(`weekly-charts-range-${width}.png`),
      fullPage: true,
    })
    await page.getByRole('tab', { name: 'Ava', exact: true }).click()
    expect(
      await chart
        .locator('[data-chart-trend]')
        .evaluateAll((trends) => [
          ...new Set(
            trends.map((trend) => trend.getAttribute('data-chart-series-id')),
          ),
        ]),
    ).toEqual(['opaque-member-a'])
    await expectTrendStyles()
    const individualTickValues = await chart
      .locator('[data-chart-tick]')
      .evaluateAll((ticks) =>
        ticks.map((tick) => Number(tick.getAttribute('data-chart-tick'))),
      )
    expect(Math.min(...individualTickValues)).toBeGreaterThan(80)
    expect(Math.max(...individualTickValues)).toBeLessThan(95)
    const memberRenderedHeight = await chart.evaluate(
      (svg) => svg.getBoundingClientRect().height,
    )
    expect(
      Math.abs(memberRenderedHeight - overviewRenderedHeight),
    ).toBeLessThanOrEqual(1)
    await expect(
      chart.locator(
        'circle[data-series-id="opaque-member-b"][data-chart-point]',
      ),
    ).toHaveCount(0)
    const avaWeeklySummaries = chart.locator(
      'circle[data-point-kind="weekly-summary"][data-series-id="opaque-member-a"]',
    )
    await expect(avaWeeklySummaries).toHaveCount(width <= 600 ? 3 : 2)
    const singletonKind = width <= 600 ? 'weekly-summary' : 'recorded'
    await expect(
      chart.locator(
        `circle[data-point-kind="${singletonKind}"][data-series-id="opaque-member-a"][data-date="2026-09-15"]`,
      ),
    ).toHaveCount(1)
    const memberWeek = chart.locator(
      'circle[data-point-kind="weekly-summary"][data-series-id="opaque-member-a"][data-date="2026-09-01"]',
    )
    expect(
      await memberWeek.evaluate((point) =>
        point.parentElement
          ?.querySelector('circle[data-visual-marker="weekly"]')
          ?.getAttribute('r'),
      ),
    ).toBe('7')
    await memberWeek.focus()
    await expect(page.getByRole('tooltip')).toContainText(
      'Weekly average 89 kg',
    )
    await page.keyboard.press('Enter')
    const expandMemberWeek = page.getByRole('button', {
      name: 'Expand week',
      exact: true,
    })
    await expect(expandMemberWeek).toBeFocused()
    await page.keyboard.press('Enter')
    await expect(memberWeek).toHaveCount(0)
    await expect(
      chart.locator(
        'circle[data-point-kind="recorded"][data-series-id="opaque-member-a"][data-date="2026-09-01"]',
      ),
    ).toHaveCount(1)
    await page
      .getByRole('button', {
        name: width <= 600 ? 'Collapse history' : 'Back to weekly averages',
      })
      .click()
    await expect(memberWeek).toHaveCount(1)
    await chart.screenshot({
      path: testInfo.outputPath(`group-member-chart-${width}.png`),
    })
    await page.screenshot({
      path: testInfo.outputPath(`weekly-member-chart-${width}.png`),
      fullPage: true,
    })
  })
}

for (const width of [320, 390, 430, 1280, 1366, 1440, 1920]) {
  test(`Group overview summary row geometry at ${width}px`, async ({
    page,
  }, testInfo) => {
    const height = width === 1366 ? 768 : 900
    await page.setViewportSize({ width, height })
    await installGroupFixtures(page, true)
    await page.goto('/e2e/fixtures/today-harness.html?scenario=group')
    await expect(
      page.getByRole('heading', { name: 'Group progress', exact: true }),
    ).toBeVisible()
    const metrics = page.locator('.group-overview-metric')
    await expect(metrics).toHaveCount(4)
    const chart = page
      .locator('.group-history-workspace svg[role="img"]')
      .first()
    const rangeControls = page.getByRole('group', {
      name: 'Chart date range controls',
    })
    await expect(chart).toBeVisible()
    await expect(
      rangeControls.getByText('Group progress', { exact: true }),
    ).toBeVisible()
    await expect(
      rangeControls.getByText('Date range', { exact: true }),
    ).toHaveCount(0)
    await expect(
      rangeControls
        .getByRole('group', { name: 'Quick date ranges' })
        .getByRole('button'),
    ).toHaveCount(5)
    const bounds = await page.evaluate(() => {
      const rect = (element: Element) => {
        const { x, y, width, height, right, bottom } =
          element.getBoundingClientRect()
        return { x, y, width, height, right, bottom }
      }
      const card = document.querySelector('#group-summary')!
      const main = document.querySelector('.app-shell-main')!
      const checkIn = card.querySelector(
        '[aria-labelledby="weekly-check-in-heading"]',
      )!
      const row = document.querySelector('.group-overview-stats dl')!
      const legend = document.querySelector(
        '.group-history-workspace [aria-label="Group chart legend"]',
      )!
      const chart = document.querySelector(
        '.group-history-workspace svg[role="img"]',
      )!
      const chartSection = document.querySelector(
        '.group-history-workspace section[aria-labelledby$="-history-heading"]',
      )!
      const chartControls = document.querySelector(
        '.group-overview-chart-controls',
      )!
      const chartHeading = chartControls.querySelector(
        '.group-overview-chart-heading',
      )!
      const quickRanges = chartControls.querySelector(
        '[aria-label="Quick date ranges"]',
      )!
      const renderedTextBounds = (selector: string) =>
        Array.from(chart.querySelectorAll(selector), (element) => {
          const { height } = element.getBoundingClientRect()
          return {
            fontSize: Number.parseFloat(getComputedStyle(element).fontSize),
            glyphHeight: height,
          }
        })
      return {
        card: rect(card),
        main: rect(main),
        checkIn: rect(checkIn),
        row: rect(row),
        metrics: Array.from(row.children, rect),
        metricText: Array.from(row.children, (metric) => {
          const label = metric.querySelector('dt')!
          const value = metric.querySelector('dd')!
          const rangeRect = (element: Element) => {
            const range = document.createRange()
            range.selectNodeContents(element)
            const { x, y, width, height, right, bottom } =
              range.getBoundingClientRect()
            return { x, y, width, height, right, bottom }
          }
          return { label: rangeRect(label), value: rangeRect(value) }
        }),
        chart: rect(chart),
        chartSection: rect(chartSection),
        chartControls: rect(chartControls),
        chartHeading: rect(chartHeading),
        quickRanges: rect(quickRanges),
        rangeButtons: Array.from(quickRanges.querySelectorAll('button'), rect),
        rangeLabels: Array.from(
          quickRanges.querySelectorAll('.group-overview-range-label'),
          rect,
        ),
        rangeLabelFontSizes: Array.from(
          quickRanges.querySelectorAll('.group-overview-range-label'),
          (label) => Number.parseFloat(getComputedStyle(label).fontSize),
        ),
        rangeFrame: (() => {
          const frame = getComputedStyle(quickRanges, '::before')
          return {
            top: Number.parseFloat(frame.top),
            bottom: Number.parseFloat(frame.bottom),
            left: Number.parseFloat(frame.left),
            right: Number.parseFloat(frame.right),
            borderWidth: Number.parseFloat(frame.borderTopWidth),
            radius: Number.parseFloat(frame.borderTopLeftRadius),
          }
        })(),
        axisTitle: rect(chart.querySelector('.group-overview-axis-title')!),
        yTickLabels: Array.from(
          chart.querySelectorAll(
            '.chart-axis-tick:not([data-chart-date-tick])',
          ),
          rect,
        ),
        legend: rect(legend),
        valueLabels: renderedTextBounds('.chart-value'),
        axisLabels: renderedTextBounds('.chart-axis-tick'),
        pageWidth: document.documentElement.scrollWidth,
        viewportWidth: window.innerWidth,
        viewportHeight: window.innerHeight,
      }
    })
    console.log('Group overview visual geometry', width, {
      headerInsets: {
        left: bounds.chartControls.x - bounds.chartSection.x,
        right: bounds.chartSection.right - bounds.chartControls.right,
        top: bounds.chartControls.y - bounds.chartSection.y,
      },
      chartHeading: bounds.chartHeading,
      quickRanges: bounds.quickRanges,
      axisTitle: bounds.axisTitle,
      firstYAxisTickX: Math.min(...bounds.yTickLabels.map((tick) => tick.x)),
      plotHeight: bounds.chart.height,
      legendBottom: bounds.legend.bottom,
      viewportHeight: bounds.viewportHeight,
      pageWidth: bounds.pageWidth,
      viewportWidth: bounds.viewportWidth,
      rangeButtonHeights: bounds.rangeButtons.map((button) => button.height),
    })
    await expect(metrics.nth(0)).toContainText('Members')
    await expect(metrics.nth(0)).toContainText('3')
    await expect(metrics.nth(1)).toContainText('42.5%')
    await expect(metrics.nth(2)).toContainText('Shared weights')
    await expect(metrics.nth(3)).toContainText('Goals reached')
    expect(bounds.checkIn.y).toBeGreaterThanOrEqual(bounds.card.y)
    expect(bounds.chartControls.bottom).toBeLessThan(bounds.chart.y)
    const chartHeaderInset = bounds.chartControls.x - bounds.chartSection.x
    const chartHeaderRightInset =
      bounds.chartSection.right - bounds.chartControls.right
    const expectedHeaderInset = width < 640 ? 21 : 17
    expect(chartHeaderInset).toBeCloseTo(expectedHeaderInset, 0)
    expect(chartHeaderRightInset).toBeCloseTo(expectedHeaderInset, 0)
    expect(chartHeaderInset).toBeCloseTo(chartHeaderRightInset, 0)
    expect(bounds.chartControls.y - bounds.chartSection.y).toBeCloseTo(13, 0)
    expect(bounds.chartHeading.x).toBeGreaterThanOrEqual(bounds.chartControls.x)
    expect(bounds.quickRanges.right).toBeLessThanOrEqual(
      bounds.chartControls.right,
    )
    expect(bounds.rangeButtons).toHaveLength(5)
    for (const button of bounds.rangeButtons) {
      expect(button.height).toBeGreaterThanOrEqual(width < 640 ? 44 : 32)
      if (width < 640) expect(button.width).toBeGreaterThanOrEqual(44)
    }
    if (width < 640) {
      expect(bounds.rangeLabels).toHaveLength(5)
      expect(bounds.rangeLabelFontSizes).toEqual([11, 11, 11, 11, 11])
      expect(bounds.quickRanges.height).toBe(44)
      expect(bounds.rangeFrame).toEqual({
        top: 8,
        bottom: 8,
        left: 0,
        right: 0,
        borderWidth: 1,
        radius: 7,
      })
      for (const [index, label] of bounds.rangeLabels.entries()) {
        expect(label.width).toBe(44)
        expect(label.height).toBe(28)
        expect(label.y).toBeCloseTo(bounds.quickRanges.y + 8, 0)
        if (index > 0) {
          expect(label.x).toBeCloseTo(
            bounds.rangeLabels[index - 1].x +
              bounds.rangeLabels[index - 1].width,
            0,
          )
        }
      }
    }
    expect(bounds.chart.y).toBeGreaterThan(bounds.checkIn.bottom)
    expect(bounds.row.y).toBeGreaterThan(bounds.chart.bottom)
    expect(bounds.legend.bottom).toBeLessThanOrEqual(bounds.row.y)
    expect(bounds.axisTitle.height).toBeGreaterThan(bounds.axisTitle.width)
    expect(bounds.axisTitle.x).toBeGreaterThanOrEqual(bounds.chartSection.x)
    expect(bounds.axisTitle.y).toBeGreaterThanOrEqual(bounds.chart.y)
    expect(bounds.axisTitle.bottom).toBeLessThanOrEqual(bounds.chart.bottom)
    expect(
      Math.min(...bounds.yTickLabels.map((tick) => tick.x)) -
        bounds.axisTitle.right,
    ).toBeGreaterThanOrEqual(2)
    if (width >= 1280) {
      expect(bounds.chart.height).toBeLessThanOrEqual(330)
      expect(bounds.legend.bottom).toBeLessThanOrEqual(bounds.viewportHeight)
      expect(bounds.valueLabels.length).toBeGreaterThan(0)
      expect(
        Math.min(...bounds.valueLabels.map((label) => label.fontSize)),
      ).toBeGreaterThanOrEqual(12)
      expect(
        Math.min(...bounds.valueLabels.map((label) => label.glyphHeight)),
      ).toBeGreaterThanOrEqual(11)
      expect(
        Math.min(...bounds.axisLabels.map((label) => label.fontSize)),
      ).toBeGreaterThanOrEqual(11)
      expect(
        Math.min(...bounds.axisLabels.map((label) => label.glyphHeight)),
      ).toBeGreaterThanOrEqual(9)
    }
    if (width < 640) {
      const row = bounds.row
      for (const metric of bounds.metrics) {
        expect(metric.x).toBeGreaterThanOrEqual(row.x)
        expect(metric.right).toBeLessThanOrEqual(row.right)
      }
      for (const text of bounds.metricText) {
        for (const box of [text.label, text.value]) {
          expect(box.x).toBeGreaterThanOrEqual(row.x)
          expect(box.right).toBeLessThanOrEqual(row.right)
        }
      }
      expect(new Set(bounds.metrics.map((metric) => metric.y)).size).toBe(2)
      if (width >= 420) {
        expect(
          Math.abs(
            bounds.chartHeading.y +
              bounds.chartHeading.height / 2 -
              bounds.quickRanges.y -
              bounds.quickRanges.height / 2,
          ),
        ).toBeLessThan(1)
        expect(bounds.chartHeading.right).toBeLessThan(bounds.quickRanges.x)
      }
    } else {
      expect(bounds.card.width).toBeGreaterThan(bounds.main.width * 0.9)
      expect(bounds.chart.width).toBeGreaterThan(bounds.card.width * 0.85)
      expect(
        Math.abs(
          bounds.chartHeading.y +
            bounds.chartHeading.height / 2 -
            bounds.quickRanges.y -
            bounds.quickRanges.height / 2,
        ),
      ).toBeLessThan(1)
      expect(bounds.chartHeading.right).toBeLessThan(bounds.quickRanges.x)
    }
    await page.screenshot({
      path: testInfo.outputPath(`group-overview-${width}-after.png`),
      fullPage: true,
    })
    if (width < 640) {
      const oneWeek = rangeControls.getByRole('button', {
        name: 'Show last 1 week',
      })
      await oneWeek.click()
      await expect(oneWeek).toHaveAttribute('aria-pressed', 'true')
      await expect(
        page.getByRole('status', { name: 'Visible date range' }),
      ).toContainText('Last 7 days')
      const rangeLabels = page.locator('.group-overview-range-label')
      await rangeLabels.evaluateAll((labels) => {
        for (const label of labels)
          (label as HTMLElement).style.fontSize = '20px'
      })
      const enlargedLabels = await rangeLabels.evaluateAll((labels) =>
        labels.map((label) => {
          const range = document.createRange()
          range.selectNodeContents(label)
          const text = range.getBoundingClientRect()
          const box = label.getBoundingClientRect()
          return {
            textLeft: text.left,
            textRight: text.right,
            boxLeft: box.left,
            boxRight: box.right,
          }
        }),
      )
      for (const label of enlargedLabels) {
        expect(label.textLeft).toBeGreaterThanOrEqual(label.boxLeft)
        expect(label.textRight).toBeLessThanOrEqual(label.boxRight)
      }
    }
    if (width < 640) {
      await page.locator('#group-summary').evaluate((card) => {
        ;(card as HTMLElement).style.fontSize = '20px'
      })
      await metrics
        .nth(1)
        .locator('dt')
        .evaluate((label) => {
          label.textContent = 'Durchschnitt der Gruppenziele'
        })
      await metrics.locator('dt, dd').evaluateAll((texts) => {
        for (const text of texts) {
          ;(text as HTMLElement).style.fontSize = '20px'
          ;(text as HTMLElement).style.lineHeight = '1.2'
        }
      })
      const enlarged = await metrics.evaluateAll((cards) =>
        cards.map((card) => {
          const cardBox = card.getBoundingClientRect()
          const textBoxes = ['dt', 'dd'].flatMap((selector) => {
            const range = document.createRange()
            range.selectNodeContents(card.querySelector(selector)!)
            return Array.from(range.getClientRects(), (rect) => ({
              left: rect.left,
              right: rect.right,
              top: rect.top,
              bottom: rect.bottom,
              cardLeft: cardBox.left,
              cardRight: cardBox.right,
              cardTop: cardBox.top,
              cardBottom: cardBox.bottom,
            }))
          })
          return { textBoxes }
        }),
      )
      for (const { textBoxes } of enlarged) {
        for (const textBox of textBoxes) {
          expect(textBox.left).toBeGreaterThanOrEqual(textBox.cardLeft)
          expect(textBox.right).toBeLessThanOrEqual(textBox.cardRight)
          expect(textBox.top).toBeGreaterThanOrEqual(textBox.cardTop)
          expect(textBox.bottom).toBeLessThanOrEqual(textBox.cardBottom)
        }
      }
      await expect(metrics.nth(1)).toContainText('42.5%')
      const enlargedRows = await metrics.evaluateAll(
        (cards) =>
          new Set(cards.map((card) => card.getBoundingClientRect().top)).size,
      )
      expect(enlargedRows).toBe(2)
      const pageWidth = await page.evaluate(
        () => document.documentElement.scrollWidth,
      )
      expect(pageWidth).toBeLessThanOrEqual(width === 320 ? 323 : width)
      await page.screenshot({
        path: testInfo.outputPath(`group-overview-${width}-large-text.png`),
      })
    }
  })
}

for (const width of [1280, 390]) {
  test(`Group top actions align and retain disclosure/refresh behavior at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 })
    const requests = await installGroupFixtures(page, true, true)
    await page.goto(
      `/e2e/fixtures/today-harness.html?scenario=group&selected=${ownGroupId}&user=${viewerId}`,
    )
    const actions = page.getByRole('group', {
      name: 'Group actions',
      exact: true,
    })
    const record = actions.getByRole('button', {
      name: 'Record weight',
      exact: true,
    })
    const create = actions.getByRole('button', {
      name: 'Create or join a group',
      exact: true,
    })
    const refresh = actions.getByRole('button', {
      name: 'Refresh shared progress',
      exact: true,
    })
    for (const name of [
      'Record weight',
      'Create or join a group',
      'Refresh shared progress',
    ]) {
      await expect(page.getByRole('button', { name, exact: true })).toHaveCount(
        1,
      )
    }
    await expect(record).toBeEnabled()
    const boxes = await Promise.all(
      [record, create, refresh].map((button) => button.boundingBox()),
    )
    for (const box of boxes) {
      expect(box!.height).toBeGreaterThanOrEqual(44)
      expect(box!.x).toBeGreaterThanOrEqual(0)
      expect(box!.x + box!.width).toBeLessThanOrEqual(width)
    }
    if (width === 1280) {
      expect(Math.abs(boxes[0]!.y - boxes[1]!.y)).toBeLessThan(2)
      expect(Math.abs(boxes[1]!.y - boxes[2]!.y)).toBeLessThan(2)
    } else {
      expect(boxes[1]!.y).toBeGreaterThanOrEqual(boxes[0]!.y)
      expect(boxes[2]!.y).toBeGreaterThanOrEqual(boxes[1]!.y)
    }
    await create.focus()
    const historyBefore = await page
      .getByRole('heading', { name: 'Group progress', exact: true })
      .boundingBox()
    await page.keyboard.press('Enter')
    await expect(create).toHaveAttribute('aria-expanded', 'true')
    const panel = page.getByRole('dialog', {
      name: 'Create or join a group',
      exact: true,
    })
    await expect(
      panel.getByRole('link', { name: 'Create challenge', exact: true }),
    ).toBeVisible()
    await expect(
      panel.getByRole('button', { name: 'Join with invitation', exact: true }),
    ).toBeVisible()
    const panelBox = (await panel.boundingBox())!
    expect(panelBox.x).toBeGreaterThanOrEqual(16)
    expect(panelBox.x + panelBox.width).toBeLessThanOrEqual(width - 16)
    expect(panelBox.y).toBeCloseTo(boxes[1]!.y + boxes[1]!.height + 8, 0)
    expect(panelBox.y + panelBox.height).toBeLessThanOrEqual(900 - 16)
    const historyAfter = await page
      .getByRole('heading', { name: 'Group progress', exact: true })
      .boundingBox()
    expect(historyAfter!.y).toBeCloseTo(historyBefore!.y, 0)
    await expect(
      panel.getByRole('button', { name: 'Close create/join' }),
    ).toBeFocused()
    await page.keyboard.press('Tab')
    await expect(
      panel.getByRole('link', { name: 'Create challenge', exact: true }),
    ).toBeFocused()
    await panel
      .getByRole('button', { name: 'Join with invitation', exact: true })
      .click()
    await panel.getByLabel('Invitation link or token').fill('draft-invitation')
    await page.screenshot({
      path: test.info().outputPath(`group-popover-${width}.png`),
      fullPage: false,
    })
    await page.setViewportSize({ width: 320, height: 568 })
    await expect
      .poll(async () => {
        const box = await panel.boundingBox()
        return Boolean(
          box &&
          box.x >= 16 &&
          box.y >= 16 &&
          box.x + box.width <= 304 &&
          box.y + box.height <= 552,
        )
      })
      .toBe(true)
    await expect(panel.getByLabel('Invitation link or token')).toHaveValue(
      'draft-invitation',
    )
    await page.setViewportSize({ width, height: 900 })
    await page.keyboard.press('Escape')
    await expect(create).toHaveAttribute('aria-expanded', 'false')
    await expect(panel).toHaveCount(0)
    await expect(create).toBeFocused()
    await create.click()
    await expect(panel.getByLabel('Invitation link or token')).toHaveValue(
      'draft-invitation',
    )
    await page
      .locator('.app-shell-header-inner')
      .click({ position: { x: 1, y: 1 } })
    await expect(panel).toHaveCount(0)
    await create.click()
    await expect(panel.getByLabel('Invitation link or token')).toHaveValue(
      'draft-invitation',
    )
    await panel
      .getByRole('link', { name: 'Create challenge', exact: true })
      .click()
    const discard = page.getByRole('dialog', { name: 'Discard unsaved input?' })
    await expect(discard).toBeVisible()
    await discard.getByRole('button', { name: 'Stay', exact: true }).click()
    await expect(
      page.getByRole('heading', { name: 'Group progress', exact: true }),
    ).toBeVisible()
    if (!(await panel.isVisible())) await create.click()
    await expect(panel.getByLabel('Invitation link or token')).toHaveValue(
      'draft-invitation',
    )
    await panel.getByRole('button', { name: 'Close create/join' }).click()
    await expect(create).toBeFocused()
    const before = requests.filter((url) =>
      url.includes('/rpc/get_group_progress_summary'),
    ).length
    await refresh.click()
    await expect
      .poll(
        () =>
          requests.filter((url) =>
            url.includes('/rpc/get_group_progress_summary'),
          ).length,
      )
      .toBeGreaterThan(before)
    await expect(refresh).toBeFocused()
    await expect(
      page.getByRole('heading', { name: 'Group progress', exact: true }),
    ).toBeVisible()
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true)
    await page.screenshot({
      path: test.info().outputPath(`group-top-actions-${width}.png`),
      fullPage: true,
    })
  })

  test(`contextual Group restores legacy sections and keeps each destination distinct at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 })
    await installGroupFixtures(page, true, true)
    for (const suffix of [
      '',
      '&tab=overview',
      '&tab=members',
      '&tab=progress',
      '#group-history',
      '&tab=records',
    ]) {
      await page.goto(
        `/e2e/fixtures/today-harness.html?${new URLSearchParams({ scenario: 'group', user: viewerId, route: `/group?challenge=${ownGroupId}${suffix}` })}`,
      )
      await page.reload()
      const sections = page.getByRole('navigation', { name: 'Group sections' })
      await expect(sections.getByRole('link')).toHaveText([
        'Overview',
        'Records',
        'Progress',
        'Charts',
        'Weekly results',
      ])
      const expectedSection =
        suffix === '&tab=members'
          ? 'Progress'
          : suffix === '&tab=progress'
            ? 'Charts'
            : suffix === '#group-history' || suffix === '&tab=records'
              ? 'Records'
              : 'Overview'
      await expect(
        sections.getByRole('link', {
          name: expectedSection,
          exact: true,
        }),
      ).toHaveAttribute('aria-current', 'page')
      await expect(
        page.getByRole('table', { name: 'Shared group weight history' }),
      ).toHaveCount(expectedSection === 'Records' ? 1 : 0)
      await expect(
        page.getByRole('heading', { name: /Last week’s (winner|result)/ }),
      ).toHaveCount(0)
      const members = sections.getByRole('link', {
        name: 'Progress',
        exact: true,
      })
      await members.focus()
      await page.keyboard.press('Enter')
      await expect(
        page.getByRole('heading', { name: 'Member progress', exact: true }),
      ).toBeVisible()
      await expect(
        page.getByRole('table', { name: 'Shared group weight history' }),
      ).toHaveCount(0)
      await expect(
        page.getByRole('button', { name: 'Change target', exact: true }),
      ).toHaveCount(1)
      await sections.getByRole('link', { name: 'Weekly results' }).click()
      await expect(
        page.getByRole('heading', { name: /Last week’s (winner|result)/ }),
      ).toBeVisible()
      await expect(
        page.getByRole('heading', { name: 'Member progress', exact: true }),
      ).toHaveCount(0)
      await sections.getByRole('link', { name: 'Charts' }).click()
      await expect(
        page.getByRole('img', { name: 'Weight (kg) — shared group history' }),
      ).toBeVisible()
      await expect(
        page.getByRole('table', { name: 'Shared group weight history' }),
      ).toHaveCount(0)
      await expect(
        page.getByRole('tab', { name: 'All members', exact: true }),
      ).toHaveAttribute('aria-selected', 'true')
      await expect(
        sections.getByRole('link', { name: 'Progress' }),
      ).toHaveAttribute(
        'href',
        new RegExp(`challenge=${ownGroupId}.*tab=members`),
      )
      await expect(
        page.getByText('Other member private note must never render'),
      ).toHaveCount(0)
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      ).toBe(true)
    }
    await page.screenshot({
      path: test.info().outputPath(`contextual-group-${width}.png`),
      fullPage: true,
    })
  })
}

for (const layout of [
  { label: 'desktop', width: 1280, hasTouch: false },
  { label: 'mobile touch', width: 390, hasTouch: true },
]) {
  test(`Group comparison legend hides and restores member data on ${layout.label}`, async ({
    browser,
  }) => {
    const context = await browser.newContext({
      viewport: { width: layout.width, height: 900 },
      hasTouch: layout.hasTouch,
    })
    try {
      const page = await context.newPage()
      await page.clock.setFixedTime(new Date('2026-09-22T12:00:00Z'))
      await installGroupFixtures(
        page,
        true,
        false,
        false,
        undefined,
        undefined,
        undefined,
        undefined,
        'e2e-owner',
        { participantAvatars: true },
      )
      await page.goto('/e2e/fixtures/today-harness.html?scenario=group')

      const activate = async (target: ReturnType<typeof page.getByRole>) => {
        if (!layout.hasTouch) {
          await target.click()
          return
        }
        await target.scrollIntoViewIfNeeded()
        const bounds = (await target.boundingBox())!
        await page.touchscreen.tap(
          bounds.x + bounds.width / 2,
          bounds.y + bounds.height / 2,
        )
      }
      const chartDates = async (chart: ReturnType<typeof page.getByRole>) =>
        chart
          .locator('[data-chart-date-tick]')
          .evaluateAll((ticks) =>
            ticks.map((tick) => tick.getAttribute('data-chart-date-tick')),
          )
      const chartTicks = async (chart: ReturnType<typeof page.getByRole>) =>
        chart
          .locator('[data-chart-tick]')
          .evaluateAll((ticks) =>
            ticks.map((tick) => tick.getAttribute('data-chart-tick')),
          )
      const markerPositions = async (
        chart: ReturnType<typeof page.getByRole>,
        seriesId: string,
      ) =>
        chart
          .locator(`circle[data-chart-point][data-series-id="${seriesId}"]`)
          .evaluateAll((markers) =>
            markers.map((marker) => ({
              date: marker.getAttribute('data-date'),
              x: marker.getAttribute('cx'),
              y: marker.getAttribute('cy'),
              kind: marker.getAttribute('data-point-kind'),
            })),
          )

      for (const sectionName of ['Overview', 'Charts']) {
        const collapseName =
          sectionName === 'Charts' && layout.hasTouch
            ? 'Collapse history'
            : 'Back to weekly averages'
        if (sectionName === 'Charts') {
          const chartsLink = page
            .getByRole('navigation', { name: 'Group sections' })
            .getByRole('link', { name: 'Charts', exact: true })
          await chartsLink.click()
          await expect(chartsLink).toHaveAttribute('aria-current', 'page')
          await expect(
            page.getByRole('tab', { name: 'All members', exact: true }),
          ).toBeVisible()
        }
        const chart = page.getByRole('img', {
          name: 'Weight (kg) — shared group history',
        })
        await expect(chart).toBeVisible()
        const legend = page.getByRole('list', { name: 'Group chart legend' })
        const toggles = legend.getByRole('button')
        await expect(toggles).toHaveCount(2)
        const firstToggle = toggles.nth(0)
        const secondToggle = toggles.nth(1)
        const firstAvatar = firstToggle.locator(
          '[data-avatar-preset="female-03"] > span[style]',
        )
        const firstSwatch = firstToggle.locator(':scope > span').nth(0)
        const firstName = firstToggle.locator(':scope > span').last()
        await activate(firstAvatar)
        await expect(firstToggle).toHaveAttribute('aria-pressed', 'false')
        await activate(firstSwatch)
        await expect(firstToggle).toHaveAttribute('aria-pressed', 'true')
        await activate(firstName)
        await expect(firstToggle).toHaveAttribute('aria-pressed', 'false')
        await activate(firstToggle)
        await expect(firstToggle).toHaveAttribute('aria-pressed', 'true')
        await expect(firstToggle).toBeVisible()
        if (sectionName === 'Charts') {
          for (const toggle of [firstToggle, secondToggle]) {
            if ((await toggle.getAttribute('aria-pressed')) === 'false')
              await activate(toggle)
            await expect(toggle).toHaveAttribute('aria-pressed', 'true')
          }
        }
        const seriesIds = await chart
          .locator('circle[data-chart-point][data-series-id]')
          .evaluateAll((markers) =>
            Array.from(
              new Set(
                markers.map((marker) => marker.getAttribute('data-series-id')),
              ),
            ).filter((id): id is string => Boolean(id)),
          )
        expect(seriesIds).toHaveLength(2)

        const weeklySummary = chart
          .locator('circle[data-point-kind="weekly-summary"][data-chart-point]')
          .first()
        if (await weeklySummary.count()) {
          await activate(weeklySummary)
          await page
            .getByRole('group', { name: /Chart point details/ })
            .getByRole('button', { name: 'Expand week', exact: true })
            .click()
          await expect(
            page.getByRole('button', { name: collapseName }),
          ).toBeVisible()
        }
        const datesBefore = await chartDates(chart)
        const ticksBefore = await chartTicks(chart)
        const positionsBefore = new Map(
          await Promise.all(
            seriesIds.map(
              async (seriesId) =>
                [seriesId, await markerPositions(chart, seriesId)] as const,
            ),
          ),
        )

        const activeMarker = chart
          .locator('circle[data-chart-point][data-series-id]')
          .first()
        await activate(activeMarker)
        const details = page.getByRole('group', {
          name: /Chart point details/,
        })
        await expect(details).toBeVisible()
        const initialColor = await firstToggle.evaluate(
          (toggle) => toggle.firstElementChild?.getAttribute('style') ?? null,
        )
        expect(initialColor).not.toBeNull()

        const firstBounds = (await firstToggle.boundingBox())!
        if (layout.hasTouch)
          expect(firstBounds.height).toBeGreaterThanOrEqual(44)
        await activate(firstToggle)
        await expect(firstToggle).toHaveAttribute('aria-pressed', 'false')
        await expect(details).toHaveCount(0)
        const hiddenSeriesIds = await Promise.all(
          seriesIds.map(async (seriesId) =>
            (await chart.locator(`[data-series-id="${seriesId}"]`).count()) ===
            0
              ? seriesId
              : null,
          ),
        ).then((ids) => ids.filter((id): id is string => id !== null))
        expect(hiddenSeriesIds).toHaveLength(1)
        const hiddenSeriesId = hiddenSeriesIds[0]
        const remainingSeriesId = seriesIds.find(
          (seriesId) => seriesId !== hiddenSeriesId,
        )!
        await expect(
          chart.locator(`[data-chart-series-id="${hiddenSeriesId}"]`),
        ).toHaveCount(0)
        await expect(
          chart.locator('circle[data-chart-point][data-series-id]'),
        ).not.toHaveCount(0)
        expect(await markerPositions(chart, remainingSeriesId)).toEqual(
          positionsBefore.get(remainingSeriesId),
        )
        expect(await chartDates(chart)).toEqual(datesBefore)
        expect(await chartTicks(chart)).toEqual(ticksBefore)
        expect(
          await page.evaluate(
            () => document.documentElement.scrollWidth <= window.innerWidth,
          ),
        ).toBe(true)

        firstToggle.focus()
        await page.keyboard.press('Space')
        await expect(firstToggle).toHaveAttribute('aria-pressed', 'true')
        await expect(
          chart.locator('circle[data-chart-point][data-series-id]'),
        ).not.toHaveCount(0)
        const restoredColor = await firstToggle.evaluate(
          (toggle) => toggle.firstElementChild?.getAttribute('style') ?? null,
        )
        expect(restoredColor).toBe(initialColor)

        await secondToggle.focus()
        await expect(secondToggle).toBeFocused()
        await secondToggle.press('Enter')
        await expect(secondToggle).toHaveAttribute('aria-pressed', 'false')
        await activate(firstToggle)
        await expect(firstToggle).toHaveAttribute('aria-pressed', 'false')
        await expect(
          page.getByRole('status', { name: 'Chart visibility status' }),
        ).toContainText('All participants are hidden')
        await expect(toggles).toHaveCount(2)
        await expect(firstToggle).toBeVisible()
        await expect(secondToggle).toBeVisible()
        if (await page.getByRole('button', { name: collapseName }).count())
          await expect(
            page.getByRole('button', { name: collapseName }),
          ).toBeVisible()
        expect(
          await page.evaluate(
            () => document.documentElement.scrollWidth <= window.innerWidth,
          ),
        ).toBe(true)

        await activate(secondToggle)
        await expect(secondToggle).toHaveAttribute('aria-pressed', 'true')
        await expect(
          chart.locator('circle[data-chart-point][data-series-id]'),
        ).not.toHaveCount(0)
        expect(await chartDates(chart)).toEqual(datesBefore)
        expect(await chartTicks(chart)).toEqual(ticksBefore)
      }
    } finally {
      await context.close()
    }
  })
}

for (const viewport of [
  { label: 'desktop', width: 1280 },
  { label: 'mobile', width: 390 },
]) {
  test(`Weigh-ins keeps author controls and links Group history on ${viewport.label}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: viewport.width, height: 900 })
    await installGroupFixtures(page, true, true)
    await page.goto(
      `http://127.0.0.1:4174/e2e/fixtures/today-harness.html?scenario=progress&selected=${ownGroupId}&user=${viewerId}`,
    )
    await page
      .getByRole('navigation', { name: 'Dashboard sections' })
      .getByRole('link', { name: 'Weigh-ins', exact: true })
      .click()
    const personal = page.getByRole('list', {
      name: 'Personal weigh-in history',
    })
    const edit = personal.getByRole('button', {
      name: 'Edit weight 2026-09-22',
      exact: true,
    })
    const remove = personal.getByRole('button', {
      name: 'Delete 2026-09-22',
      exact: true,
    })
    await expect(edit).toBeVisible()
    await expect(personal.locator('li')).toHaveCount(1)
    await expect(
      page.getByRole('table', { name: 'Shared group weigh-ins' }),
    ).toHaveCount(0)
    await expect(
      page.getByText('Other member private note must never render'),
    ).toHaveCount(0)
    await expect(personal).toContainText('Author-only disposable private note')
    await edit.click()
    const editor = page.getByRole('form', { name: 'Personal weigh-in form' })
    await expect(editor.getByLabel('Private note')).toHaveValue(
      'Author-only disposable private note',
    )
    await editor.getByLabel('Weight in kg').fill('87')
    await editor.getByRole('button', { name: 'Update weight' }).click()
    await expect(personal).toContainText('87 kg')
    await expect(edit).toBeVisible()
    await expect(personal).toContainText('87 kg')
    await page
      .getByRole('navigation', { name: 'Dashboard sections' })
      .getByRole('link', { name: 'Overview', exact: true })
      .click()
    await expect(page.getByText(/No personal goal yet/)).toBeVisible()
    await expect(
      page.getByRole('link', { name: /Open this group’s shared history/ }),
    ).toHaveCount(0)
    await page
      .getByRole('navigation', { name: 'Dashboard sections' })
      .getByRole('link', { name: 'Weigh-ins', exact: true })
      .click()
    await remove.click()
    const deletion = page.getByRole('dialog', { name: 'Delete weight?' })
    await expect(deletion).toContainText('ALL shared groups')
    await deletion.getByRole('button', { name: 'Cancel', exact: true }).click()
    await expect(remove).toBeFocused()
    await remove.click()
    await deletion
      .getByRole('button', { name: 'Delete weight', exact: true })
      .click()
    await expect(personal).toHaveCount(0)
    await expect(
      page.getByRole('list', { name: 'Your own personal entry actions' }),
    ).toHaveCount(0)
    await page.getByRole('button', { name: /^Choose group/ }).click()
    await page
      .locator('.group-switcher-panel')
      .getByRole('link', { name: 'E2E authorized group', exact: true })
      .click()
    await page
      .getByRole('navigation', { name: 'Group sections' })
      .getByRole('link', { name: 'Records', exact: true })
      .click()
    await expect(
      page.getByRole('table', { name: 'Shared group weight history' }),
    ).toBeVisible()
    await expect(
      page.getByText('Other member private note must never render'),
    ).toHaveCount(0)
  })
  test(`only own matrix cells edit and refresh selected groups on ${viewport.label}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: viewport.width, height: 700 })
    const requests = await installGroupFixtures(page, true, true)
    await page.goto(
      `/e2e/fixtures/today-harness.html?scenario=group&selected=${ownGroupId}&user=${viewerId}`,
    )
    await page
      .getByRole('navigation', { name: 'Group sections' })
      .getByRole('link', { name: 'Records', exact: true })
      .click()
    const matrix = page.getByRole('table', {
      name: 'Shared group weight history',
    })
    const ownOrdinal =
      memberKey(ownGroupId, viewerId) < memberKey(ownGroupId, otherViewerId)
        ? 1
        : 2
    const ownName = `Ava (member ${ownOrdinal})`
    const otherName = `Ava (member ${3 - ownOrdinal})`
    const edit = matrix.getByRole('button', {
      name: `Edit weight 2026-09-22 for ${ownName}`,
      exact: true,
    })
    await expect(edit).toBeVisible()
    await expect(
      matrix.getByRole('button', { name: /^Edit weight\b/ }),
    ).toHaveCount(2)
    await expect(matrix.getByRole('button', { name: /^Delete\b/ })).toHaveCount(
      0,
    )
    await expect(matrix.getByText('88.5 kg', { exact: true })).toHaveCount(2)
    await expect(matrix.locator('[data-weight-marker]')).toHaveCount(0)
    const ownReadonly = matrix
      .locator('[data-record-value][title="70 kg"]')
      .locator('xpath=../..')
    await expect(ownReadonly.getByRole('button')).toHaveCount(0)
    expect((await ownReadonly.boundingBox())!.width).toBeGreaterThan(50)
    const card = edit.locator('xpath=../../..')
    const value = card.locator('[data-record-value]')
    const valueBox = (await value.boundingBox())!
    const cardBox = (await card.boundingBox())!
    expect(valueBox.x + valueBox.width / 2).toBeCloseTo(
      cardBox.x + cardBox.width / 2,
      1,
    )
    await expect(edit.locator('svg')).toBeVisible()
    const pencilBox = (await edit.locator('svg').boundingBox())!
    const editButtonBox = (await edit.boundingBox())!
    expect(editButtonBox.width).toBeGreaterThanOrEqual(
      viewport.width <= 600 ? 44 : 32,
    )
    expect(editButtonBox.height).toBeGreaterThanOrEqual(
      viewport.width <= 600 ? 44 : 32,
    )
    expect(pencilBox.width).toBe(16)
    expect(pencilBox.height).toBe(16)
    expect(
      Math.abs(
        pencilBox.y +
          pencilBox.height / 2 -
          (editButtonBox.y + editButtonBox.height / 2),
      ),
    ).toBeLessThan(1)
    expect(
      Math.abs(
        editButtonBox.y +
          editButtonBox.height / 2 -
          (cardBox.y + cardBox.height / 2),
      ),
    ).toBeLessThan(1)
    await edit.focus()
    await expect(
      page.getByRole('list', { name: 'Your own shared group entries' }),
    ).toHaveCount(0)
    await page.getByRole('tab', { name: ownName, exact: true }).click()
    await expect(edit).toBeVisible()
    await expect(
      matrix.getByRole('button', { name: /^Edit weight\b/ }),
    ).toHaveCount(2)
    await page.getByRole('tab', { name: otherName, exact: true }).click()
    await expect(
      matrix.getByRole('button', { name: /^Edit weight\b/ }),
    ).toHaveCount(0)
    await expect(matrix.getByText('88.5 kg', { exact: true })).toBeVisible()
    await page.keyboard.press('Home')
    await expect(edit).toBeVisible()
    const ownSavedValue = matrix
      .locator('[data-record-value][title="88.5 kg"]')
      .first()
    await ownSavedValue.click()
    await expect(
      page.getByRole('dialog', { name: 'Edit weight', exact: true }),
    ).toHaveCount(0)
    await edit.locator('svg').click()
    const editor = page.getByRole('dialog', {
      name: 'Edit weight',
      exact: true,
    })
    if (viewport.width > 600)
      await expect(editor.getByLabel('Weight in kg')).toBeFocused()
    else {
      await expect(editor).toBeFocused()
      await editor.getByRole('button', { name: /Private note/ }).click()
    }
    await expect(editor.getByLabel('Weight in kg')).toHaveValue('88.5')
    await expect(editor.getByLabel('Private note (optional)')).toHaveValue(
      'Author-only disposable private note',
    )
    await expect(editor.getByRole('checkbox')).toHaveCount(2)
    await expect(editor.getByRole('checkbox').first()).toBeChecked()
    await expect(editor.getByRole('checkbox').last()).toBeChecked()
    await editor.getByRole('button', { name: 'Delete' }).click()
    const firstDeletion = page.getByRole('dialog', { name: 'Delete weight?' })
    await expect(firstDeletion).toContainText('88.5 kg recorded 2026-09-22')
    await firstDeletion.getByRole('button', { name: 'Cancel' }).click()
    await expect(editor.getByRole('button', { name: 'Delete' })).toBeFocused()
    await page.keyboard.press('Escape')
    await expect(edit).toBeFocused()
    await edit.locator('svg').click()
    await editor.getByLabel('Weight in kg').fill('87')
    await editor.getByRole('button', { name: 'Update weight' }).click()
    await expect(matrix.getByText('87 kg', { exact: true })).toBeVisible()
    await expect(matrix.getByText('88.5 kg', { exact: true })).toHaveCount(2)
    await expect(matrix.locator('[data-weight-marker]')).toHaveCount(0)
    await expect(
      matrix.locator('[data-record-estimate] [title="88.5 kg"]'),
    ).toBeVisible()
    await expect(
      page.getByRole('button', { name: 'Record weight', exact: true }),
    ).toBeFocused()
    await expect(
      page.getByText('Author-only disposable private note', { exact: true }),
    ).toHaveCount(0)
    await page
      .getByRole('navigation', { name: 'Group sections' })
      .getByRole('link', { name: 'Records', exact: true })
      .click()
    const countBefore = requests.filter((url) =>
      url.includes('get_group_chart_history'),
    ).length
    await (await groupLink(page, 'Group · Second authorized group')).click()
    await expect(matrix.getByText('87 kg', { exact: true })).toBeVisible()
    await expect(
      matrix.getByRole('button', { name: /^Edit weight\b/ }),
    ).toHaveCount(2)
    await matrix
      .getByRole('button', { name: /^Edit weight 2026-09-22 for Jo/ })
      .locator('svg')
      .click()
    await expect(editor.getByLabel('Weight in kg')).toHaveValue('87')
    await page.keyboard.press('Escape')
    await (await groupLink(page, 'Group · E2E authorized group')).click()
    await matrix
      .getByRole('button', { name: `Edit weight 2026-09-22 for ${ownName}` })
      .locator('svg')
      .click()
    await editor.getByRole('button', { name: 'Delete' }).click()
    const deletion = page.getByRole('dialog', { name: 'Delete weight?' })
    await expect(deletion).toContainText('87 kg recorded 2026-09-22')
    await expect(deletion).toContainText('ALL shared groups')
    await deletion.getByRole('button', { name: 'Cancel', exact: true }).click()
    await expect(editor.getByRole('button', { name: 'Delete' })).toBeFocused()
    await expect(matrix.getByText('87 kg', { exact: true })).toBeVisible()
    await editor.getByRole('button', { name: 'Delete' }).click()
    await deletion
      .getByRole('button', { name: 'Delete weight', exact: true })
      .click()
    await expect(
      matrix.getByRole('button', { name: /^Edit weight\b/ }),
    ).toHaveCount(1)
    await expect(matrix.getByText('87 kg', { exact: true })).toHaveCount(0)
    await expect(matrix.getByText('88.5 kg', { exact: true })).toBeVisible()
    await expect(
      page.getByRole('button', { name: 'Record weight', exact: true }),
    ).toBeFocused()
    expect(
      requests.filter((url) => url.includes('get_group_chart_history')).length,
    ).toBeGreaterThan(countBefore)
    await (await groupLink(page, 'Group · Second authorized group')).click()
    await page
      .getByRole('navigation', { name: 'Group sections' })
      .getByRole('link', { name: 'Overview', exact: true })
      .click()
    await expect(page.getByText('73.2%', { exact: true })).toBeVisible()
    await page
      .getByRole('navigation', { name: 'Group sections' })
      .getByRole('link', { name: 'Records', exact: true })
      .click()
    await expect(
      matrix.getByRole('button', { name: /^(Edit weight|Delete)\b/ }),
    ).toHaveCount(0)
    await expect(matrix.getByText('87 kg', { exact: true })).toHaveCount(0)
    await expect(matrix.getByText('88.5 kg', { exact: true })).toBeVisible()
  })
  test(`spreadsheet member tabs and sticky navigation stay usable on ${viewport.label}`, async ({
    page,
  }) => {
    await page.setViewportSize({ height: 900, width: viewport.width })
    await page.emulateMedia({ colorScheme: 'dark' })
    await page.clock.setFixedTime(new Date('2026-09-22T12:00:00Z'))
    const requests = await installGroupFixtures(page, true)
    await page.goto('/e2e/fixtures/today-harness.html?scenario=group')
    await page
      .getByRole('navigation', { name: 'Group sections' })
      .getByRole('link', { name: 'Charts', exact: true })
      .click()
    await expect(
      page.getByRole('navigation', { name: 'Group sections' }),
    ).toHaveCount(1)
    await expect(
      page.getByRole('heading', { name: /Last week’s (winner|result)/ }),
    ).toHaveCount(0)
    await expect(
      page.getByRole('heading', { name: 'Member progress', exact: true }),
    ).toHaveCount(0)
    const table = page.getByRole('table', {
      name: 'Shared group weight history',
    })
    const chart = page.getByRole('img', {
      name: 'Weight (kg) — shared group history',
    })
    await expect(chart).toBeVisible()
    await expect(chart.locator('.chart-axis-tick').first()).toHaveCSS(
      'font-size',
      '11.9px',
    )
    await expect(chart.locator('.chart-axis-title')).toHaveCSS(
      'font-size',
      '12px',
    )
    await expect(chart).toHaveAttribute(
      'data-chart-plot-left',
      viewport.width <= 600 ? '40' : '46',
    )
    const viewBoxWidth = await chart.evaluate((element) =>
      Number(element.getAttribute('viewBox')?.trim().split(/\s+/)[2]),
    )
    await expect(chart).toHaveAttribute(
      'data-chart-plot-right',
      viewport.width <= 600 ? '304' : String(viewBoxWidth - 24),
    )
    await expect(chart).toHaveAttribute('data-chart-plot-top', '27')
    if (viewport.width <= 600) await expandSeptember20Week(page)
    const firstChartPoint = chart
      .locator('circle[data-point-kind="recorded"][data-chart-point]')
      .first()
    await firstChartPoint.hover()
    const pointTooltip = page.getByRole('tooltip')
    await expect(pointTooltip).toContainText(
      /Ava \(member 1\).*20\.09\.2026.*90 kg/,
    )
    await expect(pointTooltip).toHaveCSS('font-size', '8.5px')
    expect((await pointTooltip.boundingBox())!.height).toBeLessThanOrEqual(16)
    const [pointTooltipBox, pointPopoverBox] = await Promise.all([
      pointTooltip.boundingBox(),
      page.getByRole('group', { name: /Chart point details/ }).boundingBox(),
    ])
    expect(pointTooltipBox).not.toBeNull()
    expect(pointPopoverBox).not.toBeNull()
    expect(
      Math.abs(
        pointTooltipBox!.x +
          pointTooltipBox!.width / 2 -
          (pointPopoverBox!.x + pointPopoverBox!.width / 2),
      ),
    ).toBeLessThanOrEqual(1)
    await page.screenshot({
      path: test.info().outputPath(`group-daily-tooltip-${viewport.width}.png`),
      fullPage: true,
    })
    await page.mouse.move(8, 8)
    await expect(pointTooltip).toHaveCount(0)
    await firstChartPoint.click()
    const pointDetails = page.getByRole('group', {
      name: /Chart point details/,
    })
    await expect(pointDetails).toBeVisible()
    const firstPointDetails = await pointDetails.getAttribute('aria-label')
    const anotherChartPoint = chart
      .locator('circle[data-point-kind="recorded"][data-chart-point]')
      .last()
    await anotherChartPoint.click()
    await expect(pointDetails).toBeVisible()
    await expect(pointDetails).not.toHaveAttribute(
      'aria-label',
      firstPointDetails!,
    )
    const chartBox = (await chart.boundingBox())!
    await page.mouse.click(chartBox.x + chartBox.width / 2, chartBox.y + 4)
    await expect(pointDetails).toHaveCount(0)

    await firstChartPoint.focus()
    await page.keyboard.press('Enter')
    await expect(pointDetails).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(pointDetails).toHaveCount(0)
    await expect(firstChartPoint).toBeFocused()

    const memberNavigation = page
      .getByRole('navigation', { name: 'Group sections' })
      .getByRole('link', { name: 'Progress', exact: true })
    await firstChartPoint.click()
    await expect(pointDetails).toBeVisible()
    await memberNavigation.click()
    await expect(memberNavigation).toHaveAttribute('aria-current', 'page')
    await page
      .getByRole('navigation', { name: 'Group sections' })
      .getByRole('link', { name: 'Charts', exact: true })
      .click()
    await expect(chart).toBeVisible()
    const groupLegend = page.getByRole('list', {
      name: 'Group chart legend',
    })
    await expect(
      groupLegend.locator('li > button > span:last-child'),
    ).toHaveText(['Ava (member 1)', 'Ava (member 2)'])
    // The preview may still be backed by the pre-migration RPC, which omits
    // avatar_preset_id. In that case show a neutral initial until staging is migrated.
    await expect(
      groupLegend.locator('li [data-avatar-preset="default"]'),
    ).toHaveText(['A', 'A'])
    const chartRegion = page.getByRole('region', {
      name: 'Group comparison chart',
    })
    const expectChartFrameInsideCard = async (targetChart: typeof chart) => {
      const [sectionBounds, frameBounds] = await Promise.all([
        targetChart.locator('xpath=ancestor::section[1]').boundingBox(),
        targetChart.locator('xpath=../..').boundingBox(),
      ])
      expect(sectionBounds).not.toBeNull()
      expect(frameBounds).not.toBeNull()
      expect(frameBounds!.x).toBeGreaterThanOrEqual(sectionBounds!.x)
      expect(frameBounds!.x + frameBounds!.width).toBeLessThanOrEqual(
        sectionBounds!.x + sectionBounds!.width,
      )
    }
    await expectChartFrameInsideCard(chart)
    const expectLegendCentered = async () => {
      const [legendBox, chartRegionBox] = await Promise.all([
        groupLegend.boundingBox(),
        chartRegion.boundingBox(),
      ])
      expect(legendBox).not.toBeNull()
      expect(chartRegionBox).not.toBeNull()
      expect(
        Math.abs(
          legendBox!.x +
            legendBox!.width / 2 -
            chartRegionBox!.x -
            chartRegionBox!.width / 2,
        ),
      ).toBeLessThanOrEqual(1)
    }
    await expectLegendCentered()
    const originalPoints = await chart
      .locator('circle[data-chart-point]')
      .evaluateAll((elements) =>
        elements.map((circle) => ({
          date: circle.getAttribute('data-date'),
          value: Number(circle.getAttribute('data-value')),
          y: Number(circle.getAttribute('cy')),
        })),
      )
    const heavier = originalPoints.find(
      (point) => point.date === '2026-09-20' && point.value === 90,
    )!
    const lighter = originalPoints.find(
      (point) => point.date === '2026-09-20' && point.value === 70,
    )!
    const plotBottom = await chart.evaluate(
      (element) =>
        Number(element.getAttribute('viewBox')?.trim().split(/\s+/)[3]) - 36,
    )
    expect(heavier.y).toBeLessThan(lighter.y)
    for (const point of originalPoints) {
      expect(point.y).toBeGreaterThan(27)
      expect(point.y).toBeLessThanOrEqual(plotBottom)
    }
    await expect(chart).toContainText('Weight (kg)')
    await chart.screenshot({
      path: test.info().outputPath('actual-kg-chart.png'),
    })
    const rangeControls = page.getByRole('group', {
      name: 'Chart date range controls',
    })
    const chartControlsTrack = page.getByRole('group', {
      name: 'Adjust visible date range',
    })
    await expect(chartControlsTrack.getByRole('slider')).toHaveCount(2)
    const chartHeading = rangeControls.getByRole('heading', {
      name: 'Group charts',
      exact: true,
    })
    const chartHeadingBounds = await chartHeading.boundingBox()
    const chartBounds = await chart.boundingBox()
    expect(chartHeadingBounds).not.toBeNull()
    expect(chartBounds).not.toBeNull()
    if (viewport.width <= 600) {
      await expect(rangeControls.getByRole('button')).toHaveCount(5)
      await expect(chartControlsTrack.getByRole('slider')).toHaveCount(2)
      for (const control of await rangeControls.getByRole('button').all()) {
        await expect(control).toBeVisible()
        const controlBounds = (await control.boundingBox())!
        expect(controlBounds.height).toBeGreaterThanOrEqual(44)
      }
      const regionBounds = await chartRegion.boundingBox()
      expect(regionBounds).not.toBeNull()
      await expectChartFrameInsideCard(chart)
    }
    if (viewport.width <= 600) await expandSeptember20Week(page)
    const initialChartPoints = await chart
      .locator('circle[data-point-kind="recorded"][data-date]')
      .count()
    const groupStartSlider = chartControlsTrack.getByRole('slider', {
      name: 'Visible range start',
    })
    const initialStartDate =
      await groupStartSlider.getAttribute('aria-valuetext')
    await groupStartSlider.focus()
    await page.keyboard.press('ArrowRight')
    await expect(groupStartSlider).not.toHaveAttribute(
      'aria-valuetext',
      initialStartDate!,
    )
    await expect(
      chart.locator('circle[data-point-kind="recorded"][data-date]'),
    ).toHaveCount(2)
    await rangeControls.getByRole('button', { name: 'Show all dates' }).click()
    await expect(
      chart.locator('circle[data-point-kind="recorded"][data-date]'),
    ).toHaveCount(initialChartPoints)
    const allMembersEnd = chartControlsTrack.getByRole('slider', {
      name: 'Visible range end',
    })
    const originalAllMembersEnd =
      await allMembersEnd.getAttribute('aria-valuetext')
    await allMembersEnd.focus()
    await page.keyboard.press('ArrowLeft')
    await expect(allMembersEnd).not.toHaveAttribute(
      'aria-valuetext',
      originalAllMembersEnd!,
    )
    await expect(
      chart.locator('circle[data-point-kind="recorded"][data-date]'),
    ).toHaveCount(3)
    await rangeControls.getByRole('button', { name: 'Show all dates' }).click()
    await expect(
      chart.locator('circle[data-point-kind="recorded"][data-date]'),
    ).toHaveCount(initialChartPoints)
    await page
      .getByRole('navigation', { name: 'Group sections' })
      .getByRole('link', { name: 'Records', exact: true })
      .click()
    await expect(table.getByRole('columnheader')).toHaveCount(3)
    expect(
      await table
        .locator('thead th button')
        .evaluateAll((buttons) =>
          buttons.map((button) => button.getAttribute('aria-label')),
        ),
    ).toEqual([
      'Show Records for Ava (member 1)',
      'Show Records for Ava (member 2)',
    ])
    const missing = table
      .getByRole('row')
      .filter({ has: page.getByRole('rowheader', { name: '2026-09-21' }) })
    const missingCells = missing.getByRole('cell')
    const ownEstimate = missingCells.first().locator('[data-record-estimate]')
    await expect(ownEstimate).toContainText('Estimated')
    await expect(ownEstimate).toContainText('89.25')
    await expect(ownEstimate.getByRole('button')).toHaveCount(0)
    await expect(
      missingCells.nth(1).locator('[data-record-comparison]'),
    ).toHaveText('+1')
    await expect(
      missingCells.nth(1).locator('[data-record-value]'),
    ).toHaveAttribute('title', '71 kg')
    const tabs = page.getByRole('tablist', { name: 'Shared group members' })
    const all = tabs.getByRole('tab', { name: 'All members' })
    await all.focus()
    await page.keyboard.press('ArrowRight')
    await expect(
      tabs.getByRole('tab', { name: 'Ava (member 1)' }),
    ).toBeFocused()
    await expect(table.getByRole('columnheader')).toHaveCount(2)
    await expect(table).toContainText('88.5')
    await expect(table).not.toContainText('70')
    await expect(table.getByRole('img')).toHaveCount(0)
    await page.keyboard.press('End')
    await expect(
      tabs.getByRole('tab', { name: 'Ava (member 2)' }),
    ).toBeFocused()
    await expect(table).toContainText('71')
    await expect(table).not.toContainText('88.5')
    await page.keyboard.press('Home')
    await expect(all).toBeFocused()
    await page
      .getByRole('navigation', { name: 'Group sections' })
      .getByRole('link', { name: 'Charts', exact: true })
      .click()
    await tabs.getByRole('tab', { name: 'Ava (member 2)' }).click()
    const individualChart = page.getByRole('img', {
      name: 'Weight (kg) — shared group history',
    })
    await expectChartFrameInsideCard(individualChart)
    await expect(individualChart.locator('.chart-axis-tick').first()).toHaveCSS(
      'font-size',
      '11.9px',
    )
    await expect(individualChart).toHaveAttribute(
      'data-chart-plot-left',
      viewport.width <= 600 ? '40' : '46',
    )
    const individualViewBoxWidth = await individualChart.evaluate((element) =>
      Number(element.getAttribute('viewBox')?.trim().split(/\s+/)[2]),
    )
    await expect(individualChart).toHaveAttribute(
      'data-chart-plot-right',
      viewport.width <= 600 ? '304' : String(individualViewBoxWidth - 24),
    )
    if (viewport.width <= 600) await expandSeptember20Week(page)
    await individualChart
      .locator('circle[data-point-kind="recorded"][data-chart-point]')
      .first()
      .hover()
    await expect(page.getByRole('tooltip')).toContainText(
      /Ava \(member 2\).*20\.09\.2026.*70 kg/,
    )
    await expect(groupLegend.locator('li > span > span:last-child')).toHaveText(
      ['Ava (member 2)'],
    )
    await expectLegendCentered()
    await expect(
      individualChart.locator('circle[data-point-kind="recorded"][data-date]'),
    ).toHaveCount(2)
    await individualChart.screenshot({
      path: test.info().outputPath(`group-individual-${viewport.width}.png`),
    })
    const individualTrack = page.getByRole('group', {
      name: 'Adjust visible date range',
    })
    const individualStart = individualTrack.getByRole('slider', {
      name: 'Visible range start',
    })
    await individualStart.focus()
    await page.keyboard.press('ArrowRight')
    await expect(
      individualChart.locator('circle[data-point-kind="recorded"][data-date]'),
    ).toHaveCount(1)
    const individualControls = page.getByRole('group', {
      name: 'Chart date range controls',
    })
    await individualControls
      .getByRole('button', { name: 'Show all dates' })
      .click()
    await expect(
      individualChart.locator('circle[data-point-kind="recorded"][data-date]'),
    ).toHaveCount(2)
    const individualEnd = individualTrack.getByRole('slider', {
      name: 'Visible range end',
    })
    const originalIndividualEnd =
      await individualEnd.getAttribute('aria-valuetext')
    await individualEnd.focus()
    await page.keyboard.press('ArrowLeft')
    await expect(individualEnd).not.toHaveAttribute(
      'aria-valuetext',
      originalIndividualEnd!,
    )
    if (viewport.width <= 600) {
      // The window includes today even if this member has no record for it.
      await expect(individualEnd).toHaveAttribute(
        'aria-valuetext',
        '21.09.2026',
      )
      await page.keyboard.press('ArrowLeft')
    }
    await expect(
      individualChart.locator('circle[data-point-kind="recorded"][data-date]'),
    ).toHaveCount(1)
    await individualControls
      .getByRole('button', { name: 'Show all dates' })
      .click()
    await expect(
      individualChart.locator('circle[data-point-kind="recorded"][data-date]'),
    ).toHaveCount(2)
    await all.click()
    await page
      .getByRole('navigation', { name: 'Group sections' })
      .getByRole('link', { name: 'Records', exact: true })
      .click()
    const weights = page.getByRole('region', {
      name: 'Scrollable shared group weights',
    })
    await weights.focus()
    await page.keyboard.press('ArrowRight')
    if (viewport.width === 390) {
      const hasHorizontalOverflow = await weights.evaluate(
        (el) => el.scrollWidth > el.clientWidth,
      )
      if (hasHorizontalOverflow)
        await expect
          .poll(() => weights.evaluate((el) => el.scrollLeft))
          .toBeGreaterThan(0)
      else
        await expect.poll(() => weights.evaluate((el) => el.scrollLeft)).toBe(0)
    }
    await page
      .getByRole('navigation', { name: 'Group sections' })
      .getByRole('link', { name: 'Charts', exact: true })
      .click()
    const navigation = page.locator('.group-history-workspace > .sticky')
    expect(
      await navigation.evaluate((element) =>
        element.nextElementSibling?.getAttribute('role'),
      ),
    ).toBe('tabpanel')
    await expect(navigation).toHaveCSS('position', 'sticky')
    const navBounds = await navigation.boundingBox()
    expect(navBounds!.height).toBeLessThan(450)
    await page
      .getByRole('navigation', { name: 'Group sections' })
      .getByRole('link', { name: 'Records', exact: true })
      .click()
    await expect(table.getByRole('columnheader').first()).toHaveCSS(
      'position',
      'sticky',
    )
    await expect(table.getByRole('rowheader').first()).toHaveCSS(
      'position',
      'sticky',
    )
    await expect
      .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
      .toBeLessThanOrEqual(viewport.width)
    expect(
      requests.some((url) =>
        /\/(personal_weigh_ins|weigh_ins)(?:\?|$)/.test(url),
      ),
    ).toBe(false)
    await (
      await groupLink(page, 'Group · Second authorized group')
    ).press('Enter')
    await expect(
      tabs.getByRole('tab', { name: 'All members' }),
    ).toHaveAttribute('aria-selected', 'true')
    await expect(table).toContainText('Jo (member 1)')
    await expect(tabs.getByRole('tab', { name: /Ava/ })).toHaveCount(0)
  })
  test(`chart refresh handles gains, corrections, unsharing, loading and errors on ${viewport.label}`, async ({
    page,
  }) => {
    await page.setViewportSize({ height: 900, width: viewport.width })
    await installGroupFixtures(page)
    let phase: 'rows' | 'corrected' | 'empty' | 'denied' | 'loading' = 'loading'
    let release!: () => void
    const pending = new Promise<void>((resolve) => {
      release = resolve
    })
    await page.route(
      `${supabaseRestUrl}/rpc/get_group_chart_history`,
      async (route) => {
        if (phase === 'loading') await pending
        if (phase === 'denied') {
          await route.fulfill({
            status: 403,
            contentType: 'application/json',
            body: JSON.stringify({ message: 'Group membership required.' }),
          })
          return
        }
        const rows =
          phase === 'empty'
            ? []
            : [
                {
                  member_key: 'one',
                  display_name: 'Maintenance member',
                  recorded_date: '2026-09-20',
                  weight_kg: 80,
                },
                {
                  member_key: 'one',
                  display_name: 'Maintenance member',
                  recorded_date: '2026-09-21',
                  weight_kg: phase === 'corrected' ? 80.25 : 80,
                },
                {
                  member_key: 'two',
                  display_name: 'Gain member',
                  recorded_date: '2026-09-22',
                  weight_kg: 70,
                },
                {
                  member_key: 'two',
                  display_name: 'Gain member',
                  recorded_date: '2026-09-23',
                  weight_kg: 71,
                },
                {
                  member_key: 'two',
                  display_name: 'Gain member',
                  recorded_date: '2099-09-23',
                  weight_kg: 12,
                },
              ]
        await route.fulfill({
          contentType: 'application/json',
          body: JSON.stringify(rows),
        })
      },
    )
    await page.goto('/e2e/fixtures/today-harness.html?scenario=group')
    await page
      .getByRole('navigation', { name: 'Group sections' })
      .getByRole('link', { name: 'Records', exact: true })
      .click()
    await expect(page.getByText('Loading shared group history…')).toBeVisible()
    phase = 'rows'
    release()
    const table = page.getByRole('table', {
      name: 'Shared group weight history',
    })
    await expect(table).toContainText('+1')
    await expect(table).toContainText('0')
    await expect(table).not.toContainText('2099')
    const scroll = page.getByRole('region', {
      name: 'Scrollable shared group weights',
    })
    await scroll.focus()
    await expect(scroll).toBeFocused()
    await page.keyboard.press('ArrowRight')
    phase = 'corrected'
    await page.getByRole('button', { name: 'Refresh shared progress' }).click()
    await expect(table).toContainText('80.25')
    await expect(table).toContainText('+0.25')
    phase = 'empty'
    await page.getByRole('button', { name: 'Refresh shared progress' }).click()
    await expect(
      page.getByText('No entries have been shared with this group.'),
    ).toBeVisible()
    await expect(table).toHaveCount(0)
    phase = 'denied'
    await page.getByRole('button', { name: 'Refresh shared progress' }).click()
    await expect(
      page.getByText(
        'Shared group history is unavailable. Refresh shared progress to retry.',
      ),
    ).toBeVisible()
    await expect(table).toHaveCount(0)
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBe(viewport.width)
  })
  test(`pill switch and direct refresh keep distinct authorized group records on ${viewport.label}`, async ({
    page,
  }) => {
    await page.setViewportSize({ height: 900, width: viewport.width })
    await installGroupFixtures(
      page,
      true,
      false,
      false,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      { finalizedWeeklyResultForPrimaryGroup: true },
    )
    await page.goto('/e2e/fixtures/today-harness.html?scenario=group')
    await expect(page.getByText('42.5%', { exact: true })).toBeVisible()
    await page
      .getByRole('navigation', { name: 'Group sections' })
      .getByRole('link', { name: 'Records', exact: true })
      .click()
    await expect(
      page.getByRole('table', { name: 'Shared group weight history' }),
    ).toContainText('Ava')
    const row = (await page
      .getByRole('button', { name: /Choose group:/ })
      .boundingBox())!
    const chart = (await page
      .locator('.group-history-workspace')
      .boundingBox())!
    expect(row.x).toBeGreaterThanOrEqual(chart.x)
    expect(row.y + row.height).toBeLessThanOrEqual(chart.y)
    await expect(
      page
        .getByRole('navigation', { name: 'Group sections' })
        .getByRole('button', { name: 'Refresh shared progress' }),
    ).toBeVisible()
    await page
      .getByRole('navigation', { name: 'Group sections' })
      .getByRole('link', { name: 'Weekly results' })
      .click()
    const primaryWinnerList = page.getByRole('list', {
      name: 'Weekly winners',
    })
    await expect(primaryWinnerList).toContainText('Ava')
    await expect(primaryWinnerList).toContainText('Ben')
    await expect(page.getByText('Last week’s winners')).toBeVisible()
    await expect(
      primaryWinnerList.getByRole('listitem').filter({ hasText: 'Ben' }),
    ).toContainText('Ben')
    await expect(primaryWinnerList).not.toContainText(
      'Includes estimated weight',
    )
    await page
      .getByRole('navigation', { name: 'Group sections' })
      .getByRole('link', { name: 'Charts', exact: true })
      .click()
    const second = await groupLink(page, 'Group · Second authorized group')
    await second.focus()
    await page.keyboard.press('Enter')
    await page
      .getByRole('navigation', { name: 'Group sections' })
      .getByRole('link', { name: 'Overview', exact: true })
      .click()
    await expect(page.getByText('73.2%', { exact: true })).toBeVisible()
    await page
      .getByRole('navigation', { name: 'Group sections' })
      .getByRole('link', { name: 'Records', exact: true })
      .click()
    await expect(
      page.getByRole('table', { name: 'Shared group weight history' }),
    ).toContainText('Jo')
    await expect(
      page.getByRole('table', { name: 'Shared group weight history' }),
    ).not.toContainText('Ava')
    await expect(page.getByText('42.5%', { exact: true })).toHaveCount(0)
    await expect(
      page.getByRole('link', {
        name: 'Open group: Second authorized group',
        exact: true,
      }),
    ).toHaveAttribute('aria-current', 'page')
    await page
      .getByRole('navigation', { name: 'Group sections' })
      .getByRole('link', { name: 'Weekly results' })
      .click()
    await expect(
      page.getByRole('list', { name: 'Weekly winners' }),
    ).toContainText('Jo')
    await expect(
      page.getByRole('list', { name: 'Weekly winners' }),
    ).not.toContainText('Ava')
    await page.goto(
      '/e2e/fixtures/today-harness.html?scenario=group&selected=e2e-second-group',
    )
    await page.reload()
    await expect(page.getByText('73.2%', { exact: true })).toBeVisible()
    await expect(
      page.getByRole('navigation', { name: 'Challenge contexts' }),
    ).toHaveCount(0)
    await expect(
      page.getByText('fixture private note must never render'),
    ).toHaveCount(0)
    await expect
      .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
      .toBeLessThanOrEqual(viewport.width)
  })

  test(`single provisional leader fits the weekly card on ${viewport.label}`, async ({
    page,
  }) => {
    await page.clock.install({ time: new Date('2026-12-07T08:30:00Z') })
    await page.setViewportSize({ width: viewport.width, height: 900 })
    await installGroupFixtures(
      page,
      false,
      false,
      false,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      {
        singleProvisionalLeader: true,
        weeklyResultMode: 'finalized',
        finalizedSunday: '2026-12-06',
      },
    )
    await page.goto('/e2e/fixtures/today-harness.html?scenario=group')
    await page.getByRole('link', { name: 'Weekly results' }).click()
    const card = page.getByRole('region', { name: 'Provisional leader' })
    const heading = card.getByRole('heading', { name: 'Provisional leader' })
    const row = card.getByRole('listitem')
    await expect(row).toHaveCount(1)
    await expect(row).toContainText('Ava')
    await expect(row).toContainText('+0.2 kg (estimated baseline)')
    await expect(row).toContainText('Latest check-in Dec 7, 2026')
    await expect(card).not.toContainText('Current provisional leader')
    await expect(
      page.getByRole('region', { name: 'Last week’s winners' }),
    ).toContainText('Ben')
    if (viewport.width >= 1000) {
      const items = [
        heading,
        row.getByText('Ava', { exact: true }),
        row.getByText('+0.2 kg', { exact: false }).first(),
        row.getByText('Latest check-in', { exact: false }).first(),
      ]
      const boxes = await Promise.all(items.map((item) => item.boundingBox()))
      const topEdges = boxes.map((box) => box!.y)
      expect(Math.max(...topEdges) - Math.min(...topEdges)).toBeLessThan(12)
      for (let index = 1; index < boxes.length; index += 1) {
        expect(boxes[index]!.x).toBeGreaterThan(boxes[index - 1]!.x)
      }
    } else {
      await page.setViewportSize({ width: 320, height: 760 })
      await expect(
        row.getByText('Latest check-in', { exact: false }),
      ).toBeVisible()
      expect(
        await row.evaluate((element) => element.scrollWidth),
      ).toBeLessThanOrEqual(
        await row.evaluate((element) => element.clientWidth),
      )
      const cardBox = (await card.boundingBox())!
      const rowBox = (await row.boundingBox())!
      expect(cardBox.x).toBeGreaterThanOrEqual(0)
      expect(cardBox.x + cardBox.width).toBeLessThanOrEqual(320)
      expect(rowBox.x).toBeGreaterThan(cardBox.x)
      expect(rowBox.x + rowBox.width).toBeLessThan(cardBox.x + cardBox.width)
    }
    await card.screenshot({
      path: test
        .info()
        .outputPath(
          `single-provisional-leader-${page.viewportSize()?.width}.png`,
        ),
    })
  })

  test(`Sunday cutoff closes live leaders and Monday advances both views on ${viewport.label}`, async ({
    page,
  }) => {
    await page.clock.install({
      time: new Date('2026-12-06T21:59:30.000Z'),
    })
    await page.setViewportSize({ height: 900, width: viewport.width })
    await installGroupFixtures(
      page,
      false,
      false,
      false,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      {
        weeklyResultMode: 'finalized',
        finalizedSunday: '2026-12-06',
      },
    )
    await page.goto('/e2e/fixtures/today-harness.html?scenario=group')
    const overviewCard = page.getByRole('region', {
      name: 'This week’s check-in',
    })
    await expect(overviewCard).toContainText('2 of 3 active members checked in')
    await expect(overviewCard).toContainText('Finalized and locked')
    await expect(overviewCard).toContainText('30 Nov–7 Dec 2026')
    const sections = page.getByRole('navigation', {
      name: 'Group sections',
    })
    await sections.getByRole('link', { name: 'Weekly results' }).click()

    const winnerList = page.getByRole('list', { name: 'Weekly winners' })
    const liveCard = page.getByRole('region', { name: 'Provisional leader' })
    await expect(liveCard).toContainText('30 Nov–7 Dec 2026')
    await expect(liveCard).toContainText('The Sunday cutoff has passed')
    await expect(
      page.getByRole('list', { name: 'Provisional leaders' }),
    ).toHaveCount(0)
    await expect(winnerList).toHaveCount(0)
    await page
      .locator('.group-overview-result')
      .first()
      .locator('..')
      .screenshot({
        path: test.info().outputPath(`weekly-finalized-${viewport.width}.png`),
      })

    await page.clock.fastForward(60_000)
    await expect(
      page.getByText('Shared provisional leaders', { exact: true }),
    ).toBeVisible()
    await expect(liveCard).toContainText('7–14 Dec 2026')
    await expect(liveCard).toContainText('Dec 6, 2026')
    const leaders = liveCard.getByRole('list', { name: 'Provisional leaders' })
    await expect(
      leaders.getByRole('listitem').filter({ hasText: 'Ava' }),
    ).toContainText('-0.5 kg (estimated baseline)')
    await expect(
      leaders.getByRole('listitem').filter({ hasText: 'Ben' }),
    ).not.toContainText('estimated baseline')
    await expect(winnerList).not.toContainText('estimated baseline')

    await expect(liveCard).toContainText(
      'Sunday check-in: Dec 13, 2026 · 20:00 cutoff',
    )
    await expect(liveCard).not.toContainText('Bucharest')
    await expect(winnerList).toContainText('Ava')
    await expect(winnerList).toContainText('Ben')
    await sections.getByRole('link', { name: 'Overview' }).click()
    await expect(overviewCard).toContainText('7–14 Dec 2026')
    await expect(overviewCard).toContainText('Locks Sunday at 20:00')
    await expect(overviewCard).not.toContainText('Bucharest')
    await expect(overviewCard).toContainText(
      'Sunday check-in opens Dec 13, 2026',
    )
    await expect(overviewCard).not.toContainText(
      'of 3 active members checked in',
    )
    await expect(
      overviewCard.getByRole('button', { name: 'Record weight' }),
    ).toHaveCount(0)
    await sections.getByRole('link', { name: 'Weekly results' }).click()
    await expect(winnerList).toContainText('Ava')
    await expect(winnerList).toContainText('Ben')
    await page
      .locator('.group-overview-result')
      .first()
      .locator('..')
      .screenshot({
        path: test.info().outputPath(`weekly-rollover-${viewport.width}.png`),
      })
  })

  test(`weekly check-in card shows authoritative count and own Sunday status on ${viewport.label}`, async ({
    page,
  }) => {
    await page.clock.install({ time: new Date('2026-11-22T10:00:00.000Z') })
    await page.setViewportSize({ height: 900, width: viewport.width })
    await installGroupFixtures(
      page,
      false,
      true,
      false,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      {
        weeklyResultMode: 'unfinished',
        ownSundayRecorded: true,
        participantAvatars: true,
      },
    )
    await page.goto(
      `/e2e/fixtures/today-harness.html?scenario=group&selected=${ownGroupId}&user=${viewerId}`,
    )

    const card = page.getByRole('region', { name: 'This week’s check-in' })
    await expect(card).toContainText('1 of 3 active members checked in')
    await expect(card).toContainText('Your Sunday weigh-in is shared')
    await expect(
      card.getByRole('list', { name: 'Members checked in this Sunday' }),
    ).toContainText('Ava')
    await expect(
      card
        .getByRole('list', { name: 'Members checked in this Sunday' })
        .locator('[data-avatar-preset="female-03"]'),
    ).toBeVisible()
    await expect(card).not.toContainText('2 have a usable baseline')
    await expect(
      card.getByRole('button', { name: 'Record weight' }),
    ).toHaveCount(0)
    await card.screenshot({
      path: test
        .info()
        .outputPath(`weekly-check-in-recorded-${viewport.width}.png`),
    })
    await expect
      .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
      .toBeLessThanOrEqual(viewport.width)
  })

  test(`weekly check-in card offers one action when the viewer has not shared Sunday weight on ${viewport.label}`, async ({
    page,
  }) => {
    await page.clock.install({ time: new Date('2026-11-22T10:00:00.000Z') })
    await page.setViewportSize({ height: 900, width: viewport.width })
    await installGroupFixtures(
      page,
      false,
      true,
      false,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      { weeklyResultMode: 'unfinished' },
    )
    await page.goto(
      `/e2e/fixtures/today-harness.html?scenario=group&selected=${ownGroupId}&user=${viewerId}`,
    )

    const card = page.getByRole('region', { name: 'This week’s check-in' })
    await expect(card).toContainText('1 of 3 active members checked in')
    await expect(card).toContainText(
      'Your Sunday weigh-in has not been shared yet',
    )
    await expect(
      card.getByRole('button', { name: 'Record weight' }),
    ).toHaveCount(1)
    await expect(
      page.getByRole('button', { name: 'Record weight' }),
    ).toHaveCount(1)
    const buttonBounds = await card
      .getByRole('button', { name: 'Record weight' })
      .boundingBox()
    expect(buttonBounds?.height).toBeGreaterThanOrEqual(44)
    await card.screenshot({
      path: test
        .info()
        .outputPath(`weekly-check-in-needed-${viewport.width}.png`),
    })
    await expect
      .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
      .toBeLessThanOrEqual(viewport.width)
  })

  test(`weekly check-in error never presents a false count or action on ${viewport.label}`, async ({
    page,
  }) => {
    await page.clock.install({ time: new Date('2026-11-22T10:00:00.000Z') })
    await page.setViewportSize({ height: 900, width: viewport.width })
    await installGroupFixtures(
      page,
      false,
      true,
      false,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      { weeklyResultMode: 'error' },
    )
    await page.goto(
      `/e2e/fixtures/today-harness.html?scenario=group&selected=${ownGroupId}&user=${viewerId}`,
    )

    const card = page.getByRole('region', { name: 'This week’s check-in' })
    await expect(card).toContainText('Status unavailable')
    await expect(card).not.toContainText('active members checked in')
    await expect(
      card.getByRole('button', { name: 'Record weight' }),
    ).toHaveCount(0)
  })

  for (const weeklyResultMode of ['pending', 'error'] as const) {
    test(`last week’s ${weeklyResultMode} status leaves current leaders visible on ${viewport.label}`, async ({
      page,
    }) => {
      await page.clock.install({ time: new Date('2026-12-07T08:00:00Z') })
      await page.setViewportSize({ height: 900, width: viewport.width })
      const fixtures = await installGroupFixtures(
        page,
        false,
        false,
        false,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        { weeklyResultMode },
      )
      await page.goto('/e2e/fixtures/today-harness.html?scenario=group')
      await page
        .getByRole('navigation', { name: 'Group sections' })
        .getByRole('link', { name: 'Weekly results' })
        .click()

      if (weeklyResultMode === 'pending') {
        await expect(
          page.getByText('Checking last week’s result…'),
        ).toBeVisible()
      } else {
        await expect(
          page.getByText('Last week’s finalized result is unavailable.'),
        ).toBeVisible()
      }
      await expect(
        page.getByText('Shared provisional leaders', { exact: true }),
      ).toBeVisible()
      if (weeklyResultMode === 'pending') fixtures.releaseWeeklyResultStatus()
    })
  }

  test(`renders only authorized Group data accessibly on ${viewport.label}`, async ({
    page,
  }) => {
    await page.setViewportSize({ height: 900, width: viewport.width })
    const requests = await installGroupFixtures(
      page,
      false,
      false,
      false,
      undefined,
      undefined,
      undefined,
      undefined,
      'e2e-owner',
      { participantAvatars: true, finalizedWeeklyResultForPrimaryGroup: true },
    )
    await page.goto('/e2e/fixtures/today-harness.html?scenario=group')

    await expect(
      page.getByRole('heading', { name: 'E2E authorized group', exact: true }),
    ).toBeVisible()
    await expect(page.getByText('42.5%', { exact: true })).toBeVisible()
    const overviewLegend = page.getByRole('list', {
      name: 'Group chart legend',
    })
    await expect(
      overviewLegend.locator('[data-avatar-preset="female-03"]'),
    ).toBeVisible()
    await expect(
      overviewLegend.locator('[data-avatar-preset="male-02"]'),
    ).toBeVisible()
    await page
      .getByRole('navigation', { name: 'Group sections' })
      .getByRole('link', { name: 'Weekly results' })
      .click()
    await expect(page.getByText('Shared provisional leaders')).toBeVisible()
    await expect(
      page.getByRole('list', { name: 'Weekly winners' }),
    ).toContainText('Ava')
    await expect(
      page.getByRole('list', { name: 'Weekly winners' }),
    ).toContainText('Ben')
    await expect(
      page
        .getByRole('list', { name: 'Weekly winners' })
        .locator('[data-avatar-preset="female-03"]'),
    ).toBeVisible()
    await expect(
      page
        .getByRole('list', { name: 'Weekly winners' })
        .locator('[data-avatar-preset="male-02"]'),
    ).toBeVisible()

    await page
      .getByRole('navigation', { name: 'Group sections' })
      .getByRole('link', { name: 'Progress', exact: true })
      .click()
    await expect(
      page.locator('#group-progress [data-avatar-preset="female-03"]'),
    ).toBeVisible()
    await expect(
      page.locator('#group-progress [data-avatar-preset="male-02"]'),
    ).toBeVisible()

    await page
      .getByRole('navigation', { name: 'Group sections' })
      .getByRole('link', { name: 'Records', exact: true })
      .click()
    const historyPanel = page
      .getByRole('heading', { name: 'Group Records' })
      .locator('..')
    await expect(historyPanel.getByRole('table')).toContainText('88.5')
    await expect(historyPanel.getByRole('table')).toContainText('-1.5')
    await expect(historyPanel.getByRole('table')).toContainText(
      'Ava (member 1)',
    )
    await expect(historyPanel.getByRole('table')).toContainText(
      'Ava (member 2)',
    )
    const contrast = await historyPanel.evaluate((panel) => {
      const label = panel.querySelector('p')
      const body = panel.querySelector('p')
      if (!label || !body) {
        throw new Error('Unavailable history label or body copy is missing')
      }

      const parseRgb = (value: string) => {
        const canvas = document.createElement('canvas')
        const context = canvas.getContext('2d')
        if (!context) {
          throw new Error('Canvas context is unavailable for color contrast')
        }
        context.fillStyle = value
        context.fillRect(0, 0, 1, 1)
        return Array.from(context.getImageData(0, 0, 1, 1).data.slice(0, 3))
      }
      const luminance = ([red, green, blue]: number[]) => {
        const linearize = (channel: number) => {
          const normalized = channel / 255
          return normalized <= 0.04045
            ? normalized / 12.92
            : ((normalized + 0.055) / 1.055) ** 2.4
        }
        return (
          0.2126 * linearize(red) +
          0.7152 * linearize(green) +
          0.0722 * linearize(blue)
        )
      }
      const ratio = (foreground: string, background: string) => {
        const values = [
          luminance(parseRgb(foreground)),
          luminance(parseRgb(background)),
        ]
        const [lighter, darker] = values.sort((first, second) => second - first)
        return (lighter + 0.05) / (darker + 0.05)
      }
      const background = getComputedStyle(panel).backgroundColor

      return {
        body: ratio(getComputedStyle(body).color, background),
        label: ratio(getComputedStyle(label).color, background),
        opacity: Number(getComputedStyle(panel).opacity),
      }
    })
    expect(contrast.opacity).toBe(1)
    expect(contrast.label).toBeGreaterThanOrEqual(4.5)
    expect(contrast.body).toBeGreaterThanOrEqual(4.5)
    await page
      .getByRole('navigation', { name: 'Group sections' })
      .getByRole('link', { name: 'Charts', exact: true })
      .click()
    const chartPanel = page.getByRole('region', { name: 'Group charts' })
    const chart = chartPanel.getByRole('img')
    await expect(chart).toHaveCount(1)
    await expect(chartPanel.getByRole('table')).toHaveCount(0)
    const quickRanges = chartPanel.getByRole('group', {
      name: 'Quick date ranges',
    })
    await expect(quickRanges.getByRole('button')).toHaveCount(5)
    const oneWeek = quickRanges.getByRole('button', {
      name: 'Show last 1 week',
    })
    await oneWeek.click()
    await expect(oneWeek).toHaveAttribute('aria-pressed', 'true')
    await expect(
      chartPanel.getByRole('status', { name: 'Visible date range' }),
    ).toContainText('Last 7 days')
    const allDates = quickRanges.getByRole('button', {
      name: 'Show all dates',
    })
    await allDates.click()
    await expect(allDates).toHaveAttribute('aria-pressed', 'true')
    await expect(allDates).toBeDisabled()
    await expect(allDates).toHaveCSS('opacity', '1')
    const allDatesLabel = allDates.locator('.group-overview-range-label')
    const selectedAllTarget = viewport.width <= 1023 ? allDatesLabel : allDates
    await expect(selectedAllTarget).toHaveCSS(
      'background-color',
      'rgb(20, 84, 71)',
    )
    await expect(selectedAllTarget).toHaveCSS('color', 'rgb(241, 255, 251)')
    for (const [index, name] of [
      'Show last 1 week',
      'Show last 2 weeks',
      'Show last 1 month',
      'Show last 3 months',
      'Show all dates',
    ].entries()) {
      await expect(
        quickRanges.getByRole('button').nth(index),
      ).toHaveAccessibleName(name)
    }
    const chartPointCount = await chart
      .locator('circle[data-chart-point]')
      .count()
    await expect(chartPanel.getByRole('button')).toHaveCount(
      7 + chartPointCount,
    )

    await expect(
      page.getByText('fixture private note must never render'),
    ).toHaveCount(0)
    await expect(
      page.getByText('fixture leader note must never render'),
    ).toHaveCount(0)
    await expect(page.getByText('private@example.invalid')).toHaveCount(0)
    await expect(page.getByText('91.5')).toHaveCount(0)
    expect(requests.some((url) => /\/weigh_ins(?:\?|$)/.test(url))).toBe(false)
    await expect
      .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
      .toBe(viewport.width)
  })

  test(`shows challenge-scoped progress and only own target action on ${viewport.label}`, async ({
    page,
  }) => {
    await page.setViewportSize({ height: 900, width: viewport.width })
    const requests = await installGroupFixtures(page, true, true, false, 90)
    await page.goto(
      `/e2e/fixtures/today-harness.html?scenario=group&user=${viewerId}`,
    )
    await page
      .getByRole('navigation', { name: 'Group sections' })
      .getByRole('link', { name: 'Progress', exact: true })
      .click()
    await (await groupLink(page, 'Group · E2E authorized group')).click()

    await expect(
      page.getByRole('heading', { name: 'Member progress' }),
    ).toBeVisible()
    const memberCards = page
      .locator('article')
      .filter({ hasText: 'Same display name' })
    await expect(memberCards).toHaveCount(2)
    await expect(
      page.getByRole('button', { name: 'Change target' }),
    ).toHaveCount(1)
    await expect(
      page.getByText('Start: 100 kg · Current target: 80 kg').first(),
    ).toBeVisible()
    await expect(page.getByText(/Reached 90 kg/)).toBeVisible()
    await expect(page.getByText('hidden projection sentinel')).toHaveCount(0)
    await expect(page.getByText('raw_current_weight')).toHaveCount(0)
    expect(
      requests.some((url) => url.includes('/rpc/get_group_member_progress')),
    ).toBe(true)
    expect(requests.some((url) => /\/weigh_ins(?:\?|$)/.test(url))).toBe(false)
    await page.getByRole('button', { name: 'Change target' }).click()
    const targetInput = page.getByLabel('New target (kg)')
    await expect(targetInput).toHaveValue('80')
    await targetInput.fill('85')
    await page.getByRole('button', { name: 'Save target' }).click()
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await expect(page.getByText(/Current target: 85 kg/).first()).toBeVisible()
    expect(
      requests.some((url) => url.includes('/rpc/change_my_group_target')),
    ).toBe(true)
    await expect(
      page.getByRole('navigation', { name: 'Group sections' }),
    ).toHaveCount(1)
    await expect(
      page.getByRole('heading', { name: 'Member progress' }),
    ).toHaveCount(1)
  })

  test(`corrects only own Group starting weight and refreshes on ${viewport.label}`, async ({
    page,
  }) => {
    await page.setViewportSize({ height: 900, width: viewport.width })
    const correctionControl: StartingWeightCorrectionControl = { hold: true }
    const requests = await installGroupFixtures(
      page,
      true,
      true,
      false,
      90,
      undefined,
      undefined,
      correctionControl,
    )
    await page.goto(
      `/e2e/fixtures/today-harness.html?scenario=group&user=${viewerId}`,
    )
    await page
      .getByRole('navigation', { name: 'Group sections' })
      .getByRole('link', { name: 'Progress', exact: true })
      .click()
    await (await groupLink(page, 'Group · E2E authorized group')).click()

    const editButton = page.getByRole('button', {
      name: 'Edit starting weight',
    })
    await expect(editButton).toHaveCount(1)
    await editButton.click()
    const dialog = page.getByRole('dialog', {
      name: 'Edit your starting weight',
    })
    const input = dialog.getByLabel('Correct starting weight (kg)')
    await expect(input).toHaveValue('100')
    await expect(input).toBeFocused()
    await input.fill('79.99')
    await dialog.getByRole('button', { name: 'Save starting weight' }).click()
    await expect(dialog.getByRole('alert')).toContainText(
      'at least your current target',
    )
    expect(
      requests.filter((url) =>
        url.includes('/rpc/correct_my_enrollment_starting_weight'),
      ),
    ).toHaveLength(0)
    await input.fill('110.001')
    await dialog.getByRole('button', { name: 'Save starting weight' }).click()
    await expect(dialog.getByRole('alert')).toContainText(
      'no more than two decimal places',
    )

    await page.keyboard.press('Escape')
    const discardDialog = page.getByRole('dialog', {
      name: 'Discard unsaved input?',
    })
    await expect(discardDialog).toBeVisible()
    await discardDialog.getByRole('button', { name: 'Stay' }).click()
    await expect(input).toHaveValue('110.001')
    await dialog.getByRole('button', { name: 'Cancel' }).click()
    await page
      .getByRole('dialog', { name: 'Discard unsaved input?' })
      .getByRole('button', { name: 'Discard and leave' })
      .click()
    await expect(editButton).toBeFocused()
    await expect(dialog).toHaveCount(0)

    await editButton.click()
    const reopened = page.getByRole('dialog', {
      name: 'Edit your starting weight',
    })
    await reopened.getByLabel('Correct starting weight (kg)').fill('110')
    const form = reopened.locator('form')
    await form.evaluate((element: HTMLFormElement) => element.requestSubmit())
    await form.evaluate((element: HTMLFormElement) => element.requestSubmit())
    await expect(
      reopened.getByRole('button', { name: 'Saving starting weight…' }),
    ).toBeVisible()
    expect(
      requests.filter((url) =>
        url.includes('/rpc/correct_my_enrollment_starting_weight'),
      ),
    ).toHaveLength(1)
    correctionControl.release?.()

    await expect(reopened).toHaveCount(0)
    await expect(
      page.getByText('Start: 110 kg · Current target: 80 kg'),
    ).toBeVisible()
    await expect(
      page.getByText('Start: 100 kg · Current target: 80 kg'),
    ).toBeVisible()
    await expect(page.getByText('66.7%', { exact: true })).toBeVisible()
    await expect(page.getByText(/Reached 90 kg/)).toBeVisible()
    await expect(editButton).toBeFocused()
    expect(
      requests.filter((url) =>
        url.includes('/rpc/correct_my_enrollment_starting_weight'),
      ),
    ).toHaveLength(1)
  })

  test(`retains reached status from historical shared evidence on ${viewport.label}`, async ({
    page,
  }) => {
    await page.setViewportSize({ height: 900, width: viewport.width })
    await installGroupFixtures(page, false, true, false, 90, 80)
    await page.goto(
      `/e2e/fixtures/today-harness.html?scenario=group&user=${viewerId}`,
    )
    await page
      .getByRole('navigation', { name: 'Group sections' })
      .getByRole('link', { name: 'Progress', exact: true })
      .click()
    await (await groupLink(page, 'Group · E2E authorized group')).click()
    await expect(
      page.getByRole('button', { name: 'Change target' }),
    ).toBeVisible()
    await page.getByRole('button', { name: 'Change target' }).click()
    await page.getByLabel('New target (kg)').fill('85')
    await page.getByRole('button', { name: 'Save target' }).click()
    await expect(page.getByRole('alert')).toContainText(
      'After reaching a target, choose a lower target.',
    )
    await expect(page.getByRole('dialog')).toBeVisible()
  })

  test(`hides previous challenge progress while the new projection is pending on ${viewport.label}`, async ({
    page,
  }) => {
    await page.setViewportSize({ height: 900, width: viewport.width })
    await installGroupFixtures(page, true, true, false, 90)
    let releaseProjection!: () => void
    const projectionPending = new Promise<void>((resolve) => {
      releaseProjection = resolve
    })
    await page.route(
      `${supabaseRestUrl}/rpc/get_group_member_progress`,
      async (route) => {
        const body = route.request().postDataJSON() as {
          target_challenge_id: string
        }
        if (body.target_challenge_id !== secondGroupId) {
          await route.fallback()
          return
        }
        await projectionPending
        await route.fulfill({
          status: 403,
          contentType: 'application/json',
          body: JSON.stringify({ message: 'Group membership required.' }),
        })
      },
    )
    await page.goto(
      `/e2e/fixtures/today-harness.html?scenario=group&user=${viewerId}`,
    )
    await page
      .getByRole('navigation', { name: 'Group sections' })
      .getByRole('link', { name: 'Progress', exact: true })
      .click()
    await (await groupLink(page, 'Group · E2E authorized group')).click()
    const oldMember = page.getByRole('heading', {
      name: 'Same display name',
    })
    await expect(oldMember).toHaveCount(2)

    await (await groupLink(page, 'Group · Second authorized group')).click()
    await expect(oldMember).toHaveCount(0)
    await expect(page.getByText('Loading member progress…')).toBeVisible()
    releaseProjection()
    await expect(oldMember).toHaveCount(0)
    await expect(
      page.getByText('Member progress is unavailable for this session.'),
    ).toBeVisible()
  })

  test(`invalidates target dialogs on clean, dirty and saving context changes on ${viewport.label}`, async ({
    page,
  }) => {
    await page.setViewportSize({ height: 900, width: viewport.width })
    const saveControl: TargetChangeControl = { hold: true }
    const requests = await installGroupFixtures(
      page,
      true,
      true,
      false,
      90,
      undefined,
      saveControl,
    )
    await page.goto(
      `/e2e/fixtures/today-harness.html?scenario=group&user=${viewerId}`,
    )
    await page
      .getByRole('navigation', { name: 'Group sections' })
      .getByRole('link', { name: 'Progress', exact: true })
      .click()
    await (await groupLink(page, 'Group · E2E authorized group')).click()
    const firstGroup = page
      .locator('.group-switcher-panel a')
      .filter({ hasText: 'E2E authorized group' })
    const secondGroup = page
      .locator('.group-switcher-panel a')
      .filter({ hasText: 'Second authorized group' })

    await page.getByRole('button', { name: 'Change target' }).click()
    await secondGroup.evaluate((link: HTMLAnchorElement) => link.click())
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await expect(secondGroup).toHaveAttribute('aria-current', 'page')
    await (await groupLink(page, 'E2E authorized group')).click()

    await page.getByRole('button', { name: 'Change target' }).click()
    await page.getByLabel('New target (kg)').fill('85')
    await secondGroup.evaluate((link: HTMLAnchorElement) => link.click())
    const discardDialog = page.getByRole('dialog', {
      name: 'Discard unsaved input?',
    })
    await expect(discardDialog).toBeVisible()
    await discardDialog
      .getByRole('button', { name: 'Discard and leave' })
      .click()
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await expect(secondGroup).toHaveAttribute('aria-current', 'page')
    await (await groupLink(page, 'E2E authorized group')).click()

    await page.getByRole('button', { name: 'Change target' }).click()
    await page.getByLabel('New target (kg)').fill('85')
    await page.getByRole('button', { name: 'Save target' }).click()
    await expect(
      page.getByRole('button', { name: 'Saving target…' }),
    ).toBeVisible()
    await expect.poll(() => Boolean(saveControl.release)).toBe(true)
    await secondGroup.evaluate((link: HTMLAnchorElement) => link.click())
    const savingDialog = page.getByRole('dialog', { name: 'Save in progress' })
    await expect(savingDialog).toBeVisible()
    await expect(
      savingDialog.getByRole('button', { name: 'Discard and leave' }),
    ).toHaveCount(0)
    await savingDialog.getByRole('button', { name: 'Stay' }).click()
    saveControl.release?.()
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await expect(firstGroup).toHaveAttribute('aria-current', 'page')
    expect(
      requests.filter((url) => url.includes('/rpc/change_my_group_target')),
    ).toHaveLength(1)
  })

  test(`shows above-start weight as signed red progress without rendering its raw value on ${viewport.label}`, async ({
    page,
  }) => {
    await page.setViewportSize({ height: 900, width: viewport.width })
    await installGroupFixtures(page, true, true, false, 105)
    await page.goto(
      `/e2e/fixtures/today-harness.html?scenario=group&user=${viewerId}`,
    )
    await page
      .getByRole('navigation', { name: 'Group sections' })
      .getByRole('link', { name: 'Progress', exact: true })
      .click()
    await (await groupLink(page, 'Group · E2E authorized group')).click()

    const negativeCard = page.locator('article').filter({ hasText: '-25%' })
    await expect(negativeCard).toHaveCount(1)
    const bar = negativeCard.getByRole('progressbar', {
      name: 'Same display name goal progress',
    })
    await expect(bar).toHaveAttribute('aria-valuenow', '-25')
    await expect(bar).toHaveAttribute('aria-valuetext', '-25%')
    const fill = bar.locator('[data-progress-fill]')
    await expect(fill).toHaveClass(/bg-red-600/)
    expect(
      await fill.evaluate((element) => {
        const style = getComputedStyle(element)
        return {
          left: style.left,
          transform: style.transform,
          width: (element as HTMLElement).style.width,
        }
      }),
    ).toEqual({
      left: '0px',
      transform: 'none',
      width: '25%',
    })
    await expect(page.getByText('105 kg')).toHaveCount(0)
    await expect(page.getByText('hidden projection sentinel')).toHaveCount(0)
  })
}

test('the shared chart range handles respond to mobile touch dragging', async ({
  browser,
}) => {
  const context = await browser.newContext({
    hasTouch: true,
    viewport: { width: 390, height: 900 },
  })
  try {
    const page = await context.newPage()
    await page.clock.setFixedTime(new Date('2026-09-22T12:00:00Z'))
    await installGroupFixtures(page, true)
    await page.goto('/e2e/fixtures/today-harness.html?scenario=group')
    await page
      .getByRole('navigation', { name: 'Group sections' })
      .getByRole('link', { name: 'Charts', exact: true })
      .click()
    const chart = page.getByRole('img', {
      name: 'Weight (kg) — shared group history',
    })
    await expandSeptember20Week(page)
    const points = chart.locator(
      'circle[data-point-kind="recorded"][data-date]',
    )
    await expect(points).toHaveCount(4)
    await page.evaluate(() =>
      document.querySelector('[data-chart-point]')?.scrollIntoView({
        block: 'center',
      }),
    )
    const firstPoint = chart
      .locator('circle[data-point-kind="recorded"][data-chart-point]')
      .first()
    await expect(firstPoint).toBeAttached()
    const firstPointBounds = await firstPoint.boundingBox()
    expect(firstPointBounds).not.toBeNull()
    await page.touchscreen.tap(
      firstPointBounds!.x + firstPointBounds!.width / 2,
      firstPointBounds!.y + firstPointBounds!.height / 2,
    )
    await expect(page.getByRole('tooltip')).toContainText(
      /Ava \(member 1\).*20\.09\.2026.*90 kg/,
    )
    const pointDetails = page.getByRole('group', {
      name: /Chart point details/,
    })
    const chartBox = (await chart.boundingBox())!
    await page.touchscreen.tap(chartBox.x + chartBox.width / 2, chartBox.y + 4)
    await expect(pointDetails).toHaveCount(0)

    const reopenedPointBounds = (await firstPoint.boundingBox())!
    await page.touchscreen.tap(
      reopenedPointBounds.x + reopenedPointBounds.width / 2,
      reopenedPointBounds.y + reopenedPointBounds.height / 2,
    )
    await expect(pointDetails).toBeVisible()
    await page.touchscreen.tap(5, 5)
    await expect(pointDetails).toHaveCount(0)
    const controls = page.getByRole('group', {
      name: 'Chart date range controls',
    })
    const sliderTrack = page.getByRole('group', {
      name: 'Adjust visible date range',
    })
    await expect(sliderTrack.getByRole('slider')).toHaveCount(2)
    const start = sliderTrack.getByRole('slider', {
      name: 'Visible range start',
    })
    await sliderTrack.scrollIntoViewIfNeeded()
    const initialDate = await start.getAttribute('aria-valuetext')
    const bounds = await sliderTrack.boundingBox()
    expect(bounds).not.toBeNull()
    const touch = await context.newCDPSession(page)
    const y = bounds!.y + bounds!.height / 2
    await touch.send('Input.dispatchTouchEvent', {
      type: 'touchStart',
      touchPoints: [{ x: bounds!.x + 1, y, id: 1 }],
    })
    for (const progress of [0.25, 0.5, 0.75, 1]) {
      await touch.send('Input.dispatchTouchEvent', {
        type: 'touchMove',
        touchPoints: [
          { x: bounds!.x + (bounds!.width - 2) * progress + 1, y, id: 1 },
        ],
      })
    }
    await touch.send('Input.dispatchTouchEvent', {
      type: 'touchEnd',
      touchPoints: [],
    })
    await expect(start).not.toHaveAttribute('aria-valuetext', initialDate!)
    await expect(points).toHaveCount(1)
    const outputBox = await page
      .getByRole('status', { name: 'Visible date range' })
      .boundingBox()
    const sliderBox = await sliderTrack.boundingBox()
    expect(outputBox).not.toBeNull()
    expect(sliderBox).not.toBeNull()
    expect(sliderBox!.y).toBeGreaterThan(outputBox!.y)
    const showAllDates = controls.getByRole('button', {
      name: 'Show all dates',
    })
    await expect(showAllDates).toBeEnabled()
    await showAllDates.click()
    await expect(showAllDates).toHaveAttribute('aria-pressed', 'true')
    await expect(points).toHaveCount(4)
    await touch.detach()
  } finally {
    await context.close()
  }
})

test('archive missing-RPC feedback stays visible and announced', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.route(`${supabaseRestUrl}/challenges*`, (route) =>
    route.fulfill({
      contentType: 'application/json',
      body: JSON.stringify(
        Array.from({ length: 6 }, (_, index) => ({
          id: `feedback-group-${index}`,
          challenge_kind: 'group',
          owner_id: viewerId,
          created_by: viewerId,
          name: `Feedback group ${index}`,
          start_date: '2026-01-01',
          end_date: '2099-01-01',
          status: 'active',
          created_at: '2026-01-01T00:00:00Z',
          updated_at: '2026-01-01T00:00:00Z',
        })),
      ),
    }),
  )
  let release!: () => void
  const pending = new Promise<void>((resolve) => {
    release = resolve
  })
  await page.route(
    `${supabaseRestUrl}/rpc/archive_group_challenge`,
    async (route) => {
      await pending
      await route.fulfill({
        status: 404,
        contentType: 'application/json',
        body: JSON.stringify({
          code: 'PGRST202',
          message:
            'Could not find the function public.archive_group_challenge in the schema cache',
        }),
      })
    },
  )
  await page.goto(
    `/e2e/fixtures/today-harness.html?scenario=group&user=${viewerId}&route=/challenge/manage`,
  )
  const archive = page
    .getByRole('button', { name: 'Archive', exact: true })
    .first()
  await archive.click()
  await expect(page.getByRole('button', { name: 'Archiving…' })).toBeDisabled()
  release()
  const feedback = page
    .getByRole('status')
    .filter({ hasText: 'This challenge could not be archived.' })
  await expect(feedback).toBeVisible()
  await expect(feedback).toHaveAttribute('aria-live', 'polite')
  await expect(feedback).toBeInViewport()
  await expect(feedback).toBeFocused()
  await expect(archive).toBeEnabled()
})

test('archived groups leave normal navigation and remain accessible as read-only history', async ({
  page,
}) => {
  await installGroupFixtures(page, true, true)
  let archived = false
  const rows = () =>
    [ownGroupId, secondGroupId].map((id, index) => ({
      id,
      challenge_kind: 'group',
      owner_id: viewerId,
      created_by: viewerId,
      name:
        index === 0 ? 'Archived navigation group' : 'Current navigation group',
      start_date: '2026-01-01',
      end_date: '2099-01-01',
      status: index === 0 && archived ? 'archived' : 'active',
      archived_from_status: index === 0 && archived ? 'active' : null,
      created_at: '2026-01-01T00:00:00Z',
      updated_at: '2026-01-01T00:00:00Z',
    }))
  await page.route(`${supabaseRestUrl}/challenges*`, (route) =>
    route.fulfill({
      contentType: 'application/json',
      body: JSON.stringify(rows()),
    }),
  )
  await page.route(
    `${supabaseRestUrl}/rpc/archive_group_challenge`,
    (route) => {
      archived = true
      return route.fulfill({
        contentType: 'application/json',
        body: JSON.stringify([rows()[0]]),
      })
    },
  )
  await page.goto(
    `/e2e/fixtures/today-harness.html?scenario=group&user=${viewerId}&route=/challenge/manage`,
  )
  await page
    .getByRole('article', { name: 'Archived navigation group' })
    .getByRole('button', { name: 'Archive', exact: true })
    .click()
  await page.getByRole('tab', { name: /Archived/ }).click()
  await page.getByRole('link', { name: 'View history', exact: true }).click()
  await expect(
    page.getByText('Archived · Read-only group history'),
  ).toBeVisible()
  await expect(
    page.getByRole('heading', {
      name: 'Archived navigation group',
      exact: true,
    }),
  ).toBeVisible()
  await expect(
    page.getByRole('button', { name: 'Record weight', exact: true }),
  ).toBeVisible()
  await page
    .getByRole('navigation', { name: 'Group sections' })
    .getByRole('link', { name: 'Progress', exact: true })
    .click()
  await expect(
    page.getByRole('heading', { name: 'Member progress' }),
  ).toBeVisible()
  await expect(
    page.getByRole('button', { name: 'Change target', exact: true }),
  ).toHaveCount(0)
  await expect(
    page.getByRole('button', { name: 'Edit starting weight', exact: true }),
  ).toHaveCount(0)
  await expect(
    page.getByRole('link', { name: 'Manage challenges', exact: true }),
  ).toBeVisible()
  await expect(
    page.getByRole('link', { name: 'Manage invitations', exact: true }),
  ).toHaveCount(0)
  await expect(
    page.getByRole('link', { name: 'Manage members', exact: true }),
  ).toHaveCount(0)
  await page
    .getByRole('link', { name: 'View current groups', exact: true })
    .click()
  await expect(
    page.getByRole('heading', {
      name: 'Current navigation group',
      exact: true,
    }),
  ).toBeVisible()
  await expect(
    page.getByRole('link', { name: /Group · Archived navigation group/ }),
  ).toHaveCount(0)
  await expect(
    page.getByRole('link', {
      name: 'Open group: Current navigation group',
      exact: true,
    }),
  ).toHaveAttribute('aria-current', 'page')
  // A direct old bookmark remains explicit read-only history after a reload.
  await page.goto(
    `/e2e/fixtures/today-harness.html?scenario=group&user=${viewerId}&route=${encodeURIComponent(`/group?challenge=${ownGroupId}`)}`,
  )
  await expect(
    page.getByText('Archived · Read-only group history'),
  ).toBeVisible()
  // A page with no explicit selection revalidates on return from another tab.
  archived = false
  await page.goto(
    `/e2e/fixtures/today-harness.html?scenario=group&user=${viewerId}&route=/group`,
  )
  await expect(
    page.getByRole('heading', {
      name: 'Archived navigation group',
      exact: true,
    }),
  ).toBeVisible()
  archived = true
  await page.evaluate(() => window.dispatchEvent(new Event('focus')))
  await expect(
    page.getByRole('heading', {
      name: 'Current navigation group',
      exact: true,
    }),
  ).toBeVisible()
  await expect(
    page.getByRole('link', { name: /Group · Archived navigation group/ }),
  ).toHaveCount(0)
  archived = false
  await page.goto(
    `/e2e/fixtures/today-harness.html?scenario=group&user=${viewerId}&route=${encodeURIComponent(`/group?challenge=${ownGroupId}&tab=members`)}`,
  )
  await expect(
    page.getByRole('button', { name: 'Change target', exact: true }),
  ).toBeVisible()
  archived = true
  await page.evaluate(() => window.dispatchEvent(new Event('focus')))
  await expect(
    page.getByText('Archived · Read-only group history'),
  ).toBeVisible()
  await expect(
    page.getByRole('button', { name: 'Change target', exact: true }),
  ).toHaveCount(0)
  await expect(
    page.getByRole('button', { name: 'Edit starting weight', exact: true }),
  ).toHaveCount(0)
  await page.screenshot({
    path: test.info().outputPath('archive-history-preview.png'),
    fullPage: true,
  })
})

test.describe('group chart weigh-in dots', () => {
  test.use({ hasTouch: true, viewport: { width: 1280, height: 900 } })

  test('Group estimate context supports an explicit private save', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 900 })
    await page.clock.setFixedTime(new Date('2026-09-22T12:00:00Z'))
    const requests = await installGroupFixtures(
      page,
      true,
      true,
      false,
      undefined,
      undefined,
      undefined,
      undefined,
      'e2e-owner',
      { estimateShareOptOut: true },
    )
    await page.goto(
      `/e2e/fixtures/today-harness.html?scenario=group&selected=${ownGroupId}&user=${viewerId}`,
    )
    await page
      .getByRole('navigation', { name: 'Group sections' })
      .getByRole('link', { name: 'Charts', exact: true })
      .click()
    // Overview and Charts share point locators; wait for the Charts instance.
    await expect(
      page
        .getByRole('navigation', { name: 'Group sections' })
        .getByRole('link', { name: 'Charts', exact: true }),
    ).toHaveAttribute('aria-current', 'page')
    await expect(
      page.getByRole('heading', { name: 'Group charts', exact: true }),
    ).toBeVisible()
    const chart = page.getByRole('img', {
      name: 'Weight (kg) — shared group history',
    })
    const estimate = chart.locator(
      `circle[data-series-id="${memberKey(ownGroupId, viewerId)}"][data-date="2026-09-21"][data-point-kind="estimated"]`,
    )
    await estimate.focus()
    await page.keyboard.press('Enter')
    await page
      .getByRole('group', { name: /Chart point details/ })
      .getByRole('button', { name: 'Record weight', exact: true })
      .click()
    const editor = page.getByRole('dialog', { name: 'Record weight' })
    await expect(editor.getByLabel('E2E authorized group')).toBeChecked()
    await expect(editor.getByLabel('Second authorized group')).not.toBeChecked()
    await editor.getByLabel('E2E authorized group').uncheck()
    const save = editor.getByRole('button', {
      name: 'Save weight',
      exact: true,
    })
    await save.click()
    await expect(editor).toHaveCount(0)
    expect(
      requests.filter((url) => url.includes('/rpc/save_personal_weigh_in')),
    ).toHaveLength(1)
    await expect(estimate).toBeVisible()
  })

  test('adds the current Group share to an estimate-resolved entry while preserving its other share', async ({
    page,
  }) => {
    const requests = await installGroupFixtures(
      page,
      true,
      true,
      false,
      undefined,
      undefined,
      undefined,
      undefined,
      'e2e-owner',
      {
        privateEntryAtEstimatedDate: true,
        privateEntrySharedWithOtherGroup: true,
      },
    )
    await page.goto(
      `/e2e/fixtures/today-harness.html?scenario=group&user=${viewerId}&route=${encodeURIComponent(`/group?challenge=${ownGroupId}&tab=charts`)}`,
    )
    const chart = page.getByRole('img', {
      name: 'Weight (kg) — shared group history',
    })
    const ownEstimate = chart.locator(
      `circle[data-series-id="${memberKey(ownGroupId, viewerId)}"][data-date="2026-09-21"][data-point-kind="estimated"]`,
    )
    await expect(ownEstimate).toHaveAttribute('data-value', '89.25')
    await expect(chart).not.toContainText('84.25')
    await expect(chart).not.toContainText(
      'Private date collision must stay private',
    )

    await ownEstimate.focus()
    await page.keyboard.press('Enter')
    const estimateTooltip = page.getByRole('tooltip')
    await expect(estimateTooltip).toContainText('Estimated')
    await expect(estimateTooltip).toHaveCSS('font-size', '8.5px')
    const recordEstimate = page
      .getByRole('group', { name: /Chart point details/ })
      .getByRole('button', { name: 'Record weight', exact: true })
    await expect(recordEstimate).toBeFocused()
    const recordLabel = recordEstimate.locator('span')
    await expect(recordLabel).toHaveCSS('font-size', '8px')
    await expect(recordLabel).toHaveCSS('background-color', 'rgb(49, 219, 176)')
    const [estimatePopoverBox, estimateTextBox, recordLabelBox] =
      await Promise.all([
        page.getByRole('group', { name: /Chart point details/ }).boundingBox(),
        estimateTooltip.boundingBox(),
        recordLabel.boundingBox(),
      ])
    expect(estimatePopoverBox).not.toBeNull()
    expect(estimateTextBox).not.toBeNull()
    expect(recordLabelBox).not.toBeNull()
    for (const box of [estimateTextBox!, recordLabelBox!])
      expect(
        Math.abs(
          box.x +
            box.width / 2 -
            (estimatePopoverBox!.x + estimatePopoverBox!.width / 2),
        ),
      ).toBeLessThanOrEqual(1)
    await page.screenshot({
      path: test.info().outputPath('group-estimate-tooltip-1280.png'),
      fullPage: true,
    })
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await page.keyboard.press('Enter')
    await expect(page.getByRole('dialog')).toBeVisible()
    const edit = page.getByRole('dialog', { name: 'Edit weight' })
    await expect(edit.getByLabel('Date')).toHaveValue('2026-09-21')
    await expect(edit.getByLabel('Weight in kg')).toHaveValue('84.25')
    await expect(edit.getByLabel('Private note (optional)')).toHaveValue(
      'Private date collision must stay private',
    )
    await expect(edit.getByLabel('E2E authorized group')).not.toBeChecked()
    await expect(edit.getByLabel('Second authorized group')).toBeChecked()

    await expect(edit.getByText(/matches a saved personal entry/)).toBeVisible()

    await edit.getByLabel('Weight in kg').fill('84.5')
    await edit.getByRole('button', { name: 'Close' }).click()
    const discard = page.getByRole('dialog', { name: 'Discard unsaved input?' })
    await discard.getByRole('button', { name: 'Discard and leave' }).click()
    await expect(edit).toHaveCount(0)
    expect(
      requests.filter((url) => url.includes('/rpc/save_personal_weigh_in')),
    ).toHaveLength(0)

    await ownEstimate.focus()
    await page.keyboard.press('Enter')
    await page.keyboard.press('Enter')
    const reopened = page.getByRole('dialog', { name: 'Edit weight' })
    await expect(reopened.getByLabel('Weight in kg')).toHaveValue('84.25')
    await expect(reopened.getByLabel('Private note (optional)')).toHaveValue(
      'Private date collision must stay private',
    )
    await expect(reopened.getByLabel('E2E authorized group')).not.toBeChecked()
    await expect(reopened.getByLabel('Second authorized group')).toBeChecked()
    await reopened.getByLabel('E2E authorized group').check()
    await reopened.getByLabel('Weight in kg').fill('84.5')
    await reopened.getByRole('button', { name: 'Update weight' }).click()
    await expect(reopened).toHaveCount(0)
    expect(
      requests.filter((url) => url.includes('/rpc/save_personal_weigh_in')),
    ).toHaveLength(1)
    const collisionRecorded = chart.locator(
      `circle[data-series-id="${memberKey(ownGroupId, viewerId)}"][data-date="2026-09-21"][data-point-kind="recorded"]`,
    )
    await expect(collisionRecorded).toBeVisible()
    await expect(collisionRecorded).toHaveAttribute('data-value', '84.5')
    await expect(collisionRecorded.locator('title')).toContainText('84.5 kg')
    await expect(chart).not.toContainText(
      'Private date collision must stay private',
    )
  })

  test('waits for eligible sharing contexts before mounting an estimate-resolved editor', async ({
    page,
  }) => {
    const fixture = await installGroupFixtures(
      page,
      true,
      true,
      false,
      undefined,
      undefined,
      undefined,
      undefined,
      'e2e-owner',
      {
        privateEntryAtEstimatedDate: true,
        privateEntrySharedWithOtherGroup: true,
        holdPersonalContexts: true,
      },
    )
    const personalHistoryResponse = page.waitForResponse((response) =>
      response.url().includes('/rpc/list_my_personal_weigh_ins'),
    )
    await page.goto(
      `/e2e/fixtures/today-harness.html?scenario=group&selected=${ownGroupId}&user=${viewerId}`,
    )
    await page
      .getByRole('navigation', { name: 'Group sections' })
      .getByRole('link', { name: 'Charts', exact: true })
      .click()
    await expect.poll(fixture.personalContextsHeld).toBe(true)
    await personalHistoryResponse
    const chart = page.getByRole('img', {
      name: 'Weight (kg) — shared group history',
    })
    const estimate = chart.locator(
      `circle[data-series-id="${memberKey(ownGroupId, viewerId)}"][data-date="2026-09-21"][data-point-kind="estimated"]`,
    )
    await expect(estimate).toBeVisible()
    await page.evaluate(
      () =>
        new Promise<void>((resolve) => requestAnimationFrame(() => resolve())),
    )
    await estimate.focus()
    await expect(estimate).toBeFocused()
    await page.keyboard.press('Enter')
    await page.keyboard.press('Enter')
    await expect(page.getByRole('dialog')).toHaveCount(0)

    fixture.releasePersonalContexts()
    const edit = page.getByRole('dialog', { name: 'Edit weight' })
    await expect(edit.getByLabel('Date')).toHaveValue('2026-09-21')
    await expect(edit.getByLabel('Weight in kg')).toHaveValue('84.25')
    await expect(edit.getByLabel('E2E authorized group')).not.toBeChecked()
    await expect(edit.getByLabel('Second authorized group')).toBeChecked()
    await edit.getByRole('button', { name: 'Close' }).click()
    await expect(edit).toHaveCount(0)
    expect(
      fixture.filter((url) => url.includes('/rpc/save_personal_weigh_in')),
    ).toHaveLength(0)
  })

  test('keeps the weight draft after a slow failed save and retries once', async ({
    page,
  }) => {
    const requests = await installGroupFixtures(page, true, true)
    const failedSave = Promise.withResolvers<void>()
    const saveRpc = '/rpc/save_personal_weigh_in'
    let attempts = 0
    await page.route(`**${saveRpc}`, async (route) => {
      attempts += 1
      if (attempts > 1) return route.fallback()
      await failedSave.promise
      await route.fulfill({
        status: 503,
        json: { code: 'unavailable', message: 'Fixture save unavailable' },
      })
    })
    await page.goto(
      `/e2e/fixtures/today-harness.html?scenario=group&user=${viewerId}&route=${encodeURIComponent(`/group?challenge=${ownGroupId}&tab=charts`)}`,
    )
    const chart = page.getByRole('img', {
      name: 'Weight (kg) — shared group history',
    })
    const estimate = chart.locator(
      `circle[data-series-id="${memberKey(ownGroupId, viewerId)}"][data-date="2026-09-21"][data-point-kind="estimated"]`,
    )
    await estimate.press('Enter')
    await page
      .getByRole('group', { name: /Chart point details/ })
      .getByRole('button', { name: 'Record weight', exact: true })
      .press('Enter')
    const editor = page.getByRole('dialog', { name: 'Record weight' })
    const weight = editor.getByLabel('Weight in kg')
    const date = editor.getByLabel('Date')
    const share = editor.getByLabel('E2E authorized group')
    await expect(share).toBeChecked()
    // Both submit events arrive before React can disable the control.
    await editor.locator('form').evaluate((form: HTMLFormElement) => {
      form.requestSubmit()
      form.requestSubmit()
    })
    try {
      await expect.poll(() => attempts).toBeGreaterThan(0)
      await expect(
        editor.getByRole('button', { name: 'Saving…' }),
      ).toBeDisabled()
      await expect(date).toHaveValue('2026-09-21')
      await expect(weight).toHaveValue('89.25')
    } finally {
      failedSave.resolve()
    }
    await expect(editor.getByRole('alert')).toContainText('could not be saved')
    await expect(date).toHaveValue('2026-09-21')
    await expect(weight).toHaveValue('89.25')
    await expect(share).toBeChecked()
    expect(attempts).toBe(1)
    await editor.getByRole('button', { name: 'Save weight' }).click()
    await expect(editor).toHaveCount(0)
    expect(requests.filter((url) => url.includes(saveRpc))).toHaveLength(2)
    await expect(
      chart.locator(
        `circle[data-series-id="${memberKey(ownGroupId, viewerId)}"][data-date="2026-09-21"][data-point-kind="recorded"]`,
      ),
    ).toHaveCount(1)
  })

  test('recovers into the saved editor when an estimate create hits a date conflict', async ({
    page,
  }) => {
    const requests = await installGroupFixtures(
      page,
      true,
      true,
      false,
      88.51,
      undefined,
      undefined,
      undefined,
      'e2e-owner',
      { duplicateEstimateOnSave: true },
    )
    await page.goto(
      `/e2e/fixtures/today-harness.html?scenario=group&selected=${ownGroupId}&user=${viewerId}`,
    )
    await page
      .getByRole('navigation', { name: 'Group sections' })
      .getByRole('link', { name: 'Charts', exact: true })
      .click()
    await page.getByRole('tab', { name: 'Ava (member 1)' }).click()
    const chart = page.getByRole('img', {
      name: 'Weight (kg) — shared group history',
    })
    const ownEstimate = chart.locator(
      `circle[data-series-id="${memberKey(ownGroupId, viewerId)}"][data-date="2026-09-21"][data-point-kind="estimated"]`,
    )
    await expect(ownEstimate).toBeVisible()
    await expect(ownEstimate).toHaveAttribute('data-value', '89.25')
    await expect(ownEstimate.locator('title')).toContainText('89.25 kg')
    await ownEstimate.focus()
    await page.keyboard.press('Enter')
    await page.keyboard.press('Enter')
    const create = page.getByRole('dialog', { name: 'Record weight' })
    await expect(create.getByLabel('Weight in kg')).toHaveValue('89.25')
    await expect(create.getByLabel('E2E authorized group')).toBeChecked()
    await create.getByRole('button', { name: 'Save weight' }).click()

    const recoveredEdit = page.getByRole('dialog', { name: 'Edit weight' })
    await expect(recoveredEdit.getByLabel('Date')).toHaveValue('2026-09-21')
    await expect(recoveredEdit.getByLabel('Weight in kg')).toHaveValue('84.25')
    await expect(
      recoveredEdit.getByLabel('Private note (optional)'),
    ).toHaveValue('Private date collision must stay private')
    await expect(
      recoveredEdit.getByLabel('E2E authorized group'),
    ).not.toBeChecked()
    await expect(
      recoveredEdit.getByText(/matches a saved personal entry/),
    ).toBeVisible()
    await recoveredEdit.getByLabel('E2E authorized group').check()
    await recoveredEdit.getByLabel('Weight in kg').fill('84.5')
    await recoveredEdit.getByRole('button', { name: 'Update weight' }).click()
    await expect(recoveredEdit).toHaveCount(0)
    expect(
      requests.filter((url) => url.includes('/rpc/save_personal_weigh_in')),
    ).toHaveLength(2)
    await expect(
      chart.locator(
        `circle[data-series-id="${memberKey(ownGroupId, viewerId)}"][data-date="2026-09-21"][data-point-kind="recorded"]`,
      ),
    ).toBeVisible()
    const recoveredRecorded = chart.locator(
      `circle[data-series-id="${memberKey(ownGroupId, viewerId)}"][data-date="2026-09-21"][data-point-kind="recorded"]`,
    )
    await expect(recoveredRecorded).toHaveAttribute('data-value', '84.5')
    await expect(recoveredRecorded.locator('title')).toContainText('84.5 kg')
    await expect(chart).not.toContainText(
      'Private date collision must stay private',
    )
  })

  test('own points edit/create through explicit save; another member remains read-only', async ({
    page,
  }) => {
    const requests = await installGroupFixtures(page, true, true)
    await page.goto(
      `/e2e/fixtures/today-harness.html?scenario=group&selected=${ownGroupId}&user=${viewerId}`,
    )
    await page
      .getByRole('navigation', { name: 'Group sections' })
      .getByRole('link', { name: 'Charts', exact: true })
      .click()
    const chart = page.getByRole('img', {
      name: 'Weight (kg) — shared group history',
    })
    const ownKey = memberKey(ownGroupId, viewerId)
    const otherKey = memberKey(ownGroupId, otherViewerId)
    const ownRecorded = chart.locator(
      `circle[data-series-id="${ownKey}"][data-date="2026-09-22"][data-point-kind="recorded"]`,
    )
    const ownEstimate = chart.locator(
      `circle[data-series-id="${ownKey}"][data-date="2026-09-21"][data-point-kind="estimated"]`,
    )
    const otherRecorded = chart.locator(
      `circle[data-series-id="${otherKey}"][data-date="2026-09-21"][data-point-kind="recorded"]`,
    )

    await expect(ownRecorded).toBeVisible()
    await expect(ownEstimate).toHaveAttribute('aria-label', /Estimated/)
    await otherRecorded.click()
    await expect(page.getByRole('dialog')).toHaveCount(0)
    const otherDetails = page.getByRole('group', {
      name: /Chart point details/,
    })
    await expect(otherDetails).toBeVisible()
    await expect(otherDetails.getByRole('button')).toHaveCount(0)

    await ownRecorded.focus()
    await page.keyboard.press('Enter')
    await page.keyboard.press('Enter')
    const edit = page.getByRole('dialog', { name: 'Edit weight' })
    await expect(edit.getByLabel('Date')).toHaveValue('2026-09-22')
    await expect(edit.getByLabel('Weight in kg')).toHaveValue('88.5')
    await expect(edit.getByLabel('Private note (optional)')).toHaveValue(
      'Author-only disposable private note',
    )
    await expect(edit.getByLabel('E2E authorized group')).toBeChecked()
    await expect(edit.getByLabel('Second authorized group')).toBeChecked()
    await edit.getByLabel('Weight in kg').fill('88.75')
    await edit.getByRole('button', { name: 'Update weight' }).click()
    await expect(edit).toHaveCount(0)
    await expect(ownRecorded).toHaveAttribute('data-value', '88.75')
    expect(
      requests.filter((url) => url.includes('/rpc/save_personal_weigh_in')),
    ).toHaveLength(1)

    const tapEstimate = async () => {
      const bounds = await ownEstimate.boundingBox()
      expect(bounds).not.toBeNull()
      await page.touchscreen.tap(
        bounds!.x + bounds!.width / 2,
        bounds!.y + bounds!.height / 2,
      )
    }
    await tapEstimate()
    const recordWeight = page
      .getByRole('group', { name: /Chart point details/ })
      .getByRole('button', { name: 'Record weight', exact: true })
    await expect(recordWeight).toBeVisible()
    const recordWeightBounds = await recordWeight.boundingBox()
    expect(recordWeightBounds!.height).toBeGreaterThanOrEqual(44)
    await page.touchscreen.tap(
      recordWeightBounds!.x + recordWeightBounds!.width / 2,
      recordWeightBounds!.y + recordWeightBounds!.height / 2,
    )
    const create = page.getByRole('dialog', { name: 'Record weight' })
    await expect(create.getByLabel('Date')).toHaveValue('2026-09-21')
    await expect(create.getByLabel('Weight in kg')).toHaveValue('89.4')
    await expect(create.getByText(/display-only estimate/)).toBeVisible()
    const groupShare = create.getByLabel('E2E authorized group')
    await expect(groupShare).toBeChecked()
    const saveRequestsBeforeCancel = requests.filter((url) =>
      url.includes('/rpc/save_personal_weigh_in'),
    ).length
    await groupShare.uncheck()
    await create.getByRole('button', { name: 'Close' }).click()
    const discard = page.getByRole('dialog', { name: 'Discard unsaved input?' })
    await discard.getByRole('button', { name: 'Discard and leave' }).click()
    await expect(create).toHaveCount(0)
    expect(
      requests.filter((url) => url.includes('/rpc/save_personal_weigh_in')),
    ).toHaveLength(saveRequestsBeforeCancel)

    await tapEstimate()
    await page
      .getByRole('group', { name: /Chart point details/ })
      .getByRole('button', { name: 'Record weight', exact: true })
      .click()
    const confirmedCreate = page.getByRole('dialog', { name: 'Record weight' })
    await expect(
      confirmedCreate.getByLabel('E2E authorized group'),
    ).toBeChecked()
    await confirmedCreate.getByRole('button', { name: 'Save weight' }).click()
    await expect(confirmedCreate).toHaveCount(0)
    await expect(
      chart.locator(
        `circle[data-series-id="${ownKey}"][data-date="2026-09-21"][data-point-kind="recorded"]`,
      ),
    ).toBeVisible()
    await expect(
      chart.locator(
        `circle[data-series-id="${ownKey}"][data-date="2026-09-21"][data-point-kind="estimated"]`,
      ),
    ).toHaveCount(0)
    expect(
      requests.filter((url) => url.includes('/rpc/save_personal_weigh_in')),
    ).toHaveLength(saveRequestsBeforeCancel + 1)
    await expect(
      page.getByText('Author-only disposable private note'),
    ).toHaveCount(0)
  })
})

for (const width of [1440, 1280, 1024, 768, 390, 360]) {
  test(`approved Group shell shares chart boundaries at ${width}px`, async ({
    page,
  }, testInfo) => {
    await page.setViewportSize({ width, height: 1000 })
    await installGroupFixtures(page, false, true)
    let owner = true
    await page.route(`${supabaseRestUrl}/challenges*`, (route) =>
      route.fulfill({
        contentType: 'application/json',
        body: JSON.stringify([
          {
            id: ownGroupId,
            challenge_kind: 'group',
            owner_id: owner ? viewerId : otherViewerId,
            created_by: viewerId,
            name: 'testtest',
            status: 'active',
            start_date: '2026-01-01',
            end_date: '2099-01-01',
            created_at: '2026-01-01T00:00:00Z',
            updated_at: '2026-01-01T00:00:00Z',
          },
        ]),
      }),
    )
    const url = `/e2e/fixtures/today-harness.html?scenario=group&user=${viewerId}&route=${encodeURIComponent(`/group?challenge=${ownGroupId}`)}`
    await page.goto(url)
    await expect(
      page.locator('.group-history-workspace svg').first(),
    ).toBeVisible()
    const overviewChart = page
      .locator('.group-history-workspace svg[role="img"]')
      .first()
    const overviewViewBoxWidth = await overviewChart.evaluate((chart) =>
      Number(chart.getAttribute('viewBox')?.trim().split(/\s+/)[2]),
    )
    await expect(overviewChart).toHaveAttribute(
      'data-chart-plot-left',
      width <= 600 ? '40' : '46',
    )
    await expect(overviewChart).toHaveAttribute(
      'data-chart-plot-right',
      width <= 600 ? '304' : String(overviewViewBoxWidth - 24),
    )
    const [overviewCardBounds, overviewFrameBounds] = await Promise.all([
      overviewChart.locator('xpath=ancestor::section[1]').boundingBox(),
      overviewChart.locator('xpath=../..').boundingBox(),
    ])
    expect(overviewCardBounds).not.toBeNull()
    expect(overviewFrameBounds).not.toBeNull()
    expect(overviewFrameBounds!.x).toBeGreaterThanOrEqual(overviewCardBounds!.x)
    expect(
      overviewFrameBounds!.x + overviewFrameBounds!.width,
    ).toBeLessThanOrEqual(overviewCardBounds!.x + overviewCardBounds!.width)
    await expect(overviewChart).toHaveAttribute('data-chart-plot-top', '27')
    const overviewViewBoxHeight = await overviewChart.evaluate((chart) =>
      Number(chart.getAttribute('viewBox')?.trim().split(/\s+/)[3]),
    )
    await expect(overviewChart).toHaveAttribute(
      'data-chart-plot-bottom',
      String(overviewViewBoxHeight - 36),
    )
    const nav = page.getByRole('navigation', { name: 'Group sections' })
    for (const name of [
      'Record weight',
      'Create or join a group',
      'Refresh shared progress',
    ])
      await expect(nav.getByRole('button', { name, exact: true })).toHaveCount(
        1,
      )
    const edges = await page.evaluate(() => {
      const chart = document
        .querySelector('.group-history-workspace')!
        .getBoundingClientRect()
      const main = document
        .querySelector('.app-shell-main')!
        .getBoundingClientRect()
      const mainStyle = getComputedStyle(
        document.querySelector('.app-shell-main')!,
      )
      const selector = document
        .querySelector('.app-shell-brand')!
        .getBoundingClientRect()
      const brandMarginLeft = Number.parseFloat(
        getComputedStyle(document.querySelector('.app-shell-brand')!)
          .marginLeft,
      )
      const tabs = document
        .querySelector('.group-context-subnav .contextual-subnav-scroll')!
        .getBoundingClientRect()
      const refresh = document
        .querySelector('.group-refresh-action')!
        .getBoundingClientRect()
      const arrow = document
        .querySelector('.account-chevron svg')!
        .getBoundingClientRect()
      const cards = Array.from(
        document.querySelectorAll('.group-overview-metric'),
      ).map((card) => ({
        bounds: card.getBoundingClientRect().toJSON(),
        border: ['Top', 'Right', 'Bottom', 'Left'].map((side) => ({
          side,
          width: getComputedStyle(card).getPropertyValue(
            `border-${side.toLowerCase()}-width`,
          ),
          color: getComputedStyle(card).getPropertyValue(
            `border-${side.toLowerCase()}-color`,
          ),
        })),
      }))
      const plot = document
        .querySelector('.group-history-workspace svg')!
        .getBoundingClientRect()
      return {
        chart: { left: chart.left, right: chart.right },
        mainContentLeft: main.left + Number.parseFloat(mainStyle.paddingLeft),
        mainContentRight:
          main.right - Number.parseFloat(mainStyle.paddingRight),
        selector: selector.left,
        brandMarginLeft,
        tabs: tabs.left,
        refresh: refresh.right,
        arrow: arrow.right,
        cards,
        plot: { width: plot.width, height: plot.height },
        overflow: document.documentElement.scrollWidth - innerWidth,
      }
    })
    for (const edge of [
      edges.tabs,
      Math.min(...edges.cards.map((c) => c.bounds.x)),
    ])
      expect(Math.abs(edge - edges.chart.left)).toBeLessThanOrEqual(1)
    expect(
      Math.abs(edges.selector - edges.chart.left - edges.brandMarginLeft),
    ).toBeLessThanOrEqual(1)
    for (const edge of [
      edges.refresh,
      Math.max(...edges.cards.map((c) => c.bounds.right)),
    ])
      expect(Math.abs(edge - edges.chart.right)).toBeLessThanOrEqual(1)
    expect(edges.arrow).toBeLessThanOrEqual(edges.chart.right)
    expect(edges.arrow).toBeGreaterThanOrEqual(edges.chart.left)
    expect(edges.overflow).toBe(0)
    expect(edges.chart.left).toBeCloseTo(edges.mainContentLeft, 0)
    expect(edges.chart.right).toBeCloseTo(edges.mainContentRight, 0)
    const accentColors = [
      'rgb(49, 219, 176)',
      'rgb(103, 165, 255)',
      'rgb(196, 156, 255)',
      'rgb(255, 193, 100)',
    ]
    for (const [index, card] of edges.cards.entries())
      for (const side of card.border) {
        if (side.side === 'Top') {
          expect(side.width).toBe('3px')
          expect(side.color).toBe(accentColors[index])
        } else {
          expect(side.width).toBe('1px')
          expect(side.color).toBe('rgb(53, 67, 83)')
        }
      }
    if (width === 1440) {
      expect(edges.plot.width).toBeCloseTo(
        edges.chart.right - edges.chart.left - 10,
        0,
      )
      expect(edges.plot.height).toBe(320)
    }
    if (width === 390) {
      expect(edges.plot.width).toBeLessThan(600)
      expect(edges.plot.width).toBeLessThanOrEqual(
        edges.chart.right - edges.chart.left,
      )
      expect(edges.plot.width).toBeGreaterThan(300)
    }
    const trigger = page.getByRole('button', { name: 'Choose group: testtest' })
    await trigger.click()
    const manage = page.getByRole('link', {
      name: 'Manage groups',
      exact: true,
    })
    await expect(manage).toHaveAttribute('title', 'Manage group challenges')
    expect(
      await manage.evaluate((element) =>
        Boolean(element.parentElement?.closest('a,button')),
      ),
    ).toBe(false)
    const manageBox = (await manage.boundingBox())!
    expect(manageBox.width).toBeGreaterThanOrEqual(44)
    expect(manageBox.height).toBeGreaterThanOrEqual(44)
    await expect(manage).toHaveCSS(
      'font-size',
      width <= 390 ? '12px' : '12.6px',
    )
    await manage.focus()
    await expect(manage).toBeFocused()
    await page.keyboard.press('Enter')
    await expect(
      page.getByRole('heading', { name: 'Manage group challenges.' }),
    ).toBeVisible()
    await expect(
      page.getByRole('link', { name: 'Manage members', exact: true }),
    ).toBeVisible()
    await expect(
      page.getByRole('link', { name: 'Manage invitations', exact: true }),
    ).toBeVisible()
    await page.goto(url)
    await expect(
      page.locator('.group-history-workspace svg').first(),
    ).toBeVisible()
    await expect(
      page.getByRole('button', { name: 'Record weight', exact: true }),
    ).toBeEnabled()
    await page.screenshot({
      path: testInfo.outputPath(`group-overview-${width}.png`),
      fullPage: true,
    })
    if (width === 390) {
      owner = false
      await page.goto(url)
      await expect(
        page.getByRole('button', { name: 'Choose group: testtest' }),
      ).toBeVisible()
      await trigger.click()
      await expect(
        page.getByRole('link', { name: 'Manage groups', exact: true }),
      ).toHaveCount(0)
    }
  })
}

test('navbar selector replaces the duplicate Group context strip on Charts', async ({
  page,
}) => {
  await installGroupFixtures(page, false, true)
  await page.goto(
    `/e2e/fixtures/today-harness.html?scenario=group&user=${viewerId}&route=${encodeURIComponent(`/group?challenge=${ownGroupId}`)}`,
  )
  await page
    .getByRole('navigation', { name: 'Group sections' })
    .getByRole('link', { name: 'Charts', exact: true })
    .click()
  await expect(
    page.getByRole('button', { name: /Choose group:/ }),
  ).toBeVisible()
  await expect(
    page.getByRole('navigation', { name: 'Challenge contexts' }),
  ).toHaveCount(0)
  await expect(page.locator('.group-history-workspace > .sticky')).toBeVisible()
})

for (const viewport of [
  { label: 'desktop', width: 1280 },
  { label: 'phone', width: 390 },
]) {
  for (const memberCount of [1, 2, 4]) {
    test(`Records columns fill the container for ${memberCount} members on ${viewport.label}`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: viewport.width, height: 900 })
      await installGroupFixtures(page)
      await page.route(
        `${supabaseRestUrl}/rpc/get_group_chart_history`,
        async (route) => {
          const rows = Array.from({ length: memberCount }, (_, index) =>
            ['2026-09-20', '2026-09-22'].map((recorded_date, dayIndex) => ({
              member_key: `layout-member-${index + 1}`,
              display_name: `Member ${index + 1}`,
              recorded_date,
              weight_kg:
                index === 0
                  ? 123.45 - dayIndex
                  : memberCount > 1 && index === memberCount - 1
                    ? 1000.5 - dayIndex
                    : 90 - index - dayIndex,
            })),
          ).flat()
          await route.fulfill({
            contentType: 'application/json',
            body: JSON.stringify(rows),
          })
        },
      )
      await page.goto('/e2e/fixtures/today-harness.html?scenario=group')
      await page
        .getByRole('navigation', { name: 'Group sections' })
        .getByRole('link', { name: 'Records', exact: true })
        .click()

      const table = page.getByRole('table', {
        name: 'Shared group weight history',
      })
      await expect(table.getByRole('columnheader')).toHaveCount(memberCount + 1)
      await expect(
        table.locator('[data-record-value][title="123.45 kg"]').first(),
      ).toBeVisible()
      if (memberCount > 1)
        await expect(
          table.locator('[data-record-value][title="1000.5 kg"]').first(),
        ).toBeVisible()
      const metrics = await table.evaluate((element) => {
        const headers = Array.from(element.querySelectorAll('thead th'))
        const bounds = element.getBoundingClientRect()
        return {
          tableWidth: bounds.width,
          containerWidth: element.parentElement!.clientWidth,
          scrollWidth: element.parentElement!.scrollWidth,
          columnWidths: headers.map(
            (header) => header.getBoundingClientRect().width,
          ),
        }
      })
      expect(metrics.tableWidth).toBeGreaterThanOrEqual(
        metrics.containerWidth - 1,
      )
      expect(
        Math.max(...metrics.columnWidths.slice(1)) -
          Math.min(...metrics.columnWidths.slice(1)),
      ).toBeLessThan(1)

      const memberTabMetrics = await page
        .getByRole('tablist', { name: 'Shared group members' })
        .evaluate((element) => {
          const tabs = Array.from(element.querySelectorAll('[role="tab"]'))
          const widths = tabs.map((tab) => tab.getBoundingClientRect().width)
          return {
            clientWidth: element.clientWidth,
            scrollWidth: element.scrollWidth,
            tabCount: tabs.length,
            widths,
          }
        })
      expect(
        Math.max(...memberTabMetrics.widths) -
          Math.min(...memberTabMetrics.widths),
      ).toBeLessThan(1)
      const memberContentCenters = await page
        .getByRole('tablist', { name: 'Shared group members' })
        .evaluate((element) =>
          Array.from(element.querySelectorAll('[role="tab"]')).map((tab) => {
            const content = tab.querySelector<HTMLElement>(
              '[data-member-tab-content]',
            )!
            const tabBounds = tab.getBoundingClientRect()
            const contentBounds = content.getBoundingClientRect()
            return {
              horizontalOffset: Math.abs(
                tabBounds.left +
                  tabBounds.width / 2 -
                  (contentBounds.left + contentBounds.width / 2),
              ),
              verticalOffset: Math.abs(
                tabBounds.top +
                  tabBounds.height / 2 -
                  (contentBounds.top + contentBounds.height / 2),
              ),
            }
          }),
        )
      expect(
        Math.max(
          ...memberContentCenters.map((center) => center.horizontalOffset),
        ),
      ).toBeLessThanOrEqual(2)
      expect(
        Math.max(
          ...memberContentCenters.map((center) => center.verticalOffset),
        ),
      ).toBeLessThanOrEqual(2)
      if (viewport.width === 390 && memberCount === 4) {
        expect(memberTabMetrics.scrollWidth).toBeGreaterThan(
          memberTabMetrics.clientWidth,
        )
        expect(Math.min(...memberTabMetrics.widths)).toBeGreaterThanOrEqual(104)
      } else {
        expect(memberTabMetrics.scrollWidth).toBeLessThanOrEqual(
          memberTabMetrics.clientWidth,
        )
      }

      await expect(
        page.getByRole('navigation', { name: 'Challenge contexts' }),
      ).toHaveCount(0)
      await expect(
        page.getByRole('button', { name: /Choose group:/ }),
      ).toBeVisible()

      const recordCellGeometry = await table
        .locator('tbody td [data-record-pair]')
        .evaluateAll((pairs) =>
          pairs.map((pair) => {
            const value = pair.querySelector('[data-record-value]')!
            const change = pair.querySelector('[data-record-comparison]')
            const valueBounds = value.getBoundingClientRect()
            const cellBounds = pair.getBoundingClientRect()
            const changeBounds = change?.getBoundingClientRect()
            return {
              valueCentered: Math.abs(
                valueBounds.left +
                  valueBounds.width / 2 -
                  (cellBounds.left + cellBounds.width / 2),
              ),
              changeCentered: changeBounds
                ? Math.abs(
                    changeBounds.left +
                      changeBounds.width / 2 -
                      (cellBounds.left + cellBounds.width / 2),
                  )
                : 0,
              changeBelow: changeBounds
                ? valueBounds.bottom <= changeBounds.top + 2
                : true,
              noInlineDelete: !pair.querySelector('[data-record-actions]'),
            }
          }),
        )
      expect(recordCellGeometry.length).toBeGreaterThan(0)
      expect(
        recordCellGeometry.every((geometry) => geometry.valueCentered <= 3),
      ).toBe(true)
      expect(
        recordCellGeometry.every((geometry) => geometry.changeCentered <= 3),
      ).toBe(true)
      expect(recordCellGeometry.every((geometry) => geometry.changeBelow)).toBe(
        true,
      )
      expect(
        recordCellGeometry.every((geometry) => geometry.noInlineDelete),
      ).toBe(true)
      const memberHeaderCenters = await table
        .locator('thead th:not(:first-child)')
        .evaluateAll((headers) =>
          headers.map((header) => {
            const range = document.createRange()
            range.selectNodeContents(header)
            const textBounds = range.getBoundingClientRect()
            const headerBounds = header.getBoundingClientRect()
            return Math.abs(
              headerBounds.left +
                headerBounds.width / 2 -
                (textBounds.left + textBounds.width / 2),
            )
          }),
        )
      expect(Math.max(...memberHeaderCenters)).toBeLessThanOrEqual(2)
      const headerFontSizes = await table
        .locator('thead th button')
        .evaluateAll((buttons) =>
          buttons.map((button) => getComputedStyle(button).fontSize),
        )
      expect(new Set(headerFontSizes)).toEqual(
        new Set([viewport.width <= 600 ? '12px' : '11px']),
      )
      const valueFontSizes = await table
        .locator('tbody td [data-record-value]')
        .evaluateAll((values) =>
          values.map((value) => getComputedStyle(value).fontSize),
        )
      const comparisonFontSizes = await table
        .locator('tbody td [data-record-comparison]')
        .evaluateAll((values) =>
          values.map((value) => getComputedStyle(value).fontSize),
        )
      expect(
        valueFontSizes.every((size) => Number.parseFloat(size) >= 12),
        JSON.stringify(valueFontSizes),
      ).toBe(true)
      expect(
        comparisonFontSizes.every((size) => Number.parseFloat(size) >= 10),
      ).toBe(true)
      await expect(page.locator('.group-records-unit')).toHaveCount(0)
      const densityMetrics = await table.evaluate((element) => {
        const heading = document.querySelector<HTMLElement>(
          '.group-records-heading',
        )!
        const firstHeaderAvatar = element.querySelector<HTMLElement>(
          'thead th [data-avatar-preset]',
        )!
        const firstRow = element.querySelector<HTMLElement>('tbody tr')!
        const dateHeader = element.querySelector<HTMLElement>(
          'thead th:first-child',
        )!
        const dateHeaderRange = document.createRange()
        dateHeaderRange.selectNodeContents(dateHeader)
        const dateHeaderTextBounds = dateHeaderRange.getBoundingClientRect()
        const dateHeaderBounds = dateHeader.getBoundingClientRect()
        const dateValueCenterOffsets = Array.from(
          element.querySelectorAll<HTMLElement>(
            'tbody th.group-records-date time span',
          ),
        ).map((datePart) => {
          const dateBounds = datePart.getBoundingClientRect()
          const cellBounds = datePart.closest('th')!.getBoundingClientRect()
          return Math.abs(
            dateBounds.left +
              dateBounds.width / 2 -
              (cellBounds.left + cellBounds.width / 2),
          )
        })
        const firstCell = element.querySelector<HTMLElement>(
          'tbody td[data-record-cell]',
        )!
        const firstEdit = element.querySelector<HTMLElement>(
          'tbody .group-record-edit-button',
        )
        const pencil = firstEdit?.querySelector<SVGElement>('svg') ?? null
        const bounds = (node: Element) => {
          const rect = node.getBoundingClientRect()
          return {
            width: rect.width,
            height: rect.height,
            fontSize: getComputedStyle(node).fontSize,
          }
        }
        return {
          heading: bounds(heading),
          avatar: bounds(firstHeaderAvatar),
          row: bounds(firstRow),
          dateHeaderCenterOffset: Math.abs(
            dateHeaderBounds.left +
              dateHeaderBounds.width / 2 -
              (dateHeaderTextBounds.left + dateHeaderTextBounds.width / 2),
          ),
          dateValueCenterOffsets,
          editTarget: firstEdit ? bounds(firstEdit) : bounds(firstCell),
          hasEditTarget: Boolean(firstEdit),
          pencil: pencil ? bounds(pencil) : null,
          dateFontSize: getComputedStyle(element.querySelector('tbody th')!)
            .fontSize,
          valueFontSize: getComputedStyle(
            element.querySelector('tbody [data-record-value]')!,
          ).fontSize,
          comparisonFontSize: getComputedStyle(
            element.querySelector('tbody [data-record-comparison]')!,
          ).fontSize,
        }
      })
      await test.info().attach('group-records-density-geometry.json', {
        body: JSON.stringify(densityMetrics, null, 2),
        contentType: 'application/json',
      })
      if (densityMetrics.hasEditTarget)
        expect(densityMetrics.editTarget.height).toBeGreaterThanOrEqual(
          viewport.width <= 600 ? 44 : 32,
        )
      expect(densityMetrics.dateHeaderCenterOffset).toBeLessThanOrEqual(2)
      expect(
        Math.max(...densityMetrics.dateValueCenterOffsets),
      ).toBeLessThanOrEqual(2)
      if (densityMetrics.pencil) {
        expect(densityMetrics.pencil.width).toBe(16)
        expect(densityMetrics.pencil.height).toBe(16)
      }
      if (memberCount === 1 || memberCount === 4) {
        await page.screenshot({
          path: test
            .info()
            .outputPath(`records-${memberCount}-members-${viewport.width}.png`),
          fullPage: true,
        })
      }
      if (viewport.width === 1280) {
        expect(metrics.tableWidth).toBeCloseTo(metrics.containerWidth, 0)
      } else if (memberCount > 4) {
        expect(metrics.scrollWidth).toBeGreaterThan(metrics.containerWidth)
        expect(
          Math.min(...metrics.columnWidths.slice(1)),
        ).toBeGreaterThanOrEqual(70)
      } else {
        expect(metrics.scrollWidth).toBeLessThanOrEqual(metrics.containerWidth)
      }
      const initialUrl = page.url()
      const memberTabs = page.getByRole('tablist', {
        name: 'Shared group members',
      })
      const targetMemberNumber = memberCount === 4 ? 3 : 1
      const heading = table.getByRole('button', {
        name: `Show Records for Member ${targetMemberNumber}`,
      })
      await heading.click()
      await expect(
        memberTabs.getByRole('tab', {
          name: `Member ${targetMemberNumber}`,
        }),
      ).toHaveAttribute('aria-selected', 'true')
      await expect(table.getByRole('columnheader')).toHaveCount(2)
      await expect(heading).toHaveAttribute('aria-pressed', 'true')
      await expect(page).toHaveURL(initialUrl)
      await memberTabs.getByRole('tab', { name: 'All members' }).click()
      await expect(
        memberTabs.getByRole('tab', { name: 'All members' }),
      ).toHaveAttribute('aria-selected', 'true')
      await expect(table.getByRole('columnheader')).toHaveCount(memberCount + 1)
      if (memberCount === 4) {
        await table
          .getByRole('button', { name: 'Show Records for Member 4' })
          .press('Enter')
        await expect(
          memberTabs.getByRole('tab', { name: 'Member 4' }),
        ).toHaveAttribute('aria-selected', 'true')
        await expect(
          table.getByRole('button', { name: 'Show Records for Member 4' }),
        ).toHaveAttribute('aria-pressed', 'true')
        await memberTabs.getByRole('tab', { name: 'All members' }).click()
        await expect(table.getByRole('columnheader')).toHaveCount(5)
      }
      await expect(page).toHaveURL(initialUrl)
    })
  }
}

test('shows the challenge owner badge only in Progress and fits on mobile', async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 800 })
  await installGroupFixtures(
    page,
    true,
    true,
    false,
    undefined,
    undefined,
    undefined,
    undefined,
    otherViewerId,
  )
  await page.goto(
    `/e2e/fixtures/today-harness.html?scenario=group&user=${viewerId}&route=${encodeURIComponent(`/group?challenge=${ownGroupId}`)}`,
  )

  const sections = page.getByRole('navigation', { name: 'Group sections' })
  await sections.getByRole('link', { name: 'Progress', exact: true }).click()
  await expect(
    page.getByRole('heading', { name: 'Member progress', exact: true }),
  ).toBeVisible()
  await expect(
    page.getByRole('heading', {
      name: 'Same display name Owner',
      exact: true,
    }),
  ).toBeVisible()
  await expect(
    page.getByRole('heading', { name: 'Same display name', exact: true }),
  ).toBeVisible()
  const ownerBadge = page.getByText('Owner', { exact: true })
  await expect(ownerBadge).toHaveCount(1)
  const badgeMetrics = await ownerBadge.evaluate((element) => {
    const bounds = element.getBoundingClientRect()
    return {
      fontSize: getComputedStyle(element).fontSize,
      height: bounds.height,
    }
  })
  expect(badgeMetrics.fontSize).toBe('9px')
  expect(badgeMetrics.height).toBeGreaterThanOrEqual(20)
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true)

  await sections.getByRole('link', { name: 'Charts', exact: true }).click()
  await expect(page.getByText('Owner', { exact: true })).toHaveCount(0)
  await expect(
    page.getByRole('list', { name: 'Group chart legend' }),
  ).not.toContainText('Owner')
})

for (const multiple of [false, true]) {
  test(`fresh Dashboard Group action handles ${multiple ? 'multiple groups' : 'one group'} after loading`, async ({
    page,
  }) => {
    const options = { holdChallengeList: true }
    const fixtures = await installGroupFixtures(
      page,
      multiple,
      true,
      false,
      undefined,
      undefined,
      undefined,
      undefined,
      'e2e-owner',
      options,
    )
    await page.goto(
      '/e2e/fixtures/today-harness.html?scenario=group&navigationTest&route=%2Fdashboard',
    )
    const route = page.getByTestId('fixture-route')
    const group = page.getByRole('button', { name: 'Group', exact: true })
    await expect.poll(() => fixtures.challengeListHeld()).toBe(true)
    await group.click()
    await expect(page.getByText('Loading authorized groups…')).toBeVisible()
    await expect(route).toHaveText('/dashboard')

    options.holdChallengeList = false
    fixtures.releaseChallengeLists()
    if (multiple) {
      await expect(group).toHaveAttribute('aria-expanded', 'true')
      const firstChoice = page.getByRole('link', {
        name: 'E2E authorized group',
        exact: true,
      })
      await expect(firstChoice).toBeVisible()
      await expect(firstChoice).not.toHaveAttribute('aria-current', 'page')
      await expect(route).toHaveText('/dashboard')
      await group.click()
      await expect(firstChoice).toBeHidden()
      await group.click()
      await page
        .getByRole('link', { name: 'Second authorized group', exact: true })
        .click()
      await expect(route).toHaveText(
        `/group?challenge=${secondGroupId}&tab=overview`,
      )
    } else {
      await page.getByRole('link', { name: 'Group', exact: true }).click()
      await expect(route).toHaveText(
        `/group?challenge=${ownGroupId}&tab=overview`,
      )
    }
  })
}

for (const width of [320, 390, 430, 1440]) {
  test(`keeps the verified group label visible during delayed Dashboard context loading at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 })
    const fixtureOptions = { holdChallengeList: false }
    const fixtureRequests = await installGroupFixtures(
      page,
      true,
      true,
      false,
      undefined,
      undefined,
      undefined,
      undefined,
      'e2e-owner',
      fixtureOptions,
    )
    await page.goto(
      '/e2e/fixtures/today-harness.html?scenario=group&route=' +
        encodeURIComponent(`/group?challenge=${ownGroupId}`),
    )
    const selectedGroupName = page.getByRole('link', {
      name: 'Open group: E2E authorized group',
    })
    await expect(selectedGroupName).toBeVisible()

    fixtureOptions.holdChallengeList = true
    await page.getByRole('link', { name: 'Dashboard', exact: true }).click()
    await expect.poll(() => fixtureRequests.challengeListHeld()).toBe(true)
    await expect(selectedGroupName).toBeVisible()
    await expect(
      page.getByRole('link', { name: 'Group', exact: true }),
    ).toHaveCount(0)
    await expect(selectedGroupName).toHaveAttribute(
      'href',
      `/group?challenge=${ownGroupId}&tab=overview`,
    )

    fixtureRequests.releaseChallengeLists()
    await expect(selectedGroupName).toBeVisible()
  })
}

for (const width of [320, 390, 430, 1440]) {
  test(`navbar group dropdown routes and fits at ${width}px`, async ({
    page,
  }, testInfo) => {
    await page.setViewportSize({ width, height: 900 })
    await installGroupFixtures(page, true, true)
    await page.goto(
      '/e2e/fixtures/today-harness.html?scenario=group&navigationTest&route=' +
        encodeURIComponent(`/group?challenge=${ownGroupId}`),
    )
    const trigger = page.getByRole('button', {
      name: 'Choose group: E2E authorized group',
    })
    await expect(trigger).toBeVisible()
    await expect(
      page.getByRole('heading', { name: 'Group progress', exact: true }),
    ).toBeVisible()
    const expectMatchingFrames = async () => {
      const frames = await page.evaluate(() => {
        const dashboard = document
          .querySelector<HTMLAnchorElement>(
            'nav[aria-label="Primary navigation"] a[href="/dashboard"]',
          )!
          .getBoundingClientRect()
        const group = document.querySelector<HTMLElement>(
          '.group-switcher-trigger',
        )!
        const bounds = group.getBoundingClientRect()
        const frame = getComputedStyle(group, '::before')
        const top = parseFloat(frame.top),
          bottom = parseFloat(frame.bottom)
        return {
          dashboardHeight: dashboard.height,
          groupHeight: bounds.height - top - bottom,
          topOffset: bounds.y + top - dashboard.y,
          width: bounds.width,
          noOverflow: [dashboard, bounds].every(
            (box) => box.left >= 0 && box.right <= innerWidth,
          ),
        }
      })
      expect(frames.dashboardHeight).toBe(44)
      expect(frames.groupHeight).toBe(44)
      expect(Math.abs(frames.topOffset)).toBeLessThanOrEqual(1)
      expect(frames.noOverflow).toBe(true)
      return frames
    }
    const originalFrames = await expectMatchingFrames()

    await expect(
      page.getByRole('navigation', { name: 'Challenge contexts' }),
    ).toHaveCount(0)
    await page
      .getByRole('navigation', { name: 'Group sections' })
      .getByRole('link', { name: 'Records', exact: true })
      .click()
    const chevrons = await page.evaluate(() => {
      const measure = (pathSelector: string, controlSelector: string) => {
        const path = document.querySelector<SVGGraphicsElement>(pathSelector)!
        const control = document
          .querySelector(controlSelector)!
          .getBoundingClientRect()
        const bounds = path.getBBox()
        const center = new DOMPoint(
          bounds.x + bounds.width / 2,
          bounds.y + bounds.height / 2,
        ).matrixTransform(path.getScreenCTM()!)
        const svg = path.ownerSVGElement!.getBoundingClientRect()
        return {
          offset: center.y - control.y - control.height / 2,
          width: svg.width,
          height: svg.height,
          stroke: path.getAttribute('stroke-width'),
          shape: path.getAttribute('d'),
        }
      }
      return {
        group: measure(
          '.group-switcher-trigger svg path',
          '.group-switcher-trigger',
        ),
        profile: measure(
          '.account-control .account-chevron svg path',
          '.account-control summary',
        ),
      }
    })
    console.log('navbar chevron bounds', width, chevrons)
    expect(chevrons.group.width).toBe(chevrons.profile.width)
    expect(chevrons.group.height).toBe(chevrons.profile.height)
    expect(chevrons.group.shape).toBe(chevrons.profile.shape)
    expect(chevrons.group.stroke).toBe(chevrons.profile.stroke)
    expect(
      Math.abs(chevrons.group.offset - chevrons.profile.offset),
    ).toBeLessThanOrEqual(0.5)
    await trigger.click()
    expect(await expectMatchingFrames()).toEqual(originalFrames)
    await expect(
      page.locator('.group-switcher-panel').getByRole('link'),
    ).toHaveText(['E2E authorized group', 'Second authorized group'])
    const second = page
      .locator('.group-switcher-panel')
      .getByRole('link', { name: 'Second authorized group', exact: true })
    await expect(second).toHaveAttribute('href', /tab=records/)
    await page.screenshot({
      path: testInfo.outputPath(`group-dropdown-${width}.png`),
      fullPage: true,
    })
    const panel = (await page.locator('.group-switcher-panel').boundingBox())!
    expect(panel.x).toBeGreaterThanOrEqual(0)
    expect(panel.x + panel.width).toBeLessThanOrEqual(width)
    const box = (await trigger.boundingBox())!
    expect(box.height).toBeGreaterThanOrEqual(44)
    await second.click()
    await expect(page.getByTestId('fixture-route')).toHaveText(
      new RegExp(`challenge=${secondGroupId}.*tab=records`),
    )
    await expect(
      page.getByRole('button', {
        name: 'Choose group: Second authorized group',
      }),
    ).toHaveAttribute('aria-expanded', 'false')
    await page
      .getByRole('button', { name: 'Fixture Back', exact: true })
      .click()
    await expect(trigger).toBeVisible()
    await page
      .getByRole('button', { name: 'Fixture Forward', exact: true })
      .click()
    await expect(
      page.getByRole('button', {
        name: 'Choose group: Second authorized group',
      }),
    ).toBeVisible()
    await page.goto(
      '/e2e/fixtures/today-harness.html?scenario=group&navigationTest&route=' +
        encodeURIComponent(`/group?challenge=${secondGroupId}&tab=records`),
    )
    await expect(
      page.getByRole('button', {
        name: 'Choose group: Second authorized group',
      }),
    ).toBeVisible()
    await page.getByRole('link', { name: 'Dashboard', exact: true }).click()
    const dashboardTrigger = page.getByRole('link', {
      name: 'Open group: Second authorized group',
    })
    const alignment = await dashboardTrigger.evaluate((link) => {
      const range = document.createRange()
      const label = link.querySelector<HTMLElement>('.group-switcher-label')!
      range.selectNodeContents(label)
      const glyph = range.getBoundingClientRect()
      const frameElement = link.closest<HTMLElement>('.group-switcher-trigger')!
      const box = frameElement.getBoundingClientRect()
      const nameBox = label.getBoundingClientRect()
      const frame = getComputedStyle(frameElement, '::before')
      return {
        verticalOffset:
          glyph.y + glyph.height / 2 - nameBox.y - nameBox.height / 2,
        width: box.width,
        height: box.height,
        textAlign: getComputedStyle(label).textAlign,
        frameTop: parseFloat(frame.top),
        frameBottom: parseFloat(frame.bottom),
        linkBackground: getComputedStyle(link).backgroundColor,
      }
    })
    console.log('navbar trigger text bounds', width, alignment)
    expect(alignment.textAlign).toBe('center')
    expect(Math.abs(alignment.verticalOffset)).toBeLessThanOrEqual(1)
    expect(alignment.width).toBeLessThanOrEqual(
      width < 640 ? Math.min(110, width * 0.28) : 220,
    )
    expect(alignment.height).toBe(44)
    expect(alignment.frameTop).toBe(0)
    expect(alignment.frameBottom).toBe(0)
    expect(alignment.linkBackground).toBe('rgba(0, 0, 0, 0)')
    await dashboardTrigger.hover()
    await expect
      .poll(() =>
        dashboardTrigger.evaluate(
          (link) => getComputedStyle(link).backgroundColor,
        ),
      )
      .toBe('rgba(0, 0, 0, 0)')
    await page.getByRole('link', { name: 'Dashboard', exact: true }).focus()
    await page.keyboard.press('Tab')
    await expect(dashboardTrigger).toBeFocused()
    const focusStyle = await dashboardTrigger.evaluate((link) => {
      const style = getComputedStyle(link)
      return {
        background: style.backgroundColor,
        outlineWidth: style.outlineWidth,
      }
    })
    expect(focusStyle.background).toBe('rgba(0, 0, 0, 0)')
    expect(parseFloat(focusStyle.outlineWidth)).toBeGreaterThanOrEqual(2)
    expect(await expectMatchingFrames()).toEqual(originalFrames)
    await page.screenshot({
      path: testInfo.outputPath(`navbar-dashboard-closed-${width}.png`),
    })
    await page.locator('.app-shell-header-inner').screenshot({
      path: testInfo.outputPath(`dashboard-navbar-frame-${width}.png`),
    })
    await dashboardTrigger.click()
    expect(await expectMatchingFrames()).toEqual(originalFrames)
    await page.screenshot({
      path: testInfo.outputPath(`navbar-dashboard-open-${width}.png`),
    })
    const selectedGroupArrow = page.getByRole('button', {
      name: 'Choose group: Second authorized group',
    })
    await selectedGroupArrow.click()
    await page
      .locator('.group-switcher-panel')
      .getByRole('link', { name: 'E2E authorized group', exact: true })
      .click()
    await expect(page.getByTestId('fixture-route')).toHaveText(
      new RegExp(`challenge=${ownGroupId}&tab=overview`),
    )
    const currentTrigger = page.getByRole('button', {
      name: 'Choose group: E2E authorized group',
    })
    await currentTrigger.press('ArrowDown')
    await expect(
      page
        .locator('.group-switcher-panel')
        .getByRole('link', { name: 'E2E authorized group', exact: true }),
    ).toBeFocused()
    await page.keyboard.press('Escape')
    await expect(currentTrigger).toBeFocused()
    await expect(currentTrigger).toHaveAttribute('aria-expanded', 'false')
    await page.goto(
      '/e2e/fixtures/today-harness.html?scenario=group&route=' +
        encodeURIComponent(`/group?challenge=${ownGroupId}`),
    )
    await expect(
      page.getByRole('heading', { name: 'Group progress', exact: true }),
    ).toBeVisible()
    expect(await expectMatchingFrames()).toEqual(originalFrames)
    await page.screenshot({
      path: testInfo.outputPath(`group-overview-navbar-${width}.png`),
      fullPage: true,
    })
    await page.locator('.app-shell-header-inner').screenshot({
      path: testInfo.outputPath(`group-navbar-frame-${width}.png`),
    })
    await page.getByRole('button', { name: /^Choose group:/ }).click()
    expect(await expectMatchingFrames()).toEqual(originalFrames)
    await page.screenshot({
      path: testInfo.outputPath(`group-dropdown-overview-${width}.png`),
      fullPage: true,
    })
  })
}

test('long group names wrap in the dropdown and fit enlarged phone text', async ({
  page,
}) => {
  const name =
    'A very long authorized family group name that must remain readable on a narrow phone'
  await page.setViewportSize({ width: 320, height: 900 })
  await installGroupFixtures(
    page,
    false,
    false,
    false,
    undefined,
    undefined,
    undefined,
    undefined,
    'e2e-owner',
    { groupName: name },
  )
  await page.goto('/e2e/fixtures/today-harness.html?scenario=group')
  const trigger = page.getByRole('button', { name: `Choose group: ${name}` })
  await expect(trigger).toBeVisible()
  await trigger.click()
  await page.locator('.group-switcher').evaluate((el) => {
    for (const target of el.querySelectorAll<HTMLElement>('button,a'))
      target.style.fontSize = '20px'
  })
  const link = page
    .locator('.group-switcher-panel')
    .getByRole('link', { name, exact: true })
  await expect(link).toBeVisible()
  const bounds = await link.evaluate((el) => ({
    client: el.clientWidth,
    scroll: el.scrollWidth,
    height: el.getBoundingClientRect().height,
  }))
  expect(bounds.scroll).toBeLessThanOrEqual(bounds.client)
  expect(bounds.height).toBeGreaterThanOrEqual(44)
  await page
    .getByRole('heading', { name: 'Group progress', exact: true })
    .click()
  await expect(trigger).toHaveAttribute('aria-expanded', 'false')
})

test('selected long group names end cleanly without crowding the navbar', async ({
  page,
}, testInfo) => {
  const name =
    'A very long authorized family group name that must remain readable on phone and desktop'
  await installGroupFixtures(
    page,
    true,
    true,
    false,
    undefined,
    undefined,
    undefined,
    undefined,
    'e2e-owner',
    { groupName: name },
  )

  for (const width of [320, 430, 1440]) {
    await page.setViewportSize({ width, height: 900 })
    await page.goto(
      '/e2e/fixtures/today-harness.html?scenario=group&route=' +
        encodeURIComponent(`/group?challenge=${ownGroupId}`),
    )
    const nameLink = page.getByRole('link', {
      name: `Open group: ${name}`,
    })
    const visibleLabel = nameLink.locator('.group-switcher-label')
    const trigger = page.getByRole('button', {
      name: `Choose group: ${name}`,
    })
    await expect(nameLink).toBeVisible()
    await expect(nameLink).toHaveAttribute('title', name)
    await expect(trigger).toBeVisible()
    const labelGeometry = await visibleLabel.evaluate((label) => {
      const nameStyle = getComputedStyle(label)
      const link = label.closest<HTMLAnchorElement>('.group-switcher-name')!
      const frame = link.closest<HTMLElement>('.group-switcher-trigger')!
      const frameBox = frame.getBoundingClientRect()
      const labelBox = label.getBoundingClientRect()
      const brand = document.querySelector<HTMLElement>('.app-shell-brand')!
      const brandStyle = getComputedStyle(brand)
      const brandBox = brand.getBoundingClientRect()
      return {
        visibleWidth: label.clientWidth,
        contentWidth: label.scrollWidth,
        textOverflow: nameStyle.textOverflow,
        whiteSpace: nameStyle.whiteSpace,
        nameLeft: labelBox.left,
        nameRight: labelBox.right,
        frameLeft: frameBox.left,
        frameRight: frameBox.right,
        documentWidth: document.documentElement.scrollWidth,
        brandLeft: brandBox.left,
        brandRightPadding: brandStyle.paddingRight,
        brandLeftPadding: brandStyle.paddingLeft,
      }
    })
    expect(labelGeometry.textOverflow).toBe('ellipsis')
    expect(labelGeometry.whiteSpace).toBe('nowrap')
    expect(labelGeometry.contentWidth).toBeGreaterThan(
      labelGeometry.visibleWidth,
    )
    expect(labelGeometry.nameLeft).toBeGreaterThanOrEqual(
      labelGeometry.frameLeft,
    )
    expect(labelGeometry.nameRight).toBeLessThanOrEqual(
      labelGeometry.frameRight,
    )
    expect(labelGeometry.documentWidth).toBe(width)
    expect(labelGeometry.brandLeftPadding).toBe(labelGeometry.brandRightPadding)
    expect(labelGeometry.frameRight).toBeLessThanOrEqual(width)

    const brand = page.getByRole('link', { name: 'Slimpossible' })
    const wordmarkBefore = await brand.evaluate((element) => {
      const range = document.createRange()
      range.selectNodeContents(element)
      return range.getBoundingClientRect().toJSON()
    })
    await brand.hover()
    const wordmarkAfter = await brand.evaluate((element) => {
      const range = document.createRange()
      range.selectNodeContents(element)
      const text = range.getBoundingClientRect()
      const box = element.getBoundingClientRect()
      const style = getComputedStyle(element)
      return {
        x: text.x,
        width: text.width,
        leftPadding: style.paddingLeft,
        rightPadding: style.paddingRight,
        frameLeft: box.left,
        frameRight: box.right,
        documentWidth: document.documentElement.scrollWidth,
      }
    })
    expect(Math.abs(wordmarkAfter.x - wordmarkBefore.x)).toBeLessThanOrEqual(
      0.5,
    )
    expect(wordmarkAfter.width).toBeCloseTo(wordmarkBefore.width, 1)
    expect(wordmarkAfter.leftPadding).toBe(wordmarkAfter.rightPadding)
    expect(wordmarkAfter.frameLeft).toBeGreaterThanOrEqual(0)
    expect(wordmarkAfter.frameRight).toBeLessThanOrEqual(width)
    expect(wordmarkAfter.documentWidth).toBe(width)
    await page.screenshot({
      path: testInfo.outputPath(`navbar-long-label-${width}.png`),
      fullPage: false,
    })
    await trigger.click()
    await expect(
      page.locator('.group-switcher-panel').getByRole('link', {
        name,
        exact: true,
      }),
    ).toBeVisible()
  }
})
