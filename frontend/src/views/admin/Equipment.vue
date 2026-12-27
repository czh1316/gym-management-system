<script setup>
import { nextTick, onMounted, reactive, ref } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import http from '@/api/http'
import PageHeader from '@/components/PageHeader.vue'
import StatusBadge from '@/components/StatusBadge.vue'
import { EQUIPMENT_CATEGORIES, VENUE_STATUS } from '@/utils/constants'

const rows = ref([])
const total = ref(0)
const loading = ref(false)
const loadError = ref(false)
const query = reactive({ keyword: '', category: '', status: '', venueId: '', page: 1, pageSize: 10 })

const venueOptions = ref([])
const venueOptionsLoading = ref(false)
const venueOptionsError = ref(false)

const dialogVisible = ref(false)
const editingId = ref(null)
const submitting = ref(false)
const formRef = ref(null)
const form = reactive(emptyForm())

function emptyForm() {
  return {
    name: '',
    category: '',
    venueId: null,
    brand: '',
    quantity: 1,
    status: 'NORMAL',
    purchaseDate: '',
    lastMaintenanceDate: '',
    nextMaintenanceDate: '',
    remark: '',
  }
}

const rules = {
  name: [
    { required: true, message: '请输入器械名称', trigger: 'blur' },
    { max: 100, message: '器械名称不能超过 100 个字符', trigger: 'blur' },
  ],
  category: [{ required: true, message: '请选择器械分类', trigger: 'change' }],
  venueId: [{ required: true, message: '请选择所属场地', trigger: 'change' }],
  brand: [{ max: 100, message: '品牌不能超过 100 个字符', trigger: 'blur' }],
  quantity: [
    { required: true, message: '请输入数量', trigger: 'change' },
    { type: 'number', min: 1, max: 999, message: '数量需在 1-999 之间', trigger: 'change' },
  ],
  status: [{ required: true, message: '请选择器械状态', trigger: 'change' }],
  remark: [{ max: 500, message: '备注不能超过 500 个字符', trigger: 'blur' }],
}

function cleanParams(source) {
  const params = {}
  Object.entries(source).forEach(([key, value]) => {
    if (value !== '' && value !== null && value !== undefined) params[key] = value
  })
  return params
}

async function loadVenueOptions() {
  venueOptionsLoading.value = true
  venueOptionsError.value = false
  try {
    venueOptions.value = (await http.get('/api/admin/venues/options')) || []
  } catch {
    venueOptionsError.value = true
  } finally {
    venueOptionsLoading.value = false
  }
}

async function load() {
  loading.value = true
  loadError.value = false
  try {
    const res = await http.get('/api/admin/equipment', { params: cleanParams(query) })
    rows.value = res.items || []
    total.value = res.total || 0
    if (rows.value.length === 0 && total.value > 0 && query.page > 1) {
      query.page = Math.max(1, Math.ceil(total.value / query.pageSize))
      loading.value = false
      return load()
    }
  } catch {
    loadError.value = true
  } finally {
    loading.value = false
  }
}

function search() {
  query.page = 1
  load()
}

function resetQuery() {
  query.keyword = ''
  query.category = ''
  query.status = ''
  query.venueId = ''
  query.page = 1
  load()
}

function onPageChange(page) {
  query.page = page
  load()
}

function openCreate() {
  editingId.value = null
  Object.assign(form, emptyForm())
  dialogVisible.value = true
  nextTick(() => formRef.value?.clearValidate())
  loadVenueOptions()
}

function openEdit(row) {
  editingId.value = row.id
  Object.assign(form, {
    name: row.name || '',
    category: row.category || '',
    venueId: row.venueId,
    brand: row.brand || '',
    quantity: row.quantity ?? 1,
    status: row.status || 'NORMAL',
    purchaseDate: row.purchaseDate || '',
    lastMaintenanceDate: row.lastMaintenanceDate || '',
    nextMaintenanceDate: row.nextMaintenanceDate || '',
    remark: row.remark || '',
  })
  dialogVisible.value = true
  nextTick(() => formRef.value?.clearValidate())
  loadVenueOptions()
}

function buildPayload() {
  return {
    name: form.name.trim(),
    category: form.category,
    venueId: form.venueId,
    brand: form.brand.trim() || null,
    quantity: Number(form.quantity),
    status: form.status,
    purchaseDate: form.purchaseDate || null,
    lastMaintenanceDate: form.lastMaintenanceDate || null,
    nextMaintenanceDate: form.nextMaintenanceDate || null,
    remark: form.remark.trim() || null,
  }
}

async function submit() {
  if (!formRef.value) return
  const valid = await formRef.value.validate().catch(() => false)
  if (!valid) return
  submitting.value = true
  try {
    if (editingId.value) {
      await http.put(`/api/admin/equipment/${editingId.value}`, buildPayload())
      ElMessage.success('器械信息已更新')
    } else {
      await http.post('/api/admin/equipment', buildPayload())
      ElMessage.success('器械已新增')
    }
    dialogVisible.value = false
    await load()
  } catch {
    // 错误已由 http 拦截器提示，保留弹窗供修改
  } finally {
    submitting.value = false
  }
}

async function changeStatus(row) {
  const isRepair = row.status === 'NORMAL'
  const target = isRepair ? 'MAINTENANCE' : 'NORMAL'
  try {
    await ElMessageBox.confirm(
      isRepair
        ? `确定将器械「${row.name}」（${row.equipmentNo}）报修并标记为维修中吗？维修期间会员无法选择使用。`
        : `确定将器械「${row.name}」（${row.equipmentNo}）恢复为正常状态吗？`,
      isRepair ? '器械报修' : '恢复器械',
      { type: 'warning', confirmButtonText: isRepair ? '确定报修' : '确定恢复', cancelButtonText: '取消' },
    )
  } catch {
    return
  }
  try {
    await http.patch(`/api/admin/equipment/${row.id}/status`, { status: target })
    ElMessage.success(isRepair ? '器械已报修，状态为维修中' : '器械已恢复为正常状态')
    await load()
  } catch {
    // 错误已由 http 拦截器提示
  }
}

async function removeEquipment(row) {
  try {
    await ElMessageBox.confirm(
      `确定删除器械「${row.name}」（${row.equipmentNo}）吗？仅无使用记录的器械可删除，删除后不可恢复。`,
      '删除器械',
      { type: 'warning', confirmButtonText: '确定删除', cancelButtonText: '取消' },
    )
  } catch {
    return
  }
  try {
    await http.delete(`/api/admin/equipment/${row.id}`)
    ElMessage.success('器械已删除')
    await load()
  } catch {
    // 409 等冲突由 http 拦截器提示
  }
}

function venueLabel(venue) {
  const statusLabel = venue.status && venue.status !== 'ACTIVE' ? VENUE_STATUS[venue.status]?.label : ''
  return statusLabel ? `${venue.name}（${statusLabel}）` : venue.name
}

onMounted(() => {
  loadVenueOptions()
  load()
})
</script>

<template>
  <div class="page">
    <PageHeader title="器械管理" subtitle="维护健身器械档案，支持报修、恢复、编辑与删除无使用记录的器械">
      <template #actions>
        <el-button type="primary" @click="openCreate">新增器械</el-button>
      </template>
    </PageHeader>

    <el-card shadow="never">
      <el-alert
        v-if="loadError"
        class="mb-12"
        type="error"
        :closable="false"
        show-icon
        title="器械列表加载失败，请检查网络后重试"
      >
        <el-button link type="primary" @click="load">重新加载</el-button>
      </el-alert>

      <div class="toolbar">
        <el-input
          v-model="query.keyword"
          placeholder="器械名称 / 编号 / 品牌"
          clearable
          style="width: 200px"
          @keyup.enter="search"
        />
        <el-select v-model="query.category" placeholder="全部分类" clearable style="width: 140px">
          <el-option v-for="item in EQUIPMENT_CATEGORIES" :key="item" :label="item" :value="item" />
        </el-select>
        <el-select v-model="query.status" placeholder="全部状态" clearable style="width: 124px">
          <el-option label="正常" value="NORMAL" />
          <el-option label="维修中" value="MAINTENANCE" />
          <el-option label="已报废" value="SCRAPPED" />
        </el-select>
        <el-select
          v-model="query.venueId"
          placeholder="全部场地"
          clearable
          :loading="venueOptionsLoading"
          style="width: 150px"
        >
          <el-option v-for="venue in venueOptions" :key="venue.id" :label="venueLabel(venue)" :value="venue.id" />
        </el-select>
        <el-button type="primary" @click="search">查询</el-button>
        <el-button @click="resetQuery">重置</el-button>
      </div>

      <el-table v-loading="loading" :data="rows" border stripe empty-text="暂无器械数据" style="width: 100%">
        <el-table-column prop="equipmentNo" label="器械编号" width="82" />
        <el-table-column prop="name" label="器械名称" min-width="130" show-overflow-tooltip />
        <el-table-column prop="brand" label="品牌" width="86" show-overflow-tooltip>
          <template #default="{ row }">{{ row.brand || '—' }}</template>
        </el-table-column>
        <el-table-column prop="category" label="分类" width="100" show-overflow-tooltip />
        <el-table-column prop="venueName" label="所属场地" min-width="108" show-overflow-tooltip />
        <el-table-column prop="quantity" label="数量" width="64" />
        <el-table-column prop="usageCount" label="使用次数" width="86" />
        <el-table-column label="状态" width="82">
          <template #default="{ row }"><StatusBadge :status="row.status" kind="equipment" /></template>
        </el-table-column>
        <el-table-column label="下次维护" width="100">
          <template #default="{ row }">{{ row.nextMaintenanceDate || '—' }}</template>
        </el-table-column>
        <el-table-column label="操作" width="196" fixed="right">
          <template #default="{ row }">
            <el-button link type="primary" size="small" @click="openEdit(row)">编辑</el-button>
            <el-button
              link
              :type="row.status === 'NORMAL' ? 'warning' : 'success'"
              size="small"
              @click="changeStatus(row)"
            >
              {{ row.status === 'NORMAL' ? '报修' : '恢复' }}
            </el-button>
            <el-button link type="danger" size="small" @click="removeEquipment(row)">删除</el-button>
          </template>
        </el-table-column>
      </el-table>

      <div class="table-pager">
        <el-pagination
          background
          layout="total, prev, pager, next"
          :total="total"
          :page-size="query.pageSize"
          :current-page="query.page"
          @current-change="onPageChange"
        />
      </div>
    </el-card>

    <el-dialog
      v-model="dialogVisible"
      :title="editingId ? '编辑器械' : '新增器械'"
      width="760px"
      :close-on-click-modal="false"
      destroy-on-close
    >
      <el-alert
        v-if="venueOptionsError"
        class="mb-12"
        type="error"
        :closable="false"
        show-icon
        title="场地选项加载失败，暂时无法选择所属场地"
      >
        <el-button link type="primary" @click="loadVenueOptions">重新加载场地</el-button>
      </el-alert>
      <el-form ref="formRef" :model="form" :rules="rules" label-width="100px">
        <el-row :gutter="16">
          <el-col :span="12">
            <el-form-item label="器械名称" prop="name">
              <el-input v-model="form.name" maxlength="100" placeholder="请输入器械名称" />
            </el-form-item>
          </el-col>
          <el-col :span="12">
            <el-form-item label="器械分类" prop="category">
              <el-select v-model="form.category" placeholder="请选择器械分类" style="width: 100%">
                <el-option v-for="item in EQUIPMENT_CATEGORIES" :key="item" :label="item" :value="item" />
              </el-select>
            </el-form-item>
          </el-col>
          <el-col :span="12">
            <el-form-item label="所属场地" prop="venueId">
              <el-select
                v-model="form.venueId"
                :loading="venueOptionsLoading"
                placeholder="请选择所属场地"
                style="width: 100%"
              >
                <el-option v-for="venue in venueOptions" :key="venue.id" :label="venueLabel(venue)" :value="venue.id" />
              </el-select>
            </el-form-item>
          </el-col>
          <el-col :span="12">
            <el-form-item label="品牌" prop="brand">
              <el-input v-model="form.brand" maxlength="100" placeholder="选填，如：舒华" />
            </el-form-item>
          </el-col>
          <el-col :span="12">
            <el-form-item label="数量" prop="quantity">
              <el-input-number
                v-model="form.quantity"
                :min="1"
                :max="999"
                :precision="0"
                controls-position="right"
                style="width: 100%"
              />
            </el-form-item>
          </el-col>
          <el-col :span="12">
            <el-form-item label="器械状态" prop="status">
              <el-select v-model="form.status" placeholder="请选择状态" style="width: 100%">
                <el-option label="正常" value="NORMAL" />
                <el-option label="维修中" value="MAINTENANCE" />
                <el-option label="已报废" value="SCRAPPED" />
              </el-select>
            </el-form-item>
          </el-col>
          <el-col :span="12">
            <el-form-item label="采购日期" prop="purchaseDate">
              <el-date-picker
                v-model="form.purchaseDate"
                type="date"
                value-format="YYYY-MM-DD"
                format="YYYY-MM-DD"
                placeholder="选择采购日期"
                style="width: 100%"
              />
            </el-form-item>
          </el-col>
          <el-col :span="12">
            <el-form-item label="上次维护日期" prop="lastMaintenanceDate">
              <el-date-picker
                v-model="form.lastMaintenanceDate"
                type="date"
                value-format="YYYY-MM-DD"
                format="YYYY-MM-DD"
                placeholder="选择上次维护日期"
                style="width: 100%"
              />
            </el-form-item>
          </el-col>
          <el-col :span="12">
            <el-form-item label="下次维护日期" prop="nextMaintenanceDate">
              <el-date-picker
                v-model="form.nextMaintenanceDate"
                type="date"
                value-format="YYYY-MM-DD"
                format="YYYY-MM-DD"
                placeholder="选择下次维护日期"
                style="width: 100%"
              />
            </el-form-item>
          </el-col>
          <el-col :span="24">
            <el-form-item label="备注" prop="remark">
              <el-input
                v-model="form.remark"
                type="textarea"
                :rows="3"
                maxlength="500"
                show-word-limit
                placeholder="选填，器械使用与维护说明"
              />
            </el-form-item>
          </el-col>
        </el-row>
      </el-form>
      <template #footer>
        <div class="dialog-footer">
          <el-button @click="dialogVisible = false">取消</el-button>
          <el-button type="primary" :loading="submitting" @click="submit">保存</el-button>
        </div>
      </template>
    </el-dialog>
  </div>
</template>
