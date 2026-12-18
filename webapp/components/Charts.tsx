'use client'
import { useEffect, useRef } from 'react'
import Chart from 'chart.js/auto'

const ACCENT = '#e8a23a', NEUTRAL = '#a1a1a6', BAR = '#3a3a3f'

// graphiques : grille discrete, libelles en mono, un seul accent
Chart.defaults.font.family = '"IBM Plex Mono", ui-monospace, monospace'
Chart.defaults.font.size = 11
Chart.defaults.color = '#85858b'
Chart.defaults.borderColor = 'rgba(237,237,237,0.06)'
Chart.defaults.locale = 'fr-FR'

export function LineChart({ labels, temp, hum }: { labels: string[]; temp: number[]; hum: number[] }) {
  const ref = useRef<HTMLCanvasElement>(null)
  const chart = useRef<Chart | null>(null)

  useEffect(() => {
    chart.current = new Chart(ref.current!, {
      type: 'line',
      data: { labels: [], datasets: [
        { label: 'Température (°C)', data: [], borderColor: ACCENT, borderWidth: 2, pointRadius: 0, yAxisID: 'y', tension: .35 },
        { label: 'Humidité (%)', data: [], borderColor: NEUTRAL, borderWidth: 1.5, pointRadius: 0, yAxisID: 'y1', tension: .35 },
      ] },
      options: { animation: false, aspectRatio: 3.2, interaction: { mode: 'index', intersect: false },
        plugins: { legend: { position: 'bottom', align: 'start', labels: { boxWidth: 12, boxHeight: 2 } } },
        scales: {
          x: { ticks: { maxTicksLimit: 6, maxRotation: 0 }, grid: { display: false } },
          y: { position: 'left', grace: '10%', title: { display: true, text: '°C' } },
          y1: { position: 'right', min: 0, max: 100, title: { display: true, text: '%' }, grid: { drawOnChartArea: false } },
        } },
    })
    return () => chart.current?.destroy()
  }, [])

  useEffect(() => {
    const c = chart.current
    if (!c) return
    c.data.labels = labels
    c.data.datasets[0].data = temp
    c.data.datasets[1].data = hum
    c.update('none')
  }, [labels, temp, hum])

  const last = temp.length ? `dernière mesure ${temp[temp.length - 1]} °C, ${hum[hum.length - 1]} % d'humidité` : 'aucune mesure'
  return <canvas ref={ref} role="img" aria-label={`Température et humidité, ${temp.length} mesures, ${last}`} />
}

export function Histogram({ jour, nuit }: { jour: number; nuit: number }) {
  const ref = useRef<HTMLCanvasElement>(null)
  const chart = useRef<Chart | null>(null)
  const colors = (j: number, n: number) => j === n ? [BAR, BAR] : j > n ? [ACCENT, BAR] : [BAR, ACCENT]

  useEffect(() => {
    chart.current = new Chart(ref.current!, {
      type: 'bar',
      data: { labels: ['Jour (9h-18h)', 'Nuit (18h-9h)'],
        datasets: [{ label: 'Détections', data: [0, 0], backgroundColor: [BAR, BAR], borderRadius: 4, maxBarThickness: 64 }] },
      options: { animation: false, plugins: { legend: { display: false } },
        scales: { x: { grid: { display: false } }, y: { beginAtZero: true, ticks: { precision: 0 } } } },
    })
    return () => chart.current?.destroy()
  }, [])

  useEffect(() => {
    const c = chart.current
    if (!c) return
    c.data.datasets[0].data = [jour, nuit]
    c.data.datasets[0].backgroundColor = colors(jour, nuit)
    c.update('none')
  }, [jour, nuit])

  return <canvas ref={ref} role="img" aria-label={`Détections de mouvement : ${jour} le jour, ${nuit} la nuit`} />
}
