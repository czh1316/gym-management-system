import { clearStoredUser } from '@/stores/auth'
import { readEvents } from './sse'

export async function chat(role, body, signal, onEvent) {
  const base = (import.meta.env.VITE_API_BASE || '').replace(/\/$/, '')
  const response = await fetch(base + '/api/' + role + '/ai/chat', {
    method: 'POST', credentials: 'include', signal,
    headers: { 'Content-Type': 'application/json', Accept: 'text/event-stream, application/json' },
    body: JSON.stringify(body),
  })
  if (response.status === 401) {
    clearStoredUser()
    window.location.assign('/login')
  }
  if (!response.ok || !response.headers.get('Content-Type')?.includes('text/event-stream')) {
    const error = await response.json().catch(() => null)
    throw new Error(error?.message || '未能建立对话，请稍后再试')
  }
  await readEvents(response.body, onEvent)
}
