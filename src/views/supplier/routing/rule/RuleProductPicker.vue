<template>
  <el-dialog v-model="visible" title="新增商品" width="min(1350px, 94vw)" append-to-body>
    <el-form :inline="true" @submit.prevent="search">
      <el-form-item label="关键词">
        <el-input v-model="keyword" placeholder="请输入商品关键词" clearable />
      </el-form-item>
      <el-form-item>
        <el-button native-type="submit" type="primary">搜索</el-button>
      </el-form-item>
    </el-form>
    <el-alert v-if="loadError" class="mb-12px" title="商品列表加载失败" type="error" :closable="false">
      <el-button link type="primary" @click="loadProducts">重试</el-button>
    </el-alert>
    <RuleProductTable v-loading="loading" :rows="rows" :max-height="480">
      <template #selection>
        <el-table-column label="选择" width="60" align="center">
          <template #default="{ row }">
            <el-checkbox
              :model-value="selected.has(row.skuCode)"
              :disabled="Boolean(row.unavailableReason) && !selected.has(row.skuCode)"
              :aria-label="row.skuName || row.skuCode"
              @change="toggleProduct(row, $event === true)"
            />
          </template>
        </el-table-column>
      </template>
    </RuleProductTable>
    <template #footer>
      <div class="flex items-center justify-between gap-12px">
        <div v-if="total > DEFAULT_PAGE_SIZE" class="min-w-0 flex justify-start overflow-x-auto">
          <Pagination
            v-model:page="pageNo"
            v-model:limit="pageSize"
            class="!my-0"
            :total="total"
            @pagination="loadProducts"
          />
        </div>
        <div class="ml-auto flex shrink-0 items-center">
          <span class="mr-12px">已选 {{ selected.size }} 个 SKU</span>
          <div>
            <el-button @click="visible = false">取消</el-button>
            <el-button type="primary" @click="confirm">确定</el-button>
          </div>
        </div>
      </div>
    </template>
  </el-dialog>
</template>

<script setup lang="ts">
import { RoutingApi, type RouteProductScope, type RouteProductVO } from '@/api/routing'
import RuleProductTable from './RuleProductTable.vue'

const emit = defineEmits<{ confirm: [products: RouteProductVO[]] }>()
const DEFAULT_PAGE_SIZE = 10
const visible = ref(false)
const loading = ref(false)
const loadError = ref(false)
const keyword = ref('')
const appliedKeyword = ref('')
const scope = ref<RouteProductScope>({})
const pageNo = ref(1)
const pageSize = ref(DEFAULT_PAGE_SIZE)
const total = ref(0)
const rows = ref<RouteProductVO[]>([])
const selected = ref(new Map<string, RouteProductVO>())

let requestId = 0
const loadProducts = async () => {
  const currentRequest = ++requestId
  rows.value = []
  loading.value = true
  loadError.value = false
  try {
    const data = await RoutingApi.getProductOptions({
      ...scope.value,
      pageNo: pageNo.value,
      pageSize: pageSize.value,
      keyword: appliedKeyword.value || undefined
    })
    if (currentRequest !== requestId) return
    rows.value = data?.list || []
    for (const row of rows.value) {
      if (selected.value.has(row.skuCode)) selected.value.set(row.skuCode, row)
    }
    total.value = data?.total || 0
  } catch {
    if (currentRequest !== requestId) return
    total.value = 0
    loadError.value = true
  } finally {
    if (currentRequest === requestId) loading.value = false
  }
}

const search = () => {
  appliedKeyword.value = keyword.value.trim()
  pageNo.value = 1
  void loadProducts()
}

const toggleProduct = (row: RouteProductVO, checked: boolean) => {
  if (!checked) selected.value.delete(row.skuCode)
  else if (!row.unavailableReason) selected.value.set(row.skuCode, row)
}

const confirm = () => {
  emit('confirm', Array.from(selected.value.values()))
  visible.value = false
}

const open = (products: RouteProductVO[], productScope: RouteProductScope) => {
  selected.value = new Map(products.map((row) => [row.skuCode, row]))
  scope.value = productScope
  keyword.value = ''
  pageSize.value = DEFAULT_PAGE_SIZE
  total.value = 0
  visible.value = true
  search()
}

defineExpose({ open })
</script>
