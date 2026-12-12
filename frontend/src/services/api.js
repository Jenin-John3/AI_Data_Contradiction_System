async function request(endpoint, options) {
  const response = await fetch('/api' + endpoint, options)
  if (!response.ok) {
    const body = await response.json().catch(() => ({}))
    const error = new Error(body.error || 'The server could not complete the request.')
    error.status = response.status
    throw error
  }
  return response
}

async function json(endpoint, options) {
  return (await request(endpoint, options)).json()
}

function post(body) {
  return { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }
}

export const health = () => json('/health')
export const session = () => json('/auth/session')
export const login = (role, password) => json('/auth/login', post({ role, password }))
export const logout = () => request('/auth/logout', { method: 'POST' })
export const getDatasets = () => json('/datasets')
export const registerDataset = body => json('/datasets', { method: 'POST', body })
export const checkDuplicate = dataset_id => json('/check-duplicate', post({ dataset_id }))
export const compare = (left_id, right_id) => json('/compare', post({ left_id, right_id }))
export const getStats = () => json('/stats')
export const getDownloads = () => json('/downloads')

export async function download(body) {
  const response = await request('/downloads', post(body))
  const disposition = response.headers.get('Content-Disposition') || ''
  const encoded = disposition.match(/filename\*=UTF-8''([^;]+)/i)?.[1]
  const filename = encoded ? decodeURIComponent(encoded) : disposition.match(/filename="([^"]+)"/i)?.[1]
  const url = URL.createObjectURL(await response.blob())
  const link = document.createElement('a')
  link.href = url
  link.download = filename || 'dataset'
  document.body.appendChild(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
