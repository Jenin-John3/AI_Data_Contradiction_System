import { useState } from 'react'
import { login } from '../services/api'

export default function Login({ demo, onSignedIn }) {
  const [role, setRole] = useState('user')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function submit(event) {
    event.preventDefault()
    setBusy(true)
    setError('')
    try {
      onSignedIn((await login(role, password)).user)
    } catch (problem) {
      setError(problem.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <main className="login-layout">
      <section className="login-intro">
        <div className="brand"><span className="brand-mark" aria-hidden="true">≋</span> DDAS</div>
        <h1>Trace conflicting<br />data to its source</h1>
        <p>Compare figures from two reports, inspect the evidence, and reuse files from a shared dataset registry.</p>
      </section>
      <section className="login-card">
        <h2>Open workspace</h2>
        <p>{demo ? 'This demo uses synthetic public report data.' : 'Sign in with a local workspace account.'}</p>
        <form className="form-grid" onSubmit={submit}>
          <label>Account
            <select value={role} onChange={event => { setRole(event.target.value); setPassword(''); setError('') }}>
              <option value="user">Registry analyst</option>
              <option value="admin">Registry administrator</option>
            </select>
          </label>
          {(!demo || role === 'admin') && <label>Password
            <input type="password" autoComplete="current-password" required value={password}
              onChange={event => setPassword(event.target.value)} />
          </label>}
          {error && <p className="notice error" role="alert">{error}</p>}
          <button className="primary" disabled={busy}>{busy ? 'Signing in…' : demo && role === 'user' ? 'Enter demo' : 'Sign in'}</button>
        </form>
      </section>
    </main>
  )
}
