<template>
  <el-dialog v-model="visible" title="适用商品" width="min(1350px, 94vw)" append-to-body>
    <el-alert v-if="loadError" class="mb-12px" title="商品列表加载失败" type="error" :closable="false">
      <el-button link type="primary" @click="loadProducts">重试</el-button>
    </el-alert>
    <div v-if="productMode === 'ALL'" class="mb-12px text-14px">
      该规则适用全部商品。下方展示当前可配置的商品。
    </div>
    <RuleProductTable v-loading="loading" :rows="rows" :max-height="480" />
    <template #footer>
      <div class="flex items-center justify-between gap-12px">
        <div v-if="total > 0" class="min-w-0 flex justify-start overflow-x-auto">
          <Pagination
            v-model:page="pageNo"
            v-model:limit="pageSize"
            class="!my-0"
            :total="total"
            @pagination="loadProducts"
          />
        </div>
        <el-button class="ml-auto shrink-0" @click="visible = false">关闭</el-button>
      </div>
    </template>
  </el-dialog>
</template>

<script lang="ts" setup>
import { RoutingApi, type RouteProductVO, type RouteRuleVO, type ScopeMode } from '@/api/routing'
import RuleProductTable from './RuleProductTable.vue'
import { getRuleProductScope } from './products'

const visible = ref(false)
const rule = ref<RouteRuleVO>()
const productMode = ref<ScopeMode>()
const loading = ref(false)
const loadError = ref(false)
const pageNo = ref(1)
const pageSize = ref(10)
const total = ref(0)
const rows = ref<RouteProductVO[]>([])

let requestId = 0
const loadProducts = async () => {
  if (!rule.value) return
  const currentRequest = ++requestId
  const isCurrent = () => currentRequest === requestId && visible.value
  loading.value = true
  loadError.value = false
  rows.value = []
  try {
    const page = { pageNo: pageNo.value, pageSize: pageSize.value }
    if (productMode.value !== 'ALL') {
      const configured = await RoutingApi.getProducts(rule.value.ruleCode, {
        ...page,
        policyVersionId: rule.value.policyVersionId
      })
      if (!isCurrent()) return
      productMode.value = configured.productMode
      if (configured.productMode === 'SPECIFIED') {
        rows.value = configured.list || []
        total.value = configured.total ?? 0
        return
      }
    }
    const options = await RoutingApi.getProductOptions({ ...getRuleProductScope(rule.value), ...page })
    if (!isCurrent()) return
    rows.value = options.list || []
    total.value = options.total || 0
  } catch {
    if (!isCurrent()) return
    loadError.value = true
  } finally {
    if (currentRequest === requestId) loading.value = false
  }
}

const open = (row: RouteRuleVO) => {
  rule.value = row
  productMode.value = undefined
  pageNo.value = 1
  pageSize.value = 10
  total.value = 0
  visible.value = true
  void loadProducts()
}

defineExpose({ open })
</script>
