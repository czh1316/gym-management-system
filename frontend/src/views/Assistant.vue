<script setup>
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { ElMessage } from 'element-plus'
import PageHeader from '@/components/PageHeader.vue'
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
  if (!admin && !form.value.validate()) return
  const history = turns.value.filter(t => t.complete).slice(-4).map(t => ({ question: t.question, answer: t.answer.slice(0, 4000) }))
  const context = admin ? { days: days.value } : { training: training.value }
  const details = training.value
  const tag = admin ? '近 ' + days.value + ' 天' : [details.heightCm + ' cm', details.weightKg + ' kg', details.goal,
    details.experience, '每周 ' + details.daysPerWeek + ' 天', '每次 ' + details.minutes + ' 分钟'].join(' · ')
  turns.value.push({ question: message, answer: '', tag, complete: false, error: '' })
  const turn = turns.value.at(-1)
  if (message === question.value.trim()) question.value = ''
  controller = new AbortController()
  busy.value = true
  following = true
  scroll()
  if (window.innerWidth <= 780) conversation.value.closest('.dialogue').scrollIntoView({ block: 'start' })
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
  <div class="page assistant-page">
    <PageHeader :title="admin ? 'AI 经营决策' : 'AI 健身计划'"
      :subtitle="admin ? '对比两期经营数据，确定俱乐部下一步的工作重点' : '根据身体数据、训练经验和可用时间，定制一周训练安排'">
      <template #actions>
        <el-button :disabled="busy || (!turns.length && !question)" @click="reset"><AppIcon name="plus" :size="16" />新对话</el-button>
      </template>
    </PageHeader>
    <div class="assistant-grid">
      <aside class="context">
        <h3><AppIcon :name="admin ? 'chart-histogram' : 'target'" />{{ admin ? '经营快照' : '我的训练资料' }}</h3>
        <template v-if="admin">
          <el-radio-group v-model="days" :disabled="busy || loading" aria-label="分析周期">
            <el-radio-button v-for="d in periods" :key="d" :value="d">近 {{ d }} 天</el-radio-button>
          </el-radio-group>
          <p v-if="turns.length" class="muted">切换周期将开始新对话</p>
          <el-skeleton v-if="loading" :rows="7" animated />
          <p v-else-if="loadError" role="alert">{{ loadError }} <el-button link type="primary" @click="loadReport">重试</el-button></p>
          <DecisionSummary v-else-if="report" :report="report" />
        </template>
        <TrainingForm v-else ref="form" v-model="training" :busy="busy" @plan="send(suggestions[0][2])" />
      </aside>
      <section class="dialogue">
        <header>
          <span class="badge"><AppIcon :name="admin ? 'trending-up' : 'run'" :size="22" /></span>
          <h3>{{ admin ? '经营分析助手' : '训练助手' }}</h3>
          <span class="muted">{{ busy ? '正在生成…' : '硅基流动' }}</span>
        </header>
        <div ref="conversation" class="conversation" tabindex="0" aria-label="对话记录" @scroll="follow">
          <div v-if="!turns.length" class="welcome">
            <h3>{{ admin ? '今天先看哪项业务？' : '你想怎样开始训练？' }}</h3>
            <p>{{ admin ? '每次提问都会重新读取所选周期的数据。' : '填好训练资料后，可直接生成计划，也可以先描述你的需求。' }}</p>
            <button v-for="[icon, label, prompt] in suggestions" :key="label" @click="choose(prompt)">
              <AppIcon :name="icon" :size="21" /><span><b>{{ label }}</b>{{ prompt }}</span><AppIcon name="arrow-up-right" :size="17" />
            </button>
          </div>
          <article v-for="(turn, index) in turns" :key="index">
            <div class="question">{{ turn.question }}</div>
            <div class="tag muted">{{ turn.tag }}</div>
            <div class="answer-title"><AppIcon :name="admin ? 'trending-up' : 'run'" :size="19" />{{ admin ? '经营分析' : '训练建议' }}
              <el-button v-if="turn.complete" link @click="copy(turn.answer)">复制回答</el-button>
            </div>
            <AssistantAnswer v-if="turn.answer" :text="turn.answer" />
            <div v-if="turn.error" class="error" role="status">{{ turn.error }} <el-button link type="primary" :disabled="!canAsk" @click="send(turn.question)">重试</el-button></div>
            <div v-else-if="!turn.answer" class="muted" role="status">正在整理建议…</div>
          </article>
        </div>
        <footer>
          <div class="composer">
            <textarea ref="input" v-model="question" aria-label="输入问题" rows="2" maxlength="800"
              :placeholder="admin ? '询问收入变化、会员到店或续卡安排…' : '补充可用器械、训练偏好，或继续追问…'" @keydown="keydown"></textarea>
            <div><span class="muted">{{ question.length }}/800 · Shift + Enter 换行</span>
              <el-button v-if="busy" @click="stop">停止生成</el-button>
              <el-button v-else type="primary" :disabled="!canAsk || !question.trim()" @click="send()">发送 <AppIcon name="arrow-up-right" :size="16" /></el-button>
            </div>
          </div>
          <p class="muted">{{ admin ? '发送后，汇总指标和近期对话将发往硅基流动。请勿输入个人信息，经营决策需人工复核。' : '训练资料和近期对话将发往硅基流动。建议仅供参考，如有伤病请先咨询专业人士。' }}</p>
        </footer>
      </section>
    </div>
  </div>
</template>

<style scoped src="./assistant.css"></style>
