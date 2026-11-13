<template>
  <el-dialog
    :model-value="modelValue"
    title="选择平台 SKU"
    width="1200px"
    append-to-body
    @update:model-value="cancel"
  >
    <div class="mb-12px flex gap-12px">
      <el-input
        v-model="query.keyword"
        placeholder="SKU / SPU 编码或名称"
        clearable
        @keyup.enter="search"
      />
      <el-button :disabled="loading" @click="search">查询</el-button>
      <span class="shrink-0">已选 {{ selectedCodes.size }} 个 SKU</span>
    </div>
    <el-alert v-if="loadError" title="商品加载失败，请重试" type="error" :closable="false">
      <el-button :loading="loading" @click="loadProducts">重试</el-button>
    </el-alert>
    <div v-else v-loading="loading">
      <el-table
        ref="tableRef"
        :data="rows"
        row-key="skuCode"
        @selection-change="handleSelectionChange"
      >
        <el-table-column type="selection" width="48" />
        <el-table-column prop="skuCode" label="SKU 编码" min-width="160" />
        <el-table-column prop="skuName" label="SKU 名称" min-width="160" />
        <el-table-column prop="spuCode" label="SPU 编码" min-width="160" />
        <el-table-column prop="spuName" label="SPU 名称" min-width="160" />
        <el-table-column prop="productTypeName" label="商品类型" min-width="110" />
        <el-table-column prop="primaryCategoryName" label="分类" min-width="110" />
        <el-table-column prop="brandName" label="品牌" min-width="110" />
        <el-table-column label="市场价（元）" min-width="120">
          <template #default="{ row }">{{ formatCentsYuan(row.marketPrice) }}</template>
        </el-table-column>
        <el-table-column label="建议销售价（元）" min-width="180">
          <template #default="{ row }">
            {{ formatCentsYuan(row.suggestedSalePrice) }}
            <span v-if="row.suggestedSalePrice == null">{{
              row.suggestedSalePriceUnavailableReason ||
              row.suggestedSalePriceStatus ||
              '建议价不可用'
            }}</span>
          </template>
        </el-table-column>
        <el-table-column prop="totalInventory" label="平台库存" min-width="100" />
        <el-table-column prop="fulfillmentTypeDisplay" label="履约类型" min-width="120" />
        <el-table-column prop="unavailableReason" label="商品不可用原因" min-width="160" />
      </el-table>
      <Pagination
        v-model:page="query.pageNo"
        v-model:limit="query.pageSize"
        :total="total"
        @pagination="loadProducts"
      />
    </div>
    <template #footer>
      <el-button @click="cancel">取消</el-button>
      <el-button type="primary" :disabled="loading || loadError" @click="confirm">确定</el-button>
    </template>
  </el-dialog>
</template>

<script setup lang="ts">
import { nextTick, reactive, ref, watch } from 'vue'
import type { ElTable } from 'element-plus'
import { RoutingApi, type RoutingProductVO } from '@/api/routing'
import { formatCentsYuan } from '@/utils/money'

/** 暂存全量 SKU 身份，翻页仅修改本页差分。
 * 设计：docs/superpowers/specs/2026-11-09-routing-sku-configuration-detailed-design.md#9-前端状态与交互。
 */
const props = defineProps<{
  modelValue: boolean
  skuCodes: string[]
  distributorCodes?: string[]
  projectCodes?: string[]
  productTypeCodes?: string[]
}>()
const emit = defineEmits<{
  'update:modelValue': [value: boolean]
  confirm: [codes: string[], rows: RoutingProductVO[]]
}>()
const query = reactive({ keyword: '', pageNo: 1, pageSize: 20 })
const tableRef = ref<InstanceType<typeof ElTable>>()
const rows = ref<RoutingProductVO[]>([])
const total = ref(0)
const loading = ref(false)
const loadError = ref(false)
const selectedCodes = ref(new Set<string>())
const rowCache = new Map<string, RoutingProductVO>()
let restoringSelection = false
// 目录切换、查询与分页可交错，只允许最近一次查询更新候选与勾选状态。
let loadSequence = 0

const loadProducts = async () => {
  const sequence = ++loadSequence
  loading.value = true
  loadError.value = false
  restoringSelection = true
  try {
    const result = await RoutingApi.getProductOptions({
      ...query,
      distributorCodes: props.distributorCodes,
      projectCodes: props.projectCodes,
      productTypeCodes: props.productTypeCodes
    })
    if (sequence !== loadSequence) return
    rows.value = result.list
    total.value = result.total
    result.list.forEach((row) => rowCache.set(row.skuCode, row))
    await nextTick()
    if (sequence !== loadSequence) return
    tableRef.value?.clearSelection()
    result.list.forEach((row) =>
      tableRef.value?.toggleRowSelection(row, selectedCodes.value.has(row.skuCode))
    )
  } catch {
    // 此边界承担加载失败展示与显式重试，不把故障转成正常空目录。
    if (sequence === loadSequence) loadError.value = true
  } finally {
    if (sequence === loadSequence) {
      restoringSelection = false
      loading.value = false
    }
  }
}

const handleSelectionChange = (selection: RoutingProductVO[]) => {
  if (restoringSelection || loading.value || loadError.value) return
  const pageCodes = new Set(selection.map((row) => row.skuCode))
  rows.value.forEach((row) => {
    if (pageCodes.has(row.skuCode)) selectedCodes.value.add(row.skuCode)
    else selectedCodes.value.delete(row.skuCode)
  })
}
const search = () => {
  query.pageNo = 1
  return loadProducts()
}
const cancel = () => emit('update:modelValue', false)
const confirm = () => {
  if (loading.value || loadError.value) return
  const codes = [...selectedCodes.value]
  emit(
    'confirm',
    codes,
    codes.flatMap((code) => (rowCache.has(code) ? [rowCache.get(code)!] : []))
  )
  emit('update:modelValue', false)
}

watch(
  () => props.modelValue,
  (visible) => {
    if (!visible) return
    selectedCodes.value = new Set(props.skuCodes)
    rowCache.clear()
    query.keyword = ''
    query.pageNo = 1
    void loadProducts()
  },
  { immediate: true }
)
watch(
  () => [props.distributorCodes, props.projectCodes, props.productTypeCodes],
  () => {
    if (props.modelValue) void search()
  },
  { deep: true }
)
</script>
