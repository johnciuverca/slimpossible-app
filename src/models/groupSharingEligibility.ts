import type { Challenge } from './challenge'
import type { Participant } from './participant'
import type { PersonalWeighIn } from './personalWeighIn'

// Call only when initializing a new draft, with already-authorized groups.
export function defaultNewWeighInShares(
  eligibleGroups: Challenge[],
  entries: PersonalWeighIn[] = [],
  groupId?: string,
) {
  if (groupId)
    return eligibleGroups.some(({ id }) => id === groupId) ? [groupId] : []
  if (eligibleGroups.length === 1) return [eligibleGroups[0].id]

  const counts = new Map(eligibleGroups.map(({ id }) => [id, 0]))
  for (const entry of entries) {
    for (const id of new Set(entry.sharedChallengeIds)) {
      const count = counts.get(id)
      if (count !== undefined) counts.set(id, count + 1)
    }
  }
  let highest = 1
  let leader: string | undefined
  for (const [id, count] of counts) {
    if (count === highest) leader = undefined
    if (count > highest) {
      highest = count
      leader = id
    }
  }
  return leader ? [leader] : []
}

// Setup-created groups remain draft until a challenge lifecycle is introduced.
// Membership activity and challenge lifecycle are separate authorization checks.
export function isEligibleSharingGroup(
  challenge: Challenge,
  userId: string,
  participants: Participant[],
) {
  return (
    challenge.kind === 'group' &&
    (challenge.status === 'draft' || challenge.status === 'active') &&
    (challenge.ownerId === userId ||
      participants.some(
        (participant) =>
          participant.userId === userId &&
          participant.challengeId === challenge.id &&
          participant.status === 'active',
      ))
  )
}
