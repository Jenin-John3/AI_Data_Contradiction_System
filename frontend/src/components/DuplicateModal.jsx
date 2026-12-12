import { useEffect, useRef, useState } from 'react'

export default function DuplicateModal({ dataset, matches, checking, downloading, error, onClose, onDownload }) {
  const dialog = useRef(null)
  const [reason, setReason] = useState('')
  const busy = checking || downloading

  useEffect(() => {
    const element = dialog.current
    element.showModal()
    return () => element.close()
  }, [])

  return <dialog ref={dialog} aria-labelledby="duplicate-title" onCancel={event => {
    event.preventDefault()
    if (!busy) onClose()
  }}>
    <h2 id="duplicate-title">{matches.length ? 'Possible duplicate found' : 'Download dataset'}</h2>
    <p>{dataset.name}</p>
    {checking && <p role="status">Checking for existing copies…</p>}
    {!busy && !error && !matches.length && <p>No matching copies were found.</p>}
    {error && <p role="alert" className="notice error">{error}</p>}
    {matches.length > 0 && <ul className="matching-copies">
      {matches.map(match => <li key={match.id}>
        <div><strong>{match.name}</strong>
          <small>{match.department} · {match.match_type === 'exact_hash' ? 'Identical SHA-256' : match.similarity_score * 100 + '% name similarity'}</small>
        </div>
        <button type="button" disabled={busy || !match.has_file} onClick={() => onDownload({ existing_id: match.id })}>
          {match.has_file ? 'Use existing copy' : 'File unavailable'}
        </button>
      </li>)}
    </ul>}
    <form onSubmit={event => { event.preventDefault(); onDownload({ reason: reason.trim() }) }}>
      {matches.length > 0 && dataset.has_file && <label>Reason for downloading the requested file
        <textarea value={reason} maxLength={500} required rows={2} onChange={event => setReason(event.target.value)} />
      </label>}
      {!dataset.has_file && <p>The requested file is unavailable.</p>}
      <div className="dialog-actions">
        <button type="button" onClick={onClose} disabled={busy}>Close</button>
        {!checking && dataset.has_file && (!error || matches.length > 0) &&
          <button className="primary" disabled={downloading || (matches.length > 0 && !reason.trim())}>
            {downloading ? 'Downloading…' : matches.length ? 'Proceed anyway' : 'Download file'}
          </button>}
      </div>
    </form>
  </dialog>
}
