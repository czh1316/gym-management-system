// 管理端图表通用基础配置：仅使用 Element Plus 默认朴素配色与标准坐标轴/网格，不做渐变或装饰效果。
export const CHART_COLORS = ['#409EFF', '#67C23A', '#E6A23C', '#F56C6C', '#909399']

export const chartLegend = {
  top: 0,
  left: 'center',
  itemWidth: 14,
  itemHeight: 8,
  textStyle: { color: '#606266', fontSize: 12 },
}

export function chartGrid(extra = {}) {
  return { left: 16, right: 20, top: 44, bottom: 8, containLabel: true, ...extra }
}

export function categoryAxis(data, extra = {}) {
  return {
    type: 'category',
    data,
    axisTick: { alignWithLabel: true },
    axisLine: { lineStyle: { color: '#DCDFE6' } },
    axisLabel: { color: '#606266', hideOverlap: true },
    ...extra,
  }
}

export function valueAxis(extra = {}) {
  return {
    type: 'value',
    axisLine: { show: false },
    axisTick: { show: false },
    axisLabel: { color: '#606266' },
    splitLine: { lineStyle: { color: '#EBEEF5' } },
    ...extra,
  }
}

/** 横向排行柱状图（热门课程/器械、卡种销售等），底部到顶部的顺序与传入数组一致。 */
export function rankBarOption({ names, values, name, color = CHART_COLORS[0], tooltipFormatter, valueName = '' }) {
  const tooltip = { trigger: 'axis', axisPointer: { type: 'shadow' } }
  if (tooltipFormatter) tooltip.formatter = tooltipFormatter
  return {
    color: [color],
    tooltip,
    grid: chartGrid({ top: 20, right: 40, left: 8 }),
    xAxis: valueAxis({ name: valueName, minInterval: 1 }),
    yAxis: categoryAxis(names, {
      inverse: true,
      axisTick: { show: false },
      axisLabel: { color: '#606266', interval: 0 },
    }),
    series: [
      {
        name,
        type: 'bar',
        barMaxWidth: 20,
        data: values,
        label: { show: true, position: 'right', color: '#606266', fontSize: 12 },
      },
    ],
  }
}
