<template>
  <ContentWrap>
    <div class="mb-12px flex flex-wrap justify-end">
      <el-button type="primary" round @click="openSelectDialog">+新增商品</el-button>
    </div>

    <div v-if="categoryTags.length > 1" class="mb-12px flex flex-wrap items-center gap-10px">
      <button
        v-for="tag in categoryTags"
        :key="tag.value || 'all'"
        type="button"
        class="filter-pill"
        :class="{ 'is-active': activeTag === tag.value }"
        @click="handleTagChange(tag.value)"
      >
        {{ tag.label }}
      </button>
    </div>

    <el-table
      v-loading="loading"
      :data="list"
      row-key="buyerProductCode"
      border
      :span-method="spanMethod"
      :show-overflow-tooltip="true"
    >
      <el-table-column label="商品名称(SPU)" min-width="180">
        <template #default="{ row }">
          <div class="font-600">{{ row.spuName || '-' }}</div>
          <div class="text-12px text-gray-500">{{ row.spuCode || '-' }}</div>
        </template>
      </el-table-column>
      <el-table-column label="SKU规格" min-width="190">
        <template #default="{ row }">
          <div>{{ row.skuName || '-' }}</div>
          <div class="text-12px text-gray-500 whitespace-normal break-all leading-18px">
            {{ row.platformSkuCode || '-' }}
          </div>
        </template>
      </el-table-column>
      <el-table-column label="目录/供给状态" min-width="150">
        <template #default="{ row }">
          <div class="flex flex-col gap-4px">
            <div class="flex items-center gap-6px">
              <el-tag :type="getPublicationTagType(row)" size="small">
                {{ getPublicationLabel(row) }}
              </el-tag>
              <el-tag :type="getAvailabilityTagType(row)" size="small" effect="plain">
                {{ getAvailabilityLabel(row) }}
              </el-tag>
            </div>
            <div
              v-if="row.catalogRefreshReason"
              class="text-11px text-gray-400 whitespace-normal leading-18px"
              :title="row.catalogRefreshReason"
            >
              {{ getCatalogReasonLabel(row.catalogRefreshReason) }}
            </div>
          </div>
        </template>
      </el-table-column>
      <el-table-column label="类型/分类" min-width="160">
        <template #default="{ row }">
          {{ getProductTypeLabel(row) }}
        </template>
      </el-table-column>
      <el-table-column label="市场价（元）" min-width="110" align="right">
        <template #default="{ row }">
          {{ formatCentsYuan(getMarketPriceCents(row)) }}
        </template>
      </el-table-column>
      <el-table-column label="分销价规则" min-width="180">
        <template #default="{ row }">
          {{ formatBuyerDistributionRule(row) }}
        </template>
      </el-table-column>
      <el-table-column label="是否含税" min-width="90">
        <template #default="{ row }">
          {{ getTaxIncludedLabel(row) }}
        </template>
      </el-table-column>
      <el-table-column label="分销价(元)" min-width="110" align="right">
        <template #default="{ row }">
          {{ formatCentsYuan(row.distPriceCents) }}
        </template>
      </el-table-column>
      <el-table-column label="税率" min-width="90">
        <template #default="{ row }">
          {{ getTaxRateLabel(row) }}
        </template>
      </el-table-column>
      <el-table-column label="税额(元)" min-width="100" align="right">
        <template #default="{ row }">
          {{ getTaxAmountLabel(row) }}
        </template>
      </el-table-column>
      <el-table-column label="操作" width="200" align="center" fixed="right">
        <template #default="{ row }">
          <el-button link type="primary" @click="openAdjust(row)">改价</el-button>
          <el-button
            v-if="row.managementMode === 'AUTO_SELECTION' || !row.managementMode"
            link
            type="primary"
            :loading="recalculatingCode === row.buyerProductCode"
            @click="handleRecalculate(row)"
          >
            刷新状态
          </el-button>
          <el-button link type="danger" @click="handleDelete(row)">移除</el-button>
        </template>
      </el-table-column>
    </el-table>
    <Pagination
      v-model:page="queryParams.pageNo"
      v-model:limit="queryParams.pageSize"
      :total="total"
      @pagination="getList"
    />

    <ProductSelectDialog
      ref="selectDialogRef"
      :buyer-code="buyerCode"
      :product-type-items="productTypeItems"
      @success="getList"
    />

    <Dialog v-model="adjustVisible" title="改价" width="720px">
      <div class="mb-12px text-14px">
        <span class="text-gray-500">商品：</span>
        {{ [adjustRow?.spuName, adjustRow?.skuName].filter(Boolean).join(' / ') || '-' }}
      </div>
      <div v-if="adjustRow" class="mb-12px text-13px text-gray-500">
        当前规则：{{ formatBuyerDistributionRule(adjustRow) }}
      </div>
      <el-alert
        v-if="adjustSnapshot?.initializing"
        title="尚未定价：初始化配置默认继承商品定价"
        type="info"
        :closable="false"
        class="mb-12px"
      />
      <DistributionPriceForm
        ref="adjustFormRef"
        edit-mode
        v-model="adjustPrice"
        :sale-price-tip="adjustSalePriceTip"
      />
      <template #footer>
        <el-button @click="adjustVisible = false">取 消</el-button>
        <el-button
          type="primary"
          :loading="adjustSaving"
          :disabled="!adjustSnapshot || loading"
          @click="submitAdjust"
          >确 定</el-button
        >
      </template>
    </Dialog>
  </ContentWrap>
</template>

<script lang="ts" setup>
import { BuyerProductListItem, DistributorApi } from '@/api/supplier/distribution'
import { ProductCategoryApi, type ProductCategoryVO } from '@/api/product'
import {
  buildCatalogSaveMessage,
  isCatalogSaveUncertainError
} from '@/views/supplier/distribution/utils/catalogSaveResult'
import { DICT_TYPE, getDictLabel } from '@/utils/dict'
import { formatCentsYuan } from '@/utils/money'
import { confirmPricingRisk, notifySavedPricing } from '@/utils/pricing-risk'
import DistributionPriceForm from './DistributionPriceForm.vue'
import {
  createEmptyDistPrice,
  readBuyerPricingEditSnapshot,
  createBuyerPricingEditForm,
  buildBuyerPricingEditPayload,
  formatBuyerDistributionRule,
  type BuyerPricingEditSnapshot,
  type DistPriceFormData
} from './distributionPrice'
import ProductSelectDialog from './ProductSelectDialog.vue'

type BuyerProductTableRow = BuyerProductListItem & { _rowspan?: number }

defineOptions({ name: 'DistributorProductList' })

const props = defineProps<{
  buyerCode: string
  productTypeItems?: Array<{ id: string; name: string }>
}>()

const message = useMessage()
const loading = ref(false)
const list = ref<BuyerProductTableRow[]>([])
const total = ref(0)
const activeTag = ref('')
const categoryNameMap = ref<Record<string, string>>({})
let categoryNamesLoaded = false
const selectDialogRef = ref<InstanceType<typeof ProductSelectDialog>>()
const adjustVisible = ref(false)
const adjustSaving = ref(false)
const adjustFormRef = ref<InstanceType<typeof DistributionPriceForm>>()
const adjustRow = ref<BuyerProductListItem>()
const DEFAULT_SALE_PRICE_TIP = '销售建议价=市场价*0.5%+0元'
const PRODUCT_CLASSIFICATION_DICT = 'supply_chain_product_classification'

const adjustSnapshot = ref<BuyerPricingEditSnapshot | null>(null)
const adjustPrice = ref<DistPriceFormData>(createEmptyDistPrice())

const adjustSalePriceTip = computed(() => {
  const cents = adjustRow.value?.suggestedSalePriceCents
  if (cents == null) return DEFAULT_SALE_PRICE_TIP
  const price = formatCentsYuan(cents)
  return price === '-' ? DEFAULT_SALE_PRICE_TIP : `销售建议价=${price}元`
})

const queryParams = reactive({
  pageNo: 1,
  pageSize: 20
})

const productTypeCodes = computed(() => [
  ...new Set(
    (props.productTypeItems || []).map((item) => String(item.id || '').trim()).filter(Boolean)
  )
])

const categoryTags = computed(() => [
  { value: '', label: '全部商品' },
  ...(props.productTypeItems || []).map((item) => ({
    value: item.id,
    label: item.name || item.id
  }))
])

// 「全部商品」查询全部有效关联，避免档案范围收窄后隐藏已有商品；具体类型 Tab 仍按类型筛选。
// 设计：supply-hub/docs/superpowers/specs/2026-09-02-supply-chain-admin-frontend-api-design.md#63-分销商品。
const queryProductTypes = computed(() => (activeTag.value ? [activeTag.value] : undefined))

const getProductTypeLabel = (row: BuyerProductListItem) => {
  const typeName =
    props.productTypeItems?.find((item) => item.id === row.productType)?.name || row.productType
  const code = row.productClassification
  const categoryName = code
    ? getDictLabel(PRODUCT_CLASSIFICATION_DICT, code) || categoryNameMap.value[code] || code
    : ''
  return [typeName, categoryName].filter(Boolean).join(' / ') || '-'
}

/**
 * 分类码兼容旧字典枚举和分类树编码；名称只增强展示，读取失败不得清空商品或破坏改价快照。
 * 成功在当前组件复用，失败允许下次刷新重试；只用 categoryCode 匹配，不混入内部主键。
 * 设计：supply-hub/docs/superpowers/specs/2026-10-24-distributor-product-display-design.md#2-分类名称。
 */
const loadCategoryNames = async () => {
  if (
    categoryNamesLoaded ||
    !list.value.some(
      (row) =>
        row.productClassification &&
        !getDictLabel(PRODUCT_CLASSIFICATION_DICT, row.productClassification)
    )
  ) return
  try {
    const tree = await ProductCategoryApi.getCategoryList()
    const names: Record<string, string> = {}
    const collect = (nodes: ProductCategoryVO[]) => {
      for (const node of nodes) {
        if (node.categoryCode && node.categoryName) names[node.categoryCode] = node.categoryName
        if (node.children?.length) collect(node.children)
      }
    }
    collect(tree)
    categoryNameMap.value = names
    categoryNamesLoaded = true
  } catch {
    message.warning('商品分类名称读取失败，暂显示分类编码')
  }
}

const getMarketPriceCents = (row: BuyerProductListItem) => row.marketPriceCents ?? row.marketPrice

const getTaxAmountCents = (row: BuyerProductListItem) => row.taxAmountCents ?? row.taxAmount

const getTaxIncludedLabel = (row: BuyerProductListItem) => {
  if (row.taxIncluded === true) return '含税'
  if (row.taxIncluded === false) return '不含税'
  return '-'
}

const getTaxRateLabel = (row: BuyerProductListItem) => {
  if (row.taxIncluded === false) return '—'
  if (row.taxRateDisplay) return row.taxRateDisplay
  if (row.taxRateCode) {
    return getDictLabel(DICT_TYPE.SUPPLY_CHAIN_TAX_RATE, row.taxRateCode) || row.taxRateCode
  }
  if (row.taxRate === 0) return '不征税'
  if (row.taxRate != null) return `${row.taxRate}%`
  return '—'
}

const getTaxAmountLabel = (row: BuyerProductListItem) => {
  if (row.taxIncluded === false) return '—'
  return formatCentsYuan(getTaxAmountCents(row))
}

const attachSpuRowspan = (items: BuyerProductListItem[] = []): BuyerProductTableRow[] => {
  const rows: BuyerProductTableRow[] = items.map((item) => ({ ...item, _rowspan: 0 }))
  let index = 0
  while (index < rows.length) {
    const spuCode = rows[index].spuCode
    let count = 1
    if (spuCode) {
      while (index + count < rows.length && rows[index + count].spuCode === spuCode) {
        count++
      }
    }
    rows[index]._rowspan = count
    index += count
  }
  return rows
}

const spanMethod = ({ row, columnIndex }: { row: BuyerProductTableRow; columnIndex: number }) => {
  if (columnIndex !== 0 || row._rowspan == null) return
  return row._rowspan ? { rowspan: row._rowspan, colspan: 1 } : { rowspan: 0, colspan: 0 }
}

const getList = async () => {
  if (!props.buyerCode) return
  loading.value = true
  try {
    const data = await DistributorApi.getBuyerProductPage(props.buyerCode, {
      pageNo: queryParams.pageNo,
      pageSize: queryParams.pageSize,
      productType: queryProductTypes.value
    })
    list.value = attachSpuRowspan(data?.list || [])
    total.value = data?.total || 0
    await loadCategoryNames()
  } catch {
    adjustSnapshot.value = null
    message.error('定价配置无法读取，请刷新列表后再改价')
    list.value = []
    total.value = 0
  } finally {
    loading.value = false
  }
}

const handleTagChange = (value: string) => {
  activeTag.value = value
  queryParams.pageNo = 1
  getList()
}

const openSelectDialog = () => {
  selectDialogRef.value?.open()
}

const openAdjust = (row: BuyerProductListItem) => {
  adjustSnapshot.value = null
  if (!row.buyerProductCode) {
    message.error('缺少分销商品编号，无法改价')
    return
  }
  const snapshot = readBuyerPricingEditSnapshot(row)
  if (!snapshot || loading.value) {
    message.error('定价配置不完整，请刷新列表后再改价')
    return
  }
  adjustRow.value = { ...row }
  adjustSnapshot.value = snapshot
  adjustPrice.value = createBuyerPricingEditForm(snapshot)
  adjustVisible.value = true
  nextTick(() => adjustFormRef.value?.clearValidate())
}

const submitAdjust = async () => {
  if (adjustSaving.value) return
  const buyerProductCode = adjustRow.value?.buyerProductCode
  const buyerCode = props.buyerCode
  const snapshot = adjustSnapshot.value
  if (!props.buyerCode || !buyerProductCode) {
    message.error('缺少分销商品编号，无法改价')
    return
  }
  if (!adjustSnapshot.value || loading.value) {
    message.error('定价配置无法读取，请刷新列表后再改价')
    return
  }
  await adjustFormRef.value?.validate()
  // 校验期间读取失败或切换编辑对象时，不再提交旧编辑快照。
  // 设计：docs/superpowers/specs/2026-09-15-generic-batch-pricing-design.md#63-分销商品原始配置回显与无损编辑2026-10-14-修复。
  if (
    !adjustSnapshot.value ||
    loading.value ||
    adjustSnapshot.value !== snapshot ||
    props.buyerCode !== buyerCode ||
    adjustRow.value?.buyerProductCode !== buyerProductCode
  )
    return
  let payload: ReturnType<typeof buildBuyerPricingEditPayload>
  try {
    payload = buildBuyerPricingEditPayload(
      buyerProductCode,
      adjustPrice.value,
      adjustSnapshot.value
    )
  } catch (error) {
    message.error((error as Error).message)
    return
  }
  adjustSaving.value = true
  let saveResponded = false
  let writeStarted = false
  try {
    const preview = await DistributorApi.previewBuyerProductPricing(props.buyerCode, payload)
    if (!await confirmPricingRisk(preview, `分销商 ${props.buyerCode} 及实际继承它的项目`)) return
    writeStarted = true
    const saveResult = await DistributorApi.saveBuyerProductPricing(props.buyerCode, payload)
    saveResponded = true
    const hint = buildCatalogSaveMessage(saveResult)
    message[hint.type](hint.content)
    if (saveResult?.saveState === 'COMMITTED') notifySavedPricing(saveResult.pricingResults, '分销商定价', message)
    adjustVisible.value = false
    await getList()
  } catch (error) {
    if (saveResponded) throw error
    if (!writeStarted) message.error(error instanceof Error ? error.message : '定价试算失败，未提交保存')
    else if (isCatalogSaveUncertainError(error)) {
      const hint = buildCatalogSaveMessage()
      message[hint.type](hint.content)
    }
  } finally {
    adjustSaving.value = false
  }
}

const handleDelete = async (row: BuyerProductListItem) => {
  if (!props.buyerCode || !row.buyerProductCode) {
    message.error('缺少分销商品编号，无法移除')
    return
  }
  try {
    await message.delConfirm('确认移除该分销商品吗？已发布项目中的 listing 不会被删除。')
    await DistributorApi.deleteBuyerProduct(props.buyerCode, row.buyerProductCode)
    message.success('移除成功')
    await getList()
  } catch {}
}

const recalculatingCode = ref<string | null>(null)

const getPublicationLabel = (row: BuyerProductListItem) => {
  switch (row.publicationState) {
    case 'PUBLISHED':
      return '已发布'
    case 'DRAFT':
      return '待发布'
    case 'SUSPENDED':
      return '已暂停'
    case 'RETIRED':
      return '已退役'
    default:
      return row.publicationState || '-'
  }
}

const getPublicationTagType = (
  row: BuyerProductListItem
): 'success' | 'warning' | 'info' | 'danger' | 'primary' => {
  switch (row.publicationState) {
    case 'PUBLISHED':
      return 'success'
    case 'DRAFT':
      return 'warning'
    case 'SUSPENDED':
      return 'danger'
    case 'RETIRED':
      return 'info'
    default:
      return 'info'
  }
}

const getAvailabilityLabel = (row: BuyerProductListItem) => {
  if (row.publicationState === 'SUSPENDED') return '暂停'
  if (row.publicationState === 'RETIRED') return '退役'
  switch (row.availabilityStatus) {
    case 'AVAILABLE':
      return '供给正常'
    case 'UNAVAILABLE':
      return '不可用'
    case 'UNKNOWN':
      return '供给待确认'
    default:
      return row.availabilityStatus || '未知'
  }
}

// 仅解释目录层原因，不推导本项目实时授权；稳定诊断码保留在原 title 中。
// 设计：docs/superpowers/specs/2026-10-12-catalog-source-freshness-correction-design.md §6。
const getCatalogReasonLabel = (reason?: string) => {
  switch (reason) {
    case 'SOURCE_CHANGED':
      return '定价来源已更新，需重新评估'
    case 'PROJECTION_EXPIRED':
      return '评估结果已过期，需获取最新状态'
    case 'NOT_EVALUATED':
      return '尚无有效供给评估'
    case 'DEFERRED_PRICE':
      return '分销定价尚未就绪'
    case 'SUSPENDED':
      return '目录已人工暂停'
    case 'RETIRED':
      return '目录已退役'
    case 'BUYER_PRODUCT_REMOVED':
      return '分销商品已移除'
    case 'CONFIRMED':
      return '供给条件已确认'
    default:
      return reason ? '供给条件尚未确认' : ''
  }
}

const getAvailabilityTagType = (
  row: BuyerProductListItem
): 'success' | 'warning' | 'info' | 'danger' | 'primary' => {
  switch (row.availabilityStatus) {
    case 'AVAILABLE':
      return 'success'
    case 'UNAVAILABLE':
      return 'danger'
    case 'UNKNOWN':
      return 'warning'
    default:
      return 'info'
  }
}

const handleRecalculate = async (row: BuyerProductListItem) => {
  const code = row.buyerProductCode || row.canonicalBuyerSkuCode
  if (!props.buyerCode || !code) {
    message.error('缺少分销商品编号，无法刷新状态')
    return
  }
  recalculatingCode.value = code
  try {
    const res = await DistributorApi.recalculateAcceptanceCatalog(props.buyerCode, code)
    // 刷新成功只代表目录发布与投影正常，不代替项目下单时的实时准入。
    if (res?.publicationState === 'PUBLISHED' && res.availabilityStatus === 'AVAILABLE') {
      message.success('受理目录状态已刷新')
    } else {
      message.warning(
        `状态已刷新，目录尚未就绪：${res?.reason || res?.publicationState || '未知状态'}`
      )
    }
    await getList()
  } catch (err: any) {
    message.error(err?.message || '刷新状态失败')
  } finally {
    recalculatingCode.value = null
  }
}

watch(
  () => [props.buyerCode, productTypeCodes.value.join(',')] as const,
  () => {
    adjustSnapshot.value = null
    queryParams.pageNo = 1
    getList()
  },
  { immediate: true }
)
</script>

<style scoped>
.filter-pill {
  border: 1px solid var(--el-border-color);
  border-radius: 999px;
  background: var(--el-fill-color-blank);
  color: var(--el-text-color-regular);
  cursor: pointer;
  font-size: 13px;
  line-height: 1;
  padding: 8px 14px;
}

.filter-pill.is-active {
  background: var(--el-color-primary);
  border-color: var(--el-color-primary);
  color: #fff;
}
</style>
