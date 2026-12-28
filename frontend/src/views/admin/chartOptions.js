import { formatCurrency } from '@/utils/format'

const CHART_COLORS = ['#0b917a', '#e99943', '#7568d4', '#4194c9', '#d9687a', '#7c9a35']

const chartLegend = {
  top: 0,
  left: 'center',
  icon: 'circle',
  itemWidth: 9,
  itemGap: 21,
  itemHeight: 8,
  textStyle: { color: '#63756f', fontSize: 12 },
}

function chartGrid(extra = {}) {
  return { left: 16, right: 20, top: 44, bottom: 8, outerBoundsMode: 'same', ...extra }
}

function categoryAxis(data, extra = {}) {
  return {
    type: 'category',
    data,
    axisTick: { show: false },
    axisLine: { lineStyle: { color: '#e2ebe8' } },
    axisLabel: { color: '#63756f', hideOverlap: true },
    ...extra,
  }
}

function valueAxis(extra = {}) {
  return {
    type: 'value',
    axisLine: { show: false },
    axisTick: { show: false },
    axisLabel: { color: '#63756f' },
    splitLine: { lineStyle: { color: '#e5ece9', type: 'dashed' } },
    ...extra,
  }
}

const axisTooltip = { trigger: 'axis', confine: true, axisPointer: { type: 'shadow' } }
const money = (value) => formatCurrency(value, 2)

export function revenueOption(rows) {
  return {
    color: CHART_COLORS,
    tooltip: { ...axisTooltip, valueFormatter: money },
    legend: chartLegend,
    grid: chartGrid(),
    xAxis: categoryAxis(rows.map((row) => row.label)),
    yAxis: valueAxis(),
    series: [
      { name: '收入', type: 'bar', itemStyle: { borderRadius: [5, 5, 0, 0] }, barMaxWidth: 22, data: rows.map((row) => row.income) },
      { name: '支出', type: 'bar', itemStyle: { borderRadius: [5, 5, 0, 0] }, barMaxWidth: 22, data: rows.map((row) => row.expense) },
      { name: '利润', type: 'line', symbol: 'circle', symbolSize: 6, data: rows.map((row) => row.profit) },
    ],
  }
}

export function attendanceOption(rows) {
  const dense = rows.length > 30
  return {
    color: CHART_COLORS,
    tooltip: axisTooltip,
    legend: chartLegend,
    grid: chartGrid({ bottom: dense ? 42 : 8 }),
    dataZoom: dense ? [{
      type: 'slider', height: 18, bottom: 4, showDetail: false, minValueSpan: 6,
      brushSelect: false,
    }] : [],
    xAxis: categoryAxis(rows.map((row) => row.label)),
    yAxis: [
      valueAxis({ minInterval: 1 }),
      valueAxis({
        min: 0, max: ({ max }) => Math.max(100, Math.ceil(max / 10) * 10),
        splitLine: { show: false },
        axisLabel: { color: '#63756f', formatter: '{value}%' },
      }),
    ],
    series: [
      {
        name: '打卡人次', type: 'bar', itemStyle: { borderRadius: [5, 5, 0, 0] }, barMaxWidth: 24, data: rows.map((row) => row.checkins),
        tooltip: { valueFormatter: (value) => value + ' 人次' },
      },
      {
        name: '出勤率', type: 'line', yAxisIndex: 1, symbol: 'circle', symbolSize: 5,
        showSymbol: !dense, data: rows.map((row) => row.attendanceRate),
        tooltip: { valueFormatter: (value) => Number(value).toFixed(1) + '%' },
      },
    ],
  }
}

export function weekdayOption(rows) {
  return {
    color: CHART_COLORS,
    tooltip: axisTooltip,
    grid: chartGrid({ top: 30, left: 4, right: 4 }),
    xAxis: categoryAxis(rows.map((row) => row.weekday)),
    yAxis: valueAxis({ minInterval: 1 }),
    series: [{
      name: '打卡人次', type: 'bar', itemStyle: { borderRadius: [5, 5, 0, 0] }, barMaxWidth: 26, data: rows.map((row) => row.count),
      label: { show: true, position: 'top', color: '#63756f', fontSize: 12 },
    }],
  }
}

export function growthOption(rows) {
  return {
    color: CHART_COLORS,
    tooltip: axisTooltip,
    legend: chartLegend,
    grid: chartGrid(),
    xAxis: categoryAxis(rows.map((row) => row.label)),
    yAxis: valueAxis({ minInterval: 1 }),
    series: [
      { name: '新增会员', type: 'bar', itemStyle: { borderRadius: [5, 5, 0, 0] }, barMaxWidth: 24, data: rows.map((row) => row.newMembers) },
      { name: '累计会员', type: 'line', symbol: 'circle', symbolSize: 6, data: rows.map((row) => row.totalMembers) },
    ],
  }
}

function ranking(rows, name, field, describe) {
  const scroll = rows.length > 7
  return {
    color: CHART_COLORS,
    tooltip: {
      ...axisTooltip,
      renderMode: 'richText',
      formatter: ([point]) => point ? describe(rows[point.dataIndex]) : '',
    },
    grid: chartGrid({ top: 12, right: scroll ? 68 : 46, left: 0 }),
    dataZoom: scroll ? [{
      type: 'slider', yAxisIndex: 0, right: 0, width: 14, showDetail: false,
      startValue: 0, endValue: 6, zoomLock: true,
    }] : [],
    xAxis: valueAxis({ minInterval: 1 }),
    yAxis: categoryAxis(rows.map((row) => row.name), {
      inverse: true,
      axisTick: { show: false },
      axisLabel: { color: '#63756f', interval: 0, overflow: 'truncate', width: 92 },
    }),
    series: [{
      name, type: 'bar', itemStyle: { borderRadius: [0, 5, 5, 0] }, barMaxWidth: 16, data: rows.map((row) => row[field]),
      label: { show: true, position: 'right', color: '#63756f', fontSize: 12 },
    }],
  }
}

export function classesOption(rows) {
  return ranking(rows, '有效预约', 'bookings', (row) =>
    [row.name, row.sessionTime, row.category + ' · ' + row.coachName, '预约 ' + row.bookings + ' / ' + row.capacity,
      '上座率 ' + row.fillRate + '%'].join('\n'))
}

export function equipmentOption(rows) {
  return ranking(rows, '使用次数', 'usageCount', (row) =>
    [row.name, row.category, '使用 ' + row.usageCount + ' 次', '关联打卡时长 ' + row.usageHours + ' 小时'].join('\n'))
}

export function cardSalesOption(rows) {
  return ranking(rows, '售出数量', 'value', (row) =>
    [row.name, '售出 ' + row.value + ' 张', '销售额 ' + money(row.amount)].join('\n'))
}

export function categoryOption(rows) {
  return {
    color: CHART_COLORS,
    tooltip: {
      trigger: 'item', confine: true, renderMode: 'richText',
      formatter: ({ name, value, percent }) => name + '  ' + money(value) + '（' + percent + '%）',
    },
    legend: { ...chartLegend, top: 'auto', bottom: 0, type: 'scroll' },
    series: [{
      name: '本月支出分类', type: 'pie', radius: ['41%', '70%'], itemStyle: { borderRadius: 4, borderColor: '#fff', borderWidth: 2 }, center: ['50%', '44%'],
      label: { show: false },
      data: rows.map((row) => ({ name: row.name, value: row.amount })),
    }],
  }
}

// 总览复用收支页口径，图例允许单独查看收入、支出或利润。
export function cashflowOption(rows, bars) {
  const option = revenueOption(rows)
  option.grid = chartGrid({ left: 0, right: 10, top: 46, bottom: 0 })
  option.legend = { ...chartLegend, left: 0, top: 2 }
  if (bars) return option
  option.tooltip.axisPointer = { type: 'line' }
  option.xAxis = categoryAxis(rows.map(row => row.label), { boundaryGap: false })
  option.series = option.series.map(({ name, data }, index) => ({
    name, data, type: 'line', smooth: 0.32, symbol: 'circle', symbolSize: 7,
    itemStyle: { borderWidth: 1.5, borderColor: '#fff' },
    lineStyle: { width: index === 0 ? 3 : 2.5 },
    areaStyle: index === 0 ? {
      color: { type: 'linear', x: 0, y: 0, x2: 0, y2: 1, colorStops: [
        { offset: 0, color: 'rgba(15, 162, 121, .30)' },
        { offset: 1, color: 'rgba(15, 162, 121, 0)' },
      ] },
    } : undefined,
  }))
  return option
}

export function weeklyOption(rows, rate) {
  const seriesName = rate ? '出勤率' : '打卡人次'
  const label = v => rate ? v + '%' : v
  return {
    grid: chartGrid({ left: 0, top: 22, right: 0, bottom: 0 }),
    tooltip: { ...axisTooltip, valueFormatter: label },
    xAxis: categoryAxis(rows.map(row => row.label), {
      axisLine: { show: false },
      axisLabel: { color: '#c5d3cf', fontSize: 11, hideOverlap: true, margin: 12 },
    }),
    yAxis: valueAxis({
      show: false, minInterval: 1, min: 0,
      max: ({ max }) => Math.max(rate ? 100 : 1, max),
    }),
    series: [{
      name: seriesName, type: 'bar', barMaxWidth: 34, barWidth: '56%',
      itemStyle: { borderRadius: [6, 6, 2, 2] },
      label: { show: true, position: 'top', formatter: p => label(p.value), color: '#fff', fontSize: 12 },
      data: rows.map((row, i) => ({
        value: rate ? Math.round(row.attendanceRate * 10) / 10 : row.checkins,
        itemStyle: { color: i === rows.length - 1 ? '#c1f878' : '#62af97' },
      })),
    }],
  }
}

export function salesMixOption(rows) {
  const total = rows.reduce((sum, row) => sum + Number(row.value), 0)
  return {
    color: CHART_COLORS,
    title: {
      text: total.toLocaleString('zh-CN'), subtext: '累计售卡 / 张', left: 'center', top: 'center',
      textStyle: { fontSize: 26, color: '#162622' }, subtextStyle: { color: '#647370', fontSize: 12 },
    },
    tooltip: {
      trigger: 'item', confine: true, renderMode: 'richText',
      formatter: ({ data, percent }) => data.name + '  ' + data.value + ' 张（' + percent + '%）\n销售额 ' + money(data.amount),
    },
    series: [{
      type: 'pie', radius: ['69%', '90%'], center: ['50%', '50%'], label: { show: false },
      itemStyle: { borderRadius: 4, borderWidth: 2, borderColor: 'white' },
      data: rows.map(({ name, amount, value }) => ({ name, amount, value })),
    }],
  }
}

export { CHART_COLORS }
