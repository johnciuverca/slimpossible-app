import { useEffect, useState } from 'react'

export function useCompactChartLayout(fitContainer: boolean) {
  const [compactFitLayout, setCompactFitLayout] = useState(
    () =>
      fitContainer && typeof window !== 'undefined' && window.innerWidth <= 600,
  )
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
  return fitContainer && compactFitLayout
}
