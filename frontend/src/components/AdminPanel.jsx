import { useEffect, useState } from 'react'
import { getStats, getDownloads } from '../services/api'

const actions = { USED_EXISTING: 'Reused copy', PROCEEDED_ANYWAY: 'Proceeded anyway', DOWNLOADED: 'Downloaded' }

export default function AdminPanel() {
  const [stats, setStats] = useState(null)
  const [logs, setLogs] = useState([])
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true
    Promise.all([getStats(), getDownloads()]).then(([metrics, activity]) => {
      if (!active) return
      setStats(metrics)
      setLogs(activity.logs)
    }).catch(problem => {
      if (active) setError(problem.message)
    })
    return () => { active = false }
  }, [])

  return (
    <>
      <div className="page-heading"><h1>Download audit</h1><p>Review file transfers and decisions made after duplicate alerts.</p></div>
      {error && <p role="alert" className="notice error">{error}</p>}
      {!stats && !error && <p role="status">Loading audit…</p>}
      {stats && <>
        <div className="metrics">
          {[[stats.total_datasets, 'Datasets'], [stats.total_downloads, 'Logged transfers'],
            [stats.duplicate_alerts, 'Duplicate warnings'], [stats.used_existing, 'Existing copies used']].map(([value, label]) =>
            <div className="panel metric" key={label}><span>{label}</span><strong>{value}</strong></div>)}
        </div>
        <div className="panel results">
          <h2>Recent transfers</h2>
          {!logs.length ? <p>No transfers have been recorded.</p> : <div className="table-wrap"><table>
            <thead><tr><th scope="col">Requested dataset</th><th scope="col">Analyst</th><th scope="col">Decision</th><th scope="col">Time</th></tr></thead>
            <tbody>{logs.map(log => <tr key={log.id}>
              <th scope="row">{log.dataset_name}{log.selected_dataset_name && log.action_taken === 'USED_EXISTING' &&
                <small>Copy used: {log.selected_dataset_name}</small>}</th>
              <td>{log.user_name}</td><td>{actions[log.action_taken] || log.action_taken}
                {log.reason && <small>{log.reason}</small>}</td>
              <td>{new Date(log.requested_at.replace(' ', 'T') + 'Z').toLocaleString()}</td>
            </tr>)}</tbody>
          </table></div>}
        </div>
      </>}
    </>
  )
}
