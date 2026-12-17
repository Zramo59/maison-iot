'use client'
import { useEffect, useReducer, useRef, useState, useCallback } from 'react'
import { initial, reducer, A, C, U, SURV } from './state'
import { persistAlert } from './firebase'

export type Conn = 'connecting' | 'connected' | 'closed'

export function useMqtt(creds: { username?: string; password?: string } | null, onAuthError: () => void) {
  const [state, dispatch] = useReducer(reducer, initial)
  const [conn, setConn] = useState<Conn>('connecting')
  const clientRef = useRef<any>(null)
  const alertRef = useRef(false)
  const authErrRef = useRef(onAuthError)
  authErrRef.current = onAuthError

  useEffect(() => {
    if (!creds) return
    let client: any
    let cancelled = false
    ;(async () => {
      const mqtt = (await import('mqtt')).default
      if (cancelled) return
      client = mqtt.connect(process.env.NEXT_PUBLIC_MQTT_URL!, { reconnectPeriod: 3000, ...creds })
      clientRef.current = client
      client.on('connect', () => {
        setConn('connected')
        client.subscribe([C + '#', A + 'status', A + 'components', A + 'state', A + 'alert', U + 'status', SURV])
      })
      client.on('close', () => setConn('closed'))
      client.on('error', (e: Error) => {
        if (/not authorized|bad user/i.test(e.message)) { client.end(true); authErrRef.current() }
      })
      client.on('message', (topic: string, buf: Buffer, packet: any) => {
        const m = buf.toString()
        if (topic === A + 'alert') {
          const active = m === '1'
          // l'alerte retenue recue a l'ouverture est ignoree : seules les alertes "live" sont persistees
          const live = active && !alertRef.current && !packet.retain
          alertRef.current = active
          const date = live ? new Date() : undefined
          if (date) persistAlert(date)
          dispatch({ type: 'alert', active, date })
        } else {
          dispatch({ type: 'msg', topic, payload: m })
        }
      })
    })()
    return () => { cancelled = true; client?.end(true); clientRef.current = null }
  }, [creds])

  const publish = useCallback((topic: string, msg: string, retain = false) => {
    const c = clientRef.current
    if (c?.connected) c.publish(topic, msg, { retain })
  }, [])

  return { state, conn, publish }
}
