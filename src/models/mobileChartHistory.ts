import type {
  SharedChartPoint,
  SharedChartSeries,
} from '../components/SharedWeightChart'
import { formatChartDate } from './chartDate'
import { chartDate, chartDay, type ChartSlot } from './compressedChartTimeline'

type SummaryPeriod = 'month' | 'week'
type MobileSlot = ChartSlot & { period?: SummaryPeriod; key?: string }

export function mobileChartSlots(
  first: number,
  last: number,
  today: number,
  expanded: ReadonlySet<string>,
): MobileSlot[] {
  const cutoff = today - 6
  const currentMonth = chartDate(today).slice(0, 7)
  const slots: MobileSlot[] = []
  for (let start = first; start <= last;) {
    const date = chartDate(start)
    const month = date.slice(0, 7)
    const nextMonth = new Date(start * 86400000)
    nextMonth.setUTCDate(1)
    nextMonth.setUTCMonth(nextMonth.getUTCMonth() + 1)
    const monthEnd = nextMonth.getTime() / 86400000 - 1
    const monthKey = `month:${month}-01`
    const weekday = (new Date(start * 86400000).getUTCDay() + 6) % 7
    const weekStart = Math.max(start - weekday, chartDay(`${month}-01`))
    const weekKey = `week:${chartDate(weekStart)}`
    let slot: MobileSlot = { start, end: start, weekly: false }
    if (start < cutoff) {
      if (month < currentMonth && !expanded.has(monthKey)) {
        slot = {
          start,
          end: Math.min(last, cutoff - 1, monthEnd),
          weekly: true,
          period: 'month',
          key: monthKey,
        }
      } else if (!expanded.has(weekKey)) {
        slot = {
          start,
          end: Math.min(last, cutoff - 1, monthEnd, start + 6 - weekday),
          weekly: true,
          period: 'week',
          key: weekKey,
        }
      }
    }
    slots.push(slot)
    start = slot.end + 1
  }
  return slots
}

const weight = new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 })

export function mobileChartSummary(
  actuals: SharedChartPoint[],
  summary: {
    weeklySummary: string
    weeklyStart: string
    weeklyEnd: string
    monthlySummary?: boolean
  },
): SharedChartPoint[] {
  if (actuals.length < 2) return actuals
  const value =
    actuals.reduce((sum, point) => sum + point.value, 0) / actuals.length
  const dateRange = `${formatChartDate(summary.weeklyStart)} – ${formatChartDate(summary.weeklyEnd)}`
  const tooltip = `${summary.monthlySummary ? 'Monthly' : 'Weekly'} average ${weight.format(value)} kg · ${dateRange}`
  return [
    {
      ...summary,
      date: actuals[0].date,
      value,
      title: tooltip,
      tooltip,
      markerLabel: tooltip,
      label: weight.format(value),
    },
  ]
}

export function compactMobileChartHistory(
  series: SharedChartSeries[],
  slots: MobileSlot[],
): SharedChartSeries[] {
  return series.map((member) => {
    const byDate = new Map<number, SharedChartPoint>()
    for (const point of member.points) {
      const date = chartDay(point.date)
      if (
        !byDate.has(date) ||
        (byDate.get(date)?.estimated && !point.estimated)
      )
        byDate.set(date, point)
    }
    const points = slots.flatMap((slot) => {
      if (!slot.period || !slot.key) {
        const point = byDate.get(slot.start)
        return point ? [point] : []
      }
      const actuals: SharedChartPoint[] = []
      for (let date = slot.start; date <= slot.end; date++) {
        const point = byDate.get(date)
        if (point && !point.estimated) actuals.push(point)
      }
      return mobileChartSummary(actuals, {
        weeklySummary: slot.key,
        weeklyStart: chartDate(slot.start),
        weeklyEnd: chartDate(slot.end),
        monthlySummary: slot.period === 'month',
      })
    })
    return { ...member, points }
  })
}
