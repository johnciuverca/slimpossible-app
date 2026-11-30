import type { SharedChartSeries } from '../components/SharedWeightChart'
import { formatChartDate } from './chartDate'

const day = (date: string) => Date.parse(`${date}T00:00:00Z`) / 86400000
const dateAt = (value: number) =>
  new Date(value * 86400000).toISOString().slice(0, 10)
const monday = (value: number) =>
  value - ((new Date(value * 86400000).getUTCDay() + 6) % 7)

/** Presentation only: never mutates source points; bucket before range clipping. */
export function compactWeeklyHistory(
  series: SharedChartSeries[],
  expanded: ReadonlySet<string>,
) {
  const recorded = series.flatMap((member) =>
    member.points.filter((point) => !point.estimated),
  )
  if (!recorded.length) return series
  const cutoff = Math.max(...recorded.map((point) => day(point.date))) - 6
  return series.map((member) => {
    const buckets = new Map<number, typeof member.points>()
    for (const point of member.points) {
      if (point.estimated || day(point.date) >= cutoff) continue
      const start = monday(day(point.date))
      buckets.set(start, [...(buckets.get(start) ?? []), point])
    }
    const older = [...buckets].flatMap(([start, entries]) => {
      const key = `${member.id}:${dateAt(start)}`
      if ([...expanded].some((entry) => entry.endsWith(dateAt(start))))
        return member.points.filter(
          (point) =>
            monday(day(point.date)) === start && day(point.date) < cutoff,
        )
      const sorted = [...entries].sort((a, b) => a.date.localeCompare(b.date))
      if (new Set(sorted.map((point) => point.date)).size < 2) return entries
      const value =
        entries.reduce((sum, point) => sum + point.value, 0) / entries.length
      const coveredEnd = Math.min(start + 6, cutoff - 1)
      const dateRange = `${formatChartDate(dateAt(start))} – ${formatChartDate(dateAt(coveredEnd))}`
      const details = `${member.title ?? member.id}: Weekly average ${new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 }).format(value)} kg; ${dateRange}; recorded dates ${formatChartDate(sorted[0].date)} to ${formatChartDate(sorted.at(-1)!.date)}; ${entries.length} recorded weigh-ins.`
      return [
        {
          date: sorted[0].date,
          value,
          title: details,
          tooltip: `Weekly average ${new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 }).format(value)} kg · ${dateRange} · ${entries.length} recorded ${entries.length === 1 ? 'weigh-in' : 'weigh-ins'} (${formatChartDate(sorted[0].date)}–${formatChartDate(sorted.at(-1)!.date)})`,
          markerLabel: details,
          label: new Intl.NumberFormat(undefined, {
            maximumFractionDigits: 2,
          }).format(value),
          weeklySummary: key,
          weeklyStart: dateAt(start),
          weeklyEnd: dateAt(coveredEnd),
        },
      ]
    })
    return {
      ...member,
      points: [
        ...older,
        ...member.points.filter((point) => day(point.date) >= cutoff),
      ].sort((a, b) => a.date.localeCompare(b.date)),
    }
  })
}
