import { ref } from 'vue'
import { getStoredUser } from './auth'

// 每段对话单独保存，切换会话时只改选中项，不重写其他对话。
export function useChatHistory(training) {
  const { role, id } = getStoredUser()
  const owner = `yue_fitness_chat:v1:${role}:${id}:`
  const turns = ref([])
  const current = ref('')
  const records = ref([])
  const storageError = ref('')
  let prefix

  function read(key) {
    const record = JSON.parse(localStorage.getItem(key))
    if (!Number.isFinite(record?.updated) || !Array.isArray(record.turns) || !record.turns.length) return
    if (!record.turns.every(t => typeof t?.question === 'string' && typeof t.answer === 'string' &&
      typeof t.complete === 'boolean' && typeof t.error === 'string')) return
    for (const turn of record.turns) {
      if (!turn.complete && !turn.error) turn.error = '生成已中断'
    }
    return record
  }

  function list() {
    const items = []
    try {
      for (const key of Object.keys(localStorage)) {
        if (!key.startsWith(prefix + 'thread:')) continue
        try {
          const record = read(key)
          if (record) items.push({ key, updated: record.updated, title: record.turns[0].question, count: record.turns.length })
        } catch {
          // 单条记录损坏不影响浏览其他对话。
        }
      }
    } catch {
      storageError.value = '本地记录不可用，请检查浏览器存储设置'
    }
    records.value = items.sort((a, b) => b.updated - a.updated)
  }

  function select(key = '') {
    try {
      const record = key && key.startsWith(prefix + 'thread:') ? read(key) : null
      current.value = record ? key : ''
      turns.value = record?.turns || []
      if (training && record?.preferences) {
        const { goal, experience, daysPerWeek, minutes } = record.preferences
        Object.assign(training.value, { goal, experience, daysPerWeek, minutes })
      }
      if (current.value) localStorage.setItem(prefix + 'active', key)
      else localStorage.removeItem(prefix + 'active')
      storageError.value = ''
    } catch {
      storageError.value = '无法切换本地记录，请检查浏览器存储设置'
    }
  }

  function restore(period) {
    prefix = owner + period + ':'
    turns.value = []
    current.value = ''
    try {
      select(localStorage.getItem(prefix + 'active'))
    } catch {
      storageError.value = '本地记录不可用，请检查浏览器存储设置'
    }
  }

  function save() {
    if (!turns.value.length) return
    if (!current.value) current.value = prefix + 'thread:' + Date.now() + '-' + Math.random().toString(36).slice(2)
    try {
      const record = { updated: Date.now(), turns: turns.value }
      if (training) {
        // 身高、体重以最新个人资料或手动输入为准。
        const { goal, experience, daysPerWeek, minutes } = training.value
        record.preferences = { goal, experience, daysPerWeek, minutes }
      }
      localStorage.setItem(current.value, JSON.stringify(record))
      localStorage.setItem(prefix + 'active', current.value)
      storageError.value = ''
    } catch {
      storageError.value = '对话未能完整保存，请检查浏览器存储权限或释放空间'
    }
  }

  function remove(key) {
    try {
      localStorage.removeItem(key)
      if (current.value === key) select()
      list()
    } catch {
      storageError.value = '删除失败，请检查浏览器存储设置'
    }
  }

  return { turns, current, records, storageError, restore, save, select, list, remove }
}
