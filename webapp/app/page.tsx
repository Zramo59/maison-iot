'use client'
import { useCallback, useEffect, useState } from 'react'
import { DndContext, closestCenter, PointerSensor, KeyboardSensor, useSensor, useSensors, type DragEndEvent } from '@dnd-kit/core'
import { SortableContext, rectSortingStrategy, useSortable, arrayMove, sortableKeyboardCoordinates } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { useMqtt } from '@/lib/useMqtt'
import { A, SURV, availability, names, type AvailKey, type State } from '@/lib/state'
import { LineChart, Histogram } from '@/components/Charts'
import { LoginDialog } from '@/components/LoginDialog'

// ---------- Widgets ----------
interface Widget { id: string; title: string; wide?: boolean; avail?: AvailKey }
const widgets: Widget[] = [
  { id: 'status', title: 'Disponibilité des composants' },
  { id: 'controls', title: 'Commandes' },
  { id: 'chart', title: 'Température & humidité', wide: true, avail: 'dht' },
  { id: 'avg', title: 'Température moyenne', avail: 'dht' },
  { id: 'hist', title: 'Détections par plage horaire', avail: 'pir' },
  { id: 'alerts', title: 'Alertes de la session' },
]
interface Layout { order: string[]; hidden: string[] }
const DEFAULT: Layout = { order: widgets.map((w) => w.id), hidden: [] }

function loadLayout(): Layout {
  try {
    const saved = JSON.parse(localStorage.getItem('layout') || 'null') as Layout | null
    if (!saved) return DEFAULT
    const known = widgets.map((w) => w.id)
    const order = saved.order.filter((id) => known.includes(id))
    return { order: [...order, ...known.filter((id) => !order.includes(id))], hidden: saved.hidden.filter((id) => known.includes(id)) }
  } catch { return DEFAULT }
}

// un seul format pour les temperatures : virgule francaise, une decimale
const deg = (v: number) => v.toLocaleString('fr-FR', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + ' °C'

// ---------- Connexion ----------
const MQTT_URL = process.env.NEXT_PUBLIC_MQTT_URL ?? ''
const MQTT_USER = process.env.NEXT_PUBLIC_MQTT_USER || 'web'
const urlHasAuth = /\/\/[^/@]*@/.test(MQTT_URL) // developpement local seulement : le build de production le refuse

export default function Dashboard() {
  const [layout, setLayout] = useState<Layout>(DEFAULT)
  const [ready, setReady] = useState(false)
  const [panelOpen, setPanelOpen] = useState(false)
  const [creds, setCreds] = useState<{ username?: string; password?: string } | null>(null)
  const [loginOpen, setLoginOpen] = useState(false)
  const [loginErr, setLoginErr] = useState('')

  useEffect(() => {
    setLayout(loadLayout())
    setReady(true)
    if (urlHasAuth) { setCreds({}); return }
    const p = localStorage.getItem('mqttPass')
    if (p) setCreds({ username: MQTT_USER, password: p })
    else setLoginOpen(true)
  }, [])

  const onAuthError = useCallback(() => {
    localStorage.removeItem('mqttPass')
    setCreds(null); setLoginErr('Mot de passe refusé'); setLoginOpen(true)
  }, [])
  const login = (pass: string) => {
    localStorage.setItem('mqttPass', pass)
    setLoginErr(''); setLoginOpen(false); setCreds({ username: MQTT_USER, password: pass })
  }
  const logout = () => {
    localStorage.removeItem('mqttPass')
    setCreds(null); setLoginErr(''); setLoginOpen(true)
  }

  const { state: st, conn, publish } = useMqtt(creds, onAuthError)

  const save = (l: Layout) => { setLayout(l); localStorage.setItem('layout', JSON.stringify(l)) }
  const visible = layout.order.filter((id) => !layout.hidden.includes(id))
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  )
  const onDragEnd = ({ active, over }: DragEndEvent) => {
    if (!over || active.id === over.id) return
    const next = arrayMove(visible, visible.indexOf(String(active.id)), visible.indexOf(String(over.id)))
    save({ ...layout, order: [...next, ...layout.order.filter((id) => !next.includes(id))] })
  }

  return (
    <>
      <header className="top">
        <h1>Maison IoT</h1>
        <LastMeasure at={conn === 'connected' ? st.lastDht : null} />
        <span id="conn" className={'pill ' + (conn === 'connected' ? 'on' : 'off')}>
          {conn === 'connected' ? 'Broker connecté' : 'Broker déconnecté'}
        </span>
        <button className="ghost" onClick={() => setPanelOpen(!panelOpen)}>Personnaliser</button>
        {!urlHasAuth && creds && <button className="ghost" onClick={logout}>Se déconnecter</button>}
      </header>

      <aside id="panel" hidden={!panelOpen}>
        <h3>Widgets affichés</h3>
        <div>
          {widgets.map((w) => (
            <label key={w.id}>
              <input type="checkbox" checked={!layout.hidden.includes(w.id)}
                onChange={(e) => save({ ...layout, hidden: e.target.checked ? layout.hidden.filter((i) => i !== w.id) : [...layout.hidden, w.id] })} />
              {w.title}
            </label>
          ))}
        </div>
        <p className="hint">Glissez les cartes par leur titre pour les réorganiser.</p>
        <button className="ghost" onClick={() => save(DEFAULT)}>Réinitialiser</button>
      </aside>

      <div id="alertBanner" role="alert" hidden={!st.alert}>
        <span className="alert-dot" /><span>Mouvement détecté</span>
        <button onClick={() => publish(A + 'cmd/stop', '1')}>Arrêter l&apos;alerte</button>
      </div>

      {ready && (
        <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
          <SortableContext items={visible} strategy={rectSortingStrategy}>
            <main id="grid">
              {visible.map((id) => {
                const w = widgets.find((x) => x.id === id)!
                const unavailable = !!w.avail && !availability[w.avail](st)
                const reason = conn !== 'connected' ? 'Broker déconnecté' : 'Composant indisponible'
                return (
                  <SortableCard key={id} widget={w} unavailable={unavailable} reason={reason}>
                    <WidgetBody id={id} st={st} publish={publish} />
                  </SortableCard>
                )
              })}
            </main>
          </SortableContext>
        </DndContext>
      )}

      <LoginDialog open={loginOpen} error={loginErr} onSubmit={login} />
    </>
  )
}

// "mesure il y a 3 s" : passe en ambre quand le DHT n'a rien envoye depuis plus de 20 s (il publie toutes les 5 s)
function LastMeasure({ at }: { at: number | null }) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (at == null) return
    setNow(Date.now())
    const t = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(t)
  }, [at])
  if (at == null) return null
  const sec = Math.max(0, Math.round((now - at) / 1000))
  return (
    <span className={'since' + (sec > 20 ? ' late' : '')}>
      mesure il y a {sec < 60 ? `${sec} s` : `${Math.floor(sec / 60)} min`}
    </span>
  )
}

function SortableCard({ widget, unavailable, reason, children }: { widget: Widget; unavailable: boolean; reason: string; children: React.ReactNode }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: widget.id })
  return (
    <section ref={setNodeRef} data-id={widget.id}
      data-reason={reason}
      className={'card' + (widget.wide ? ' wide' : '') + (unavailable ? ' unavailable' : '')}
      style={{ transform: CSS.Transform.toString(transform), transition, opacity: isDragging ? 0.4 : 1, zIndex: isDragging ? 5 : undefined }}>
      <h2><button type="button" className="handle" aria-label={`Déplacer : ${widget.title}`} {...attributes} {...listeners}>{widget.title}</button></h2>
      {children}
    </section>
  )
}

function WidgetBody({ id, st, publish }: { id: string; st: State; publish: (t: string, m: string, r?: boolean) => void }) {
  switch (id) {
    case 'status': return <StatusList st={st} />
    case 'controls': return <Controls st={st} publish={publish} />
    case 'chart': return (
      <>
        <LineChart labels={st.labels} temp={st.temp} hum={st.hum} />
        {!st.labels.length && <p className="meta">En attente de la première mesure (toutes les 5 s)</p>}
      </>
    )
    case 'avg': return (
      <>
        <div className="big">{st.tempN ? deg(st.tempSum / st.tempN) : '--'}</div>
        <div className="meta">Depuis l&apos;ouverture de la page</div>
        <div className="meta">{st.current ? `Actuel ${deg(st.current.temp)} · ${st.current.hum} %` : ''}</div>
      </>
    )
    case 'hist': return <Histogram jour={st.hist.jour} nuit={st.hist.nuit} />
    case 'alerts': return (
      <ul className="alerts">
        {st.alerts.length ? st.alerts.map((d, i) => <li key={i}>{d.toLocaleString('fr-FR')}</li>) : <li>Aucune depuis l&apos;ouverture de la page</li>}
      </ul>
    )
  }
  return null
}

function StatusList({ st }: { st: State }) {
  const dot = (s: string) => (s === 'online' ? 'on' : s === 'paused' ? 'paused' : '')
  const esp = (s: string) => (s === 'online' ? 'en ligne' : s === 'paused' ? 'MQTT en pause' : 'hors ligne')
  return (
    <div className="status-list">
      <div><span className={'dot ' + dot(st.cap)} />ESP capteurs<span className="state">{esp(st.cap)}</span></div>
      <div><span className={'dot ' + dot(st.act)} />ESP actionneurs<span className="state">{esp(st.act)}</span></div>
      {(Object.keys(availability) as AvailKey[]).map((k) => (
        <div key={k}>
          <span className={'dot ' + (availability[k](st) ? 'on' : '')} />{names[k]}
          <span className="state">{availability[k](st) ? 'connecté' : 'indisponible'}</span>
        </div>
      ))}
    </div>
  )
}

function Controls({ st, publish }: { st: State; publish: (t: string, m: string, r?: boolean) => void }) {
  const [tone, setTone] = useState(st.tone)
  useEffect(() => setTone(st.tone), [st.tone])
  const sendTone = () => publish(A + 'cmd/tone', String(tone))
  return (
    <>
      <div className="row">
        <button className={st.surveillance ? 'ghost' : ''} disabled={!(availability.pir(st) && st.act === 'online')}
          onClick={() => publish(SURV, st.surveillance ? '0' : '1', true)}>
          {st.surveillance ? 'Désactiver la surveillance' : 'Activer la surveillance'}
        </button>
        <button className="danger" disabled={!(st.act === 'online' && st.alert)} onClick={() => publish(A + 'cmd/stop', '1')}>
          Arrêter l&apos;alerte
        </button>
      </div>
      <div className="row">
        <label htmlFor="tone">Tonalité buzzer</label>
        <input id="tone" type="range" min={200} max={3000} step={50} value={tone} disabled={!availability.buzzer(st)}
          onChange={(e) => setTone(Number(e.target.value))}
          onMouseUp={sendTone} onTouchEnd={sendTone} onKeyUp={sendTone} />
        <span id="toneVal">{tone} Hz</span>
      </div>
      <div className="row">
        <small className="hint">{st.pirEnabled ? '' : 'Capteur de mouvement désactivé sur la carte (bouton physique).'}</small>
      </div>
    </>
  )
}
