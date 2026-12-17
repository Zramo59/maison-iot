import { initializeApp } from 'firebase/app'
import { getFirestore, collection, addDoc, serverTimestamp, type Firestore } from 'firebase/firestore'

// Firebase est optionnel : actif seulement si les cles sont renseignees
let db: Firestore | null = null
if (process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID) {
  const app = initializeApp({
    apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
    authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
    projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
    appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID,
  })
  db = getFirestore(app)
}

// heure locale avec decalage, ex. 2026-12-08T17:29:24+01:00 (toISOString donnerait de l'UTC)
function localIso(d: Date) {
  const p = (n: number) => String(n).padStart(2, '0')
  const off = -d.getTimezoneOffset(), sign = off >= 0 ? '+' : '-'
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`
    + `${sign}${p(Math.floor(Math.abs(off) / 60))}:${p(Math.abs(off) % 60)}`
}

export async function persistAlert(date: Date) {
  if (!db) return console.warn('Firebase non configure : alerte non persistee')
  try {
    await addDoc(collection(db, 'alertes'), { date: localIso(date), createdAt: serverTimestamp() })
  } catch (e) { console.error('Firebase', e) }
}
