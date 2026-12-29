<script setup>
import { computed } from 'vue'
import { formatCurrency, percent } from '@/utils/format'

const props = defineProps({
  kind: { type: String, required: true },
  rows: { type: Array, default: () => [] },
})

const totalSales = computed(() => props.rows.reduce((sum, row) => sum + Number(row.value), 0))
const totalExpense = computed(() => props.rows.reduce((sum, row) => sum + Number(row.amount), 0))

function share(value, total) {
  return total > 0 ? Math.min(100, Math.round(value / total * 1000) / 10) : 0
}
</script>

<template>
  <el-table :key="kind" :data="rows" border :data-report="kind" empty-text="暂无数据">
    <template v-if="kind === 'revenueTrend'">
      <el-table-column prop="month" label="月份" width="96" />
      <el-table-column prop="income" label="收入" align="right" min-width="118">
        <template #default="{ row }">{{ formatCurrency(row.income, 2) }}</template>
      </el-table-column>
      <el-table-column prop="expense" label="支出" align="right" min-width="118">
        <template #default="{ row }">{{ formatCurrency(row.expense, 2) }}</template>
      </el-table-column>
      <el-table-column prop="profit" label="利润" align="right" min-width="118">
        <template #default="{ row }">{{ formatCurrency(row.profit, 2) }}</template>
      </el-table-column>
    </template>
    <template v-else-if="kind === 'memberGrowth'">
      <el-table-column prop="month" label="月份" width="96" />
      <el-table-column prop="newMembers" label="新增会员" align="right" min-width="90" />
      <el-table-column prop="totalMembers" label="累计会员" align="right" min-width="90" />
    </template>
    <template v-else-if="kind === 'popularClasses'">
      <el-table-column type="index" label="排名" width="64" align="center" />
      <el-table-column prop="name" label="课程" min-width="138" show-overflow-tooltip />
      <el-table-column prop="sessionTime" label="开课时间" min-width="164" />
      <el-table-column prop="category" label="分类" min-width="100" show-overflow-tooltip />
      <el-table-column prop="coachName" label="教练" min-width="90" show-overflow-tooltip />
      <el-table-column label="已约 / 容量" width="120" align="center">
        <template #default="{ row }">{{ row.bookings }} / {{ row.capacity }}</template>
      </el-table-column>
      <el-table-column label="上座率" min-width="144">
        <template #default="{ row }">
          <el-progress :percentage="Math.min(100, row.fillRate)">{{ percent(row.fillRate, 1) }}</el-progress>
        </template>
      </el-table-column>
    </template>
    <template v-else-if="kind === 'popularEquipment'">
      <el-table-column type="index" label="排名" width="64" align="center" />
      <el-table-column prop="name" label="器械" min-width="138" show-overflow-tooltip />
      <el-table-column prop="category" label="分类" min-width="100" show-overflow-tooltip />
      <el-table-column prop="usageCount" label="使用次数" min-width="96" align="right" />
      <el-table-column prop="usageHours" label="打卡时长（小时）" min-width="150" align="right" />
    </template>
    <template v-else-if="kind === 'cardSales'">
      <el-table-column prop="name" label="卡种" min-width="120" show-overflow-tooltip />
      <el-table-column prop="value" label="售出张数" min-width="96" align="right" />
      <el-table-column label="销售额" min-width="118" align="right">
        <template #default="{ row }">{{ formatCurrency(row.amount, 2) }}</template>
      </el-table-column>
      <el-table-column label="销量占比" min-width="144">
        <template #default="{ row }"><el-progress :percentage="share(row.value, totalSales)" /></template>
      </el-table-column>
    </template>
    <template v-else-if="kind === 'categoryBreakdown'">
      <el-table-column prop="name" label="分类" min-width="100" show-overflow-tooltip />
      <el-table-column label="金额" min-width="118" align="right">
        <template #default="{ row }">{{ formatCurrency(row.amount, 2) }}</template>
      </el-table-column>
      <el-table-column label="支出占比" min-width="144">
        <template #default="{ row }"><el-progress :percentage="share(row.amount, totalExpense)" /></template>
      </el-table-column>
    </template>
  </el-table>
</template>
