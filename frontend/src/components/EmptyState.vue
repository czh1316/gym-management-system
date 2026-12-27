<script setup>
defineProps({
  title: { type: String, default: '暂无数据' },
  description: { type: String, default: '' },
})
</script>

<template>
  <el-empty :description="description || title" :image-size="72">
    <slot />
  </el-empty>
</template>
