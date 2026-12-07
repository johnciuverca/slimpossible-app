import type { SupabaseClient } from '@supabase/supabase-js'

import type { Challenge, ChallengeKind } from '../../models/challenge'
import type {
  OwnStartingWeightCorrection,
  Participant,
} from '../../models/participant'
import type {
  PersonalWeighIn,
  PersonalWeighInInput,
} from '../../models/personalWeighIn'
import type {
  ChallengeInvite,
  ChallengeInvitePreview,
  InviteAcceptanceValues,
} from '../../models/challengeInvite'
import type { WeighIn } from '../../models/weighIn'
import type { GroupChartEntry } from '../../models/groupChartHistory'
import type { GroupMemberProgress } from '../../models/groupMemberProgress'
import { isProfileAvatarPresetId } from '../../auth/profileAvatar'
import type {
  GroupProgressSummary,
  GroupWeeklyWinCount,
  GroupWeeklyResultDisplay,
  GroupWeighInHistoryEntry,
} from '../../models/groupProgress'
import type { ProvisionalGroupLeaderSummary } from '../../models/provisionalGroupLeader'
import type {
  GroupReachedTargetMilestone,
  OwnGroupTargetChange,
  ReachedTargetMilestone,
} from '../../models/targetMilestone'
import type { Database } from './database.types'

export type RepositoryError = {
  code?: string
  kind: 'mapping' | 'request'
  message: string
}

export type RepositoryResult<T> =
  | { data: T; state: 'success' }
  | { data: null; state: 'empty' }
  | { error: RepositoryError; state: 'error' }

export type RepositoryListResult<T> =
  | { data: T[]; state: 'success' }
  | { data: []; state: 'empty' }
  | { error: RepositoryError; state: 'error' }

type DatabaseClient = SupabaseClient<Database>
type ChallengeRow = Database['public']['Tables']['challenges']['Row']
type ParticipantRow = Database['public']['Tables']['participants']['Row']
type ProfileRow = Database['public']['Tables']['profiles']['Row']
type WeighInRow = Database['public']['Tables']['weigh_ins']['Row']
type PersonalWeighInRow =
  Database['public']['Functions']['list_my_personal_weigh_ins']['Returns'][number]
type ChallengeInviteRow =
  Database['public']['Functions']['list_challenge_invites']['Returns'][number]
type ChallengeInvitePreviewRow =
  Database['public']['Functions']['preview_challenge_invite']['Returns'][number]
type CreatedChallengeInviteRow =
  Database['public']['Functions']['create_challenge_invite']['Returns'][number]
type GroupProgressRow =
  Database['public']['Functions']['get_group_progress_summary']['Returns'][number]
type GroupWeighInHistoryRow =
  Database['public']['Functions']['get_group_weigh_in_history']['Returns'][number]
type ProvisionalGroupLeaderRow =
  Database['public']['Functions']['get_provisional_group_leader_summary']['Returns'][number]
type OwnGroupTargetChangeRow =
  Database['public']['Functions']['change_my_group_target']['Returns'][number]
type OwnStartingWeightCorrectionRow =
  Database['public']['Functions']['correct_my_enrollment_starting_weight']['Returns'][number]
type ReachedTargetMilestoneRow =
  Database['public']['Functions']['list_my_group_target_milestones']['Returns'][number]
type GroupReachedTargetMilestoneRow =
  Database['public']['Functions']['get_group_target_milestones']['Returns'][number]

export type ChallengeRepository = {
  archive: (id: string) => Promise<RepositoryResult<Challenge>>
  create: (input: ChallengeWriteInput) => Promise<RepositoryResult<Challenge>>
  deleteArchived: (id: string) => Promise<RepositoryResult<boolean>>
  findOwnedById: (
    id: string,
    ownerId: string,
  ) => Promise<RepositoryResult<Challenge>>
  listOwned: (
    ownerId?: string,
    options?: { signal?: AbortSignal },
  ) => Promise<RepositoryListResult<Challenge>>
  listVisibleToUser: (
    userId: string,
    options?: { signal?: AbortSignal },
  ) => Promise<RepositoryListResult<Challenge>>
  restore: (
    id: string,
    targetStatus?: Exclude<Challenge['status'], 'archived'>,
  ) => Promise<RepositoryResult<Challenge>>
  update: (
    id: string,
    input: ChallengeWriteInput,
  ) => Promise<RepositoryResult<Challenge>>
}

export type ParticipantRepository = {
  create: (
    input: ParticipantWriteInput,
  ) => Promise<RepositoryResult<Participant>>
  listForChallenge: (
    challengeId: string,
  ) => Promise<RepositoryListResult<Participant>>
  listForUser: (userId: string) => Promise<RepositoryListResult<Participant>>
  update: (
    id: string,
    input: ParticipantWriteInput,
  ) => Promise<RepositoryResult<Participant>>
  changeOwnGroupTarget: (
    challengeId: string,
    targetWeightKg: number,
  ) => Promise<RepositoryResult<OwnGroupTargetChange>>
  correctOwnEnrollmentStartingWeight: (
    challengeId: string,
    startingWeightKg: number,
  ) => Promise<RepositoryResult<OwnStartingWeightCorrection>>
  listOwnGroupTargetMilestones: (
    challengeId: string,
  ) => Promise<RepositoryListResult<ReachedTargetMilestone>>
}

export type Profile = {
  displayName: string
  id: string
}

export type ProfileRepository = {
  getAvatarSelection: (
    id: string,
  ) => Promise<
    RepositoryResult<{ avatarPath: string | null; presetId: string | null }>
  >
  setAvatarSelection: (input: {
    expectedAvatarPath: string | null
    expectedPresetId: string | null
    id: string
    avatarPath: string | null
    presetId: string | null
  }) => Promise<
    RepositoryResult<{ avatarPath: string | null; presetId: string | null }>
  >
  saveName: (input: {
    id: string
    displayName: string
  }) => Promise<RepositoryResult<Profile>>
  ensure: (input: {
    displayName?: string
    id: string
  }) => Promise<RepositoryResult<Profile>>
}

export type WeighInRepository = {
  create: (input: WeighInWriteInput) => Promise<RepositoryResult<WeighIn>>
  listForParticipant: (
    participantId: string,
  ) => Promise<RepositoryListResult<WeighIn>>
  update: (
    id: string,
    input: WeighInWriteInput,
  ) => Promise<RepositoryResult<WeighIn>>
  upsert: (input: WeighInWriteInput) => Promise<RepositoryResult<WeighIn>>
}

export type PersonalWeighInRepository = {
  listForUser: (
    userId: string,
  ) => Promise<RepositoryListResult<PersonalWeighIn>>
  save: (
    userId: string,
    input: PersonalWeighInInput,
  ) => Promise<RepositoryResult<PersonalWeighIn>>
  delete: (userId: string, id: string) => Promise<RepositoryResult<boolean>>
}

export type GroupProgressRepository = {
  getWeeklyResultDisplay?: (
    challengeId: string,
    currentSunday: string,
  ) => Promise<RepositoryResult<GroupWeeklyResultDisplay>>
  getWeeklyWinCounts: (
    challengeId: string,
  ) => Promise<RepositoryListResult<GroupWeeklyWinCount>>
  getMemberProgress: (
    challengeId: string,
  ) => Promise<RepositoryListResult<GroupMemberProgress>>
  getChartHistory: (
    challengeId: string,
  ) => Promise<RepositoryListResult<GroupChartEntry>>
  getForChallenge: (
    challengeId: string,
    currentSunday: string,
  ) => Promise<RepositoryResult<GroupProgressSummary>>
  getProvisionalLeader: (
    challengeId: string,
    currentDate: string,
  ) => Promise<RepositoryResult<ProvisionalGroupLeaderSummary>>
  getWeighInHistory: (
    challengeId: string,
  ) => Promise<RepositoryListResult<GroupWeighInHistoryEntry>>
  getReachedTargetMilestones: (
    challengeId: string,
  ) => Promise<RepositoryListResult<GroupReachedTargetMilestone>>
}

export type CreatedChallengeInvite = {
  invite: ChallengeInvite
  token: string
}

export type ChallengeInviteRepository = {
  accept: (
    token: string,
    input: InviteAcceptanceValues,
    localUserId?: string,
  ) => Promise<RepositoryResult<Participant>>
  create: (
    challengeId: string,
    expiresAt: string,
  ) => Promise<RepositoryResult<CreatedChallengeInvite>>
  listForChallenge: (
    challengeId: string,
  ) => Promise<RepositoryListResult<ChallengeInvite>>
  preview: (token: string) => Promise<RepositoryResult<ChallengeInvitePreview>>
  revoke: (id: string) => Promise<RepositoryResult<boolean>>
}

export type Repositories = {
  challenges: ChallengeRepository
  groupProgress: GroupProgressRepository
  participants: ParticipantRepository
  profiles: ProfileRepository
  invites: ChallengeInviteRepository
  personalWeighIns: PersonalWeighInRepository
  weighIns: WeighInRepository
}

export type ChallengeWriteInput = {
  kind?: ChallengeKind
  createdBy: string
  description?: string
  endDate: string
  name: string
  ownerId: string
  startDate: string
  status?: ChallengeRow['status']
  targetWeightKg?: number
}

export type ParticipantWriteInput = {
  challengeId: string
  displayName: string
  joinedAt?: string
  startingWeightKg: number
  status?: ParticipantRow['status']
  targetWeightKg: number
  userId: string
}

export type WeighInWriteInput = {
  date: string
  note?: string
  participantId: string
  shareWithGroup?: boolean
  weightKg: number
}

function requestError(operation: string, error: unknown): RepositoryError {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String(error.code)
      : undefined

  return {
    ...(code ? { code } : {}),
    kind: 'request',
    message: `Unable to ${operation}.`,
  }
}

function mappingError(entity: string): RepositoryError {
  return {
    kind: 'mapping',
    message: `The ${entity} response was invalid.`,
  }
}

function mapChallenge(row: ChallengeRow): Challenge {
  return {
    kind: row.challenge_kind ?? 'group',
    createdAt: row.created_at,
    createdBy: row.created_by ?? '',
    ...(row.description === null ? {} : { description: row.description }),
    archivedFromStatus: row.archived_from_status,
    endDate: row.end_date,
    id: row.id,
    name: row.name,
    ownerId: row.owner_id ?? '',
    startDate: row.start_date,
    status: row.status,
    ...(row.target_weight_kg === null
      ? {}
      : { targetWeightKg: row.target_weight_kg }),
    updatedAt: row.updated_at,
  }
}

function mapParticipant(row: ParticipantRow): Participant {
  return {
    challengeId: row.challenge_id,
    displayName: row.display_name,
    id: row.id,
    ...(row.joined_at === null ? {} : { joinedAt: row.joined_at }),
    status: row.status,
    startingWeightKg: row.starting_weight_kg,
    targetWeightKg: row.target_weight_kg,
    userId: row.user_id,
  }
}

function mapProfile(row: ProfileRow): Profile {
  return { displayName: row.display_name, id: row.id }
}

function mapGroupWeighInHistory(
  row: GroupWeighInHistoryRow,
): GroupWeighInHistoryEntry {
  return {
    changeSincePreviousKg: row.change_since_previous_kg,
    date: row.recorded_date,
    displayName: row.display_name,
    weightKg: row.weight_kg,
  }
}

function mapOwnGroupTargetChange(
  row: OwnGroupTargetChangeRow,
): OwnGroupTargetChange {
  if (
    typeof row.challenge_id !== 'string' ||
    !Number.isFinite(row.starting_weight_kg) ||
    !Number.isFinite(row.target_weight_kg) ||
    (row.previous_target_weight_kg !== null &&
      !Number.isFinite(row.previous_target_weight_kg)) ||
    (row.previous_target_achieved_on !== null &&
      typeof row.previous_target_achieved_on !== 'string') ||
    ((row.previous_target_weight_kg === null) !==
      (row.previous_target_achieved_on === null) &&
      row.previous_target_weight_kg === null)
  ) {
    throw new Error('Invalid own group target change response')
  }

  return {
    challengeId: row.challenge_id,
    previousTargetMilestone:
      row.previous_target_weight_kg === null
        ? null
        : {
            achievedOn: row.previous_target_achieved_on,
            state: 'reached',
            targetWeightKg: row.previous_target_weight_kg,
          },
    startingWeightKg: row.starting_weight_kg,
    targetWeightKg: row.target_weight_kg,
  }
}

function mapOwnStartingWeightCorrection(
  row: OwnStartingWeightCorrectionRow,
): OwnStartingWeightCorrection {
  if (
    typeof row.challenge_id !== 'string' ||
    !Number.isFinite(row.starting_weight_kg) ||
    !Number.isFinite(row.target_weight_kg)
  ) {
    throw new Error('Invalid own starting-weight correction response')
  }
  return {
    challengeId: row.challenge_id,
    startingWeightKg: row.starting_weight_kg,
    targetWeightKg: row.target_weight_kg,
  }
}

function mapReachedTargetMilestone(
  row: ReachedTargetMilestoneRow,
): ReachedTargetMilestone {
  if (
    !Number.isFinite(row.target_weight_kg) ||
    (row.achieved_on !== null && typeof row.achieved_on !== 'string') ||
    row.state !== 'reached'
  ) {
    throw new Error('Invalid reached-target milestone response')
  }
  return {
    achievedOn: row.achieved_on,
    state: 'reached',
    targetWeightKg: row.target_weight_kg,
  }
}

function mapGroupReachedTargetMilestone(
  row: GroupReachedTargetMilestoneRow,
): GroupReachedTargetMilestone {
  if (
    typeof row.member_key !== 'string' ||
    !row.member_key ||
    typeof row.display_name !== 'string' ||
    typeof row.achieved_on !== 'string' ||
    !Number.isFinite(row.target_weight_kg) ||
    row.state !== 'reached'
  ) {
    throw new Error('Invalid group target milestone response')
  }
  return {
    achievedOn: row.achieved_on,
    displayName: row.display_name,
    memberKey: row.member_key,
    state: 'reached',
    targetWeightKg: row.target_weight_kg,
  }
}

function mapWeighIn(row: WeighInRow): WeighIn {
  return {
    date: row.recorded_date,
    ...(row.note === null ? {} : { note: row.note }),
    participantId: row.participant_id,
    shareWithGroup: row.share_with_group,
    weightKg: row.weight_kg,
  }
}

function mapPersonalWeighIn(row: PersonalWeighInRow): PersonalWeighIn {
  return {
    id: row.id,
    date: row.recorded_date,
    ...(row.note === null ? {} : { note: row.note }),
    sharedChallengeIds: row.shared_challenge_ids,
    weightKg: row.weight_kg,
  }
}

function mapChallengeInvite(row: ChallengeInviteRow): ChallengeInvite {
  return {
    challengeId: row.challenge_id,
    createdAt: row.created_at,
    expiresAt: row.expires_at,
    id: row.invite_id,
    ...(row.revoked_at === null ? {} : { revokedAt: row.revoked_at }),
  }
}

function mapChallengeInvitePreview(
  row: ChallengeInvitePreviewRow,
): ChallengeInvitePreview {
  if (
    row.status !== 'active' &&
    row.status !== 'expired' &&
    row.status !== 'revoked'
  ) {
    throw new Error('Invalid invitation status')
  }

  return {
    challengeId: row.challenge_id,
    challengeName: row.challenge_name,
    expiresAt: row.expires_at,
    id: row.invite_id,
    ...(row.revoked_at === null ? {} : { revokedAt: row.revoked_at }),
    status: row.status,
  }
}

function mapGroupProgress(row: GroupProgressRow): GroupProgressSummary {
  const counts = [
    row.active_participant_count,
    row.participants_with_recorded_weight_count,
    row.participants_with_progress_count,
    row.reached_target_count,
    row.eligible_participant_count,
    row.weekly_winner_count,
  ]
  if (
    typeof row.challenge_id !== 'string' ||
    typeof row.current_sunday !== 'string' ||
    typeof row.previous_sunday !== 'string' ||
    counts.some((count) => !Number.isInteger(count) || count < 0) ||
    (row.average_completion_percentage !== null &&
      (!Number.isFinite(row.average_completion_percentage) ||
        row.average_completion_percentage < 0 ||
        row.average_completion_percentage > 100)) ||
    !Array.isArray(row.weekly_winner_names) ||
    row.weekly_winner_names.some((name) => typeof name !== 'string') ||
    row.weekly_winner_count !== row.weekly_winner_names.length
  ) {
    throw new Error('Invalid group progress response')
  }

  return {
    activeParticipantCount: row.active_participant_count,
    averageCompletionPercentage: row.average_completion_percentage,
    challengeId: row.challenge_id,
    currentSunday: row.current_sunday,
    eligibleParticipantCount: row.eligible_participant_count,
    participantsWithProgressCount: row.participants_with_progress_count,
    participantsWithRecordedWeightCount:
      row.participants_with_recorded_weight_count,
    previousSunday: row.previous_sunday,
    reachedTargetCount: row.reached_target_count,
    weeklyWinnerCount: row.weekly_winner_count,
    weeklyWinnerNames: [...row.weekly_winner_names],
  }
}

function mapProvisionalGroupLeader(
  row: ProvisionalGroupLeaderRow,
  leaderChangeKg: number | null,
  leaderEstimatedBaselines: boolean[] | null,
): ProvisionalGroupLeaderSummary {
  if (
    typeof row.challenge_id !== 'string' ||
    typeof row.current_week_start !== 'string' ||
    typeof row.current_week_end !== 'string' ||
    typeof row.previous_sunday !== 'string' ||
    ![
      row.active_participant_count,
      row.eligible_participant_count,
      row.leader_count,
    ].every((count) => Number.isInteger(count) && count >= 0) ||
    !Array.isArray(row.leader_names) ||
    row.leader_names.some((name) => typeof name !== 'string') ||
    !Array.isArray(row.leader_latest_dates) ||
    row.leader_latest_dates.some((date) => typeof date !== 'string') ||
    row.leader_names.length !== row.leader_latest_dates.length ||
    row.leader_count !== row.leader_names.length ||
    (leaderChangeKg !== null &&
      (row.state !== 'leaders' ||
        row.leader_count === 0 ||
        !Number.isFinite(leaderChangeKg))) ||
    (leaderEstimatedBaselines !== null &&
      (!Array.isArray(leaderEstimatedBaselines) ||
        leaderEstimatedBaselines.length !== row.leader_count ||
        leaderEstimatedBaselines.some(
          (estimated) => typeof estimated !== 'boolean',
        ))) ||
    !['leaders', 'no-eligible-candidates', 'solo-challenge'].includes(row.state)
  ) {
    throw new Error('Invalid provisional group leader response')
  }

  return {
    activeParticipantCount: row.active_participant_count,
    challengeId: row.challenge_id,
    currentWeekEnd: row.current_week_end,
    currentWeekStart: row.current_week_start,
    eligibleParticipantCount: row.eligible_participant_count,
    leaderChangeKg,
    leaderCount: row.leader_count,
    leaderEstimatedBaselines: leaderEstimatedBaselines
      ? [...leaderEstimatedBaselines]
      : row.leader_names.map(() => false),
    leaderLatestDates: [...row.leader_latest_dates],
    leaderNames: [...row.leader_names],
    previousSunday: row.previous_sunday,
    state: row.state as ProvisionalGroupLeaderSummary['state'],
  }
}

function inviteRequestError(
  operation: string,
  error: unknown,
): RepositoryError {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String(error.code)
      : undefined
  const messages: Record<string, string> = {
    P0002: 'This invitation has been revoked.',
    P0003: 'This invitation has expired.',
    P0004: 'This invitation is invalid.',
  }

  return {
    ...(code ? { code } : {}),
    kind: 'request',
    message:
      code && messages[code] ? messages[code] : `Unable to ${operation}.`,
  }
}

function mapList<TDatabase, TDomain>(
  rows: TDatabase[] | null,
  map: (row: TDatabase) => TDomain,
  entity: string,
): RepositoryListResult<TDomain> {
  if (rows === null) {
    return { data: [], state: 'empty' }
  }

  try {
    const data = rows.map(map)
    return data.length === 0
      ? { data: [], state: 'empty' }
      : { data, state: 'success' }
  } catch {
    return { error: mappingError(entity), state: 'error' }
  }
}

function mapSingle<TDatabase, TDomain>(
  row: TDatabase | null,
  map: (row: TDatabase) => TDomain,
  entity: string,
): RepositoryResult<TDomain> {
  if (row === null) {
    return { data: null, state: 'empty' }
  }

  try {
    return { data: map(row), state: 'success' }
  } catch {
    return { error: mappingError(entity), state: 'error' }
  }
}

export function createRepositories(client: DatabaseClient): Repositories {
  return {
    challenges: {
      async archive(id) {
        const { data, error } = await client.rpc('archive_group_challenge', {
          target_challenge_id: id,
        })
        return error
          ? {
              error: requestError('archive the challenge', error),
              state: 'error',
            }
          : mapSingle(data?.[0] ?? null, mapChallenge, 'challenge')
      },
      async deleteArchived(id) {
        const { data, error } = await client.rpc(
          'delete_archived_group_challenge',
          { target_challenge_id: id },
        )
        if (error) {
          return {
            error: requestError('permanently delete the challenge', error),
            state: 'error',
          }
        }
        return data === true
          ? { data: true, state: 'success' }
          : { data: null, state: 'empty' }
      },
      async create(input) {
        const { data, error } = await client
          .from('challenges')
          .insert({
            challenge_kind: input.kind ?? 'group',
            created_by: input.createdBy,
            description: input.description ?? null,
            end_date: input.endDate,
            name: input.name,
            owner_id: input.ownerId,
            start_date: input.startDate,
            ...(input.kind !== 'personal'
              ? {
                  status:
                    !input.status || input.status === 'draft'
                      ? 'active'
                      : input.status,
                }
              : input.status
                ? { status: input.status }
                : {}),
            ...(input.targetWeightKg === undefined
              ? {}
              : { target_weight_kg: input.targetWeightKg }),
          })
          .select('*')
          .single()

        return error
          ? { error: requestError('save the challenge', error), state: 'error' }
          : mapSingle(data, mapChallenge, 'challenge')
      },
      async findOwnedById(id, ownerId) {
        const { data, error } = await client
          .from('challenges')
          .select('*')
          .eq('id', id)
          .eq('owner_id', ownerId)
          .maybeSingle()

        return error
          ? { error: requestError('load the challenge', error), state: 'error' }
          : mapSingle(data, mapChallenge, 'challenge')
      },
      async listOwned(ownerId, options) {
        let query = client
          .from('challenges')
          .select('*')
          .order('created_at', { ascending: false })
        if (ownerId) query = query.eq('owner_id', ownerId)
        if (options?.signal) query = query.abortSignal(options.signal)
        const { data, error } = await query

        return error
          ? {
              error: requestError('load the challenges', error),
              state: 'error',
            }
          : mapList(data, mapChallenge, 'challenge')
      },
      async listVisibleToUser(_userId, options) {
        // Challenge RLS scopes this query to auth.uid()'s owned or joined rows.
        let query = client
          .from('challenges')
          .select('*')
          .order('created_at', { ascending: false })
        if (options?.signal) query = query.abortSignal(options.signal)
        const { data, error } = await query

        return error
          ? {
              error: requestError('load the challenges', error),
              state: 'error',
            }
          : mapList(data, mapChallenge, 'challenge')
      },
      async update(id, input) {
        const { data, error } = await client
          .from('challenges')
          .update({
            created_by: input.createdBy,
            description: input.description ?? null,
            end_date: input.endDate,
            name: input.name,
            owner_id: input.ownerId,
            start_date: input.startDate,
            ...(input.status ? { status: input.status } : {}),
            ...(input.targetWeightKg === undefined
              ? {}
              : { target_weight_kg: input.targetWeightKg }),
          })
          .eq('id', id)
          .eq('owner_id', input.ownerId)
          .select('*')
          .maybeSingle()

        return error
          ? {
              error: requestError('update the challenge', error),
              state: 'error',
            }
          : mapSingle(data, mapChallenge, 'challenge')
      },
      async restore(id, targetStatus) {
        const { data, error } = await client.rpc('restore_group_challenge', {
          target_challenge_id: id,
          target_restore_status: targetStatus ?? null,
        })
        return error
          ? {
              error: requestError('restore the challenge', error),
              state: 'error',
            }
          : mapSingle(data?.[0] ?? null, mapChallenge, 'challenge')
      },
    },
    groupProgress: {
      async getWeeklyResultDisplay(challengeId, currentSunday) {
        const { data, error } = await client.rpc(
          'get_group_weekly_result_display',
          {
            target_challenge_id: challengeId,
            target_sunday: currentSunday,
          },
        )
        if (error)
          return {
            error: requestError('load weekly result status', error),
            state: 'error',
          }
        return mapSingle(
          data?.[0] ?? null,
          (row) => {
            const validStates = [
              'disabled',
              'not_available',
              'pending',
              'provisional',
              'finalized',
            ]
            const winnerDetails = Array.isArray(row.winner_details)
              ? row.winner_details.map((winner) => {
                  if (
                    typeof winner !== 'object' ||
                    winner === null ||
                    Array.isArray(winner) ||
                    typeof winner.member_key !== 'string' ||
                    !/^[0-9a-f]{32}$/.test(winner.member_key) ||
                    typeof winner.display_name !== 'string'
                  ) {
                    throw new Error('Invalid finalized weekly winner detail')
                  }
                  return {
                    displayName: winner.display_name,
                    memberKey: winner.member_key,
                  }
                })
              : null
            if (
              !validStates.includes(row.result_state) ||
              !Number.isInteger(row.active_participant_count) ||
              !Number.isInteger(row.recorded_participant_count) ||
              !Number.isInteger(row.eligible_participant_count) ||
              typeof row.result_outcome !== 'string' ||
              !Number.isInteger(row.winner_count) ||
              row.winner_count !== row.winner_names.length ||
              row.winner_names.some((name) => typeof name !== 'string') ||
              winnerDetails === null ||
              new Set(winnerDetails.map((winner) => winner.memberKey)).size !==
                winnerDetails.length ||
              (row.result_state === 'finalized' &&
                (winnerDetails.length !== row.winner_count ||
                  winnerDetails.some(
                    (winner, index) =>
                      winner.displayName !== row.winner_names[index],
                  )))
            ) {
              throw new Error('Invalid group weekly result status')
            }
            return {
              activeParticipantCount: row.active_participant_count,
              recordedParticipantCount: row.recorded_participant_count,
              eligibleParticipantCount: row.eligible_participant_count,
              finalizedAt: row.finalized_at,
              resultOutcome: row.result_outcome,
              soleParticipantName: row.sole_participant_name,
              state: row.result_state as
                | 'disabled'
                | 'not_available'
                | 'pending'
                | 'provisional'
                | 'finalized',
              winnerCount: row.winner_count,
              winnerDetails,
              winnerNames: [...row.winner_names],
            }
          },
          'group weekly result status',
        )
      },
      async getWeeklyWinCounts(challengeId) {
        const { data, error } = await client.rpc(
          'get_group_weekly_win_counts',
          { target_challenge_id: challengeId },
        )
        if (error)
          return {
            error: requestError('load weekly win counts', error),
            state: 'error',
          }
        return mapList(
          data,
          (row) => {
            if (
              typeof row.member_key !== 'string' ||
              !row.member_key ||
              typeof row.display_name !== 'string' ||
              !row.display_name ||
              !Number.isInteger(row.win_count) ||
              row.win_count < 0
            ) {
              throw new Error('Invalid group weekly win count')
            }
            return {
              displayName: row.display_name,
              memberKey: row.member_key,
              winCount: row.win_count,
            }
          },
          'group weekly win counts',
        )
      },
      async getMemberProgress(challengeId) {
        const { data, error } = await client.rpc('get_group_member_progress', {
          target_challenge_id: challengeId,
        })
        if (error)
          return {
            error: requestError('load group member progress', error),
            state: 'error',
          }
        return mapList(
          data,
          (row) => {
            if (
              !row.member_key ||
              !row.display_name ||
              !['unavailable', 'in_progress', 'reached'].includes(
                row.progress_state,
              )
            )
              throw new Error('Invalid group member progress')
            const milestones = Array.isArray(row.reached_target_milestones)
              ? row.reached_target_milestones
              : []
            return {
              memberKey: row.member_key,
              displayName: row.display_name,
              latestRecordedDate: row.latest_recorded_date,
              avatarPresetId: isProfileAvatarPresetId(row.avatar_preset_id)
                ? row.avatar_preset_id
                : null,
              startingWeightKg: row.starting_weight_kg,
              targetWeightKg: row.target_weight_kg,
              completionPercentage: row.completion_percentage,
              signedDisplayPercentage:
                row.signed_display_percentage === null
                  ? null
                  : Number.isFinite(row.signed_display_percentage)
                    ? row.signed_display_percentage
                    : row.completion_percentage,
              negativeProgressCapped: row.negative_progress_capped === true,
              progressState:
                row.progress_state as GroupMemberProgress['progressState'],
              reachedTargetMilestones: milestones.flatMap((milestone) => {
                if (typeof milestone !== 'object' || milestone === null)
                  return []
                const item = milestone as Record<string, unknown>
                return typeof item.achieved_on === 'string' &&
                  typeof item.target_weight_kg === 'number'
                  ? [
                      {
                        achievedOn: item.achieved_on,
                        state: 'reached' as const,
                        targetWeightKg: item.target_weight_kg,
                      },
                    ]
                  : []
              }),
            }
          },
          'group member progress',
        )
      },
      async getChartHistory(challengeId) {
        const { data, error } = await client.rpc('get_group_chart_history', {
          target_challenge_id: challengeId,
        })
        if (error)
          return {
            error: requestError('load shared group chart history', error),
            state: 'error',
          }
        return mapList(
          data,
          (row) => {
            if (typeof row.member_key !== 'string' || !row.member_key) {
              throw new Error('Missing authorized member key')
            }
            return {
              memberKey: row.member_key,
              displayName: row.display_name,
              date: row.recorded_date,
              weightKg: row.weight_kg,
            }
          },
          'shared group chart history',
        )
      },
      async getForChallenge(challengeId, currentSunday) {
        const { data, error } = await client.rpc('get_group_progress_summary', {
          target_challenge_id: challengeId,
          target_current_sunday: currentSunday,
        })

        if (error) {
          return {
            error: requestError('load shared group progress', error),
            state: 'error',
          }
        }

        const result = mapSingle(
          data?.[0] ?? null,
          mapGroupProgress,
          'shared group progress',
        )
        if (
          result.state === 'success' &&
          (result.data.challengeId !== challengeId ||
            result.data.currentSunday !== currentSunday)
        ) {
          return {
            error: mappingError('shared group progress'),
            state: 'error',
          }
        }
        return result
      },
      async getProvisionalLeader(challengeId, currentDate) {
        const args = {
          target_challenge_id: challengeId,
          target_current_date: currentDate,
        }
        const versioned = await client.rpc(
          'get_provisional_group_leader_summary_v2',
          args,
        )
        const needsLegacy = versioned.error?.code === 'PGRST202'
        const { data, error } = needsLegacy
          ? await client.rpc('get_provisional_group_leader_summary', args)
          : versioned

        if (error) {
          return {
            error: requestError('load the provisional group leader', error),
            state: 'error',
          }
        }

        const result = mapSingle(
          data?.[0] ?? null,
          (row) =>
            mapProvisionalGroupLeader(
              row,
              needsLegacy
                ? null
                : (versioned.data?.[0]?.leader_change_kg ?? null),
              needsLegacy
                ? null
                : (versioned.data?.[0]?.leader_estimated_baselines ?? null),
            ),
          'provisional group leader',
        )
        if (
          result.state === 'success' &&
          result.data.challengeId !== challengeId
        ) {
          return {
            error: mappingError('provisional group leader'),
            state: 'error',
          }
        }
        return result
      },
      async getWeighInHistory(challengeId) {
        const { data, error } = await client.rpc('get_group_weigh_in_history', {
          target_challenge_id: challengeId,
        })
        if (error) {
          return {
            error: requestError('load shared group weigh-ins', error),
            state: 'error',
          }
        }
        return mapList(data, mapGroupWeighInHistory, 'shared group weigh-in')
      },
      async getReachedTargetMilestones(challengeId) {
        const { data, error } = await client.rpc(
          'get_group_target_milestones',
          { target_challenge_id: challengeId },
        )
        if (error) {
          return {
            error: requestError('load shared group target milestones', error),
            state: 'error',
          }
        }
        return mapList(
          data,
          mapGroupReachedTargetMilestone,
          'shared group target milestone',
        )
      },
    },
    participants: {
      async create(input) {
        const { data, error } = await client
          .from('participants')
          .insert({
            challenge_id: input.challengeId,
            display_name: input.displayName,
            joined_at: input.joinedAt ?? null,
            starting_weight_kg: input.startingWeightKg,
            ...(input.status ? { status: input.status } : {}),
            target_weight_kg: input.targetWeightKg,
            user_id: input.userId,
          })
          .select('*')
          .single()

        return error
          ? {
              error: requestError('save the participant', error),
              state: 'error',
            }
          : mapSingle(data, mapParticipant, 'participant')
      },
      async listForChallenge(challengeId) {
        const { data, error } = await client
          .from('participants')
          .select('*')
          .eq('challenge_id', challengeId)
          .order('created_at', { ascending: true })

        return error
          ? {
              error: requestError('load the participants', error),
              state: 'error',
            }
          : mapList(data, mapParticipant, 'participant')
      },
      async listForUser(userId) {
        const { data, error } = await client
          .from('participants')
          .select('*')
          .eq('user_id', userId)
          .order('created_at', { ascending: true })

        return error
          ? {
              error: requestError('load the participants', error),
              state: 'error',
            }
          : mapList(data, mapParticipant, 'participant')
      },
      async update(id, input) {
        const { data, error } = await client
          .from('participants')
          .update({
            challenge_id: input.challengeId,
            display_name: input.displayName,
            joined_at: input.joinedAt ?? null,
            starting_weight_kg: input.startingWeightKg,
            ...(input.status ? { status: input.status } : {}),
            target_weight_kg: input.targetWeightKg,
            user_id: input.userId,
          })
          .eq('id', id)
          .select('*')
          .maybeSingle()

        return error
          ? {
              error: requestError('update the participant', error),
              state: 'error',
            }
          : mapSingle(data, mapParticipant, 'participant')
      },
      async changeOwnGroupTarget(challengeId, targetWeightKg) {
        const { data, error } = await client.rpc('change_my_group_target', {
          target_challenge_id: challengeId,
          target_target_weight_kg: targetWeightKg,
        })
        if (error) {
          return {
            error: requestError('change your group target', error),
            state: 'error',
          }
        }
        const result = mapSingle(
          data?.[0] ?? null,
          mapOwnGroupTargetChange,
          'own group target change',
        )
        if (
          result.state === 'success' &&
          result.data.challengeId !== challengeId
        ) {
          return {
            error: mappingError('own group target change'),
            state: 'error',
          }
        }
        return result
      },
      async correctOwnEnrollmentStartingWeight(challengeId, startingWeightKg) {
        const { data, error } = await client.rpc(
          'correct_my_enrollment_starting_weight',
          {
            target_challenge_id: challengeId,
            target_starting_weight_kg: startingWeightKg,
          },
        )
        if (error) {
          return {
            error: requestError(
              'correct your enrollment starting weight',
              error,
            ),
            state: 'error',
          }
        }
        const result = mapSingle(
          data?.[0] ?? null,
          mapOwnStartingWeightCorrection,
          'own starting-weight correction',
        )
        if (
          result.state === 'success' &&
          result.data.challengeId !== challengeId
        ) {
          return {
            error: mappingError('own starting-weight correction'),
            state: 'error',
          }
        }
        return result
      },
      async listOwnGroupTargetMilestones(challengeId) {
        const { data, error } = await client.rpc(
          'list_my_group_target_milestones',
          { target_challenge_id: challengeId },
        )
        if (error) {
          return {
            error: requestError('load your target milestones', error),
            state: 'error',
          }
        }
        return mapList(data, mapReachedTargetMilestone, 'own target milestone')
      },
    },
    profiles: {
      async getAvatarSelection(id) {
        const { data, error } = await client
          .from('profiles')
          .select('avatar_path, avatar_preset_id')
          .eq('id', id)
          .maybeSingle()
        if (error)
          return {
            state: 'error',
            error: requestError('load your profile picture', error),
          }
        if (!data) return { data: null, state: 'empty' }
        return {
          data: {
            avatarPath: data.avatar_path,
            presetId: data.avatar_preset_id,
          },
          state: 'success',
        }
      },
      async setAvatarSelection(input) {
        let update = client
          .from('profiles')
          .update({
            avatar_path: input.avatarPath,
            avatar_preset_id: input.presetId,
          })
          .eq('id', input.id)
        update =
          input.expectedAvatarPath === null
            ? update.is('avatar_path', null)
            : update.eq('avatar_path', input.expectedAvatarPath)
        update =
          input.expectedPresetId === null
            ? update.is('avatar_preset_id', null)
            : update.eq('avatar_preset_id', input.expectedPresetId)
        const { data, error } = await update
          .select('avatar_path, avatar_preset_id')
          .maybeSingle()
        if (error)
          return {
            state: 'error',
            error: requestError('save your profile picture', error),
          }
        if (!data) return { data: null, state: 'empty' }
        return {
          data: {
            avatarPath: data.avatar_path,
            presetId: data.avatar_preset_id,
          },
          state: 'success',
        }
      },
      async saveName(input) {
        const { data, error } = await client
          .from('profiles')
          .upsert(
            { id: input.id, display_name: input.displayName.trim() },
            { onConflict: 'id' },
          )
          .select('*')
          .single()
        if (error)
          return {
            state: 'error',
            error: requestError('save your username', error),
          }
        return mapSingle(data, mapProfile, 'profile')
      },
      async ensure(input) {
        const existing = await client
          .from('profiles')
          .select('*')
          .eq('id', input.id)
          .maybeSingle()

        if (existing.error) {
          return {
            error: requestError('load the profile', existing.error),
            state: 'error',
          }
        }
        if (existing.data)
          return mapSingle(existing.data, mapProfile, 'profile')

        const displayName = input.displayName?.trim()
        if (!displayName) return { data: null, state: 'empty' }

        const { data, error } = await client
          .from('profiles')
          .insert({ id: input.id, display_name: displayName })
          .select('*')
          .single()

        if (error) {
          if (error.code === '23505') {
            const concurrent = await client
              .from('profiles')
              .select('*')
              .eq('id', input.id)
              .maybeSingle()

            if (!concurrent.error && concurrent.data) {
              return mapSingle(concurrent.data, mapProfile, 'profile')
            }
          }

          return {
            error: requestError('initialize the profile', error),
            state: 'error',
          }
        }

        return mapSingle(data, mapProfile, 'profile')
      },
    },
    invites: {
      async accept(token, input) {
        const { data, error } = await client.rpc('accept_challenge_invite', {
          invite_token: token,
          participant_display_name: input.displayName,
          participant_starting_weight_kg: input.startingWeightKg,
          participant_target_weight_kg: input.targetWeightKg,
        })

        return error
          ? {
              error: inviteRequestError('accept the invitation', error),
              state: 'error',
            }
          : mapSingle(data, mapParticipant, 'participant')
      },
      async create(challengeId, expiresAt) {
        const { data, error } = await client.rpc('create_challenge_invite', {
          target_challenge_id: challengeId,
          target_expires_at: expiresAt,
        })

        if (error) {
          return {
            error: inviteRequestError('create the invitation', error),
            state: 'error',
          }
        }

        const row: CreatedChallengeInviteRow | null = data?.[0] ?? null
        if (!row) return { data: null, state: 'empty' }

        return {
          data: {
            invite: {
              challengeId: row.challenge_id,
              createdAt: new Date().toISOString(),
              expiresAt: row.expires_at,
              id: row.invite_id,
            },
            token: row.token,
          },
          state: 'success',
        }
      },
      async listForChallenge(challengeId) {
        const { data, error } = await client.rpc('list_challenge_invites', {
          target_challenge_id: challengeId,
        })

        return error
          ? {
              error: inviteRequestError('load the invitations', error),
              state: 'error',
            }
          : mapList(data, mapChallengeInvite, 'invitation')
      },
      async preview(token) {
        const { data, error } = await client.rpc('preview_challenge_invite', {
          invite_token: token,
        })

        return error
          ? {
              error: inviteRequestError('load the invitation', error),
              state: 'error',
            }
          : mapSingle(
              data?.[0] ?? null,
              mapChallengeInvitePreview,
              'invitation',
            )
      },
      async revoke(id) {
        const { data, error } = await client.rpc('revoke_challenge_invite', {
          target_invite_id: id,
        })

        if (error) {
          return {
            error: inviteRequestError('revoke the invitation', error),
            state: 'error',
          }
        }

        return data
          ? { data: true, state: 'success' }
          : { data: null, state: 'empty' }
      },
    },
    personalWeighIns: {
      async listForUser() {
        const { data, error } = await client.rpc('list_my_personal_weigh_ins')
        return error
          ? {
              error: requestError('load personal weigh-ins', error),
              state: 'error',
            }
          : mapList(data, mapPersonalWeighIn, 'personal weigh-in')
      },
      async save(_userId, input) {
        const { data, error } = await client.rpc('save_personal_weigh_in', {
          target_note: input.note?.trim() || null,
          target_recorded_date: input.date,
          target_shared_challenge_ids: input.sharedChallengeIds,
          target_weigh_in_id: input.id ?? null,
          target_weight_kg: input.weightKg,
        })
        const row = data?.[0] ?? null
        return error
          ? {
              error: requestError('save the personal weigh-in', error),
              state: 'error',
            }
          : mapSingle(row, mapPersonalWeighIn, 'personal weigh-in')
      },
      async delete(_userId, id) {
        const { data, error } = await client.rpc('delete_personal_weigh_in', {
          target_weigh_in_id: id,
        })
        return error
          ? {
              error: requestError('delete the personal weigh-in', error),
              state: 'error',
            }
          : { data: data === true, state: 'success' }
      },
    },
    weighIns: {
      async create(input) {
        const { data, error } = await client
          .from('weigh_ins')
          .insert({
            note: input.note ?? null,
            participant_id: input.participantId,
            recorded_date: input.date,
            share_with_group: input.shareWithGroup ?? false,
            weight_kg: input.weightKg,
          })
          .select('*')
          .single()

        return error
          ? { error: requestError('save the weigh-in', error), state: 'error' }
          : mapSingle(data, mapWeighIn, 'weigh-in')
      },
      async listForParticipant(participantId) {
        const { data, error } = await client
          .from('weigh_ins')
          .select('*')
          .eq('participant_id', participantId)
          .order('recorded_date', { ascending: false })

        return error
          ? {
              error: requestError('load the weigh-ins', error),
              state: 'error',
            }
          : mapList(data, mapWeighIn, 'weigh-in')
      },
      async update(id, input) {
        const { data, error } = await client
          .from('weigh_ins')
          .update({
            note: input.note ?? null,
            participant_id: input.participantId,
            recorded_date: input.date,
            share_with_group: input.shareWithGroup ?? false,
            weight_kg: input.weightKg,
          })
          .eq('id', id)
          .select('*')
          .maybeSingle()

        return error
          ? {
              error: requestError('update the weigh-in', error),
              state: 'error',
            }
          : mapSingle(data, mapWeighIn, 'weigh-in')
      },
      async upsert(input) {
        const { data, error } = await client
          .from('weigh_ins')
          .upsert(
            {
              note: input.note ?? null,
              participant_id: input.participantId,
              recorded_date: input.date,
              share_with_group: input.shareWithGroup ?? false,
              weight_kg: input.weightKg,
            },
            { onConflict: 'participant_id,recorded_date' },
          )
          .select('*')
          .single()

        return error
          ? { error: requestError('save the weigh-in', error), state: 'error' }
          : mapSingle(data, mapWeighIn, 'weigh-in')
      },
    },
  }
}

export { mapChallenge, mapParticipant, mapWeighIn }
