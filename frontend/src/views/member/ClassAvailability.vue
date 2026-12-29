<script setup>
import { computed } from 'vue'
const props = defineProps({ row: { type:Object, required:true } })
const full = computed(() => props.row.status === 'FULL' || Number(props.row.availableSeats) <= 0)
</script>

<template>
  <el-space wrap>
    <el-tag v-if="row.booked" type="success">已预约</el-tag>
    <el-tag v-else-if="row.conflict" type="warning">时间冲突</el-tag>
    <el-tag v-if="full" type="info">已满</el-tag>
    <el-tag v-else-if="!row.booked && !row.conflict" type="primary">可预约</el-tag>
  </el-space>
</template>
