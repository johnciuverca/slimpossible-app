// Local-only visual fixture of the production component, never connected evidence.
import { createRoot } from 'react-dom/client'
import { GroupChartHistory } from '../../src/components/GroupChartHistory'
import type { Persistence } from '../../src/data/persistence'
import '../../src/index.css'
const params = new URLSearchParams(window.location.search)
const view = params.get('view')
const gestures = params.has('gestures')
const gestureRecords = Array.from({ length: 60 }, (_, day) => ({
  memberKey: 'one',
  displayName: 'Synthetic Alex',
  date: new Date(Date.UTC(2026, 8, day + 1)).toISOString().slice(0, 10),
  weightKg: 90 - day * 0.1,
})).filter((_, day) => day % 5 !== 2)
const calendarRecords = [
  ['one', 'Synthetic Alex', '2026-11-15', 90],
  ['one', 'Synthetic Alex', '2026-11-23', 82],
  ['one', 'Synthetic Alex', '2026-11-29', 82],
  ['one', 'Synthetic Alex', '2026-12-02', 73],
  ['one', 'Synthetic Alex', '2026-12-06', 73],
  ['one', 'Synthetic Alex', '2026-12-07', 72],
  ['two', 'Synthetic Sam', '2026-12-01', 50],
  ['two', 'Synthetic Sam', '2026-12-03', 52],
].map(([memberKey, displayName, date, weightKg]) => ({
  memberKey: String(memberKey),
  displayName: String(displayName),
  date: String(date),
  weightKg: Number(weightKg),
}))
const persistence = {
  mode: 'remote',
  repositories: {
    groupProgress: {
      getChartHistory: async () => ({
        state: 'success',
        data: params.has('calendar')
          ? calendarRecords
          : gestures
            ? gestureRecords
            : [
                {
                  memberKey: 'one',
                  displayName: 'Synthetic Alex',
                  date: '2026-09-20',
                  weightKg: 90,
                },
                {
                  memberKey: 'one',
                  displayName: 'Synthetic Alex',
                  date: '2026-09-21',
                  weightKg: 89.5,
                },
                {
                  memberKey: 'one',
                  displayName: 'Synthetic Alex',
                  date: '2026-09-23',
                  weightKg: 89,
                },
                {
                  memberKey: 'two',
                  displayName: 'Synthetic Sam',
                  date: '2026-09-20',
                  weightKg: 70,
                },
                {
                  memberKey: 'two',
                  displayName: 'Synthetic Sam',
                  date: '2026-09-21',
                  weightKg: 70.25,
                },
                {
                  memberKey: 'two',
                  displayName: 'Synthetic Sam',
                  date: '2026-09-23',
                  weightKg: 70.5,
                },
              ],
      }),
    },
  },
} as unknown as Persistence
createRoot(document.getElementById('root')!).render(
  <main className="shared-layout signed-in-shell mx-auto min-h-screen max-w-6xl bg-page p-4 text-ink sm:p-8">
    <p className="mb-4 font-semibold">
      Synthetic local-only chart fixture — not connected acceptance
    </p>
    <section className="group-workspace">
      <GroupChartHistory
        challengeId="synthetic-group"
        viewerId="synthetic-viewer"
        persistence={persistence}
        refreshVersion={0}
        compactOverview={view === 'overview'}
        view={
          view === 'records'
            ? 'records'
            : view === 'charts'
              ? 'charts'
              : 'combined'
        }
      />
    </section>
    {gestures ? <div aria-hidden="true" className="h-screen" /> : null}
  </main>,
)
