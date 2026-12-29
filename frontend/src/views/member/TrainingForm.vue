<script setup>
import { ref } from 'vue'
import { ElMessage } from 'element-plus'
import http from '@/api/http'

const training = defineModel({ type: Object, required: true })
defineProps({ busy: Boolean })
const emit = defineEmits(['plan'])
const importing = ref(false)
const form = ref(null)
async function importProfile() {
  importing.value = true
  try {
    const { heightCm, weightKg } = await http.get('/api/member/profile')
    if (heightCm != null) training.value.heightCm = Number(heightCm)
    if (weightKg != null) training.value.weightKg = Number(weightKg)
    if (heightCm == null || weightKg == null) ElMessage.info('个人资料不完整，请补充身高和体重')
  } catch {
    // HTTP 拦截器已提示，可继续手动输入。
  } finally {
    importing.value = false
  }
}
defineExpose({ validate: () => !importing.value && form.value.reportValidity() })
</script>

<template>
  <form ref="form" @submit.prevent="emit('plan')">
    <fieldset :disabled="busy || importing">
      <div class="row">
        <label>身高（cm）<input v-model.number="training.heightCm" type="number" required min="100" max="250" step="0.1" placeholder="如 170" /></label>
        <label>体重（kg）<input v-model.number="training.weightKg" type="number" required min="20" max="300" step="0.1" placeholder="如 65" /></label>
      </div>
      <button type="button" class="import" @click="importProfile">{{ importing ? '正在读取…' : '从个人资料带入身高和体重' }}</button>
      <label>训练目标<select v-model="training.goal"><option v-for="goal in ['增强体能', '减脂塑形', '增肌增力', '改善耐力']" :key="goal">{{ goal }}</option></select></label>
      <label>训练经验<select v-model="training.experience"><option v-for="level in ['刚开始', '有一定基础', '长期训练']" :key="level">{{ level }}</option></select></label>
      <div class="row">
        <label>每周训练<select v-model="training.daysPerWeek"><option v-for="n in 7" :key="n" :value="n">{{ n }} 天</option></select></label>
        <label>每次时长<select v-model="training.minutes"><option v-for="n in [15, 20, 30, 40, 45, 60, 75, 90]" :key="n" :value="n">{{ n }} 分钟</option></select></label>
      </div>
      <p>生成或发送消息时，训练资料和近期对话将发往硅基流动。此处的修改不会写回个人资料。</p>
      <el-button type="primary" native-type="submit" :disabled="busy || importing">生成一周训练计划</el-button>
    </fieldset>
  </form>
</template>

<style scoped>
fieldset { min-width:0; padding:0; margin:0; border:0; }
.row { display:grid; grid-template-columns:1fr 1fr; gap:12px; }
label { display:block; margin-top:18px; font-size:13px; font-weight:550; }
input,select { color:var(--ink); background:white; font-size:14px; font-family:inherit; width:100%; border:1px solid #d5dfdc; border-radius:8px; padding:0 10px; height:40px; margin-top:8px; }
input:focus,select:focus { outline:2px solid #55a696; outline-offset:1px; }
.import { background:none; border:none; padding:10px 0 0; color:var(--green); font-size:13px; cursor:pointer; }
:disabled:not(fieldset) { opacity:.7; cursor:default; }
p { color:var(--muted); font-size:12px; line-height:1.7; margin:20px 0 12px; }
.el-button { width:100%; height:42px; font-weight:600; }
</style>
