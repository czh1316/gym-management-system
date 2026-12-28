// 全局枚举与展示文案。所有页面的状态/标签统一从这里取值。

export const MEMBER_STATUS = {
  ACTIVE: { label: '正常', tone: 'green' },
  FROZEN: { label: '已冻结', tone: 'gray' },
}

export const COACH_STATUS = {
  ACTIVE: { label: '在职', tone: 'green' },
  INACTIVE: { label: '已停用', tone: 'gray' },
}

export const PLAN_STATUS = {
  ACTIVE: { label: '在售', tone: 'green' },
  INACTIVE: { label: '已下架', tone: 'gray' },
}

export const CARD_STATUS = {
  ACTIVE: { label: '生效中', tone: 'green' },
  FROZEN: { label: '已冻结', tone: 'gray' },
  EXPIRED: { label: '已过期', tone: 'orange' },
  EXHAUSTED: { label: '次数用完', tone: 'orange' },
  REFUNDED: { label: '已退款', tone: 'red' },
}

export const PAYMENT_STATUS = {
  PENDING: { label: '待支付', tone: 'orange' },
  PAID: { label: '已支付', tone: 'green' },
  CANCELLED: { label: '已取消', tone: 'gray' },
  REFUNDED: { label: '已退款', tone: 'red' },
}

export const BOOKING_STATUS = {
  CONFIRMED: { label: '已预约', tone: 'green' },
  CANCELLED: { label: '已取消', tone: 'gray' },
  ATTENDED: { label: '已签到', tone: 'blue' },
  ABSENT: { label: '未到场', tone: 'red' },
  COMPLETED: { label: '已完成', tone: 'blue' },
}

export const CLASS_STATUS = {
  OPEN: { label: '报名中', tone: 'green' },
  FULL: { label: '已满员', tone: 'orange' },
  FINISHED: { label: '已结束', tone: 'gray' },
  CANCELLED: { label: '已取消', tone: 'red' },
}

export const VENUE_STATUS = {
  ACTIVE: { label: '可用', tone: 'green' },
  MAINTENANCE: { label: '维护中', tone: 'orange' },
  INACTIVE: { label: '已停用', tone: 'gray' },
}

export const EQUIPMENT_STATUS = {
  NORMAL: { label: '正常', tone: 'green' },
  MAINTENANCE: { label: '维修中', tone: 'orange' },
  SCRAPPED: { label: '已报废', tone: 'gray' },
}

export const PAYMENT_METHOD = {
  WECHAT: '微信支付',
  ALIPAY: '支付宝',
  BANK_CARD: '银行卡',
  CASH: '现金',
}

export const CARD_TYPE = {
  DURATION: '期限卡',
  SESSION: '次卡',
}

export const INTENSITY = {
  LOW: '轻松',
  MEDIUM: '适中',
  HIGH: '高强度',
}

export const CHECKIN_TYPE = {
  GYM: '自主训练',
  CLASS: '课程签到',
  COACH: '私教签到',
}

export const CLASS_CATEGORIES = ['力量塑形', '瑜伽普拉提', '有氧燃脂', '体能训练', '运动康复', '格斗搏击']
export const courseIcons = {
  力量塑形: 'barbell', 瑜伽普拉提: 'yoga', 有氧燃脂: 'run',
  体能训练: 'activity', 运动康复: 'user-star', 格斗搏击: 'target',
}

export const DIFFICULTIES = ['初级', '中级', '高级']

export const EQUIPMENT_CATEGORIES = ['有氧器械', '力量器械', '自由重量', '康复器械', '瑜伽普拉提', '格斗器材']

export const VENUE_TYPES = ['力量区', '有氧区', '团课教室', '瑜伽室', '私教区', '格斗区']

export const EXPENSE_CATEGORIES = ['房租物业', '员工薪酬', '器械采购', '设备维护', '水电能耗', '市场推广', '其他']

export const STATUS_MAPS = {
  member: MEMBER_STATUS,
  coach: COACH_STATUS,
  plan: PLAN_STATUS,
  card: CARD_STATUS,
  payment: PAYMENT_STATUS,
  booking: BOOKING_STATUS,
  class: CLASS_STATUS,
  venue: VENUE_STATUS,
  equipment: EQUIPMENT_STATUS,
}

export const ROLE_LABEL = {
  ADMIN: '管理员',
  MEMBER: '会员',
  COACH: '教练',
}

export const ROLE_HOME = {
  ADMIN: '/admin/dashboard',
  MEMBER: '/member/home',
  COACH: '/coach/dashboard',
}
