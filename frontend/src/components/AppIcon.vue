<script setup>
import {
  Aim, ArrowRight, BottomRight, Calendar, ChatDotRound, Clock, Coin, CreditCard, DataAnalysis,
  DataLine, Document, DocumentChecked, Finished, Histogram, House, Location,
  Medal, Odometer, Stamp, Tickets, Timer, Tools, TrendCharts, User, UserFilled, Wallet,
} from '@element-plus/icons-vue'

defineProps({
  name: { type: String, required: true },
  size: { type: Number, default: 18 },
})

const icons = {
  'layout-dashboard': Odometer, 'chart-histogram': Histogram, 'chart-line': DataLine,
  'trending-up': TrendCharts, users: User, 'user-star': Medal, 'user-circle': UserFilled,
  'credit-card': CreditCard, 'receipt-2': Tickets, wallet: Wallet, 'currency-yen': Coin,
  'calendar-event': Calendar, 'calendar-check': DocumentChecked, 'calendar-week': Calendar,
  'calendar-time': Timer, 'map-pin': Location, barbell: Tools, fingerprint: Stamp,
  home: House, target: Aim, 'clipboard-text': Document, 'clipboard-list': Finished,
  clock: Clock, activity: DataAnalysis, 'arrow-down-right': BottomRight,
  'chevron-right': ArrowRight, messages: ChatDotRound,
}
</script>

<template>
  <el-icon v-if="icons[name]" class="app-icon" :size="size" aria-hidden="true">
    <component :is="icons[name]" />
  </el-icon>
</template>
