import { formatCurrency } from '@/utils/format'

// 管理端图表通用基础配置：仅使用 Element Plus 默认朴素配色与标准坐标轴/网格，不做渐变或装饰效果。
const CHART_COLORS = ['#409EFF', '#67C23A', '#E6A23C', '#F56C6C', '#909399']

const chartLegend = {
  top: 0,
  left: 'center',
  itemWidth: 14,
  itemHeight: 8,
  textStyle: { color: '#606266', fontSize: 12 },
}

function chartGrid(extra = {}) {
  return { left: 16, right: 20, top: 44, bottom: 8, outerBoundsMode: 'same', ...extra }
}

function categoryAxis(data, extra = {}) {
  return {
    type: 'category',
    data,
    axisTick: { alignWithLabel: true },
    axisLine: { lineStyle: { color: '#DCDFE6' } },
    axisLabel: { color: '#606266', hideOverlap: true },
    ...extra,
  }
}

function valueAxis(extra = {}) {
  return {
    type: 'value',
    axisLine: { show: false },
    axisTick: { show: false },
    axisLabel: { color: '#606266' },
    splitLine: { lineStyle: { color: '#EBEEF5' } },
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
      { name: '收入', type: 'bar', barMaxWidth: 22, data: rows.map((row) => row.income) },
      { name: '支出', type: 'bar', barMaxWidth: 22, data: rows.map((row) => row.expense) },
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
        axisLabel: { color: '#606266', formatter: '{value}%' },
      }),
    ],
    series: [
      {
        name: '打卡人次', type: 'bar', barMaxWidth: 24, data: rows.map((row) => row.checkins),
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
      name: '打卡人次', type: 'bar', barMaxWidth: 26, data: rows.map((row) => row.count),
      label: { show: true, position: 'top', color: '#606266', fontSize: 12 },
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
      { name: '新增会员', type: 'bar', barMaxWidth: 24, data: rows.map((row) => row.newMembers) },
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
      axisLabel: { color: '#606266', interval: 0, overflow: 'truncate', width: 92 },
    }),
    series: [{
      name, type: 'bar', barMaxWidth: 20, data: rows.map((row) => row[field]),
      label: { show: true, position: 'right', color: '#606266', fontSize: 12 },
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
      name: '本月支出分类', type: 'pie', radius: '56%', center: ['50%', '44%'],
      label: { show: false },
      data: rows.map((row) => ({ name: row.name, value: row.amount })),
    }],
  }
}
