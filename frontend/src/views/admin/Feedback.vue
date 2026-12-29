<script setup>
import { computed, onMounted, reactive, ref } from 'vue'
import { Refresh, Search } from '@element-plus/icons-vue'
import { ElMessage } from 'element-plus'
import http, { cleanParams } from '@/api/http'
import { FEEDBACK_CATEGORIES } from '@/utils/constants'
import { formatFullDateTime } from '@/utils/format'

const statusOptions = [
  { label: '全部', value: '' },
  { label: '待回复', value: 'PENDING' },
  { label: '已回复', value: 'REPLIED' },
]
const query = reactive({ keyword: '', category: '', status: '', page: 1, pageSize: 10 })
const rows = ref([])
const total = ref(0)
const loading = ref(false)
const error = ref('')
const selected = ref(null)
const visible = ref(false)
const reply = ref('')
const sending = ref(false)
const emptyText = computed(() => query.keyword.trim() || query.category || query.status
  ? '没有符合条件的反馈' : '暂未收到会员反馈')

let requestId = 0
async function load() {
  const id = ++requestId
  loading.value = true
  error.value = ''
  try {
    const data = await http.get('/api/admin/feedback', {
      params: cleanParams({ ...query, keyword: query.keyword.trim() }),
    })
    if (id !== requestId) return
    total.value = data.total
    rows.value = data.items
    if (!rows.value.length && total.value && query.page > 1) {
      query.page = Math.ceil(total.value / query.pageSize)
      return load()
    }
  } catch (err) {
    if (id === requestId) error.value = err.message || '加载反馈失败'
  } finally {
    if (id === requestId) loading.value = false
  }
}

function search() {
  query.page = 1
  return load()
}

function reset() {
  Object.assign(query, { keyword: '', category: '', status: '' })
  return search()
}

function open(row) {
  selected.value = row
  reply.value = ''
  visible.value = true
}

async function send() {
  if (sending.value || !reply.value.trim() || selected.value?.reply) return
  sending.value = true
  try {
    await http.post(`/api/admin/feedback/${selected.value.id}/reply`, { reply: reply.value.trim() })
    ElMessage.success('回复已发送')
    visible.value = false
    await load()
  } catch (err) {
    // 其他管理员已处理时，刷新列表并阻止覆盖。
    if (err.status === 409 || err.status === 404) {
      visible.value = false
      await load()
    }
  } finally {
    sending.value = false
  }
}

onMounted(load)
</script>

<template>
  <div class="page feedback-page">
    <el-card shadow="never">
      <div class="feedback-head">
        <el-segmented v-model="query.status" :options="statusOptions" aria-label="回复状态" @change="search" />
        <span v-if="!error" class="muted">共 {{ total }} 条反馈</span>
      </div>
      <div class="toolbar">
        <el-input v-model="query.keyword" class="keyword" :prefix-icon="Search"
          clearable placeholder="会员姓名、会员号或反馈内容" aria-label="搜索反馈"
          @keyup.enter="search" @clear="search" />
        <el-select v-model="query.category" clearable placeholder="全部类型" aria-label="反馈类型" @change="search">
          <el-option v-for="(label, key) in FEEDBACK_CATEGORIES" :key="key" :value="key" :label="label" />
        </el-select>
        <el-button type="primary" @click="search">查询</el-button>
        <el-button @click="reset">重置</el-button>
        <span class="spacer" />
        <el-button :icon="Refresh" :loading="loading" @click="load">刷新</el-button>
      </div>

      <el-alert v-if="error" :title="error" type="error" :closable="false" show-icon>
        <el-button link type="primary" @click="load">重新加载</el-button>
      </el-alert>
      <div v-else v-loading="loading" class="feedback-list">
        <el-table class="desktop" :data="rows" row-key="id" :empty-text="emptyText">
          <el-table-column label="会员" width="144">
            <template #default="{ row }">
              <strong>{{ row.memberName }}</strong>
              <div class="muted member-no">{{ row.memberNo }}</div>
            </template>
          </el-table-column>
          <el-table-column label="类型" width="106">
            <template #default="{ row }">{{ FEEDBACK_CATEGORIES[row.category] }}</template>
          </el-table-column>
          <el-table-column label="反馈内容" min-width="190">
            <template #default="{ row }"><div class="preview">{{ row.content }}</div></template>
          </el-table-column>
          <el-table-column label="提交时间" width="178">
            <template #default="{ row }">{{ formatFullDateTime(row.createdAt) }}</template>
          </el-table-column>
          <el-table-column label="状态" width="94">
            <template #default="{ row }">
              <el-tag :type="row.reply ? 'success' : 'warning'">{{ row.reply ? '已回复' : '待回复' }}</el-tag>
            </template>
          </el-table-column>
          <el-table-column label="操作" width="100" fixed="right">
            <template #default="{ row }">
              <el-button link type="primary" @click="open(row)">查看详情</el-button>
            </template>
          </el-table-column>
        </el-table>

        <div class="mobile">
          <el-empty v-if="!loading && !rows.length" :description="emptyText" />
          <article v-for="row in rows" :key="row.id">
            <div class="between">
              <strong>{{ row.memberName }} · {{ row.memberNo }}</strong>
              <el-tag :type="row.reply ? 'success' : 'warning'">{{ row.reply ? '已回复' : '待回复' }}</el-tag>
            </div>
            <div class="muted">{{ FEEDBACK_CATEGORIES[row.category] }} · {{ formatFullDateTime(row.createdAt) }}</div>
            <div class="preview">{{ row.content }}</div>
            <el-button plain type="primary" @click="open(row)">查看详情</el-button>
          </article>
        </div>
        <div v-if="total > query.pageSize" class="table-pager">
          <el-pagination v-model:current-page="query.page" :total="total" :pager-count="5"
            :page-size="query.pageSize" background layout="prev, pager, next" @current-change="load" />
        </div>
      </div>
    </el-card>

    <el-dialog v-model="visible" title="反馈详情" width="580px" :close-on-click-modal="false"
      :close-on-press-escape="!sending" :show-close="!sending">
      <template v-if="selected">
        <div class="between">
          <strong>{{ selected.memberName }} · {{ selected.memberNo }}</strong>
          <el-tag :type="selected.reply ? 'success' : 'warning'">{{ selected.reply ? '已回复' : '待回复' }}</el-tag>
        </div>
        <div class="muted">{{ FEEDBACK_CATEGORIES[selected.category] }} · {{ formatFullDateTime(selected.createdAt) }}</div>
        <p class="message">{{ selected.content }}</p>
        <template v-if="selected.reply">
          <div class="between">
            <strong>管理员回复</strong>
            <span class="muted">{{ formatFullDateTime(selected.repliedAt) }}</span>
          </div>
          <p class="message answer">{{ selected.reply }}</p>
        </template>
        <template v-else>
          <label for="feedback-reply">回复会员</label>
          <el-input id="feedback-reply" v-model="reply" type="textarea" :rows="5" maxlength="1000"
            show-word-limit :disabled="sending" placeholder="输入回复，会员可在意见反馈中查看" />
          <div class="form-tip">发送后无法修改，请确认回复内容。</div>
        </template>
      </template>
      <template #footer>
        <div class="dialog-footer">
          <el-button :disabled="sending" @click="visible = false">关闭</el-button>
          <el-button v-if="!selected?.reply" type="primary" :loading="sending"
            :disabled="!reply.trim()" @click="send">发送回复</el-button>
        </div>
      </template>
    </el-dialog>
  </div>
</template>

<style scoped>
.feedback-head, .between { display: flex; align-items: center; flex-wrap: wrap; gap: 10px; }
.feedback-head { margin-bottom: 16px; gap: 16px; }
.between { justify-content: space-between; margin-bottom: 6px; }
.between strong { overflow-wrap: anywhere; }
.keyword { width: 300px; }
.el-select { width: 148px; }
.feedback-list { min-height: 140px; }
.member-no { font-size: 13px; }
.preview {
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
  overflow-wrap: anywhere;
  line-height: 1.65;
}
.mobile { display: none; }
.message {
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  margin: 12px 0 22px;
  padding: 14px;
  border-radius: 8px;
  color: var(--ink);
  background: var(--paper);
  line-height: 1.8;
}
.answer { background: var(--el-color-primary-light-9); margin-bottom: 0; }
label { display: block; margin-bottom: 8px; font-weight: 600; }
@media (max-width: 1050px) {
  .desktop { display: none; }
  .mobile { display: block; }
  article { border-top: 1px solid var(--rule); padding: 16px 0; }
  article:last-child { padding-bottom: 0; }
  article .muted { font-size: 13px; }
  article .preview { margin: 10px 0; -webkit-line-clamp: 3; }
}
@media (max-width: 560px) {
  .feedback-head { gap: 8px; justify-content: space-between; }
  .el-segmented { min-height: 40px; }
  .toolbar .el-select { flex-basis: 104px; }
  .toolbar .el-button { padding-inline: 10px; }
}
</style>
