import { useEffect, useRef, useState } from 'react'
import { checkDuplicate, download, getDatasets, registerDataset } from '../services/api'
import DuplicateModal from './DuplicateModal'

const size = bytes => bytes < 1024 ? bytes + ' B' : bytes < 1048576
  ? (bytes / 1024).toFixed(1) + ' KiB' : (bytes / 1048576).toFixed(1) + ' MiB'

export default function DatasetList() {
  const [datasets, setDatasets] = useState([])
  const [departments, setDepartments] = useState([])
  const [search, setSearch] = useState('')
  const [department, setDepartment] = useState('')
  const [loading, setLoading] = useState(true)
  const [uploading, setUploading] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [selected, setSelected] = useState(null)
  const [matches, setMatches] = useState([])
  const [checking, setChecking] = useState(false)
  const [downloading, setDownloading] = useState(false)
  const [dialogError, setDialogError] = useState('')
  const uploadDialog = useRef(null)

  useEffect(() => {
    let active = true
    getDatasets().then(data => {
      if (!active) return
      setDatasets(data.datasets)
      setDepartments(data.departments)
    }).catch(problem => {
      if (active) setError(problem.message)
    }).finally(() => {
      if (active) setLoading(false)
    })
    return () => { active = false }
  }, [])

  async function upload(event) {
    event.preventDefault()
    const form = event.currentTarget
    const body = new FormData(form)
    setUploading(true)
    setDialogError('')
    setMessage('')
    try {
      const result = await registerDataset(body)
      setDatasets(previous => [result.dataset, ...previous])
      setDepartments(previous => [...new Set([...previous, result.dataset.department])].sort())
      setSearch('')
      setDepartment('')
      setMessage('Registered ' + result.dataset.name + '. ' + result.existing_files.length + ' possible duplicate(s) found.')
      form.reset()
      uploadDialog.current.close()
    } catch (problem) {
      setDialogError(problem.message)
    } finally {
      setUploading(false)
    }
  }

  async function inspect(dataset) {
    setSelected(dataset)
    setMatches([])
    setChecking(true)
    setDialogError('')
    setMessage('')
    try {
      const result = await checkDuplicate(dataset.id)
      setMatches(result.existing_files)
    } catch (problem) {
      setDialogError(problem.message)
    } finally {
      setChecking(false)
    }
  }

  async function sendDownload({ existing_id, reason } = {}) {
    setDownloading(true)
    setDialogError('')
    try {
      await download({ dataset_id: selected.id, existing_id, reason })
      setSelected(null)
      setMessage(existing_id ? 'Existing copy downloaded.' : 'Dataset downloaded.')
    } catch (problem) {
      setDialogError(problem.message)
    } finally {
      setDownloading(false)
    }
  }

  const filter = search.trim().toLowerCase()
  const visible = datasets.filter(dataset =>
    (!department || dataset.department === department)
    && (!filter || [dataset.name, dataset.description].some(value => value?.toLowerCase().includes(filter))))

  return (
    <>
      <div className="page-heading split">
        <div><h1>Dataset registry</h1><p>Find a dataset, register a file, or reuse an existing copy.</p></div>
        <button className="primary" onClick={() => { setDialogError(''); uploadDialog.current.showModal() }}>Register dataset</button>
      </div>
      {error && <p role="alert" className="notice error">{error}</p>}
      {message && <p role="status" className="notice">{message}</p>}
      <div className="panel results">
        <div className="filters">
          <label>Search datasets<input type="search" value={search} maxLength={160}
            onChange={event => setSearch(event.target.value)} placeholder="Search by name or description" /></label>
          <label>Department<select value={department} onChange={event => setDepartment(event.target.value)}>
            <option value="">All departments</option>
            {departments.map(value => <option key={value}>{value}</option>)}
          </select></label>
        </div>
        {loading ? <p role="status">Loading datasets…</p> : !visible.length ? <p>No datasets found.</p> :
          <div className="table-wrap"><table>
            <thead><tr><th scope="col">Dataset</th><th scope="col">Department</th><th scope="col">Size</th><th scope="col">Action</th></tr></thead>
            <tbody>{visible.map(dataset => <tr key={dataset.id}>
              <th scope="row">{dataset.name}<small>{dataset.description}</small></th>
              <td>{dataset.department}</td><td>{size(dataset.size_bytes)}</td>
              <td><button onClick={() => inspect(dataset)}>{dataset.has_file ? 'Download' : 'Find copies'}</button></td>
            </tr>)}</tbody>
          </table></div>}
      </div>
      <dialog ref={uploadDialog} aria-labelledby="register-title" onCancel={event => { if (uploading) event.preventDefault() }}>
        <h2 id="register-title">Register a dataset</h2>
        <form onSubmit={upload} className="form-grid">
          <label>Dataset name<input name="name" required maxLength={160} /></label>
          <label>Description<textarea name="description" maxLength={1000} rows={3} /></label>
          <label>File (up to 50 MiB)<input type="file" name="file" required /></label>
          {dialogError && !selected && <p role="alert" className="notice error">{dialogError}</p>}
          <div className="dialog-actions">
            <button type="button" disabled={uploading} onClick={() => uploadDialog.current.close()}>Cancel</button>
            <button className="primary" disabled={uploading}>{uploading ? 'Registering…' : 'Register dataset'}</button>
          </div>
        </form>
      </dialog>
      {selected && <DuplicateModal dataset={selected} matches={matches} checking={checking} downloading={downloading}
        error={dialogError} onClose={() => setSelected(null)} onDownload={sendDownload} />}
    </>
  )
}
