import { useState } from 'react'
import { supabase } from '../supabase.js'

// Managers only. Their accounts are created in Supabase (Authentication > Users), not here.
export default function Login({ onBack }) {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')

  async function signIn(e) {
    e.preventDefault()
    setBusy(true); setErr('')
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password })
    if (error) {
      setErr(/invalid login/i.test(error.message) ? 'That email and password don\'t match a manager account.' : error.message)
      setBusy(false)
    }
  }

  return (
    <main className="center login">
      <div className="card narrow">
        <h2>Manager sign in</h2>
        <form onSubmit={signIn} className="stack-form">
          <p className="muted">Staff don't need to sign in. Managers, use the email and password you were given.</p>
          <label className="f">Email
            <input type="email" required autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@thequarrygc.com" />
          </label>
          <label className="f">Password
            <input type="password" required autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
          </label>
          {err && <div className="warn">{err}</div>}
          <button className="btn pri" type="submit" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
          <button className="btn ghost" type="button" onClick={onBack}>Back to the schedule</button>
        </form>
      </div>
    </main>
  )
}
