import axios from 'axios'
import { ElMessage } from 'element-plus'
import { clearStoredUser } from '@/stores/auth'

const http = axios.create({
  baseURL: import.meta.env.VITE_API_BASE || '',
  timeout: 20000,
  withCredentials: true,
})

http.interceptors.response.use(
  (response) => {
    const body = response.data
    if (body && typeof body === 'object' && 'code' in body) {
      if (body.code === 0) return body.data
      const error = new Error(body.message || '请求失败')
      if (!response.config?.silent) ElMessage.error(error.message)
      return Promise.reject(error)
    }
    return body
  },
  (error) => {
    const status = error.response?.status
    const message =
      error.response?.data?.message ||
      error.response?.data?.error ||
      (error.code === 'ECONNABORTED'
        ? '请求超时，请稍后重试'
        : !error.response
          ? '无法连接后端服务，请确认后端已在 3300 端口启动'
          : '操作失败，请稍后重试')

    if (status === 401) {
      clearStoredUser()
      if (!error.config?.silent && !window.location.pathname.startsWith('/login')) {
        window.location.assign('/login')
      }
    }
    if (!error.config?.silent) ElMessage.error(message)

    const wrapped = new Error(message)
    wrapped.status = status
    wrapped.raw = error
    return Promise.reject(wrapped)
  },
)

export function cleanParams(source) {
  const params = {}
  Object.entries(source).forEach(([key, value]) => {
    if (value !== '' && value !== null && value !== undefined) params[key] = value
  })
  return params
}

export default http
