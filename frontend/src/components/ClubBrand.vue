<script setup>
import AppIcon from './AppIcon.vue'
defineProps({ compact: Boolean })
</script>

<template>
  <div class="club-brand" aria-label="跃动健身">
    <span class="club-emblem"><AppIcon name="barbell" :size="29" /></span>
    <span v-if="!compact" class="club-words">跃动健身<small>YUE FITNESS</small></span>
  </div>
</template>

<style scoped>
.club-brand { display:flex; align-items:center; gap:12px; white-space:nowrap; }
.club-emblem { width:40px; height:40px; display:grid; place-items:center; background:var(--volt); color:#17201e; border-radius:12px; }
.club-emblem svg { transform:rotate(-38deg); stroke-width:2.2; }
.club-words { font-size:19px; font-weight:800; letter-spacing:1px; line-height:1.2; }
.club-words small { display:block; margin-top:4px; font:800 10px/1 Arial,sans-serif; letter-spacing:1.6px; }
</style>
