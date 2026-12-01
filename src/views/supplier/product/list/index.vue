<template>
  <ContentWrap>
    <el-tabs v-model="queryParams.tabCode" class="mb-12px" @tab-change="handleQuery">
      <el-tab-pane label="全部" name="ALL" />
      <el-tab-pane v-for="item in typeList" :key="item.typeCode" :label="item.typeName" :name="item.typeCode" />
    </el-tabs>
    <el-form ref="queryFormRef" class="-mb-15px search-form" :model="queryParams" :inline="true" label-width="96px">
      <el-form-item label="商品名称" prop="keyword">
        <el-input v-model="queryParams.keyword" placeholder="商品名称或SPU编号" maxlength="100" clearable @keyup.enter="handleQuery" />
      </el-form-item>
      <el-form-item label="商品类型" prop="productType">
        <ProductType v-model="queryParams.productType" :multiple="false" />
      </el-form-item>
      <el-form-item label="商品分类" prop="categoryId">
        <ProductCategory :type-code="queryParams.productType || (queryParams.tabCode === 'ALL' ? undefined : queryParams.tabCode)" v-model="queryParams.categoryId" node-key="id" />
      </el-form-item>
      <el-form-item label="品牌" prop="brandId">
        <el-select v-model="queryParams.brandId" clearable>
          <el-option v-for="item in brandList" :key="item.brandCode" :label="item.brandName" :value="item.brandCode!" />
        </el-select>
      </el-form-item>
      <el-form-item label="商品状态" prop="status">
        <el-select v-model="queryParams.status" clearable>
          <el-option v-for="dict in getStrDictOptions('supply_chain_sku_status')" :key="dict.value" :label="dict.label" :value="dict.value" />
        </el-select>
      </el-form-item>
      <el-form-item label="兑换方式" prop="fulfillmentType">
        <el-select v-model="queryParams.fulfillmentType" clearable>
          <el-option v-for="dict in getStrDictOptions('supply_chain_fulfillment_type')" :key="dict.value" :label="dict.label" :value="dict.value" />
        </el-select>
      </el-form-item>
      <el-form-item label="市场价">
        <el-input v-model="queryParams.marketPriceMin" placeholder="最低价" class="!w-100px" />
        <span class="mx-8px">~</span>
        <el-input v-model="queryParams.marketPriceMax" placeholder="最高价" class="!w-100px" />
      </el-form-item>
      <el-form-item label="供应价">
        <el-input v-model="queryParams.supplyPriceMin" placeholder="最低价" class="!w-100px" />
        <span class="mx-8px">~</span>
        <el-input v-model="queryParams.supplyPriceMax" placeholder="最高价" class="!w-100px" />
      </el-form-item>
      <el-form-item label="供应商" prop="supplierCode">
        <el-select v-model="queryParams.supplierCode" filterable clearable>
          <el-option v-for="item in supplierOptions" :key="item.supplierCode" :label="item.supplierName" :value="item.supplierCode!" />
        </el-select>
      </el-form-item>

      <el-form-item label="更新时间">
        <el-date-picker v-model="updatedRange" type="datetimerange" value-format="YYYY-MM-DD HH:mm:ss" start-placeholder="开始时间" end-placeholder="结束时间"
          :default-time="[new Date('1 00:00:00'), new Date('1 23:59:59')]" />
      </el-form-item>
      <el-form-item>
        <el-button @click="handleQuery" type="primary">
          <Icon icon="ep:search" class="mr-5px" /> 搜索
        </el-button>
        <el-button @click="resetQuery">
          <Icon icon="ep:refresh" class="mr-5px" /> 重置
        </el-button>
      </el-form-item>
    </el-form>
    <div class="mt-12px flex flex-wrap items-center justify-start gap-8px">
      <el-button type="primary" plain @click="openForm()">
        <Icon icon="ep:plus" class="mr-5px" /> 新增商品
      </el-button>
      <el-button
        type="success"
        plain
        :disabled="batchStatusBusy || !selectedSkuCodes.length"
        :loading="batchStatusBusy"
        @click="handleBatchStatus(PRODUCT_STATUS.ON_SHELF)"
      >
        批量上架
      </el-button>
      <el-button
        type="warning"
        plain
        :disabled="batchStatusBusy || !selectedSkuCodes.length"
        :loading="batchStatusBusy"
        @click="handleBatchStatus(PRODUCT_STATUS.OFF_SHELF)"
      >
        批量下架
      </el-button>
      <el-button
        type="primary"
        plain
        :disabled="!selectedSkuCodes.length || !canPriceSelection"
        :title="pricingStatusHint"
        @click="openPriceDialog()"
      >
        批量定价
      </el-button>
    </div>
  </ContentWrap>

  <ContentWrap>
    <el-table v-loading="loading" :data="tableRows" :span-method="spanMethod" border @selection-change="handleSelectionChange">
      <el-table-column type="selection" width="48" />
      <el-table-column label="商品名称(SPU)" min-width="240">
        <template #default="{ row }">
          <div class="flex items-center gap-10px">
            <el-image v-if="row.coverUrl" :src="row.coverUrl" class="h-48px w-48px flex-none rounded" fit="cover" />
            <div v-else class="h-48px w-48px flex flex-none items-center justify-center rounded bg-gray-100">
              <Icon icon="ep:goods" />
            </div>
            <div class="min-w-0">
              <div class="truncate font-600">{{ row.spuName }}</div>
              <div class="text-12px text-gray-500">{{ row.spuCode }}</div>
            </div>
          </div>
        </template>
      </el-table-column>
      <el-table-column label="SKU规格" min-width="160">
        <template #default="{ row }">
          <div>{{ row.skuName }}</div>
          <div class="text-12px text-gray-500">{{ row.skuCode }}</div>
        </template>
      </el-table-column>
      <el-table-column label="总库存" min-width="80" align="right">
        <template #default="{ row }">{{ row.totalInventory ?? 0 }}</template>
      </el-table-column>
      <el-table-column label="兑换方式" min-width="110">
        <template #default="{ row }">
          <el-tag size="small">
            {{ row.fulfillmentTypeDisplay || getDictLabel('supply_chain_fulfillment_type', row.fulfillmentType) || '-' }}
          </el-tag>
        </template>
      </el-table-column>
      <el-table-column label="商品类型" min-width="110">
        <template #default="{ row }">
          <ProductType :model-value="row.productType" :multiple="false" text />
        </template>
      </el-table-column>
      <el-table-column label="商品分类" prop="primaryCategoryName" min-width="120" />
      <el-table-column label="品牌" prop="brandName" min-width="100" />
      <el-table-column label="市场价（元）" min-width="110" align="right">
        <template #default="{ row }">{{ formatCentsYuan(row.marketPrice) }}</template>
      </el-table-column>
      <el-table-column label="销售建议价（元）" min-width="240" align="right">
        <template #default="{ row }">
          <div>{{ formatSuggestedSalePrice(row) }}</div>
          <div v-if="formatSuggestedSalePriceHistory(row)" class="text-12px text-gray-500">
            {{ formatSuggestedSalePriceHistory(row) }}
          </div>
        </template>
      </el-table-column>
      <el-table-column label="供应价（元）" min-width="150" align="right">
        <template #default="{ row }">
          {{ row.supplyPrice == null ? '暂无有效供货价' : formatCentsYuan(row.supplyPrice) }}
        </template>
      </el-table-column>
      <!-- <el-table-column label="不含税供应价（元）" min-width="140" align="right">
        <template #default="{ row }">{{ formatCentsYuan(row.supplyPriceExclusive) }}</template>
      </el-table-column> -->
      <el-table-column label="税率" min-width="110" align="right">
        <template #default="{ row }">{{ row.taxRateDisplay || '—' }}</template>
      </el-table-column>
      <el-table-column label="税额(元)" min-width="100" align="right">
        <template #default="{ row }">{{ formatCentsYuan(row.taxAmount) }}</template>
      </el-table-column>
      <el-table-column label="供应商" min-width="180" show-overflow-tooltip>
        <template #default="{ row }">{{ formatSuppliers(row.suppliers) }}</template>
      </el-table-column>

      <el-table-column label="更新时间" prop="updatedAt" min-width="200">
        <template #default="{ row }">{{ formatDate(row.updatedAt, 'YYYY-MM-DD HH:mm:ss.SSS') || '—' }}</template>
      </el-table-column>
      <el-table-column label="SKU状态" fixed="right" min-width="90">
        <template #default="{ row }">
          <el-tag size="small">
            {{ skuStatusLabel(row.status) }}
          </el-tag>
        </template>
      </el-table-column>
      <el-table-column label="下架方式/原因" fixed="right" min-width="160">
        <template #default="{ row }">
          <el-tag v-if="row.status === PRODUCT_STATUS.OFF_SHELF" size="small" type="warning" class="!h-auto whitespace-normal break-words">
            {{ formatSkuUnshelve(row.unshelveMode, row.unshelveReason) }}
          </el-tag>
          <span v-else>—</span>
        </template>
      </el-table-column>
      <el-table-column label="操作" fixed="right" width="300">
        <template #default="{ row }">
          <el-button link type="primary" @click="openDetail(row.spuCode)">详情</el-button>
          <el-button link type="primary" :disabled="!canPriceSku(row)" :title="pricingStatusHint" @click="openSkuPriceDialog(row.skuCode)">定价</el-button>
          <el-button v-if="row.skuCode" link type="primary" @click="openFulfillmentScoreDialog(row)">
            履约能力
          </el-button>
          <el-button v-if="row.status === PRODUCT_STATUS.DRAFT" link type="danger" @click="handleDelete(row)">
            删除
          </el-button>
          <el-button v-if="row.skuCode && row.status === PRODUCT_STATUS.OFF_SHELF" link type="success" @click="handleStatus(row, PRODUCT_STATUS.ON_SHELF)">
            上架
          </el-button>
          <el-button v-if="row.skuCode && row.status === PRODUCT_STATUS.ON_SHELF" link type="warning" @click="handleStatus(row, PRODUCT_STATUS.OFF_SHELF)">
            下架
          </el-button>
        </template>
      </el-table-column>
    </el-table>
    <Pagination v-model:page="queryParams.pageNo" v-model:limit="queryParams.pageSize" :total="total" @pagination="getList" />
  </ContentWrap>
  <BatchStatusResultDialog v-model="batchStatusResultVisible" :result="batchStatusResult" :action-text="batchStatusActionText" />
  <ProductForm ref="formRef" @success="handleFormSuccess" />
  <ProductDetail ref="detailRef" @edit="handleEditFromDetail" />
  <ProductPriceDialog ref="priceRef" @success="getList" />
  <FulfillmentScoreDialog ref="fulfillmentScoreRef" />
</template>

<script lang="ts" setup>
  import {
    ProductApi,
    ProductBatchStatusResultVO,
    ProductBrandApi,
    ProductBrandVO,
    ProductManagementSkuItem,
    ProductManagementSpuItem,
    ProductTypeApi,
    ProductTypeVO,
    PRODUCT_STATUS,
    SupplierSimpleInfo
  } from '@/api/product'
  import { getDictLabel, getStrDictOptions } from '@/utils/dict'
  import { formatDate } from '@/utils/formatTime'
  import { SupplierApi } from '@/api/supplier/manage'
  import { formatCentsYuan, yuanToCents } from '@/utils/money'
  import { formatSkuUnshelve, skuStatusLabel, SKU_STATUS } from '@/utils/sku-shelf'
  import { formatSuggestedSalePrice, formatSuggestedSalePriceHistory } from './utils/suggested-sale-price'
  import ProductPriceDialog from './components/PriceDialog.vue'
  import FulfillmentScoreDialog from './components/FulfillmentScoreDialog.vue'
  import BatchStatusResultDialog from './components/BatchStatusResultDialog.vue'
  import {
    isSkuBatchStatusResult,
    MAX_BATCH_STATUS_COUNT
  } from './utils/batch-status'
  import ProductForm from './form/index.vue'
  import ProductDetail from './detail/index.vue'

  defineOptions({ name: 'SupplierProductList' })

  const route = useRoute()
  const router = useRouter()
  const message = useMessage()

  const loading = ref(false)
  const batchStatusBusy = ref(false)
  const batchStatusResult = ref<ProductBatchStatusResultVO | null>(null)
  const batchStatusResultVisible = ref(false)
  const batchStatusActionText = ref('')
  const list = ref<ProductManagementSpuItem[]>([])
  const total = ref(0)
  const brandList = ref<ProductBrandVO[]>([])
  const typeList = ref<ProductTypeVO[]>([])
  const supplierOptions = ref<SupplierSimpleInfo[]>([])
  const selectedList = ref<any[]>([])
  const queryFormRef = ref()
  const formRef = ref()
  const detailRef = ref()
  const priceRef = ref()
  const fulfillmentScoreRef = ref<InstanceType<typeof FulfillmentScoreDialog>>()
  const queryParams = reactive({
    pageNo: 1,
    pageSize: 20,
    keyword: undefined as string | undefined,
    tabCode: 'ALL',
    productType: undefined as string | undefined,
    categoryId: undefined as number | undefined,
    brandId: undefined as number | string | undefined,
    marketPriceMin: undefined as string | undefined,
    marketPriceMax: undefined as string | undefined,
    supplyPriceMin: undefined as string | undefined,
    supplyPriceMax: undefined as string | undefined,
    supplierCode: undefined as string | undefined,
    fulfillmentType: undefined as string | undefined,
    status: undefined as string | undefined,
    updateTimeStart: undefined as string | undefined,
    updateTimeEnd: undefined as string | undefined
  })

  const updatedRange = computed<string[]>({
    get: () =>
      queryParams.updateTimeStart && queryParams.updateTimeEnd
        ? [queryParams.updateTimeStart, queryParams.updateTimeEnd]
        : [],
    set: (val) => {
      queryParams.updateTimeStart = val?.[0]
      queryParams.updateTimeEnd = val?.[1]
    }
  })

  const tableRows = computed(() => {
    const rows: any[] = []
    list.value.forEach((spu) => {
      const skus = spu.skus?.length ? spu.skus : ([{}] as ProductManagementSkuItem[])
      skus.forEach((sku, index) => {
        rows.push({
          ...spu,
          // SPU 仅保留归档保护；销售状态及下架原因由 SKU 独占，见新设计 §3.1。
          spuStatus: spu.status == null ? undefined : Number(spu.status),
          skuName: sku.skuName,
          skuCode: sku.skuCode,
          marketPrice: sku.marketPrice,
          suggestedSalePrice: sku.suggestedSalePrice,
          suggestedSalePriceCents: sku.suggestedSalePriceCents,
          suggestedSalePriceStatus: sku.suggestedSalePriceStatus,
          suggestedSalePriceUnavailableReason: sku.suggestedSalePriceUnavailableReason,
          lastValidSuggestedSalePrice: sku.lastValidSuggestedSalePrice,
          lastValidSuggestedSalePriceCalculatedAt: sku.lastValidSuggestedSalePriceCalculatedAt,
          suggestedSalePriceRule: sku.suggestedSalePriceRule,
          supplyPrice: sku.supplyPrice,
          supplyPriceExclusive: sku.supplyPriceExclusive,
          taxRateDisplay: sku.taxRateDisplay,
          taxAmount: sku.taxAmount,
          suppliers: sku.suppliers,
          totalInventory: sku.totalInventory,
          fulfillmentType: sku.fulfillmentType,
          fulfillmentTypeDisplay: sku.fulfillmentTypeDisplay,
          status: sku.status == null || sku.status === '' ? sku.status : Number(sku.status),
          unshelveMode: sku.unshelveMode,
          unshelveReason: sku.unshelveReason,
          _rowspan: index === 0 ? skus.length : 0,
          _rowKey: `${spu.spuCode}-${sku.skuCode || index}`
        })
      })
    })
    return rows
  })

  const getSkuCodesBySpu = (spuCode?: string) =>
    (list.value.find((item) => item.spuCode === spuCode)?.skus || [])
      .map((sku) => sku.skuCode)
      .filter((code): code is string => !!code)

  const selectedSkuCodes = computed<string[]>(() =>
    [...new Set(selectedList.value.map((row) => row.skuCode).filter(Boolean))]
  )

  const pricingStatusHint = 'SKU 须已上架且所属商品未归档，请先确认商品状态'

  /**
   * 人工定价只检查 SKU 上架及 SPU 未归档，不再叠加父商品独立销售开关。
   * 此处是交互守卫，服务端仍会复核并发状态变化；与自动初始化默认定价的规则不同。
   * 设计见后端 docs/superpowers/specs/2026-10-24-sku-shelf-and-commercial-offer-design.md#3-状态所有权与共同不变量。
   */
  const canPriceSku = (row?: { spuStatus?: number; status?: number }) =>
    row?.spuStatus != null && row.spuStatus !== SKU_STATUS.ARCHIVED && row.status === PRODUCT_STATUS.ON_SHELF

  const canPriceCodes = (codes: string[]) =>
    codes.length > 0 &&
    codes.every((code) => canPriceSku(tableRows.value.find((row) => row.skuCode === code)))

  const canPriceSelection = computed(() => canPriceCodes(selectedSkuCodes.value))

  const spanMethod = ({ row, columnIndex }: { row: any; columnIndex: number }) => {
    // 勾选按 SKU；只合并商品名称与兑换方式，不能扩大选中意图。
    if ([1, 4].includes(columnIndex)) {
      return row._rowspan ? { rowspan: row._rowspan, colspan: 1 } : { rowspan: 0, colspan: 0 }
    }
  }

  const formatSuppliers = (suppliers?: SupplierSimpleInfo[]) => {
    if (!suppliers?.length) return '—'
    return suppliers
      .map((item) => item.supplierName || item.supplierCode)
      .filter(Boolean)
      .join('、')
  }

  const toFen = (value?: string) => {
    if (value == null || value === '') return undefined
    return yuanToCents(Number(value))
  }

  const getList = async () => {
    loading.value = true
    try {
      const data = await ProductApi.getProductPage({
        pageNo: queryParams.pageNo,
        pageSize: queryParams.pageSize,
        keyword: queryParams.keyword,
        tabCode: queryParams.tabCode === 'ALL' ? undefined : queryParams.tabCode,
        productType: queryParams.productType,
        categoryId: queryParams.categoryId,
        brandId: queryParams.brandId,
        status:
          queryParams.status != null && queryParams.status !== '' && /^\d+$/.test(queryParams.status)
            ? Number(queryParams.status)
            : undefined,
        fulfillmentType: queryParams.fulfillmentType,
        supplierCode: queryParams.supplierCode,
        marketPriceMin: toFen(queryParams.marketPriceMin),
        marketPriceMax: toFen(queryParams.marketPriceMax),
        supplyPriceMin: toFen(queryParams.supplyPriceMin),
        supplyPriceMax: toFen(queryParams.supplyPriceMax),
        updateTimeStart: queryParams.updateTimeStart,
        updateTimeEnd: queryParams.updateTimeEnd
      })
      list.value = data.list || []
      total.value = data.total || 0
    } finally {
      loading.value = false
    }
  }

  const handleQuery = () => {
    queryParams.pageNo = 1
    getList()
  }

  const resetQuery = () => {
    queryFormRef.value?.resetFields()
    queryParams.tabCode = 'ALL'
    queryParams.updateTimeStart = undefined
    queryParams.updateTimeEnd = undefined
    queryParams.marketPriceMin = undefined
    queryParams.marketPriceMax = undefined
    queryParams.supplyPriceMin = undefined
    queryParams.supplyPriceMax = undefined
    if (route.query.productType || route.query.typeCode) {
      router.replace({ path: route.path })
    }
    handleQuery()
  }

  /** 从路由带入商品类型，同时选中对应页签和「商品类型」筛选 */
  const syncProductTypeFromRoute = () => {
    const raw = route.query.productType || route.query.typeCode
    if (!raw) {
      if (route.query.tabCode) queryParams.tabCode = String(route.query.tabCode)
      return false
    }
    const typeCode = String(raw)
    if (queryParams.productType === typeCode && queryParams.tabCode === typeCode) return false
    queryParams.productType = typeCode
    queryParams.tabCode = typeCode
    queryParams.pageNo = 1
    return true
  }

  const handleSelectionChange = (val: any[]) => {
    selectedList.value = val
  }

  const openForm = (spuCode?: string) => {
    formRef.value.open(spuCode)
  }

  const openDetail = (spuCode?: string) => {
    if (!spuCode) return
    detailRef.value.open(spuCode)
  }

  const handleEditFromDetail = (spuCode?: string) => {
    openForm(spuCode)
  }

  const handleFormSuccess = async (spuCode?: string) => {
    await getList()
    if (spuCode) {
      await detailRef.value?.reload?.(spuCode)
    }
  }

  const openSkuPriceDialog = (skuCode?: string) => {
    if (!skuCode) {
      message.warning('缺少 SKU 编号，无法定价')
      return
    }
    if (!canPriceCodes([skuCode])) {
      message.warning(pricingStatusHint)
      return
    }
    priceRef.value.open([skuCode], false)
  }

  const openFulfillmentScoreDialog = (row: {
    skuCode?: string
    skuName?: string
    spuName?: string
    productTypeName?: string
  }) => {
    if (!row.skuCode) {
      message.warning('缺少 SKU 编号，无法查看履约能力')
      return
    }
    fulfillmentScoreRef.value?.open({
      skuCode: row.skuCode,
      skuName: row.skuName,
      spuName: row.spuName,
      productTypeName: row.productTypeName
    })
  }

  const openPriceDialog = (spuCode?: string) => {
    const skuCodes = spuCode ? getSkuCodesBySpu(spuCode) : selectedSkuCodes.value
    if (!skuCodes.length) {
      message.warning('请选择需要定价的商品 SKU')
      return
    }
    if (!canPriceCodes(skuCodes)) {
      message.warning(pricingStatusHint)
      return
    }
    priceRef.value.open(skuCodes, !spuCode)
  }

  const handleDelete = async (row: ProductManagementSkuItem) => {
    if (!row.skuCode || Number(row.status) !== PRODUCT_STATUS.DRAFT) return
    try {
      await message.delConfirm()
      await ProductApi.deleteSku(row.skuCode)
      message.success('删除成功')
      getList()
    } catch {}
  }

  /**
   * 草稿仅在首次合作保存后自动上架，行操作不可绕过；不改变同 SPU 其他规格。
   * 设计见后端 docs/superpowers/specs/2026-10-24-sku-shelf-and-commercial-offer-design.md#4-sku-状态迁移与供给联动。
   */
  const handleStatus = async (row: ProductManagementSkuItem, targetStatus: number) => {
    if (!row.skuCode) return
    if (Number(row.status) === PRODUCT_STATUS.DRAFT) return
    const text = targetStatus === PRODUCT_STATUS.ON_SHELF ? '上架' : '下架'
    try {
      await message.confirm(`确认${text}规格「${row.skuName || row.skuCode}」？`)
      await ProductApi.changeSkuStatus(row.skuCode, targetStatus)
      message.success(`${text}成功`)
      getList()
    } catch {}
  }

  /**
   * 冻结选中 SKU 后只提交一次批量写请求，确认与执行期间共同持有 busy。
   * 整体异常可能已有部分提交，因此不能降级重写或伪造逐项结果；始终尝试查询最新列表。
   * 刷新失败只反馈读错误，保留已确认的写回执。前后端批量回执契约须同批发布。
   * 不展开 SPU，草稿上架整批拒绝，不静默过滤。
   * 设计见后端 docs/superpowers/specs/2026-10-24-sku-shelf-and-commercial-offer-design.md#44-批量与删除粒度。
   */
  const handleBatchStatus = async (targetStatus: number) => {
    if (batchStatusBusy.value) return
    const text = targetStatus === PRODUCT_STATUS.ON_SHELF ? '上架' : '下架'
    const skuCodes = [...selectedSkuCodes.value]
    if (!skuCodes.length) {
      message.warning('请选择需要操作的商品')
      return
    }
    if (skuCodes.length > MAX_BATCH_STATUS_COUNT) {
      message.warning(`批量上下架最多选择 ${MAX_BATCH_STATUS_COUNT} 个商品，请减少选择后重试`)
      return
    }
    if (targetStatus === PRODUCT_STATUS.ON_SHELF && selectedList.value.some(row => Number(row.status) === PRODUCT_STATUS.DRAFT)) {
      message.warning('草稿 SKU 需补齐供应商合作信息后自动上架，请重新选择已下架 SKU')
      return
    }
    batchStatusBusy.value = true
    try {
      try {
        await message.confirm(
          `确认批量${text}选中的 ${skuCodes.length} 个 SKU？不会改变同商品的其他规格。`
        )
      } catch (error) {
        // Element Plus 将用户取消/关闭确认框作为 Promise 拒绝，是预期的交互流程。
        if (error !== 'cancel' && error !== 'close') {
          message.error('批量操作确认失败，请重新打开确认框')
        }
        return
      }
      batchStatusResult.value = null
      batchStatusResultVisible.value = false
      batchStatusActionText.value = text
      try {
        const response: unknown = await ProductApi.batchChangeProductStatus(
          [],
          skuCodes,
          targetStatus,
          undefined
        )
        const validResult = isSkuBatchStatusResult(response, skuCodes)
        if (!validResult) {
          message.error('批量上下架回执契约不兼容，结果未确认，请核对当前商品状态；前后端须同批发布')
          return
        }
        const result = response as ProductBatchStatusResultVO
        batchStatusResult.value = result
        batchStatusResultVisible.value = true
        const succeededCount = result.succeeded.length
        const failedCount = result.failed.length
        const summary = `批量${text}完成：成功 ${succeededCount} 项，失败 ${failedCount} 项`
        if (failedCount === 0) message.success(summary)
        else if (succeededCount === 0) message.error(summary)
        else message.warning(summary)
      } catch {
        message.error(`批量${text}请求未取得完整回执，请核对当前商品状态后再决定是否重新操作`)
      } finally {
        // 写请求已经发出，合法回执和结果未知都需查询；读失败不能改变原写结果或触发重写。
        try {
          await getList()
        } catch {
          message.warning('商品列表刷新失败，请手动刷新核对当前状态；本次批量操作结果以上述提示为准')
        }
      }
    } finally {
      batchStatusBusy.value = false
    }
  }

  watch(
    () => route.query.productType || route.query.typeCode,
    () => {
      if (syncProductTypeFromRoute()) getList()
    }
  )

  onActivated(() => {
    if (syncProductTypeFromRoute()) getList()
  })

  onMounted(async () => {
    syncProductTypeFromRoute()
    brandList.value = await ProductBrandApi.getBrandList()
    typeList.value = await ProductTypeApi.getTypeList()
    try {
      const data = await SupplierApi.getSupplierNameList({ view: 'simple' })
      supplierOptions.value = (Array.isArray(data) ? data : data?.list || []).filter(
        (item: SupplierSimpleInfo) => item.supplierCode
      )
    } catch {
      supplierOptions.value = []
    }
    getList()
  })
</script>
