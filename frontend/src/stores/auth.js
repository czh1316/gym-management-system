import { reactive } from 'vue'
import { ROLE_HOME } from '@/utils/constants'

const STORAGE_KEY = 'yue_fitness_user'
const ROLE_KEY = 'yue_fitness_last_role'

function readStoredUser() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw)
    return parsed && parsed.role ? parsed : null
  } catch {
    return null
  }
}

export const authState = reactive({
  user: readStoredUser(),
  verified: false,
})

export function getStoredUser() {
  return authState.user || readStoredUser()
}

export function setStoredUser(user) {
  authState.user = user || null
  authState.verified = Boolean(user)
  if (user?.role) localStorage.setItem(ROLE_KEY, user.role)
  if (user) localStorage.setItem(STORAGE_KEY, JSON.stringify(user))
  else localStorage.removeItem(STORAGE_KEY)
}

export function clearStoredUser() {
  authState.user = null
  authState.verified = false
  localStorage.removeItem(STORAGE_KEY)
}

export function getLastRole() {
  return localStorage.getItem(ROLE_KEY)
}

export function homeForRole(role) {
  return ROLE_HOME[role] || '/login'
}

export function isLoggedIn() {
  return Boolean(authState.user)
}
