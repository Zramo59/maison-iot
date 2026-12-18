// Topics
export const C = 'maison/capteurs/'
export const A = 'maison/actionneurs/'
export const U = 'maison/unique/'
export const SURV = 'maison/surveillance'

export type EspState = 'offline' | 'online' | 'paused'

export interface State {
  cap: EspState; act: EspState
  capComps: Record<string, boolean>; actComps: Record<string, boolean>
  pirEnabled: boolean; surveillance: boolean
  alert: boolean; buzzer: boolean; tone: number
  tempSum: number; tempN: number
  current: { temp: number; hum: number } | null
  lastDht: number | null   // horodatage (ms) de la derniere mesure recue
  hist: { jour: number; nuit: number }
  alerts: Date[]
  labels: string[]; temp: number[]; hum: number[]
}

export const initial: State = {
  cap: 'offline', act: 'offline', capComps: {}, actComps: {},
  pirEnabled: true, surveillance: false, alert: false, buzzer: false, tone: 1000,
  tempSum: 0, tempN: 0, current: null, lastDht: null, hist: { jour: 0, nuit: 0 }, alerts: [],
  labels: [], temp: [], hum: [],
}

export type Action =
  | { type: 'msg'; topic: string; payload: string }
  | { type: 'alert'; active: boolean; date?: Date }

const MAX_POINTS = 60

export function reducer(s: State, a: Action): State {
  if (a.type === 'alert') {
    return { ...s, alert: a.active, alerts: a.date ? [a.date, ...s.alerts] : s.alerts }
  }
  const { topic, payload: m } = a
  switch (topic) {
    case C + 'status': return { ...s, cap: m as EspState, capComps: m === 'offline' ? {} : s.capComps }
    case C + 'components': try { return { ...s, capComps: JSON.parse(m) } } catch { return s }
    case C + 'pir_enabled': return { ...s, pirEnabled: m === '1' }
    case C + 'dht': {
      try {
        const { temp, hum } = JSON.parse(m)
        const cut = (arr: any[], v: any) => [...arr, v].slice(-MAX_POINTS)
        return { ...s, tempSum: s.tempSum + temp, tempN: s.tempN + 1, current: { temp, hum }, lastDht: Date.now(),
          labels: cut(s.labels, new Date().toLocaleTimeString('fr-FR')), temp: cut(s.temp, temp), hum: cut(s.hum, hum) }
      } catch { return s }
    }
    case C + 'motion': {
      const h = new Date().getHours()
      const k = h >= 9 && h < 18 ? 'jour' : 'nuit'
      return { ...s, hist: { ...s.hist, [k]: s.hist[k] + 1 } }
    }
    // montage a un seul ESP32 : un seul statut pour les capteurs et les actionneurs
    case U + 'status': {
      const off = m === 'offline'
      return { ...s, cap: m as EspState, act: m as EspState,
        capComps: off ? {} : s.capComps, actComps: off ? {} : s.actComps, alert: off ? false : s.alert }
    }
    case SURV: return { ...s, surveillance: m === '1' }
    case A + 'status': return { ...s, act: m as EspState, actComps: m === 'offline' ? {} : s.actComps, alert: m === 'offline' ? false : s.alert }
    case A + 'components': try { return { ...s, actComps: JSON.parse(m) } } catch { return s }
    case A + 'state': try { const x = JSON.parse(m); return { ...s, buzzer: x.buzzer, tone: x.tone } } catch { return s }
  }
  return s
}

// disponibilite d'un composant : l'ESP doit etre en ligne ET le composant detecte
export const availability = {
  dht: (s: State) => s.cap === 'online' && s.capComps.dht === true,
  pir: (s: State) => s.cap === 'online' && s.capComps.pir !== undefined,
  buzzer: (s: State) => s.act === 'online' && s.actComps.buzzer === true,
  led: (s: State) => s.act === 'online' && s.actComps.led === true,
  oled: (s: State) => s.act === 'online' && s.actComps.oled === true,
  button: (s: State) => s.act === 'online' && s.actComps.button === true, // bouton d'arret sur l'ESP actionneurs
}
export type AvailKey = keyof typeof availability
export const names: Record<AvailKey, string> = {
  dht: 'DHT11', pir: 'Capteur mouvement', buzzer: 'Buzzer', led: 'LED RGB', oled: 'Afficheur', button: 'Bouton stop',
}
