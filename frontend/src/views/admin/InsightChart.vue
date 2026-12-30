<script setup>
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import {
  BarController, BarElement, CategoryScale, Chart, Legend, LinearScale, LineController,
  LineElement, PointElement, ScatterController, Tooltip,
} from 'chart.js'
import { formatCurrency, formatNumber, percent } from '@/utils/format'

Chart.register(BarController, BarElement, CategoryScale, LinearScale, LineController,
  LineElement, PointElement, ScatterController, Legend, Tooltip)

const props = defineProps({
  kind: { type: String, required: true },
  title: { type: String, required: true },
  period: { type: String, required: true },
  rows: { type: Array, default: () => [] },
})
const canvas = ref(null)
let chart

const colors = ['#10948b', '#5576c7', '#df8133', '#9160bf', '#b8466e', '#75952f']
function series(rows) {
  const bar = (label, key, color = colors[0]) => ({
    label, type: 'bar', data: rows.map(row => row[key]), backgroundColor: color,
    borderRadius: 3, maxBarThickness: 32, order: 1, pointStyle: 'rectRounded',
  })
  const line = (label, key, yAxisID = 'y') => ({
    label, type: 'line', data: rows.map(row => row[key]), yAxisID,
    borderColor: colors[2], backgroundColor: colors[2], borderWidth: 2.5,
    pointRadius: rows.length > 31 ? 0 : 3, pointHoverRadius: 5, pointBorderWidth: 1,
    pointBorderColor: '#fff', pointStyle: 'circle',
  })
  switch (props.kind) {
    case 'attendanceTrend':
      return [bar('打卡人次', 'checkins'), line('出勤率', 'attendanceRate', 'rate')]
    case 'revenueTrend':
      return [bar('收入', 'income'), bar('支出', 'expense', '#91afe0'), line('利润', 'profit')]
    case 'memberGrowth':
      return [bar('新增会员', 'newMembers'), line('累计会员', 'totalMembers')]
    case 'popularEquipment':
      return rows.map((row, index) => ({
        label: row.name, data: [{ x: row.usageCount, y: row.usageHours }],
        backgroundColor: colors[index % colors.length], borderColor: '#fff', borderWidth: 1.5,
        pointRadius: 7, pointHoverRadius: 9, pointHitRadius: 6,
      }))
  }
}

function render() {
  chart?.destroy()
  const rows = props.rows
  if (!rows.length) return
  const scatter = props.kind === 'popularEquipment'
  const money = props.kind === 'revenueTrend'
  const grid = { color: '#e9edf2', drawTicks: false }
  const scales = {
    x: scatter
      ? { grid, grace: '10%', ticks: { precision: 0, maxTicksLimit: 7 }, title: { display: true, text: '使用次数（次）' } }
      : { grid: { display: false }, ticks: { maxRotation: 0, maxTicksLimit: 8 } },
    y: {
      grid, beginAtZero: true, grace: '10%',
      ticks: { precision: scatter || money ? 1 : 0, maxTicksLimit: 6, padding: 8 },
      title: { display: true, text: scatter ? '关联打卡时长（小时）' : money ? '金额（元）' : props.kind === 'memberGrowth' ? '人数' : '人次' },
    },
  }
  if (props.kind === 'attendanceTrend') {
    scales.rate = {
      position: 'right', beginAtZero: true, grid: { display: false },
      ticks: { maxTicksLimit: 6, callback: value => value + '%' },
    }
  }
  chart = new Chart(canvas.value, {
    type: scatter ? 'scatter' : 'bar',
    data: { labels: scatter ? [] : rows.map(row => row.label), datasets: series(rows) },
    options: {
      responsive: true, maintainAspectRatio: false, animation: false,
      color: '#536476', scales,
      interaction: scatter ? { mode: 'x', intersect: true } : { mode: 'index', intersect: false },
      plugins: {
        legend: {
          position: 'bottom',
          labels: { usePointStyle: true, boxHeight: 9, padding: 14, sort: (a, b) => a.datasetIndex - b.datasetIndex },
        },
        tooltip: {
          padding: 10, backgroundColor: '#18343d', bodySpacing: 5,
          callbacks: {
            title: ([item]) => scatter ? '' : rows[item.dataIndex].date || rows[item.dataIndex].month,
            label({ dataset, parsed }) {
              if (scatter) return `${dataset.label}  ${parsed.x} 次 · ${parsed.y} 小时`
              const value = dataset.yAxisID === 'rate' ? percent(parsed.y, 1)
                : money ? formatCurrency(parsed.y, 2) : formatNumber(parsed.y)
              return dataset.label + '  ' + value
            },
          },
        },
      },
    },
  })
}

onMounted(render)
watch(() => props.rows, render, { flush: 'post' })
onBeforeUnmount(() => chart?.destroy())
</script>

<template>
  <el-card shadow="never">
    <template #header>
      <div class="chart-header"><strong>{{ title }}</strong><span class="muted">{{ period }}</span></div>
    </template>
    <div class="plot">
      <canvas v-if="rows.length" ref="canvas" :data-chart="kind" :aria-label="period + title">
        {{ period }}{{ title }}
      </canvas>
      <el-empty v-else description="本期暂无数据" :image-size="80" />
    </div>
  </el-card>
</template>

<style scoped>
.chart-header { display:flex; align-items:center; justify-content:space-between; gap:8px; }
.chart-header strong { font-size:15px; }
.chart-header span { font-size:13px; white-space:nowrap; }
.plot { position:relative; height:260px; }
</style>
