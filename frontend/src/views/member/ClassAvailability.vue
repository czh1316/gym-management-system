<script setup>
import { computed } from 'vue'
const props = defineProps({ row: { type:Object, required:true } })
const full = computed(() => props.row.status === 'FULL' || Number(props.row.availableSeats) <= 0)
</script>

<template>
  <div class="course-tags">
    <el-tag v-if="row.booked" type="success" size="small">已预约</el-tag>
    <el-tag v-else-if="row.conflict" type="warning" size="small">时间冲突</el-tag>
    <el-tag v-if="full" type="info" size="small">已满</el-tag>
    <el-tag v-else-if="!row.conflict && !row.booked" type="primary" size="small">可预约</el-tag>
  </div>
</template>

<style scoped>
.course-tags { display:flex; gap:5px; flex-wrap:wrap; }
</style>
