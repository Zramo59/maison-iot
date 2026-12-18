'use client'
import { useEffect, useRef, useState } from 'react'

export function LoginDialog({ open, error, onSubmit }: { open: boolean; error: string; onSubmit: (pass: string) => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  const [pass, setPass] = useState('')

  useEffect(() => {
    const d = ref.current
    if (!d) return
    if (open && !d.open) d.showModal()
    if (!open && d.open) d.close()
  }, [open])

  return (
    <dialog id="login" ref={ref} onCancel={(e) => e.preventDefault()}>
      <form method="dialog" onSubmit={() => { onSubmit(pass); setPass('') }}>
        <h2>Connexion au broker</h2>
        <p className="hint">Mot de passe de l&apos;utilisateur <code>web</code>. Il est gardé dans ce navigateur.</p>
        <input type="text" name="username" value="web" autoComplete="username" readOnly hidden />
        <input type="password" autoComplete="current-password" aria-label="Mot de passe" required
          value={pass} onChange={(e) => setPass(e.target.value)} />
        {error && <p className="login-err" role="alert">{error}</p>}
        <button type="submit">Se connecter</button>
      </form>
    </dialog>
  )
}
