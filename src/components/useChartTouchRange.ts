import { useEffect, useLayoutEffect, useRef, type RefObject } from 'react'

type DateRange = { start: number; end: number }
type TouchGesture = {
  mode: 'pending' | 'vertical' | 'pan' | 'pinch'
  x: number
  y: number
  range: DateRange
  distance: number
}

export function useChartTouchRange(
  plotRef: RefObject<SVGSVGElement | null>,
  surfaceRef: RefObject<HTMLDivElement | null>,
  enabled: boolean,
  options: {
    range: DateRange
    bounds: DateRange
    onChange: (range: DateRange) => void
    onGestureStart: () => void
  },
) {
  const latest = useRef(options)
  useLayoutEffect(() => {
    latest.current = options
  }, [options])

  useEffect(() => {
    const node = plotRef.current
    const hitSurface = surfaceRef.current
    if (!enabled || !node || !hitSurface) return
    const plot = node
    const surface = hitSurface
    const document = surface.ownerDocument
    let gesture: TouchGesture | null = null

    function start(event: TouchEvent) {
      const [first, second] = Array.from(event.touches)
      if (!first || event.touches.length > 2) {
        gesture = null
        return
      }
      const bothOnPlot =
        second &&
        [first, second].every(
          ({ target }) => target instanceof Node && surface.contains(target),
        )
      if (bothOnPlot && gesture?.mode !== 'vertical') {
        // iOS Safari can start page zoom even with touch-action: pan-y.
        // Claim the second contact before the browser starts its pinch.
        event.preventDefault()
        gesture = {
          mode: 'pinch',
          x: (first.clientX + second.clientX) / 2,
          y: (first.clientY + second.clientY) / 2,
          distance: Math.max(8, Math.abs(first.clientX - second.clientX)),
          range: latest.current.range,
        }
        latest.current.onGestureStart()
      } else if (!second) {
        gesture = {
          mode: 'pending',
          x: first.clientX,
          y: first.clientY,
          distance: 0,
          range: latest.current.range,
        }
      }
    }

    function move(event: TouchEvent) {
      if (!gesture) return
      const { range, bounds, onChange, onGestureStart } = latest.current
      const [first, second] = Array.from(event.touches)
      if (!first || event.touches.length !== (gesture.mode === 'pinch' ? 2 : 1))
        return
      const dx = first.clientX - gesture.x
      const dy = first.clientY - gesture.y
      if (gesture.mode === 'pending') {
        if (Math.max(Math.abs(dx), Math.abs(dy)) < 8) return
        gesture.mode = Math.abs(dx) > Math.abs(dy) ? 'pan' : 'vertical'
        onGestureStart()
      }
      if (gesture.mode === 'vertical') return
      event.preventDefault()
      const transform = plot.getScreenCTM()
      if (!transform) return
      const left = Number(plot.dataset.chartPlotLeft)
      const right = Number(plot.dataset.chartPlotRight)
      const plotLeft = left * transform.a + transform.e
      const width = Math.max(1, (right - left) * transform.a)
      const span = gesture.range.end - gesture.range.start
      let nextSpan = span
      let nextStart = gesture.range.start - (dx / width) * Math.max(1, span)
      if (second) {
        const distance = Math.max(8, Math.abs(first.clientX - second.clientX))
        nextSpan = Math.min(
          bounds.end - bounds.start,
          Math.max(1, Math.round((span * gesture.distance) / distance)),
        )
        const fraction = (x: number) =>
          Math.min(1, Math.max(0, (x - plotLeft) / width))
        const anchor = gesture.range.start + fraction(gesture.x) * span
        nextStart =
          anchor - fraction((first.clientX + second.clientX) / 2) * nextSpan
      }
      nextStart = Math.min(
        bounds.end - nextSpan,
        Math.max(bounds.start, Math.round(nextStart)),
      )
      if (nextStart !== range.start || nextStart + nextSpan !== range.end)
        onChange({ start: nextStart, end: nextStart + nextSpan })
    }

    function end() {
      gesture = null
    }

    function cancelSafariZoom(event: Event) {
      if (gesture?.mode === 'pinch') event.preventDefault()
    }

    const touchOptions = { capture: true, passive: false }
    surface.addEventListener('touchstart', start, touchOptions)
    surface.addEventListener('touchmove', move, touchOptions)
    surface.addEventListener('touchend', end, true)
    surface.addEventListener('touchcancel', end, true)
    // Safari can dispatch its gesture event to an ancestor of the touch target.
    // Only cancel while two contacts that started on this surface are claimed.
    document.addEventListener('gesturestart', cancelSafariZoom, true)
    document.addEventListener('gesturechange', cancelSafariZoom, true)
    return () => {
      surface.removeEventListener('touchstart', start, true)
      surface.removeEventListener('touchmove', move, true)
      surface.removeEventListener('touchend', end, true)
      surface.removeEventListener('touchcancel', end, true)
      document.removeEventListener('gesturestart', cancelSafariZoom, true)
      document.removeEventListener('gesturechange', cancelSafariZoom, true)
    }
  }, [enabled, plotRef, surfaceRef])
}
