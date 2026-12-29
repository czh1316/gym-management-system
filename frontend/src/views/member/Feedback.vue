<script setup>
import { onMounted, ref } from 'vue'
import { ElMessage } from 'element-plus'
import { Refresh } from '@element-plus/icons-vue'
import http from '@/api/http'
import EmptyState from '@/components/EmptyState.vue'
import { FEEDBACK_CATEGORIES } from '@/utils/constants'
import { formatFullDateTime } from '@/utils/format'

const category = ref('FACILITY')
const content = ref('')
const contentInput = ref(null)
const contentError = ref('')
const submitting = ref(false)

const pageSize = 10
const page = ref(1)
const items = ref([])
const total = ref(0)
const loading = ref(true)
const error = ref('')
let latestRequest = 0

async function load(nextPage = page.value) {
  const request = ++latestRequest
  page.value = nextPage
  loading.value = true
  error.value = ''
  try {
    const result = await http.get('/api/member/feedback', { params: { page: nextPage, pageSize } })
    if (request !== latestRequest) return
    items.value = result.items
    total.value = result.total
  } catch (err) {
    if (request === latestRequest) error.value = err.message || '反馈记录加载失败'
  } finally {
    if (request === latestRequest) loading.value = false
  }
}

async function submit() {
  if (submitting.value) return
  const text = content.value.trim()
  if (!text) {
    contentError.value = '请填写反馈内容'
    contentInput.value?.focus()
    return
  }
  submitting.value = true
  try {
    await http.post('/api/member/feedback', { category: category.value, content: text })
    content.value = ''
    ElMessage.success('反馈已提交，可在“我的反馈”中查看回复')
    await load(1)
  } catch {
    // 请求错误由全局提示，保留输入内容以便重试。
  } finally {
    submitting.value = false
  }
}

onMounted(() => load())
</script>

<template>
  <div class="page feedback-page">
    <el-card shadow="never">
      <template #header><h2 class="card-title">写反馈</h2></template>
      <el-form class="feedback-form" label-position="top" :disabled="submitting" @submit.prevent="submit">
        <el-form-item label="反馈类型">
          <el-radio-group v-model="category" class="categories" aria-label="反馈类型">
            <el-radio-button v-for="(label, value) in FEEDBACK_CATEGORIES" :key="value" :value="value">
              {{ label }}
            </el-radio-button>
          </el-radio-group>
        </el-form-item>
        <el-form-item label="反馈内容" :error="contentError" required>
          <el-input
            ref="contentInput"
            v-model="content"
            type="textarea"
            :rows="6"
            maxlength="1000"
            show-word-limit
            resize="vertical"
            placeholder="遇到了什么问题，或希望我们怎样改进？"
            @input="contentError = ''"
          />
        </el-form-item>
        <p class="muted form-tip">反馈会发送给场馆管理员，无需填写联系方式。</p>
        <el-button type="primary" native-type="submit" size="large" :loading="submitting">提交反馈</el-button>
      </el-form>
    </el-card>

    <el-card shadow="never" class="history">
      <template #header>
        <div class="card-head">
          <h2 class="card-title">我的反馈</h2>
          <el-button link type="primary" :icon="Refresh" :disabled="loading" @click="load()">刷新</el-button>
        </div>
      </template>
      <div v-loading="loading" class="feedback-list">
        <div v-if="error">
          <el-alert :title="error" type="error" :closable="false" show-icon />
          <el-button type="primary" class="mt-12" @click="load()">重试</el-button>
        </div>
        <EmptyState v-else-if="!loading && !items.length" title="暂无反馈，提交后可在这里查看进度和回复" />
        <template v-else>
          <article v-for="item in items" :key="item.id" class="feedback-item">
            <div class="item-head">
              <strong>{{ FEEDBACK_CATEGORIES[item.category] || item.category }}</strong>
              <el-tag :type="item.reply ? 'primary' : 'warning'" size="small">
                {{ item.reply ? '已回复' : '待回复' }}
              </el-tag>
              <time>{{ formatFullDateTime(item.createdAt) }}</time>
            </div>
            <p>{{ item.content }}</p>
            <div v-if="item.reply" class="reply">
              <div class="item-head">
                <strong>管理员回复</strong>
                <time>{{ formatFullDateTime(item.repliedAt) }}</time>
              </div>
              <p>{{ item.reply }}</p>
            </div>
          </article>
          <div v-if="total > pageSize" class="table-pager">
            <el-pagination
              background
              layout="prev, pager, next"
              :total="total"
              :page-size="pageSize"
              :current-page="page"
              :pager-count="5"
              @current-change="load"
            />
          </div>
        </template>
      </div>
    </el-card>
  </div>
</template>

<style scoped>
.feedback-page {
  display: grid;
  grid-template-columns: minmax(310px, 2fr) minmax(0, 3fr);
  align-items: start;
  gap: 16px;
}
.feedback-page .el-card { min-width: 0; border-radius: 12px; }
.card-title { margin: 0; line-height: 24px; }
.card-head, .item-head { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; }
.card-head { justify-content: space-between; }
.categories { display: grid; width: 100%; grid-template-columns: 1fr 1fr; gap: 10px; }
.categories :deep(.el-radio-button .el-radio-button__inner) {
  width: 100%;
  padding: 12px;
  border-radius: 6px;
}
.feedback-form :deep(.el-textarea__inner) { padding-bottom: 24px; }
.feedback-form .el-button { width: 100%; }
.feedback-list { min-height: 120px; }
.feedback-item + .feedback-item { margin-top: 20px; padding-top: 20px; border-top: 1px solid var(--rule); }
.feedback-item p { margin: 8px 0 0; white-space: pre-wrap; overflow-wrap: anywhere; line-height: 1.7; }
.item-head time { color: var(--muted); margin-left: auto; font-size: 13px; }
.reply { margin-top: 12px; padding: 12px 14px; background: var(--el-color-primary-light-9); border-radius: 8px; }
.reply strong { color: var(--el-color-primary-dark-2); }
@media (max-width: 800px) {
  .feedback-page { grid-template-columns: minmax(0, 1fr); }
}
</style>
