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
const rules = {
  heightCm: [{ type: 'number', required: true, min: 100, max: 250, message: '请输入 100–250 cm', trigger: 'blur' }],
  weightKg: [{ type: 'number', required: true, min: 20, max: 300, message: '请输入 20–300 kg', trigger: 'blur' }],
}
defineExpose({
  validate: () => !importing.value && form.value.validate().catch(() => false),
})
</script>

<template>
  <el-form ref="form" :model="training" :rules="rules" label-position="top" :disabled="busy || importing"
    scroll-to-error novalidate @submit.prevent="emit('plan')">
    <el-row :gutter="12">
      <el-col :span="12">
        <el-form-item prop="heightCm" label="身高（cm）">
          <el-input v-model.number="training.heightCm" type="number" step="0.1" placeholder="如 170" />
        </el-form-item>
      </el-col>
      <el-col :span="12">
        <el-form-item prop="weightKg" label="体重（kg）">
          <el-input v-model.number="training.weightKg" type="number" step="0.1" placeholder="如 65" />
        </el-form-item>
      </el-col>
    </el-row>
    <el-button link type="primary" class="mb-16" :loading="importing" @click="importProfile">从个人资料带入身高和体重</el-button>
    <el-form-item label="训练目标">
      <el-select v-model="training.goal">
        <el-option v-for="goal in ['增强体能', '减脂塑形', '增肌增力', '改善耐力']" :key="goal" :value="goal" />
      </el-select>
    </el-form-item>
    <el-form-item label="训练经验">
      <el-select v-model="training.experience">
        <el-option v-for="level in ['刚开始', '有一定基础', '长期训练']" :key="level" :value="level" />
      </el-select>
    </el-form-item>
    <el-row :gutter="12">
      <el-col :span="12">
        <el-form-item label="每周训练">
          <el-select v-model="training.daysPerWeek">
            <el-option v-for="n in 7" :key="n" :value="n" :label="n + ' 天'" />
          </el-select>
        </el-form-item>
      </el-col>
      <el-col :span="12">
        <el-form-item label="每次时长">
          <el-select v-model="training.minutes">
            <el-option v-for="n in [15, 20, 30, 40, 45, 60, 75, 90]" :key="n" :value="n" :label="n + ' 分钟'" />
          </el-select>
        </el-form-item>
      </el-col>
    </el-row>
    <el-text tag="p" class="privacy">生成计划或提问时，训练资料和近期对话将发往硅基流动。修改不会写回个人资料。</el-text>
    <el-button type="primary" native-type="submit" class="generate">生成一周训练计划</el-button>
  </el-form>
</template>

<style scoped>
.generate { width:100%; }
.privacy { line-height:1.6; margin:0 0 14px; }
.el-form :deep(.el-form-item__error) { position:static; line-height:1.5; }
</style>
