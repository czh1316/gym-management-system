import dayjs from 'dayjs'
import 'dayjs/locale/zh-cn'

dayjs.locale('zh-cn')

const currencyFormatter = new Intl.NumberFormat('zh-CN', {
  minimumFractionDigits: 0,
  maximumFractionDigits: 0,
})

const currencyDecimalFormatter = new Intl.NumberFormat('zh-CN', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
})

/** 人民币金额。默认整数展示；明细/订单可传 digits=2。 */
export function formatCurrency(value, digits = 0) {
  const number = Number(value ?? 0)
  if (!Number.isFinite(number)) return '¥0'
  const formatter = digits === 0 ? currencyFormatter : currencyDecimalFormatter
  return `¥${formatter.format(number)}`
}

export function formatNumber(value) {
  const number = Number(value ?? 0)
  return Number.isFinite(number) ? new Intl.NumberFormat('zh-CN').format(number) : '0'
}

export function toDay(value) {
  if (!value) return null
  const d = dayjs(value)
  return d.isValid() ? d : null
}

export function formatDate(value, pattern = 'YYYY-MM-DD') {
  const d = toDay(value)
  return d ? d.format(pattern) : '—'
}

/** 12月24日 */
export function formatMonthDay(value) {
  return formatDate(value, 'MM月DD日')
}

/** 12-24 19:00 */
export function formatDateTime(value) {
  return formatDate(value, 'MM-DD HH:mm')
}

/** 12月24日 19:00 */
export function formatDateTimeCN(value) {
  return formatDate(value, 'MM月DD日 HH:mm')
}

export function formatTime(value) {
  return formatDate(value, 'HH:mm')
}

export function formatFullDateTime(value) {
  return formatDate(value, 'YYYY-MM-DD HH:mm')
}

export function formatWeekday(value) {
  return formatDate(value, 'dddd')
}

/** HH:mm - HH:mm（跨天时带日期） */
export function formatTimeRange(start, end) {
  const a = toDay(start)
  const b = toDay(end)
  if (!a || !b) return '—'
  if (a.isSame(b, 'day')) return `${a.format('HH:mm')} - ${b.format('HH:mm')}`
  return `${a.format('MM月DD日 HH:mm')} - ${b.format('MM月DD日 HH:mm')}`
}

/** 今天 / 明天 / 后天 / 周X */
export function relativeDay(value) {
  const d = toDay(value)
  if (!d) return ''
  const today = dayjs().startOf('day')
  const diff = d.startOf('day').diff(today, 'day')
  if (diff === 0) return '今天'
  if (diff === 1) return '明天'
  if (diff === 2) return '后天'
  if (diff === -1) return '昨天'
  return d.format('dddd')
}

export function durationLabel(minutes) {
  const m = Number(minutes || 0)
  if (!m) return '—'
  if (m < 60) return `${m} 分钟`
  const h = Math.floor(m / 60)
  const rest = m % 60
  return rest ? `${h} 小时 ${rest} 分钟` : `${h} 小时`
}

/** 将日期转为 <input type="datetime-local"> / el-date-picker 可用的 ISO 本地字符串 */
export function toInputDateTime(value) {
  const d = value ? dayjs(value) : dayjs()
  return d.isValid() ? d.format('YYYY-MM-DDTHH:mm:ss') : ''
}

/** 提交给后端前，把日期控件值规范为 ISO 本地时间 */
export function toApiDateTime(value) {
  if (!value) return null
  const d = dayjs(value)
  return d.isValid() ? d.format('YYYY-MM-DDTHH:mm:ss') : value
}

export function toApiDate(value) {
  if (!value) return null
  const d = dayjs(value)
  return d.isValid() ? d.format('YYYY-MM-DD') : value
}

export function greeting() {
  const hour = dayjs().hour()
  if (hour < 6) return '夜深了'
  if (hour < 11) return '早上好'
  if (hour < 14) return '中午好'
  if (hour < 18) return '下午好'
  return '晚上好'
}

export function percent(value, digits = 0) {
  const n = Number(value || 0)
  return `${n.toFixed(digits)}%`
}

export { dayjs }
