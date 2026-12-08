import { useRef, type PointerEvent } from 'react'

type DateRange = { start: number; end: number }
type TouchPoint = { x: number; y: number }

export function useChartTouchRange({
  enabled,
  range,
  bounds,
  onChange,
  onGestureStart,
}: {
  enabled: boolean
  range: DateRange
  bounds: DateRange
  onChange: (range: DateRange) => void
  onGestureStart: () => void
}) {
  const touches = useRef(new Map<number, TouchPoint>())
  const gesture = useRef<{
    mode: 'pending' | 'vertical' | 'pan' | 'pinch'
    origin: TouchPoint
    range: DateRange
    distance: number
  } | null>(null)

  function onPointerDown(event: PointerEvent<SVGSVGElement>) {
    if (event.pointerType !== 'touch') return
    const point = { x: event.clientX, y: event.clientY }
    const active = touches.current
    active.set(event.pointerId, point)
    if (active.size === 1) {
      gesture.current = { mode: 'pending', origin: point, range, distance: 0 }
    } else if (active.size === 2 && gesture.current?.mode !== 'vertical') {
      const [first, second] = [...active.values()]
      gesture.current = {
        mode: 'pinch',
        origin: { x: (first.x + second.x) / 2, y: (first.y + second.y) / 2 },
        range,
        distance: Math.max(8, Math.abs(first.x - second.x)),
      }
      onGestureStart()
      for (const id of active.keys()) event.currentTarget.setPointerCapture(id)
    }
  }

  function onPointerMove(event: PointerEvent<SVGSVGElement>) {
    const active = touches.current
    const current = gesture.current
    if (!current || !active.has(event.pointerId)) return
    const point = { x: event.clientX, y: event.clientY }
    active.set(event.pointerId, point)
    const dx = point.x - current.origin.x
    const dy = point.y - current.origin.y
    if (current.mode === 'pending') {
      if (Math.max(Math.abs(dx), Math.abs(dy)) < 8) return
      current.mode = Math.abs(dx) > Math.abs(dy) ? 'pan' : 'vertical'
      onGestureStart()
      if (current.mode === 'pan')
        event.currentTarget.setPointerCapture(event.pointerId)
    }
    if (current.mode === 'vertical') return
    const svg = event.currentTarget
    const transform = svg.getScreenCTM()
    if (!transform) return
    const plotLeft =
      Number(svg.dataset.chartPlotLeft) * transform.a + transform.e
    const width = Math.max(
      1,
      (Number(svg.dataset.chartPlotRight) - Number(svg.dataset.chartPlotLeft)) *
        transform.a,
    )
    const span = current.range.end - current.range.start
    let nextSpan = span
    let start = current.range.start
    if (current.mode === 'pinch' && active.size === 2) {
      const [first, second] = [...active.values()]
      const distance = Math.max(8, Math.abs(first.x - second.x))
      nextSpan = Math.min(
        bounds.end - bounds.start,
        Math.max(1, Math.round((span * current.distance) / distance)),
      )
      const fraction = (x: number) =>
        Math.min(1, Math.max(0, (x - plotLeft) / width))
      const anchor = current.range.start + fraction(current.origin.x) * span
      start = anchor - fraction((first.x + second.x) / 2) * nextSpan
    } else if (current.mode === 'pan') {
      start -= (dx / width) * Math.max(1, span)
    } else {
      return
    }
    start = Math.min(
      bounds.end - nextSpan,
      Math.max(bounds.start, Math.round(start)),
    )
    if (start !== range.start || start + nextSpan !== range.end)
      onChange({ start, end: start + nextSpan })
  }

  function end(event: PointerEvent<SVGSVGElement>) {
    touches.current.delete(event.pointerId)
    if (touches.current.size === 0) gesture.current = null
  }

  return enabled
    ? { onPointerDown, onPointerMove, onPointerUp: end, onPointerCancel: end }
    : {}
}
