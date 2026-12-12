import { useEffect, useState } from 'react'
import * as api from './services/api'
import Login from './components/Login'
import DatasetList from './components/DatasetList'
import ReportComparison from './components/ReportComparison'
import AdminPanel from './components/AdminPanel'
import './App.css'

export default function App() {
  const [user, setUser] = useState(null)
  const [demo, setDemo] = useState(false)
  const [ready, setReady] = useState(false)
  const [page, setPage] = useState('compare')
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true
    Promise.all([
      api.health(),
      api.session().catch(problem => {
        if (problem.status === 401) return {}
        throw problem
      }),
    ]).then(([health, { user: current }]) => {
      if (!active) return
      setDemo(health.demo)
      setUser(current || null)
      setReady(true)
    }).catch(() => {
      if (active) setError('Could not connect to the workspace. Check that the server is running.')
    })
    return () => { active = false }
  }, [])

  async function signOut() {
    try {
      await api.logout()
      setPage('compare')
      setUser(null)
      setError('')
    } catch (problem) {
      setError(problem.message)
    }
  }

  if (!ready) return <main className="loading">
    <p role={error ? 'alert' : 'status'}>{error || 'Opening workspace…'}</p>
    {error && <button onClick={() => window.location.reload()}>Retry</button>}
  </main>

  if (!user) return <Login demo={demo} onSignedIn={setUser} />

  const tabs = [['compare', 'Compare reports'], ['registry', 'Dataset registry']]
  if (user.role === 'admin') tabs.push(['audit', 'Download audit'])

  return (
    <>
      <header className="topbar">
        <div className="topbar-inner">
          <div className="brand"><span className="brand-mark" aria-hidden="true">≋</span> DDAS</div>
          <nav aria-label="Workspace">
            {tabs.map(([id, label]) => <button key={id} type="button"
              aria-current={page === id ? 'page' : undefined} onClick={() => setPage(id)}>{label}</button>)}
          </nav>
          <div className="account">
            <span>{user.name}</span>
            <button type="button" className="quiet" onClick={signOut}>Sign out</button>
          </div>
        </div>
      </header>
      <main className="workspace">
        {error && <p className="notice error" role="alert">{error}</p>}
        {page === 'compare' && <ReportComparison demo={demo} onRegistry={() => setPage('registry')} />}
        {page === 'registry' && <DatasetList />}
        {page === 'audit' && user.role === 'admin' && <AdminPanel />}
      </main>
    </>
  )
}
