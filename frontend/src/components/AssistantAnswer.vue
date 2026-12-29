<script setup>
import { computed } from 'vue'

const props = defineProps({ text: { type: String, required: true } })
// 只渲染少量排版语法，模型输出始终作为文本处理。
const lines = computed(() => props.text.split(/\r?\n/).map(line => {
  const value = line.trim()
  return {
    heading: /^#{1,6}\s/.test(value) || /^\*\*[^*]+\*\*$/.test(value),
    bullet: /^[-*]\s/.test(value),
    parts: value.replace(/^(?:#{1,6}|[-*])\s+/, '').split(/\*\*([^*]+)\*\*/g),
    separator: /^-{3,}$/.test(value),
  }
}))
</script>

<template>
  <div class="answer" dir="auto">
    <template v-for="(line, i) in lines" :key="i">
      <hr v-if="line.separator" />
      <div v-else-if="line.parts[0] || line.parts.length > 1" :class="{ heading: line.heading, bullet: line.bullet }">
        <template v-for="(part, j) in line.parts" :key="j"><strong v-if="j % 2">{{ part }}</strong><template v-else>{{ part }}</template></template>
      </div>
      <div v-else class="space"></div>
    </template>
  </div>
</template>

<style scoped>
.answer { font-size:15px; line-height:1.85; }
.heading { color:var(--green); font-weight:700; margin:10px 0 4px; font-size:16px; }
.bullet { padding-left:1.25em; position:relative; }
.bullet::before { content:'•'; position:absolute; left:3px; color:var(--green); }
.space { height:9px; }
hr { border:0; border-top:1px solid var(--rule); margin:12px 0; }
</style>
