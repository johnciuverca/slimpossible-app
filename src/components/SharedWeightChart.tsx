import {
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from 'react'
import { layoutChartValueLabels } from '../models/chartValueLabelLayout'
import { formatChartDate } from '../models/chartDate'
import {
  compressedChartSlots,
  slotIndex,
} from '../models/compressedChartTimeline'
import {
  compactMobileChartHistory,
  mobileChartSlots,
  mobileChartSummary,
} from '../models/mobileChartHistory'
import { compactWeeklyHistory } from '../models/weeklyChartHistory'
import { useChartTouchRange } from './useChartTouchRange'
import { sharedChartAxisTickPx, sharedChartTheme } from './sharedChartTheme'

const summaryMarkerRadius = 7

export type SharedChartPoint = {
  date: string
  value: number
  title: ReactNode
  tooltip?: ReactNode
  label?: string
  markerLabel?: string
  estimated?: boolean
  monthlySummary?: boolean
  weeklySummary?: string
  weeklyStart?: string
  weeklyEnd?: string
}

export type SharedChartSeries = {
  id: string
  color: string
  points: SharedChartPoint[]
  connectGaps?: boolean
  dashed?: boolean
  title?: string
  rangeLabel?: string
}

export type SharedChartLine = {
  id: string
  seriesId?: string
  from: { date: string; value: number }
  to: { date: string; value: number }
  color: string
  title?: string
  kind: 'trend' | 'reference'
}

const left = sharedChartTheme.plot.left
const right = sharedChartTheme.plot.right
const top = sharedChartTheme.plot.top
const day = (date: string) => Date.parse(`${date}T00:00:00Z`) / 86400000
const monday = (value: number) =>
  value - ((new Date(value * 86400000).getUTCDay() + 6) % 7)
const dateAtDay = (value: number) =>
  new Date(value * 86400000).toISOString().slice(0, 10)
const shiftMonths = (value: number, months: number) => {
  const date = new Date(value * 86400000)
  const originalDay = date.getUTCDate()
  date.setUTCDate(1)
  date.setUTCMonth(date.getUTCMonth() - months)
  const daysInMonth = new Date(
    Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0),
  ).getUTCDate()
  date.setUTCDate(Math.min(originalDay, daysInMonth))
  return Math.floor(date.getTime() / 86400000)
}
const format = (value: number) =>
  new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 }).format(value)
const formatSignedChange = (value: number) =>
  `${value > 0 ? '+' : value < 0 ? '−' : ''}${format(Math.abs(value))} kg`

/** Shared chart presentation only; callers retain ownership of data and semantics. */
export function SharedWeightChart({
  title,
  description,
  points = [],
  series = [],
  lines = [],
  hiddenSeriesIds,
  onPointActivate,
  canEditPoint,
  yLabel,
  min,
  max,
  maxTicks = 24,
  paddingRatio = 0,
  paddingMinimum = 0.5,
  adaptiveWeightTicks = false,
  floorAtZero = false,
  includeZero = false,
  fitContainer = false,
  labelExtremesOnly = false,
  labelSeriesExtremesOnly = false,
  compactOlderHistory = false,
  compactOverview = false,
  overviewPresentation = false,
  showRangeSummary = true,
  touchDateNavigation = false,
  mobileHistoryToday,
  mobileAllMembers = false,
  compactOverviewTitle = 'Group progress',
  compactOverviewHeadingId,
  rangeSummaryLabel = 'Actual change',
  className = 'block h-auto w-full min-w-[600px]',
  viewBox = '0 0 760 266',
}: {
  title: string
  description: ReactNode
  points?: SharedChartPoint[]
  series?: SharedChartSeries[]
  lines?: SharedChartLine[]
  hiddenSeriesIds?: ReadonlySet<string>
  onPointActivate?: (point: SharedChartPoint, seriesId?: string) => void
  canEditPoint?: (point: SharedChartPoint, seriesId?: string) => boolean
  yLabel: string
  min: number
  max: number
  maxTicks?: number
  paddingRatio?: number
  paddingMinimum?: number
  adaptiveWeightTicks?: boolean
  floorAtZero?: boolean
  includeZero?: boolean
  fitContainer?: boolean
  labelExtremesOnly?: boolean
  labelSeriesExtremesOnly?: boolean
  compactOlderHistory?: boolean
  compactOverview?: boolean
  overviewPresentation?: boolean
  showRangeSummary?: boolean
  touchDateNavigation?: boolean
  mobileHistoryToday?: string
  mobileAllMembers?: boolean
  compactOverviewTitle?: string
  compactOverviewHeadingId?: string
  rangeSummaryLabel?: string
  className?: string
  viewBox?: string
}) {
  const useOverviewPresentation = compactOverview || overviewPresentation
  const personalSourcePoints =
    compactOlderHistory && points.length && !series.length ? points : null
  // Normalize an opted-in personal chart into the same presentation pipeline.
  // Source titles/counts and point callbacks remain owned by the caller.
  if (compactOlderHistory && points.length && !series.length) {
    series = [
      {
        id: 'personal-history',
        color: 'var(--chart-recorded, #087756)',
        points,
        connectGaps: true,
        title: 'Personal weight history',
      },
    ]
    points = []
    labelSeriesExtremesOnly = labelExtremesOnly
  }
  const [compactFitLayout, setCompactFitLayout] = useState(
    () =>
      fitContainer && typeof window !== 'undefined' && window.innerWidth <= 600,
  )
  const [overviewViewBox, setOverviewViewBox] = useState({
    width: 760,
    height: 300,
  })
  useEffect(() => {
    if (!fitContainer) {
      setCompactFitLayout(false)
      return
    }
    const media = window.matchMedia?.('(max-width: 600px)')
    const update = () =>
      setCompactFitLayout(media?.matches ?? window.innerWidth <= 600)
    update()
    if (media) {
      media.addEventListener('change', update)
      return () => media.removeEventListener('change', update)
    }
    window.addEventListener('resize', update)
    return () => window.removeEventListener('resize', update)
  }, [fitContainer])
  useEffect(() => {
    if (!useOverviewPresentation || !fitContainer) return
    const plot = plotRef.current
    if (!plot) return
    const update = () => {
      const width = Math.round(plot.getBoundingClientRect().width)
      const height = Math.round(
        Math.max(200, Math.min(320, 200 + window.innerHeight - 768)),
      )
      if (width > 0)
        setOverviewViewBox((current) =>
          current.width === width && current.height === height
            ? current
            : { width, height },
        )
    }
    update()
    const observer =
      typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(update)
    observer?.observe(plot)
    window.addEventListener('resize', update)
    return () => {
      observer?.disconnect()
      window.removeEventListener('resize', update)
    }
  }, [useOverviewPresentation, fitContainer])
  const compactLayout = fitContainer && compactFitLayout
  const mobileHistory = compactLayout && mobileHistoryToday !== undefined
  const sparseLabels = mobileHistory && mobileAllMembers
  const chartAxisTickPx = useOverviewPresentation
    ? 14 * sharedChartTheme.axisTickScale
    : sharedChartAxisTickPx
  const valueLabelFontSize = useOverviewPresentation
    ? compactLayout
      ? 11
      : 12.5
    : compactLayout
      ? 9
      : 6.6
  const valueLabelCharacterWidth = useOverviewPresentation
    ? valueLabelFontSize * 0.58
    : compactLayout && labelExtremesOnly
      ? 5.4
      : 4.2
  const chartLeft = compactLayout
    ? useOverviewPresentation
      ? 40
      : sharedChartTheme.plot.compactLeft
    : useOverviewPresentation
      ? left + 2
      : left
  let chartRight = compactLayout ? 312 : right
  const chartTop = top
  const chartViewBox = compactLayout
    ? '0 0 320 266'
    : useOverviewPresentation
      ? `0 0 ${overviewViewBox.width} ${overviewViewBox.height}`
      : viewBox
  const chartClassName = fitContainer
    ? className.replace('min-w-[600px]', 'min-w-0')
    : className
  const chartFrameClassName = fitContainer
    ? `min-w-0 ${sharedChartTheme.spacing.frameHorizontalExpansionClass} ${sharedChartTheme.spacing.framePaddingClass}`
    : `w-full min-w-[600px] ${sharedChartTheme.spacing.framePaddingClass}`
  const rangeId = useId()
  const tooltipId = useId()
  const pointDetailsId = useId()
  const rangeControlsRef = useRef<HTMLDivElement>(null)
  const expandedOriginRef = useRef<string | null>(null)
  const [restoreWeeklyFocus, setRestoreWeeklyFocus] = useState(false)
  const plotRef = useRef<SVGSVGElement>(null)
  const [pointScale, setPointScale] = useState(1)
  useEffect(() => {
    const plot = plotRef.current
    if (!plot || !compactOlderHistory) return
    const update = () =>
      setPointScale(
        plot.getBoundingClientRect().width /
          (plot.viewBox?.baseVal?.width || 760) || 1,
      )
    update()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(update)
    observer.observe(plot)
    return () => observer.disconnect()
  }, [compactOlderHistory, compactLayout, series.length])
  const touchSurfaceRef = useRef<HTMLDivElement>(null)
  const rangeTrackRef = useRef<HTMLDivElement>(null)
  const [hoveredPointId, setHoveredPointId] = useState<string | null>(null)
  const [focusedPointId, setFocusedPointId] = useState<string | null>(null)
  const [selectedPoint, setSelectedPoint] = useState<{
    id: string
    source: 'pointer' | 'focus' | 'touch'
  } | null>(null)
  const pointDetailsRef = useRef<HTMLDivElement>(null)
  const [tooltipLeft, setTooltipLeft] = useState<number | null>(null)
  const focusActionAfterSelectionRef = useRef(false)
  const focusExpandedWeekRef = useRef(false)
  const restorePointFocusRef = useRef<string | null>(null)
  const suppressPointFocusSelectionRef = useRef(false)
  useEffect(() => {
    if (!selectedPoint) return
    const dismissOutsidePoint = (event: PointerEvent) => {
      if (!(event.target instanceof Element)) return
      const target = event.target
      if (
        pointDetailsRef.current?.contains(target) ||
        target.closest('[role="dialog"]')
      )
        return
      const activePoint = Array.from(
        plotRef.current?.querySelectorAll<SVGCircleElement>(
          '[data-chart-point-id]',
        ) ?? [],
      ).find((point) => point.dataset.chartPointId === selectedPoint.id)
      if (activePoint?.contains(target)) return

      setSelectedPoint(null)
      setHoveredPointId(null)
      setFocusedPointId(null)
      plotRef.current
        ?.querySelector<SVGCircleElement>('[data-chart-point-id]:focus')
        ?.blur()
    }
    document.addEventListener('pointerdown', dismissOutsidePoint, true)
    return () =>
      document.removeEventListener('pointerdown', dismissOutsidePoint, true)
  }, [selectedPoint])
  useEffect(() => {
    if (focusActionAfterSelectionRef.current && selectedPoint) {
      focusActionAfterSelectionRef.current = false
      pointDetailsRef.current
        ?.querySelector<HTMLButtonElement>('button')
        ?.focus()
    }
    if (!selectedPoint && restorePointFocusRef.current) {
      const pointId = restorePointFocusRef.current
      restorePointFocusRef.current = null
      suppressPointFocusSelectionRef.current = true
      Array.from(
        plotRef.current?.querySelectorAll<SVGCircleElement>(
          '[data-chart-point-id]',
        ) ?? [],
      )
        .find((point) => point.dataset.chartPointId === pointId)
        ?.focus()
    }
  }, [selectedPoint])
  const [selectedRange, setSelectedRange] = useState<{
    start: number
    end: number
  } | null>(null)
  const [selectedPreset, setSelectedPreset] = useState<
    '1w' | '2w' | '1m' | '3m' | 'all' | 'custom'
  >('all')
  const [expandedWeeks, setExpandedWeeks] = useState<Set<string>>(new Set())
  const expandedPeriod = useRef<{
    seriesId?: string
    start: string
    end: string
  } | null>(null)
  useEffect(() => {
    if (restoreWeeklyFocus) {
      const summary = Array.from(
        plotRef.current?.querySelectorAll<SVGCircleElement>(
          '[data-weekly-summary]',
        ) ?? [],
      ).find(
        (point) =>
          point.dataset.weeklySummary === expandedOriginRef.current &&
          (!expandedPeriod.current ||
            point.dataset.seriesId === expandedPeriod.current.seriesId),
      )
      const fallback =
        rangeControlsRef.current?.querySelector<HTMLButtonElement>(
          'button[aria-pressed="true"]:not(:disabled), button:not(:disabled)',
        )
      ;(summary ?? fallback)?.focus()
      setRestoreWeeklyFocus(false)
      return
    }
    if (!focusExpandedWeekRef.current) return
    focusExpandedWeekRef.current = false
    const origin = expandedOriginRef.current ?? ''
    const separator = origin.lastIndexOf(':')
    const seriesId = origin.slice(0, separator)
    const weekStart = origin.slice(separator + 1)
    const expandedPoint = Array.from(
      plotRef.current?.querySelectorAll<SVGCircleElement>(
        '[data-point-kind="recorded"], [data-point-kind="weekly-summary"]',
      ) ?? [],
    ).find((point) => {
      const date = point.dataset.date
      const period = expandedPeriod.current
      if (period)
        return (
          point.dataset.seriesId === period.seriesId &&
          date &&
          date >= period.start &&
          date <= period.end
        )
      return (
        point.dataset.pointKind === 'recorded' &&
        point.dataset.seriesId === seriesId &&
        date &&
        monday(day(date)) === day(weekStart)
      )
    })
    ;(
      expandedPoint ??
      rangeControlsRef.current?.querySelector<HTMLButtonElement>(
        'button[aria-pressed="true"]:not(:disabled), button:not(:disabled)',
      )
    )?.focus()
  }, [restoreWeeklyFocus, expandedWeeks])
  const sourceSeries = series
  const activatePoint = (point: SharedChartPoint, seriesId?: string) => {
    if (point.weeklySummary) {
      expandedOriginRef.current = point.weeklySummary
      expandedPeriod.current =
        mobileHistory && point.weeklyStart && point.weeklyEnd
          ? { seriesId, start: point.weeklyStart, end: point.weeklyEnd }
          : null
      focusExpandedWeekRef.current = selectedPoint?.source === 'focus'
      setExpandedWeeks((current) => new Set([...current, point.weeklySummary!]))
      setSelectedPoint(null)
      setHoveredPointId(null)
    } else onPointActivate?.(point, seriesId)
  }
  const selectPoint = (
    id: string,
    source: 'pointer' | 'focus' | 'touch',
    focusAction = false,
  ) => {
    focusActionAfterSelectionRef.current = focusAction
    setSelectedPoint({ id, source })
  }
  const plotted = [
    ...(points ?? []),
    ...sourceSeries.flatMap((item) => item.points),
  ]
  const firstDay = Math.min(...plotted.map((point) => day(point.date)))
  const lastDay = Math.max(...plotted.map((point) => day(point.date)))
  const oneWeekStart = Math.max(firstDay, lastDay - 6)
  const twoWeekStart = Math.max(firstDay, lastDay - 13)
  const oneMonthStart = Math.max(firstDay, shiftMonths(lastDay, 1))
  const threeMonthStart = Math.max(firstDay, shiftMonths(lastDay, 3))
  const customStart = selectedRange
    ? Math.max(firstDay, Math.min(lastDay, selectedRange.start))
    : firstDay
  const customEnd = selectedRange
    ? Math.max(customStart, Math.min(lastDay, selectedRange.end))
    : lastDay
  const startDay =
    selectedPreset === '1w'
      ? oneWeekStart
      : selectedPreset === '2w'
        ? twoWeekStart
        : selectedPreset === '1m'
          ? oneMonthStart
          : selectedPreset === '3m'
            ? threeMonthStart
            : selectedPreset === 'custom'
              ? customStart
              : firstDay
  const endDay = selectedPreset === 'custom' ? customEnd : lastDay
  const newestRecorded = Math.max(
    ...plotted
      .filter((point) => !point.estimated)
      .map((point) => day(point.date)),
  )
  const mobileSlots = useMemo(
    () =>
      mobileHistory && mobileHistoryToday
        ? mobileChartSlots(
            firstDay,
            lastDay,
            day(mobileHistoryToday),
            expandedWeeks,
          )
        : null,
    [mobileHistory, mobileHistoryToday, firstDay, lastDay, expandedWeeks],
  )
  const fullSlots = useMemo(
    () =>
      mobileSlots ??
      (compactOlderHistory
        ? compressedChartSlots(firstDay, lastDay, newestRecorded, expandedWeeks)
        : []),
    [
      mobileSlots,
      compactOlderHistory,
      firstDay,
      lastDay,
      newestRecorded,
      expandedWeeks,
    ],
  )
  series = useMemo(
    () =>
      mobileSlots
        ? compactMobileChartHistory(sourceSeries, mobileSlots)
        : compactOlderHistory
          ? compactWeeklyHistory(sourceSeries, expandedWeeks)
          : sourceSeries,
    [mobileSlots, compactOlderHistory, sourceSeries, expandedWeeks],
  )
  const displaySlots = fullSlots.filter(
    (slot) => slot.end >= startDay && slot.start <= endDay,
  )
  const fullRange = startDay === firstDay && endDay === lastDay
  const span = endDay - startDay
  const x = (date: string) =>
    compactOlderHistory
      ? chartLeft +
        ((slotIndex(displaySlots, day(date)) + 0.5) / displaySlots.length) *
          (chartRight - chartLeft)
      : span
        ? chartLeft + ((day(date) - startDay) / span) * (chartRight - chartLeft)
        : (chartLeft + chartRight) / 2
  const inRange = (date: string) => day(date) >= startDay && day(date) <= endDay
  const visiblePoints = points.filter((point) => inRange(point.date))
  const extremeLabelPointIds = new Set<string>()
  if (labelExtremesOnly) {
    const actualPoints = visiblePoints.filter((point) => !point.estimated)
    if (actualPoints.length) {
      const values = actualPoints.map((point) => point.value)
      const minimumValue = Math.min(...values)
      const maximumValue = Math.max(...values)
      const minimumIndex = values.indexOf(minimumValue)
      const maximumIndex = values.indexOf(maximumValue)
      extremeLabelPointIds.add(
        `point:${actualPoints[minimumIndex].date}:${visiblePoints.indexOf(actualPoints[minimumIndex])}`,
      )
      if (maximumValue !== minimumValue) {
        extremeLabelPointIds.add(
          `point:${actualPoints[maximumIndex].date}:${visiblePoints.indexOf(actualPoints[maximumIndex])}`,
        )
      }
    }
  }
  const pointLabelX = (point: SharedChartPoint) => {
    const pointX = x(point.date)
    if (!labelExtremesOnly || !compactLayout || !point.label) return pointX
    const halfLabelWidth = (point.label.length * valueLabelCharacterWidth) / 2
    return Math.max(
      chartLeft + halfLabelWidth + 2,
      Math.min(pointX, chartRight - halfLabelWidth - 2),
    )
  }
  const seriesLabelX = (point: SharedChartPoint) => {
    const pointX = x(point.date)
    if (!labelSeriesExtremesOnly || !point.label) return pointX
    const halfLabelWidth = (point.label.length * valueLabelCharacterWidth) / 2
    return Math.max(
      chartLeft + halfLabelWidth + 2,
      Math.min(pointX, chartRight - halfLabelWidth - 2),
    )
  }
  const visibleSeries = series.map((item) => ({
    ...item,
    points: item.points.flatMap((point) => {
      if (point.weeklySummary && point.weeklyStart && point.weeklyEnd) {
        if (day(point.weeklyEnd) < startDay || day(point.weeklyStart) > endDay)
          return []
        if (
          mobileHistory &&
          inRange(point.weeklyStart) &&
          inRange(point.weeklyEnd)
        )
          return [point]
        const sourceActuals =
          sourceSeries
            .find((source) => source.id === item.id)
            ?.points.filter(
              (sourcePoint) =>
                !sourcePoint.estimated &&
                !sourcePoint.weeklySummary &&
                sourcePoint.date >= point.weeklyStart! &&
                sourcePoint.date <= point.weeklyEnd! &&
                inRange(sourcePoint.date),
            ) ?? []
        const visibleActualDates = new Set(
          sourceActuals.map((sourcePoint) => sourcePoint.date),
        )
        if (mobileHistory) {
          const distinctActuals = Array.from(
            new Map(sourceActuals.map((point) => [point.date, point])).values(),
          )
          return mobileChartSummary(distinctActuals, {
            weeklySummary: point.weeklySummary,
            weeklyStart: dateAtDay(Math.max(startDay, day(point.weeklyStart))),
            weeklyEnd: dateAtDay(Math.min(endDay, day(point.weeklyEnd))),
            monthlySummary: point.monthlySummary,
          })
        }
        if (visibleActualDates.size === 1) {
          const onlyDate = visibleActualDates.values().next().value
          return sourceActuals.filter(
            (sourcePoint) => sourcePoint.date === onlyDate,
          )
        }
        return [
          {
            ...point,
            date: dateAtDay(
              Math.max(startDay, Math.min(endDay, day(point.date))),
            ),
          },
        ]
      }
      return inRange(point.date) ? [point] : []
    }),
  }))
  // Hidden members still define dates and axis bounds; only rendered content
  // and interaction targets are filtered so comparisons do not jump.
  const renderedSeries = visibleSeries.filter(
    (item) => !hiddenSeriesIds?.has(item.id),
  )
  const rangeSummaryInputs = [
    ...(points.length
      ? [
          {
            label: rangeSummaryLabel,
            points: visiblePoints.filter(
              (point) => !point.estimated && !point.weeklySummary,
            ),
          },
        ]
      : []),
    ...sourceSeries
      .filter((item) => !hiddenSeriesIds?.has(item.id))
      .map((item) => ({
        label: item.rangeLabel ?? item.title ?? item.id,
        points: item.points.filter(
          (point) =>
            !point.estimated && !point.weeklySummary && inRange(point.date),
        ),
      })),
  ]
  const rangeSummaryRows = rangeSummaryInputs.map(({ label, points }) => {
    const sorted = [...points].sort((a, b) => a.date.localeCompare(b.date))
    const first = sorted[0]
    const latest = sorted.at(-1)
    return {
      label,
      first,
      latest,
      changeKg:
        first && latest && first.date !== latest.date
          ? Math.round((latest.value - first.value) * 100) / 100
          : null,
    }
  })
  const extremeSeriesPointIds = new Set<string>()
  if (labelSeriesExtremesOnly) {
    visibleSeries.forEach((item) => {
      const actualPoints = item.points.filter((point) => !point.estimated)
      if (!actualPoints.length) return
      const values = actualPoints.map((point) => point.value)
      const minimumIndex = values.indexOf(Math.min(...values))
      const maximumIndex = values.indexOf(Math.max(...values))
      extremeSeriesPointIds.add(
        `series:${item.id}:${actualPoints[minimumIndex].date}:${item.points.indexOf(actualPoints[minimumIndex])}`,
      )
      if (values[minimumIndex] !== values[maximumIndex])
        extremeSeriesPointIds.add(
          `series:${item.id}:${actualPoints[maximumIndex].date}:${item.points.indexOf(actualPoints[maximumIndex])}`,
        )
    })
  }
  const visibleLines = lines.flatMap((line) => {
    const lineStart = day(line.from.date)
    const lineEnd = day(line.to.date)
    const low = Math.min(lineStart, lineEnd)
    const high = Math.max(lineStart, lineEnd)
    const clippedStart = Math.max(startDay, low)
    const clippedEnd = Math.min(endDay, high)
    if (clippedStart > clippedEnd) return []
    const valueAt = (value: number) => {
      const fraction =
        lineEnd === lineStart ? 0 : (value - lineStart) / (lineEnd - lineStart)
      return line.from.value + fraction * (line.to.value - line.from.value)
    }
    return [
      {
        ...line,
        from: { date: dateAtDay(clippedStart), value: valueAt(clippedStart) },
        to: { date: dateAtDay(clippedEnd), value: valueAt(clippedEnd) },
      },
    ]
  })
  const tooltipTargets = [
    ...visiblePoints.map((point, index) => ({
      id: `point:${point.date}:${index}`,
      point,
      seriesId: undefined as string | undefined,
    })),
    ...renderedSeries.flatMap((item) =>
      item.points.map((point, index) => ({
        id: `series:${item.id}:${point.date}:${index}`,
        point,
        seriesId: item.id,
      })),
    ),
  ]
  useEffect(() => {
    const isHiddenSeriesPoint = (pointId: string | null) =>
      pointId !== null &&
      Array.from(hiddenSeriesIds ?? []).some((seriesId) =>
        pointId.startsWith(`series:${seriesId}:`),
      )
    if (selectedPoint && isHiddenSeriesPoint(selectedPoint.id))
      setSelectedPoint(null)
    if (isHiddenSeriesPoint(hoveredPointId)) setHoveredPointId(null)
    if (isHiddenSeriesPoint(focusedPointId)) setFocusedPointId(null)
  }, [selectedPoint, hoveredPointId, focusedPointId, hiddenSeriesIds])
  const visiblePointId = selectedPoint?.id ?? hoveredPointId
  const highlightedPointId = visiblePointId ?? focusedPointId
  const visibleActivePoint = visiblePointId
    ? tooltipTargets.find((target) => target.id === visiblePointId)
    : undefined
  const activePointId = visibleActivePoint?.id
  useLayoutEffect(() => {
    if (!activePointId) {
      setTooltipLeft(null)
      return
    }
    const popover = pointDetailsRef.current
    const frame = popover?.parentElement
    const marker = Array.from(
      plotRef.current?.querySelectorAll<SVGCircleElement>(
        '[data-chart-point-id]',
      ) ?? [],
    ).find((point) => point.dataset.chartPointId === activePointId)
    if (!popover || !frame || !marker) {
      setTooltipLeft(null)
      return
    }
    const updatePosition = () => {
      const frameBounds = frame.getBoundingClientRect()
      const markerBounds = marker.getBoundingClientRect()
      const popoverWidth = popover.getBoundingClientRect().width
      if (!frameBounds.width || !popoverWidth) {
        setTooltipLeft(null)
        return
      }
      const anchorX =
        markerBounds.left + markerBounds.width / 2 - frameBounds.left
      const maxLeft = Math.max(0, frameBounds.width - popoverWidth)
      const nextLeft = Math.max(
        0,
        Math.min(maxLeft, anchorX - popoverWidth / 2),
      )
      setTooltipLeft((current) =>
        current !== null && Math.abs(current - nextLeft) < 0.5
          ? current
          : nextLeft,
      )
    }
    updatePosition()
    const observer =
      typeof ResizeObserver === 'undefined'
        ? null
        : new ResizeObserver(updatePosition)
    observer?.observe(frame)
    observer?.observe(popover)
    window.addEventListener('resize', updatePosition)
    return () => {
      observer?.disconnect()
      window.removeEventListener('resize', updatePosition)
    }
  }, [activePointId, selectedRange, selectedPreset, expandedWeeks])
  const touchNavigationEnabled = touchDateNavigation && lastDay > firstDay
  useChartTouchRange(plotRef, touchSurfaceRef, touchNavigationEnabled, {
    range: { start: startDay, end: endDay },
    bounds: { start: firstDay, end: lastDay },
    onChange: (range) => {
      setSelectedRange(range)
      setSelectedPreset('custom')
    },
    onGestureStart: () => {
      setHoveredPointId(null)
      setFocusedPointId(null)
      setSelectedPoint(null)
    },
  })
  if (!plotted.length) return null
  let yMinimum = min
  let yMaximum = max
  if (!fullRange) {
    const viewValues = [
      ...(personalSourcePoints
        ?.filter((point) => inRange(point.date))
        .map((point) => point.value) ?? []),
      ...visiblePoints.map((point) => point.value),
      ...visibleSeries.flatMap((item) =>
        item.points.map((point) => point.value),
      ),
      ...(!adaptiveWeightTicks
        ? visibleLines.flatMap((line) => [line.from.value, line.to.value])
        : []),
      ...(includeZero ? [0] : []),
    ]
    if (viewValues.length) {
      const low = Math.min(...viewValues)
      const high = Math.max(...viewValues)
      const padding = Math.max(paddingMinimum, (high - low) * paddingRatio)
      yMinimum = Math.floor((low - padding) * 2) / 2
      yMaximum = Math.ceil((high + padding) * 2) / 2
      if (floorAtZero) yMinimum = Math.max(0, yMinimum)
      if (yMaximum <= yMinimum) yMaximum = yMinimum + 1
    }
  }
  const visibleWeightValues = [
    ...(personalSourcePoints
      ?.filter((point) => inRange(point.date))
      .map((point) => point.value) ?? []),
    ...visiblePoints.map((point) => point.value),
    ...visibleSeries.flatMap((item) => item.points.map((point) => point.value)),
  ]
  const useFiveKgTicks =
    adaptiveWeightTicks &&
    visibleWeightValues.length > 0 &&
    Math.max(...visibleWeightValues) - Math.min(...visibleWeightValues) > 8
  if (useFiveKgTicks) {
    yMinimum = Math.floor(yMinimum / 5) * 5
    yMaximum = Math.ceil(yMaximum / 5) * 5
    if (yMaximum <= yMinimum) yMaximum = yMinimum + 5
  }
  const tickStep = useFiveKgTicks
    ? 5
    : Math.max(
        1,
        Math.ceil((yMaximum - yMinimum) / (compactLayout ? 8 : maxTicks)),
      )
  const firstTick = Math.ceil(yMinimum / tickStep) * tickStep
  const ticks = Array.from(
    {
      length: Math.max(
        0,
        Math.floor((yMaximum - firstTick + Number.EPSILON) / tickStep) + 1,
      ),
    },
    (_, index) => firstTick + index * tickStep,
  )
  const viewBoxParts = chartViewBox.trim().split(/\s+/).map(Number)
  const viewBoxWidth = viewBoxParts[2] || 760
  const viewBoxHeight = viewBoxParts[3] || 266
  if (compactLayout) {
    chartRight = viewBoxWidth - sharedChartTheme.plot.compactRightInset
  } else if (useOverviewPresentation) {
    chartRight = viewBoxWidth - (760 - sharedChartTheme.plot.right)
  }
  const plotBottom = viewBoxHeight - sharedChartTheme.plot.bottomInset
  const axisTitleX = useOverviewPresentation
    ? compactLayout
      ? 8
      : 15
    : chartLeft
  const axisTitleY = useOverviewPresentation ? (chartTop + plotBottom) / 2 : 17
  const y = (value: number) =>
    plotBottom -
    ((value - yMinimum) / (yMaximum - yMinimum)) * (plotBottom - chartTop)
  const chartValueLabelPositions = new Map(
    layoutChartValueLabels(
      [
        ...renderedSeries.flatMap((item) =>
          item.points.flatMap((point, index) =>
            point.label &&
            (!labelSeriesExtremesOnly ||
              extremeSeriesPointIds.has(
                `series:${item.id}:${point.date}:${index}`,
              ))
              ? [
                  {
                    id: `series:${item.id}:${point.date}:${index}`,
                    x: seriesLabelX(point),
                    pointY: y(point.value),
                    text: point.label,
                  },
                ]
              : [],
          ),
        ),
        ...visiblePoints.flatMap((point, index) =>
          point.label &&
          (!labelExtremesOnly ||
            extremeLabelPointIds.has(`point:${point.date}:${index}`))
            ? [
                {
                  id: `point:${point.date}:${index}`,
                  x: pointLabelX(point),
                  pointY: y(point.value),
                  text: point.label,
                },
              ]
            : [],
        ),
      ],
      viewBoxWidth,
      viewBoxHeight,
      valueLabelCharacterWidth,
      valueLabelFontSize,
    ).map(({ id, x: labelX, y: labelY }) => [id, { x: labelX, y: labelY }]),
  )
  const valueLabelPosition = (
    pointId: string,
    pointX: number,
    pointY: number,
  ) => chartValueLabelPositions.get(pointId) ?? { x: pointX, y: pointY - 12 }
  const renderedLines = visibleLines
    .filter(
      (line) =>
        line.kind === 'trend' &&
        (!line.seriesId || !hiddenSeriesIds?.has(line.seriesId)),
    )
    .flatMap((line) => {
      if (!compactOlderHistory) return [line]
      const from = day(line.from.date)
      const to = day(line.to.date)
      const samples = displaySlots
        .filter((slot) => slot.end >= from && slot.start <= to)
        .map((slot) => {
          const date = Math.max(from, Math.min(to, (slot.start + slot.end) / 2))
          return {
            date: dateAtDay(Math.floor(date)),
            value:
              line.from.value +
              (to === from ? 0 : (date - from) / (to - from)) *
                (line.to.value - line.from.value),
          }
        })
      return samples.slice(1).map((sample, index) => ({
        ...line,
        id: `${line.id}-slot-${index}`,
        from: samples[index],
        to: sample,
      }))
    })
  const minorTicks = useFiveKgTicks
    ? Array.from(
        { length: Math.max(0, Math.ceil(yMaximum - yMinimum) - 1) },
        (_, index) => yMinimum + index + 1,
      ).filter((value) => value < yMaximum && value % 5 !== 0)
    : []
  const tooltipPosition = visibleActivePoint
    ? {
        x: x(visibleActivePoint.point.date),
        y: y(visibleActivePoint.point.value),
      }
    : null
  const tooltipAlignment = tooltipPosition
    ? tooltipPosition.x < chartLeft + (compactLayout ? 56 : 110)
      ? 'start'
      : tooltipPosition.x > chartRight - (compactLayout ? 56 : 110)
        ? 'end'
        : 'center'
    : 'center'
  const tooltipTransform = `translate(${tooltipAlignment === 'start' ? '0' : tooltipAlignment === 'end' ? '-100%' : '-50%'}, ${tooltipPosition && tooltipPosition.y < chartTop + 52 ? '10px' : 'calc(-100% - 10px)'})`
  const tooltipVerticalTransform =
    tooltipPosition && tooltipPosition.y < chartTop + 52
      ? '10px'
      : 'calc(-100% - 10px)'
  const activePointCanEdit = Boolean(
    visibleActivePoint &&
    !visibleActivePoint.point.weeklySummary &&
    (canEditPoint
      ? canEditPoint(visibleActivePoint.point, visibleActivePoint.seriesId)
      : onPointActivate),
  )
  const nearestTarget = (
    event: { clientX: number; clientY: number },
    id: string,
  ) => {
    const fallback = tooltipTargets.find((target) => target.id === id)
    const plot = plotRef.current
    if (!compactOlderHistory || !plot || (!event.clientX && !event.clientY))
      return fallback
    const bounds = plot.getBoundingClientRect()
    const distance = (target: (typeof tooltipTargets)[number]) =>
      Math.hypot(
        bounds.left +
          (x(target.point.date) * bounds.width) / viewBoxWidth -
          event.clientX,
        bounds.top +
          (y(target.point.value) * bounds.height) / viewBoxHeight -
          event.clientY,
      )
    return tooltipTargets.reduce(
      (best, target) =>
        !best || distance(target) < distance(best) ? target : best,
      fallback,
    )
  }
  const setPointSource = (
    event: ReactPointerEvent<SVGCircleElement>,
    id: string,
  ) => {
    setHoveredPointId(nearestTarget(event, id)?.id ?? id)
  }
  const selectTouchPoint = (
    event: ReactPointerEvent<SVGCircleElement>,
    id: string,
  ) => {
    if (event.pointerType === 'touch')
      selectPoint(nearestTarget(event, id)?.id ?? id, 'touch')
  }
  const compactDateTickCount = Math.min(
    sharedChartTheme.dates.compactMaximumTicks,
    Math.ceil(span / sharedChartTheme.dates.compactIntervalDays) + 1,
  )
  const weeklyDates = Array.from(
    {
      length: span
        ? Math.floor(span / sharedChartTheme.dates.weeklyIntervalDays) + 1
        : 1,
    },
    (_, index) => startDay + index * sharedChartTheme.dates.weeklyIntervalDays,
  )
  const weeklyTickDistance = span
    ? ((chartRight - chartLeft) * sharedChartTheme.dates.weeklyIntervalDays) /
      span
    : Infinity
  const minimumDateLabelGap =
    chartAxisTickPx *
      sharedChartTheme.dates.averageGlyphWidthEm *
      sharedChartTheme.dates.labelCharacters *
      sharedChartTheme.dates.edgeLabelWidthMultiplier +
    sharedChartTheme.dates.labelGapPx
  const weeklyTickStride = Math.max(
    1,
    Math.ceil(minimumDateLabelGap / weeklyTickDistance),
  )
  const slotTickStride = Math.max(
    1,
    Math.ceil(
      minimumDateLabelGap /
        ((chartRight - chartLeft) / Math.max(1, displaySlots.length)),
    ),
  )
  const dates = compactOlderHistory
    ? displaySlots
        .filter(
          (_, index) =>
            index %
              (sparseLabels
                ? Math.max(slotTickStride, Math.ceil(displaySlots.length / 4))
                : slotTickStride) ===
            0,
        )
        .map((slot) => Math.max(startDay, slot.start))
    : compactLayout
      ? Array.from({ length: span ? compactDateTickCount : 1 }, (_, index) =>
          compactDateTickCount === 1
            ? startDay
            : Math.round(
                startDay + (span * index) / (compactDateTickCount - 1),
              ),
        ).filter((date, index, allDates) => allDates.indexOf(date) === index)
      : weeklyDates.filter((_, index) => index % weeklyTickStride === 0)
  const visibleCount =
    visiblePoints.filter((point) => !point.estimated).length +
    sourceSeries.reduce(
      (sum, item) =>
        sum +
        item.points.filter((point) => !point.estimated && inRange(point.date))
          .length,
      0,
    )
  const totalCount =
    points.filter((point) => !point.estimated).length +
    sourceSeries.reduce(
      (sum, item) =>
        sum + item.points.filter((point) => !point.estimated).length,
      0,
    )
  const chartTitle = fullRange
    ? title
    : `${title}. ${compactOlderHistory ? 'Range contains' : 'Showing'} ${visibleCount} of ${totalCount} recorded entries from ${formatChartDate(dateAtDay(startDay))} to ${formatChartDate(dateAtDay(endDay))}.`
  const selectedRangeLabel =
    selectedPreset === '1w'
      ? 'Last 7 days'
      : selectedPreset === '2w'
        ? 'Last 14 days'
        : selectedPreset === '1m'
          ? 'Last month'
          : selectedPreset === '3m'
            ? 'Last 3 months'
            : selectedPreset === 'custom'
              ? 'Selected dates'
              : 'All recorded dates'
  const lastSlot = fullSlots.at(-1)
  const slotRangeLimit =
    fullSlots.length -
    (lastSlot ? 0.5 / (lastSlot.end - lastSlot.start + 1) : 0.5)
  const rangePercent = (value: number) => {
    if (compactOlderHistory) {
      const index = slotIndex(fullSlots, value)
      const slot = fullSlots[index]
      const origin = 0.5 / (fullSlots[0].end - fullSlots[0].start + 1)
      const limit = slotRangeLimit
      const position =
        index + (value - slot.start + 0.5) / (slot.end - slot.start + 1)
      return limit === origin
        ? 0
        : ((position - origin) / (limit - origin)) * 100
    }
    return lastDay === firstDay
      ? 0
      : ((value - firstDay) / (lastDay - firstDay)) * 100
  }
  const plotStartPercent = (chartLeft / viewBoxWidth) * 100
  const plotWidthPercent = ((chartRight - chartLeft) / viewBoxWidth) * 100
  const setThumbValue = (thumb: 'start' | 'end', value: number) => {
    if (thumb === 'start') {
      setSelectedRange({ start: Math.min(value, endDay), end: endDay })
    } else {
      setSelectedRange({ start: startDay, end: Math.max(value, startDay) })
    }
    const nextStart = thumb === 'start' ? Math.min(value, endDay) : startDay
    const nextEnd = thumb === 'end' ? Math.max(value, startDay) : endDay
    setSelectedPreset(
      nextStart === firstDay && nextEnd === lastDay ? 'all' : 'custom',
    )
  }
  const presetClass = (selected: boolean) =>
    `${sharedChartTheme.rangePreset.baseClass} ${selected ? sharedChartTheme.rangePreset.selectedClass : sharedChartTheme.rangePreset.idleClass}`
  const choosePreset = (preset: typeof selectedPreset, start: number) => {
    setSelectedPreset(preset)
    setSelectedRange({ start, end: lastDay })
  }
  const moveThumbFromPointer = (thumb: 'start' | 'end', clientX: number) => {
    const bounds = rangeTrackRef.current?.getBoundingClientRect()
    if (!bounds || lastDay === firstDay) return
    const usableWidth = Math.max(1, bounds.width)
    const percent = Math.max(
      0,
      Math.min(1, (clientX - bounds.left) / usableWidth),
    )
    if (compactOlderHistory) {
      const origin = 0.5 / (fullSlots[0].end - fullSlots[0].start + 1)
      const limit = slotRangeLimit
      const position = origin + percent * (limit - origin)
      const index = Math.min(fullSlots.length - 1, Math.floor(position))
      const slot = fullSlots[index]
      setThumbValue(
        thumb,
        Math.min(
          slot.end,
          slot.start +
            Math.floor((position - index) * (slot.end - slot.start + 1)),
        ),
      )
    } else
      setThumbValue(
        thumb,
        Math.round(firstDay + percent * (lastDay - firstDay)),
      )
  }
  const renderThumb = (thumb: 'start' | 'end') => {
    const isStart = thumb === 'start'
    const value = isStart ? startDay : endDay
    const thumbMin = isStart ? firstDay : startDay
    const thumbMax = isStart ? endDay : lastDay
    return (
      <button
        id={`${rangeId}-${thumb}`}
        key={thumb}
        type="button"
        role="slider"
        aria-label={isStart ? 'Visible range start' : 'Visible range end'}
        aria-valuemin={thumbMin}
        aria-valuemax={thumbMax}
        aria-valuenow={value}
        aria-valuetext={formatChartDate(dateAtDay(value))}
        aria-orientation="horizontal"
        disabled={firstDay === lastDay}
        className={`date-range-handle date-range-handle-${thumb}`}
        style={{ left: `${rangePercent(value)}%` }}
        onPointerDown={(event) => {
          event.currentTarget.setPointerCapture(event.pointerId)
          moveThumbFromPointer(thumb, event.clientX)
        }}
        onPointerMove={(event) => {
          if (event.currentTarget.hasPointerCapture(event.pointerId))
            moveThumbFromPointer(thumb, event.clientX)
        }}
        onKeyDown={(event) => {
          const step = event.shiftKey ? 7 : 1
          let nextValue: number | null = null
          if (event.key === 'ArrowLeft' || event.key === 'ArrowDown')
            nextValue = value - step
          else if (event.key === 'ArrowRight' || event.key === 'ArrowUp')
            nextValue = value + step
          else if (event.key === 'PageDown') nextValue = value - 7
          else if (event.key === 'PageUp') nextValue = value + 7
          else if (event.key === 'Home') nextValue = thumbMin
          else if (event.key === 'End') nextValue = thumbMax
          if (nextValue !== null) {
            event.preventDefault()
            setThumbValue(
              thumb,
              Math.max(thumbMin, Math.min(thumbMax, nextValue)),
            )
          }
        }}
      />
    )
  }
  return (
    <div
      className={chartFrameClassName}
      onKeyDown={(event) => {
        if (event.key !== 'Escape' || !selectedPoint) return
        event.preventDefault()
        event.stopPropagation()
        restorePointFocusRef.current = selectedPoint.id
        setSelectedPoint(null)
        setHoveredPointId(null)
      }}
    >
      <div
        role="group"
        aria-label="Chart date range controls"
        ref={rangeControlsRef}
        style={
          compactOlderHistory && expandedWeeks.size > 0
            ? { top: 'calc(var(--group-navigation-height, 0px) + 8px)' }
            : undefined
        }
        className={`${useOverviewPresentation ? 'group-overview-chart-controls' : 'w-full text-sm'} ${compactOlderHistory && expandedWeeks.size > 0 ? 'sticky z-20 rounded-lg bg-panel py-2 shadow-panel' : ''}`}
      >
        {useOverviewPresentation ? (
          <h2
            className="group-overview-chart-heading"
            id={compactOverviewHeadingId}
          >
            {compactOverviewTitle}
          </h2>
        ) : null}
        <div
          role="group"
          className={`${useOverviewPresentation ? '' : sharedChartTheme.spacing.quickRangesBottomClass} flex flex-wrap items-center ${useOverviewPresentation ? 'group-overview-quick-ranges' : `w-full ${sharedChartTheme.spacing.quickRangesGapClass} ${compactLayout ? 'justify-center' : ''}`}`}
          aria-label="Quick date ranges"
          style={
            useOverviewPresentation || compactLayout
              ? undefined
              : { paddingLeft: `${plotStartPercent}%` }
          }
        >
          {!useOverviewPresentation ? (
            <span
              className={`${compactLayout ? 'w-full text-center' : 'mr-1'} font-semibold text-ink`}
            >
              Date range
            </span>
          ) : null}
          <button
            type="button"
            aria-label="Show last 1 week"
            aria-pressed={selectedPreset === '1w'}
            disabled={firstDay === lastDay}
            onClick={() => choosePreset('1w', oneWeekStart)}
            className={presetClass(selectedPreset === '1w')}
          >
            <span
              className={
                useOverviewPresentation
                  ? 'group-overview-range-label'
                  : undefined
              }
            >
              1W
            </span>
          </button>
          <button
            type="button"
            aria-label="Show last 2 weeks"
            aria-pressed={selectedPreset === '2w'}
            disabled={firstDay === lastDay}
            onClick={() => choosePreset('2w', twoWeekStart)}
            className={presetClass(selectedPreset === '2w')}
          >
            <span
              className={
                useOverviewPresentation
                  ? 'group-overview-range-label'
                  : undefined
              }
            >
              2W
            </span>
          </button>
          <button
            type="button"
            aria-label="Show last 1 month"
            aria-pressed={selectedPreset === '1m'}
            disabled={firstDay === lastDay}
            onClick={() => choosePreset('1m', oneMonthStart)}
            className={presetClass(selectedPreset === '1m')}
          >
            <span
              className={
                useOverviewPresentation
                  ? 'group-overview-range-label'
                  : undefined
              }
            >
              1M
            </span>
          </button>
          <button
            type="button"
            aria-label="Show last 3 months"
            aria-pressed={selectedPreset === '3m'}
            disabled={firstDay === lastDay}
            onClick={() => choosePreset('3m', threeMonthStart)}
            className={presetClass(selectedPreset === '3m')}
          >
            <span
              className={
                useOverviewPresentation
                  ? 'group-overview-range-label'
                  : undefined
              }
            >
              3M
            </span>
          </button>
          <button
            type="button"
            aria-label="Show all dates"
            aria-pressed={selectedPreset === 'all'}
            disabled={selectedPreset === 'all'}
            onClick={() => choosePreset('all', firstDay)}
            className={presetClass(selectedPreset === 'all')}
          >
            <span
              className={
                useOverviewPresentation
                  ? 'group-overview-range-label'
                  : undefined
              }
            >
              All
            </span>
          </button>
        </div>
        {compactOlderHistory && expandedWeeks.size > 0 ? (
          <button
            type="button"
            className={`${presetClass(true)} ${useOverviewPresentation ? 'group-overview-history-collapse' : 'min-h-11 w-full px-3 sm:w-auto'}`}
            onClick={() => {
              setExpandedWeeks(new Set())
              setSelectedPoint(null)
              setHoveredPointId(null)
              setRestoreWeeklyFocus(true)
            }}
          >
            {mobileHistory ? 'Collapse history' : 'Back to weekly averages'}
          </button>
        ) : null}
      </div>
      {showRangeSummary && rangeSummaryRows.length ? (
        <div
          className={`${useOverviewPresentation ? 'mt-1' : 'mt-2'} flex flex-wrap gap-x-3 gap-y-1 text-xs leading-4 text-ink-muted`}
          data-chart-range-summary
          role="status"
          aria-label="Actual record change in selected chart range"
        >
          {rangeSummaryRows.map(({ label, first, latest, changeKg }) => (
            <span
              className="min-w-0"
              data-range-summary-member={label}
              key={label}
            >
              <span className="font-semibold text-ink">{label}:</span>{' '}
              {changeKg === null
                ? first
                  ? `1 actual record · ${formatChartDate(first.date)}`
                  : `No actual records · ${formatChartDate(dateAtDay(startDay))}–${formatChartDate(dateAtDay(endDay))}`
                : `${formatSignedChange(changeKg)} actual · ${formatChartDate(first!.date)}–${formatChartDate(latest!.date)}`}
            </span>
          ))}
        </div>
      ) : null}
      <div
        ref={touchSurfaceRef}
        data-chart-touch-surface={touchNavigationEnabled || undefined}
        className="relative"
        style={touchNavigationEnabled ? { touchAction: 'pan-y' } : undefined}
        onPointerLeave={() => {
          setHoveredPointId(null)
        }}
      >
        <svg
          ref={plotRef}
          role="img"
          aria-label={chartTitle}
          aria-description={
            typeof description === 'string' ? description : undefined
          }
          className={chartClassName}
          viewBox={chartViewBox}
          data-chart-plot-left={chartLeft}
          data-chart-plot-right={chartRight}
          data-chart-plot-top={chartTop}
          data-chart-plot-bottom={plotBottom}
        >
          <title>{title}</title>
          <desc>{description}</desc>
          <text
            x={axisTitleX}
            y={axisTitleY}
            transform={
              useOverviewPresentation
                ? `rotate(-90 ${axisTitleX} ${axisTitleY})`
                : undefined
            }
            className={`chart-axis-title ${useOverviewPresentation ? 'group-overview-axis-title' : ''}`}
            style={{ fontSize: `${sharedChartTheme.axisTitlePx}px` }}
          >
            {yLabel}
          </text>
          {minorTicks.map((value) => (
            <line
              key={value}
              data-chart-minor-tick={value}
              aria-hidden="true"
              x1={chartLeft}
              x2={chartRight}
              y1={y(value)}
              y2={y(value)}
              stroke="var(--color-line, #cbd5e1)"
              strokeWidth="0.75"
              opacity="0.45"
            />
          ))}
          {ticks.map((value) => (
            <g key={value} data-chart-tick={value}>
              <line
                x1={chartLeft}
                x2={chartRight}
                y1={y(value)}
                y2={y(value)}
                stroke="var(--color-line, #cbd5e1)"
              />
              <text
                x={chartLeft - 10}
                y={y(value) + 4}
                textAnchor="end"
                className="chart-axis-tick"
                style={{ fontSize: `${chartAxisTickPx}px` }}
              >
                {format(value)}
              </text>
            </g>
          ))}
          {renderedLines.map((line) => {
            return (
              <line
                key={line.id}
                data-series="derived-trend"
                data-chart-line-kind={line.kind}
                data-chart-series-id={line.seriesId}
                data-chart-trend=""
                x1={x(line.from.date)}
                y1={y(line.from.value)}
                x2={x(line.to.date)}
                y2={y(line.to.value)}
                stroke={line.color}
                strokeWidth="2"
                opacity={sharedChartTheme.trendOpacity}
              >
                {line.title ? <title>{line.title}</title> : null}
              </line>
            )
          })}
          {visiblePoints.slice(1).map((point, index) => {
            const previous = visiblePoints[index]
            return (
              <path
                key={`${previous.date}-${point.date}`}
                data-series={
                  previous.estimated || point.estimated
                    ? 'estimated-connection'
                    : 'recorded-connection'
                }
                d={`M ${x(previous.date)} ${y(previous.value)} L ${x(point.date)} ${y(point.value)}`}
                fill="none"
                stroke="var(--chart-recorded, #087756)"
                strokeWidth="3"
                strokeLinejoin="round"
              />
            )
          })}
          {renderedSeries.map((item) => (
            <g key={item.id}>
              {item.points.slice(1).map((point, index) => {
                const previous = item.points[index]
                const connected =
                  point.weeklySummary ||
                  previous.weeklySummary ||
                  item.connectGaps ||
                  day(point.date) - day(previous.date) === 1
                if (!connected) return null
                const estimated = previous.estimated || point.estimated
                return (
                  <path
                    key={`line-${previous.date}-${point.date}`}
                    data-chart-series-id={item.id}
                    data-series={
                      point.weeklySummary || previous.weeklySummary
                        ? 'weekly-summary-connection'
                        : estimated
                          ? 'estimated-connection'
                          : 'recorded-connection'
                    }
                    d={`M ${x(previous.date)} ${y(previous.value)} L ${x(point.date)} ${y(point.value)}`}
                    fill="none"
                    stroke={item.color}
                    strokeWidth="3"
                    strokeLinejoin="round"
                    strokeDasharray={item.dashed ? '5 3' : undefined}
                  >
                    {item.title ? <title>{item.title}</title> : null}
                  </path>
                )
              })}
              {item.points
                .map((point, index) => ({ point, index }))
                .sort(
                  (a, b) =>
                    Number(Boolean(b.point.estimated)) -
                    Number(Boolean(a.point.estimated)),
                )
                .map(({ point, index }) => {
                  const pointId = `series:${item.id}:${point.date}:${index}`
                  const labelPosition = valueLabelPosition(
                    pointId,
                    seriesLabelX(point),
                    y(point.value),
                  )
                  const showSeriesLabel =
                    !sparseLabels &&
                    (!labelSeriesExtremesOnly ||
                      extremeSeriesPointIds.has(pointId))
                  return (
                    <g key={`${point.date}-${index}`}>
                      {point.monthlySummary ? (
                        <rect
                          x={x(point.date) - summaryMarkerRadius}
                          y={y(point.value) - summaryMarkerRadius}
                          width={summaryMarkerRadius * 2}
                          height={summaryMarkerRadius * 2}
                          rx="3"
                          fill={item.color}
                          stroke={item.color}
                          strokeWidth="2"
                          aria-hidden="true"
                          pointerEvents="none"
                          data-visual-marker="monthly"
                        />
                      ) : compactOlderHistory ? (
                        <circle
                          cx={x(point.date)}
                          cy={y(point.value)}
                          r={point.weeklySummary ? summaryMarkerRadius : 3}
                          fill={
                            point.estimated
                              ? 'var(--color-panel, white)'
                              : item.color
                          }
                          stroke={item.color}
                          strokeWidth="2"
                          aria-hidden="true"
                          pointerEvents="none"
                          data-visual-marker={
                            point.weeklySummary ? 'weekly' : 'daily'
                          }
                        />
                      ) : null}
                      {highlightedPointId === pointId ? (
                        <circle
                          cx={x(point.date)}
                          cy={y(point.value)}
                          r={point.weeklySummary ? 11 : 7}
                          fill="none"
                          stroke={item.color}
                          strokeWidth="1.5"
                          opacity="0.55"
                          aria-hidden="true"
                          pointerEvents="none"
                          data-point-highlight
                        />
                      ) : null}
                      <circle
                        cx={x(point.date)}
                        cy={y(point.value)}
                        r={compactOlderHistory ? 22.1 / pointScale : 5}
                        fill={
                          compactOlderHistory
                            ? 'transparent'
                            : point.estimated
                              ? 'var(--color-panel, white)'
                              : item.color
                        }
                        stroke={
                          compactOlderHistory
                            ? 'transparent'
                            : point.estimated
                              ? item.color
                              : 'var(--color-panel, white)'
                        }
                        strokeWidth="2"
                        data-point-kind={
                          point.monthlySummary
                            ? 'monthly-summary'
                            : point.weeklySummary
                              ? 'weekly-summary'
                              : point.estimated
                                ? 'estimated'
                                : 'recorded'
                        }
                        data-weekly-summary={point.weeklySummary}
                        data-series-id={item.id}
                        data-chart-point-id={pointId}
                        opacity={point.estimated ? 0.72 : 1}
                        data-date={point.date}
                        data-value={point.value}
                        aria-label={point.markerLabel}
                        aria-describedby={
                          visiblePointId === pointId ? tooltipId : undefined
                        }
                        aria-controls={
                          visiblePointId === pointId
                            ? pointDetailsId
                            : undefined
                        }
                        aria-expanded={selectedPoint?.id === pointId}
                        role="button"
                        tabIndex={0}
                        style={{ outline: 'none' }}
                        data-chart-point
                        onPointerEnter={(event) =>
                          setPointSource(event, pointId)
                        }
                        onPointerDown={(event) =>
                          selectTouchPoint(event, pointId)
                        }
                        onFocus={() => {
                          setFocusedPointId(pointId)
                          if (suppressPointFocusSelectionRef.current) {
                            suppressPointFocusSelectionRef.current = false
                            return
                          }
                          selectPoint(pointId, 'focus')
                        }}
                        onBlur={() =>
                          setFocusedPointId((current) =>
                            current === pointId ? null : current,
                          )
                        }
                        onKeyDown={(event) => {
                          if (event.key === 'Enter' || event.key === ' ') {
                            event.preventDefault()
                            selectPoint(pointId, 'focus', true)
                          }
                        }}
                        onClick={(event) => {
                          const target = nearestTarget(event, pointId)
                          selectPoint(target?.id ?? pointId, 'pointer')
                        }}
                      >
                        <title>{point.title}</title>
                      </circle>
                      {point.label && showSeriesLabel ? (
                        <text
                          x={labelPosition.x}
                          y={labelPosition.y}
                          textAnchor="middle"
                          className="chart-value"
                          fontSize={valueLabelFontSize}
                          fontWeight="700"
                          data-chart-series-id={item.id}
                          data-date={point.date}
                          data-value={point.value}
                        >
                          {point.label}
                        </text>
                      ) : null}
                    </g>
                  )
                })}
            </g>
          ))}
          {visiblePoints
            .map((point, index) => ({ point, index }))
            .sort(
              (a, b) =>
                Number(Boolean(b.point.estimated)) -
                Number(Boolean(a.point.estimated)),
            )
            .map(({ point, index }) => {
              const pointId = `point:${point.date}:${index}`
              const labelPosition = valueLabelPosition(
                pointId,
                pointLabelX(point),
                y(point.value),
              )
              return (
                <g key={`${point.date}-${index}`}>
                  {highlightedPointId === pointId ? (
                    <circle
                      cx={x(point.date)}
                      cy={y(point.value)}
                      r="8"
                      fill="none"
                      stroke="var(--chart-recorded, #087756)"
                      strokeWidth="1.5"
                      opacity="0.55"
                      aria-hidden="true"
                      pointerEvents="none"
                      data-point-highlight
                    />
                  ) : null}
                  <circle
                    tabIndex={0}
                    cx={x(point.date)}
                    cy={y(point.value)}
                    r="5"
                    data-chart-point-id={pointId}
                    data-date={point.date}
                    data-weight-kg={point.value}
                    fill={
                      point.estimated
                        ? 'var(--color-panel, white)'
                        : 'var(--chart-recorded, #087756)'
                    }
                    stroke={
                      point.estimated
                        ? 'var(--chart-recorded, #087756)'
                        : 'var(--color-panel)'
                    }
                    strokeWidth="2"
                    data-point-kind={point.estimated ? 'estimated' : 'recorded'}
                    opacity={point.estimated ? 0.72 : 1}
                    aria-label={point.markerLabel ?? 'Recorded weight point'}
                    aria-describedby={
                      visiblePointId === pointId ? tooltipId : undefined
                    }
                    aria-controls={
                      visiblePointId === pointId ? pointDetailsId : undefined
                    }
                    aria-expanded={selectedPoint?.id === pointId}
                    role="button"
                    style={{ outline: 'none' }}
                    data-chart-point
                    onPointerEnter={(event) => setPointSource(event, pointId)}
                    onPointerDown={(event) => selectTouchPoint(event, pointId)}
                    onFocus={() => {
                      setFocusedPointId(pointId)
                      if (suppressPointFocusSelectionRef.current) {
                        suppressPointFocusSelectionRef.current = false
                        return
                      }
                      selectPoint(pointId, 'focus')
                    }}
                    onBlur={() =>
                      setFocusedPointId((current) =>
                        current === pointId ? null : current,
                      )
                    }
                    onKeyDown={(event) => {
                      if (event.key === 'Enter' || event.key === ' ') {
                        event.preventDefault()
                        selectPoint(pointId, 'focus', true)
                      }
                    }}
                    onClick={(event) => {
                      const target = nearestTarget(event, pointId)
                      selectPoint(target?.id ?? pointId, 'pointer')
                    }}
                  >
                    <title>{point.title}</title>
                  </circle>
                  {point.label &&
                  (!labelExtremesOnly || extremeLabelPointIds.has(pointId)) ? (
                    <text
                      x={labelPosition.x}
                      y={labelPosition.y}
                      textAnchor="middle"
                      className="chart-value"
                      fontSize={valueLabelFontSize}
                      fontWeight="700"
                      data-date={point.date}
                      data-weight-kg={point.value}
                    >
                      {point.label}
                    </text>
                  ) : null}
                </g>
              )
            })}
          {dates.map((date, index) => (
            <text
              key={date}
              x={
                x(dateAtDay(date)) -
                (compactLayout && dates.length > 1 && index === dates.length - 1
                  ? 1
                  : 0)
              }
              y={viewBoxHeight - 19}
              textAnchor={
                dates.length === 1
                  ? 'middle'
                  : index === 0
                    ? 'start'
                    : index === dates.length - 1
                      ? 'end'
                      : 'middle'
              }
              className="chart-axis-tick"
              style={{ fontSize: `${chartAxisTickPx}px` }}
              data-chart-date-tick={dateAtDay(date)}
            >
              {formatChartDate(dateAtDay(date))}
            </text>
          ))}
        </svg>
        {visibleActivePoint && tooltipPosition ? (
          <div
            id={pointDetailsId}
            ref={pointDetailsRef}
            role="group"
            aria-label={`Chart point details: ${visibleActivePoint.point.markerLabel ?? (typeof visibleActivePoint.point.title === 'string' ? visibleActivePoint.point.title : 'selected point')}`}
            data-chart-point-popover
            onPointerEnter={() => {
              if (!selectedPoint)
                setSelectedPoint({
                  id: visibleActivePoint.id,
                  source: 'pointer',
                })
            }}
            className="pointer-events-auto absolute z-10 flex w-max max-w-[min(14rem,90vw,calc(100%-0.5rem))] flex-col items-center break-words rounded-lg border border-line bg-panel px-2 py-1.5 text-center text-[0.53125rem] font-semibold leading-[1.2] text-ink shadow-panel"
            style={{
              left:
                tooltipLeft === null
                  ? `${(tooltipPosition.x / viewBoxWidth) * 100}%`
                  : `${tooltipLeft}px`,
              top: `${(tooltipPosition.y / viewBoxHeight) * 100}%`,
              transform:
                tooltipLeft === null
                  ? tooltipTransform
                  : `translateY(${tooltipVerticalTransform})`,
            }}
          >
            <div
              id={tooltipId}
              role="tooltip"
              className="w-full text-[0.53125rem] leading-[1.2]"
            >
              {visibleActivePoint.point.tooltip ??
                visibleActivePoint.point.title}
            </div>
            {visibleActivePoint.point.weeklySummary || activePointCanEdit ? (
              <button
                type="button"
                className="group relative inline-flex min-h-11 min-w-11 items-center justify-center rounded-md border-0 bg-transparent p-0 text-[0.5rem] font-semibold text-ink focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-emerald-700"
                onClick={() =>
                  activatePoint(
                    visibleActivePoint.point,
                    visibleActivePoint.seriesId,
                  )
                }
              >
                <span className="inline-flex min-h-6 items-center justify-center gap-1 rounded-md border border-forest-800 bg-forest-800 px-1.5 py-1 text-[0.5rem] font-semibold leading-none text-[#072b22] group-hover:bg-forest-900">
                  {visibleActivePoint.point.monthlySummary
                    ? 'Expand month'
                    : visibleActivePoint.point.weeklySummary
                      ? 'Expand week'
                      : visibleActivePoint.point.estimated
                        ? 'Record weight'
                        : 'Edit weight'}
                </span>
              </button>
            ) : null}
          </div>
        ) : null}
      </div>
      <div
        className={`${sharedChartTheme.spacing.chartToSliderClass} ${compactLayout ? '' : 'px-2'}`}
        style={{
          marginLeft: `${plotStartPercent}%`,
          width: `${plotWidthPercent}%`,
        }}
      >
        <output
          aria-label="Visible date range"
          aria-live="polite"
          className={sharedChartTheme.spacing.rangeOutputClass}
        >
          <span className="font-semibold text-ink">{selectedRangeLabel}</span>
          <span aria-hidden="true"> · </span>
          {formatChartDate(dateAtDay(startDay))} –{' '}
          {formatChartDate(dateAtDay(endDay))}
        </output>
        {touchDateNavigation && selectedPreset === 'custom' ? (
          <button
            type="button"
            className={`${presetClass(false)} min-h-11 px-3`}
            onClick={() => {
              choosePreset('all', firstDay)
              document.getElementById(`${rangeId}-start`)?.focus()
            }}
          >
            Reset zoom
          </button>
        ) : null}
        <div
          className={sharedChartTheme.spacing.sliderTrackClass}
          role="group"
          aria-label="Adjust visible date range"
        >
          <div ref={rangeTrackRef} className="absolute inset-0">
            <div className="pointer-events-none absolute inset-x-0 top-1/2 h-1.5 -translate-y-1/2 rounded-full bg-line">
              <div
                className="absolute inset-y-0 rounded-full bg-emerald-700"
                style={{
                  left: `${rangePercent(startDay)}%`,
                  width: `${rangePercent(endDay) - rangePercent(startDay)}%`,
                }}
              />
            </div>
            {renderThumb('start')}
            {renderThumb('end')}
          </div>
        </div>
      </div>
    </div>
  )
}
