<script setup>
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { ElMessage } from 'element-plus'
import { Plus } from '@element-plus/icons-vue'
import AppIcon from '@/components/AppIcon.vue'
import AssistantAnswer from '@/components/AssistantAnswer.vue'
import DecisionSummary from './admin/DecisionSummary.vue'
import TrainingForm from './member/TrainingForm.vue'
import http from '@/api/http'
import { chat } from '@/api/assistant'

const route = useRoute()
const admin = route.meta.role === 'ADMIN'
const periods = [7, 30, 90]
const days = ref(periods.includes(Number(route.query.days)) ? Number(route.query.days) : 30)
const report = ref(null)
const loadError = ref('')
const loading = ref(false)
const training = ref({ heightCm: '', weightKg: '', goal: '增强体能', experience: '刚开始', daysPerWeek: 3, minutes: 40 })
const form = ref(null)
const turns = ref([])
const question = ref('')
const busy = ref(false)
const conversation = ref(null)
const input = ref(null)
const canAsk = computed(() => !busy.value && (!admin || !!report.value))
const suggestions = admin ? [
  ['chart-line', '经营复盘', '与上期相比，哪些变化最值得关注？列出下周优先做的三件事。'],
  ['credit-card', '续卡与回款', '根据到期卡和待收款情况，如何安排本周跟进工作？'],
  ['calendar-week', '排班建议', '结合打卡分布与团课、私教预约，怎样调整排班并验证效果？'],
] : [
  ['calendar-week', '一周计划', '请按我的目标安排一周训练，写清每天的动作、组次和休息。'],
  ['home', '居家训练', '没有器械时，我可以在家做哪些训练？请给出完整的一节课。'],
  ['activity', '训练强度', '如何判断训练强度适合我？下一周怎样增加训练量？'],
]
let controller
let following = true

function reset() {
  turns.value = []
  question.value = ''
}
async function loadReport() {
  loading.value = true
  report.value = null
  loadError.value = ''
  try {
    report.value = await http.get('/api/admin/ai/report', { params: { days: days.value }, silent: true })
  } catch (error) {
    loadError.value = error.message
  } finally {
    loading.value = false
  }
}
if (admin) watch(days, () => { reset(); loadReport() }, { immediate: true })
function follow() {
  const el = conversation.value
  following = el.scrollHeight - el.scrollTop - el.clientHeight < 60
}
async function scroll() {
  await nextTick()
  const el = conversation.value
  if (el && following) el.scrollTop = el.scrollHeight
}
function choose(text) {
  question.value = text
  input.value.focus()
}
function keydown(event) {
  if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
    event.preventDefault()
    send()
  }
}
function stop() { controller?.abort() }
onBeforeUnmount(stop)
async function send(text = question.value) {
  const message = text.trim()
  if (!message || !canAsk.value) return
  if (!admin && !(await form.value.validate())) return
  if (!canAsk.value) return
  const history = turns.value.filter(t => t.complete).slice(-4).map(t => ({ question: t.question, answer: t.answer.slice(0, 4000) }))
  const context = admin ? { days: days.value } : { training: training.value }
  turns.value.push({ question: message, answer: '', complete: false, error: '' })
  const turn = turns.value.at(-1)
  if (message === question.value.trim()) question.value = ''
  controller = new AbortController()
  busy.value = true
  following = true
  scroll()
  if (window.innerWidth <= 800) conversation.value.closest('.dialogue').scrollIntoView({ block: 'start' })
  try {
    await chat(admin ? 'admin' : 'member', { question: message, history, ...context }, controller.signal, (event, data) => {
      if (event === 'report') report.value = data
      if (event === 'delta') { turn.answer += data.text; scroll() }
    })
    turn.complete = true
  } catch (error) {
    turn.error = controller.signal.aborted ? '已停止生成' : error instanceof TypeError ? '网络连接异常，请稍后重试' : error.message
  } finally {
    busy.value = false
    controller = null
    scroll()
  }
}
async function copy(text) {
  try {
    await navigator.clipboard.writeText(text)
    ElMessage.success('已复制回答')
  } catch {
    ElMessage.info('请选中回答后手动复制')
  }
}
</script>

<template>
  <div class="page assistant-grid">
    <el-card shadow="never" class="context" :header="admin ? '经营数据' : '训练资料'">
      <template v-if="admin">
        <el-radio-group v-model="days" :disabled="busy || loading" aria-label="分析周期">
          <el-radio-button v-for="d in periods" :key="d" :value="d">近 {{ d }} 天</el-radio-button>
        </el-radio-group>
        <el-alert v-if="turns.length" class="mt-12" title="切换周期将开始新对话" type="info" :closable="false" />
        <el-skeleton v-if="loading" class="mt-12" :rows="7" animated />
        <el-alert v-else-if="loadError" class="mt-12" :title="loadError" type="error" :closable="false">
          <el-button link type="primary" @click="loadReport">重试</el-button>
        </el-alert>
        <DecisionSummary v-else-if="report" :report="report" />
      </template>
      <TrainingForm v-else ref="form" v-model="training" :busy="busy" @plan="send(suggestions[0][2])" />
    </el-card>

    <el-card shadow="never" class="dialogue">
      <template #header>
        <div class="card-head">
          {{ admin ? '经营分析' : '训练咨询' }}
          <el-button :icon="Plus" :disabled="busy || (!turns.length && !question)" @click="reset">新对话</el-button>
        </div>
      </template>
      <div ref="conversation" class="conversation" tabindex="0" aria-label="对话记录" @scroll="follow">
        <div v-if="!turns.length" class="welcome">
          <el-button v-for="[icon, label, prompt] in suggestions" :key="label" @click="choose(prompt)">
            <AppIcon :name="icon" />{{ label }}
          </el-button>
        </div>
        <article v-for="(turn, index) in turns" :key="index">
          <div class="question">{{ turn.question }}</div>
          <div class="answer-title">
            <el-text type="primary">{{ admin ? '经营分析' : '训练建议' }}</el-text>
            <el-button v-if="turn.complete" link @click="copy(turn.answer)">复制回答</el-button>
          </div>
          <AssistantAnswer v-if="turn.answer" :text="turn.answer" />
          <div v-if="turn.error" class="error" role="status">
            {{ turn.error }} <el-button link type="primary" :disabled="!canAsk" @click="send(turn.question)">重试</el-button>
          </div>
          <el-text v-else-if="!turn.answer" role="status">正在生成…</el-text>
        </article>
      </div>
      <template #footer>
        <el-input ref="input" v-model="question" type="textarea" aria-label="输入问题" :rows="3"
          maxlength="800" resize="none" :show-word-limit="question.length > 700"
          :placeholder="admin ? '询问收入、会员到店或续卡安排…' : '描述可用器械、训练偏好，或继续追问…'"
          @keydown="keydown" />
        <div class="send-row">
          <el-text>{{ admin ? '汇总数据和近期对话将发往硅基流动。请勿输入个人信息，决策前请复核。' : '训练建议仅供参考，如有伤病请先咨询专业人士。' }}</el-text>
          <el-button v-if="busy" @click="stop">停止生成</el-button>
          <el-button v-else type="primary" :disabled="!canAsk || !question.trim()" @click="send()">发送</el-button>
        </div>
      </template>
    </el-card>
  </div>
</template>

<style scoped src="./assistant.css"></style>
