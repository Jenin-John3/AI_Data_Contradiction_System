import { useEffect, useState } from 'react'
import { compare, getDatasets } from '../services/api'

export default function ReportComparison({ demo, onRegistry }) {
  const [reports, setReports] = useState([])
  const [left, setLeft] = useState('')
  const [right, setRight] = useState('')
  const [result, setResult] = useState(null)
  const [busy, setBusy] = useState(true)
  const [error, setError] = useState('')
  const [visible, setVisible] = useState(50)

  useEffect(() => {
    let active = true
    getDatasets().then(({ datasets }) => {
      if (!active) return
      const options = datasets.filter(report => report.file_type === 'csv' && report.has_file && report.size_bytes <= 1024 * 1024)
      setReports(options)
      if (demo) {
        setLeft(String(options.find(report => report.name === 'City Water Bulletin')?.id || ''))
        setRight(String(options.find(report => report.name === 'Regional Water Report')?.id || ''))
      }
    }).catch(problem => {
      if (active) setError(problem.message)
    }).finally(() => {
      if (active) setBusy(false)
    })
    return () => { active = false }
  }, [demo])

  function choose(setSide, value) {
    setSide(value)
    setResult(null)
    setError('')
  }

  async function submit(event) {
    event.preventDefault()
    setBusy(true)
    setResult(null)
    setError('')
    setVisible(50)
    try {
      setResult(await compare(Number(left), Number(right)))
    } catch (problem) {
      setError(problem.message)
    } finally {
      setBusy(false)
    }
  }

  const leftReport = reports.find(report => String(report.id) === left)
  const rightReport = reports.find(report => String(report.id) === right)

  return (
    <>
      <div className="page-heading">
        <h1>Compare reports</h1>
        <p>Find conflicting values for the same subject, metric, period and unit.</p>
      </div>
      <form className="panel comparison-form" onSubmit={submit}>
        <label>Report A
          <select required disabled={busy} value={left} onChange={event => choose(setLeft, event.target.value)}>
            <option value="">Choose a CSV report</option>
            {reports.map(report => <option value={report.id} key={report.id} disabled={String(report.id) === right}>{report.name}</option>)}
          </select>
        </label>
        <label>Report B
          <select required disabled={busy} value={right} onChange={event => choose(setRight, event.target.value)}>
            <option value="">Choose a CSV report</option>
            {reports.map(report => <option value={report.id} key={report.id} disabled={String(report.id) === left}>{report.name}</option>)}
          </select>
        </label>
        <button className="primary" disabled={busy || !left || !right}>{busy ? 'Working…' : 'Compare reports'}</button>
      </form>
      <p className="supporting-text">CSV columns <code>subject, metric, period, value, unit</code> · Up to 2,000 claims per report.{' '}
        <button type="button" className="text-button" onClick={onRegistry}>Register a report</button>
      </p>
      {error && <p role="alert" className="notice error">{error}</p>}
      {result && (
        <section aria-label="Comparison results">
          <div className="metrics" role="status">
            <div className="panel metric conflict"><span>Conflicting claims</span><strong>{result.conflicts.length}</strong></div>
            <div className="panel metric"><span>Matching claims</span><strong>{result.agreements}</strong></div>
            <div className="panel metric"><span>Only in report A</span><strong>{result.left_only}</strong></div>
            <div className="panel metric"><span>Only in report B</span><strong>{result.right_only}</strong></div>
          </div>
          <div className="panel results">
            <h2>Evidence</h2>
            {!result.conflicts.length ? (
              <p>{result.agreements ? 'All comparable claims agree.' : 'These reports have no comparable claims.'}</p>
            ) : (
              <>
                <div className="table-wrap"><table>
                  <thead><tr><th scope="col">Claim</th><th scope="col">{leftReport.name}</th><th scope="col">{rightReport.name}</th></tr></thead>
                  <tbody>{result.conflicts.slice(0, visible).map(({ left: first, right: second }) =>
                    <tr key={first.record}>
                      <th scope="row">{first.metric}<small>{first.subject} · {first.period}</small></th>
                      <td><strong>{first.value} {first.unit}</strong><small>CSV record {first.record}</small></td>
                      <td><strong>{second.value} {second.unit}</strong><small>CSV record {second.record}</small></td>
                    </tr>)}
                  </tbody>
                </table></div>
                {result.conflicts.length > visible && <button type="button" onClick={() => setVisible(visible + 50)}>Show more</button>}
              </>
            )}
          </div>
        </section>
      )}
    </>
  )
}
