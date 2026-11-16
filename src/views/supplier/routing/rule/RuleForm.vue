<template>
  <el-dialog v-model="dialogVisible" :title="formData.ruleCode ? '编辑路由规则' : '新增路由规则'" width="860px" append-to-body>
    <el-alert v-if="loadError" type="error" :closable="false" class="mb-16px">
      {{ loadError }} <el-button link type="primary" @click="loadDetail">重试</el-button>
    </el-alert>
    <el-form ref="formRef" v-loading="formLoading" :model="formData" :rules="formRules" label-width="130px">
      <el-divider content-position="left">基础信息</el-divider>
      <el-form-item label="规则名称" prop="name">
        <el-input v-model="formData.name" maxlength="128" :disabled="formData.protectedRule" placeholder="请输入规则名称" clearable />
      </el-form-item>
      <el-form-item label="适用分销商">
        <DistributorSelect v-model="formData.distributorCodes" :disabled="formData.protectedRule" placeholder="请选择" />
      </el-form-item>
      <el-form-item label="适用项目">
        <ProjectSelect v-model="formData.projectCodes" :disabled="formData.protectedRule" placeholder="请选择" />
      </el-form-item>
      <el-form-item label="适用商品类型">
        <ProductType v-model="formData.productTypeCodes" :disabled="formData.protectedRule" placeholder="全部" />
      </el-form-item>
      <el-form-item label="适用商品" :required="!formData.protectedRule">
        <el-button v-if="formData.protectedRule" link type="primary" @click="allProductsDialogRef?.open(formData)">
          全部
        </el-button>
        <template v-else>
          <el-button link type="primary" @click="productPickerRef?.open(selectedProducts, productScope)">
            <Icon icon="ep:plus" class="mr-4px" /> 新增商品
          </el-button>
          <el-button link type="primary" @click="openSelectedProducts">
            查看已选商品（{{ selectedProducts.length }}）
          </el-button>
        </template>
      </el-form-item>

      <el-divider content-position="left">适用商品（SKU）</el-divider>
      <el-alert v-if="formData.protectedRule" type="info" :closable="false">
        全部
        SKU（含后续新增商品）。系统默认规则的名称、范围、模式和状态只读，仅可调整策略顺序与共享权重。
      </el-alert>
      <template v-else>
        <div class="mb-12px flex items-center gap-12px">
          <el-button type="primary" plain :disabled="!initialized" @click="productPickerVisible = true">新增商品</el-button>
          <span>已选 {{ formData.skuCodes.length }} 个 SKU</span>
          <el-button v-if="formData.skuCodes.length" link type="danger" @click="removeAllProducts">移除全部</el-button>
        </div>
        <el-alert class="mb-12px" type="info" :closable="false">
          修改适用范围不会清空已选商品；保存时按当前目录校验全部
          SKU。商品信息为当前投影，不代表实时可履约。
        </el-alert>
        <el-alert v-if="productError" type="error" :closable="false">
          {{ productError }}
          <el-button link type="primary" @click="loadProductPage">重试商品</el-button>
        </el-alert>
        <el-table v-loading="productsLoading" :data="selectedProductRows" row-key="skuCode" max-height="280">
          <el-table-column label="SKU 编码 / 名称" min-width="180">
            <template #default="{ row }">{{ row.skuCode }}<br />{{ row.skuName || '—' }}</template>
          </el-table-column>
          <el-table-column label="SPU" min-width="120">
            <template #default="{ row }">{{ row.spuName || row.spuCode || '—' }}</template>
          </el-table-column>
          <el-table-column label="建议售价（元）" min-width="160">
            <template #default="{ row }">{{ formatCentsYuan(row.suggestedSalePrice) }}<br />{{
                row.suggestedSalePriceUnavailableReason || ''
              }}</template>
          </el-table-column>
          <el-table-column label="当前状态" min-width="150">
            <template #default="{ row }">{{ productState(row) }}</template>
          </el-table-column>
          <el-table-column label="操作" width="70">
            <template #default="{ row }"><el-button link type="danger" @click="removeProduct(row.skuCode)">移除</el-button></template>
          </el-table-column>
        </el-table>
        <Pagination v-model:page="productPage" v-model:limit="productPageSize" :total="formData.skuCodes.length" />
      </template>

      <el-divider content-position="left">路由模式与供应商设置</el-divider>
      <el-form-item label="路由模式" prop="routeMode">
        <el-radio-group v-model="formData.routeMode" :disabled="formData.protectedRule">
          <el-radio-group v-model="formData.routeMode" :disabled="formData.protectedRule">
            <el-radio v-for="dict in getStrDictOptions('supply_chain_routing_mode')" :key="dict.value" :value="dict.value">
              {{ dict.label }}
            </el-radio>
          </el-radio-group>
        </el-radio-group></el-form-item>
      <el-form-item v-if="formData.routeMode === 'AUTO'" label="适用供应商" required>
        <div class="w-full">
          <el-radio-group v-model="formData.supplierMode" :disabled="formData.protectedRule">
            <el-radio-group v-model="formData.supplierMode" :disabled="formData.protectedRule">
              <el-radio value="ALL">全部</el-radio>
              <el-radio value="SPECIFIED">指定供应商</el-radio>
            </el-radio-group>
            <div v-if="formData.supplierMode === 'SPECIFIED'" class="mt-8px">
              <el-button link type="primary" :disabled="formData.protectedRule" @click="pickerVisible = true">选择供应商</el-button>
              <div v-if="selectedSupplierNames.length" class="mt-8px text-13px leading-22px">
                已选：{{ selectedSupplierNames.join('、') }}
              </div>
              <div class="mt-4px text-12px text-gray-500">指定供应商时请至少选择 2 个，用于失败降级。</div>
            </div>
          </el-radio-group>
        </div>
      </el-form-item>
      <el-form-item v-if="formData.routeMode === 'FIXED'" label="主供应商" prop="primarySupplierCode">
        <el-select v-model="formData.primarySupplierCode" :disabled="formData.protectedRule" filterable clearable placeholder="请选择固定主供应商">
          <el-option v-for="item in supplierOptions" :key="item.code" :label="item.name" :value="item.code" />
        </el-select>
      </el-form-item>
      <el-alert v-if="formData.routeMode === 'FIXED'" class="mb-12px" type="info" :closable="false">
        固定供应商仅支持分销商、项目、商品类型、供应商四维全指定；自动策略与权重将保留原值。
      </el-alert>
      <el-form-item label="状态">
        <el-radio-group v-model="formData.status" :disabled="formData.protectedRule">
          <el-radio v-for="dict in getStrDictOptions('supply_chain_routing_rule_status')" :key="dict.value" :value="dict.value">
            {{ dict.label }}
          </el-radio>
        </el-radio-group>
      </el-form-item>

      <template v-if="formData.routeMode === 'AUTO'">
        <el-divider content-position="left">优先级顺序设置</el-divider>
        <div class="mb-12px text-13px text-gray-500">支持拖拽调整优先级顺序，共 3 个优先级。</div>
        <draggable v-model="formData.priorities" item-key="strategy" handle=".drag-handle" :animation="200">
          <template #item="{ element, index }">
            <div class="mb-12px flex items-center gap-12px rounded border p-12px">
              <Icon icon="ic:round-drag-indicator" class="drag-handle cursor-move text-gray-400" />
              <span class="w-90px shrink-0 text-gray-600">第{{ index + 1 }}优先级</span>
              <el-tag :type="getStrategyTagType(element.strategy)" effect="plain">
                {{ getStrategyLabel(element.strategy) }}
              </el-tag>
              <span class="text-12px text-gray-500">{{ getStrategyHint(element.strategy) }}</span>
            </div>
          </template>
        </draggable>

        <template v-if="showWeights">
          <el-divider content-position="left">综合排序评分权重</el-divider>
          <el-alert class="mb-16px" type="info" :closable="false">
            综合排序评分权重在所有规则中保持一致；修改后其他规则会同步更新。权重之和必须为 100%。
          </el-alert>
          <el-form-item label="稳定性评分权重">
            <el-input-number v-model="formData.weights.stability" :min="0" :max="100" :precision="0" />
            <span class="ml-8px">%</span>
          </el-form-item>
          <el-form-item label="价格权重">
            <el-input-number v-model="formData.weights.price" :min="0" :max="100" :precision="0" />
            <span class="ml-8px">%</span>
          </el-form-item>
          <el-form-item label="时效评分权重">
            <el-input-number v-model="formData.weights.timeliness" :min="0" :max="100" :precision="0" />
            <span class="ml-8px">%</span>
          </el-form-item>
          <el-form-item label="合计">
            <span :class="
                weightSum === 100
                  ? 'text-[var(--el-color-success)]'
                  : 'text-[var(--el-color-danger)]'
              ">
              {{ weightSum }}%
            </span>
            <div v-if="weightSum !== 100" class="mt-4px text-12px text-[var(--el-color-danger)]">
              稳定性权重、价格权重、时效权重之和必须等于100%，当前为 {{ weightSum }}%
            </div>
          </el-form-item>
        </template>
      </template>
    </el-form>
    <template #footer>
      <el-button @click="dialogVisible = false">取消</el-button>
      <el-button type="primary" :loading="formLoading" :disabled="!initialized || formLoading" @click="submitForm">确定</el-button>
    </template>
  </el-dialog>

  <RuleProductPicker ref="productPickerRef" @confirm="selectedProducts = $event" />
  <RuleProductsDialog ref="allProductsDialogRef" />
  <el-dialog v-model="selectedProductsVisible" title="已选商品" width="min(1350px, 94vw)" append-to-body>
    <RuleProductTable v-loading="selectedProductsLoading" :rows="selectedProducts" :max-height="480">
      <el-table-column label="操作" width="76" fixed="right">
        <template #default="{ row }">
          <el-button link type="danger" @click="removeProduct(row.skuCode)">移除</el-button>
        </template>
      </el-table-column>
    </RuleProductTable>
    <template #footer>
      <el-button @click="selectedProductsVisible = false">关闭</el-button>
    </template>
  </el-dialog>
  <el-dialog v-model="pickerVisible" title="选择供应商" width="640px" append-to-body>
    <el-table ref="supplierTableRef" :data="supplierOptions" row-key="code" @selection-change="handleSupplierPick">
      <el-table-column type="selection" width="50" :selectable="() => true" />
      <el-table-column label="供应商编码" prop="code" min-width="140" />
      <el-table-column label="供应商名称" prop="name" min-width="180" />
    </el-table>
    <template #footer>
      <el-button @click="pickerVisible = false">取消</el-button>
      <el-button type="primary" @click="confirmSupplierPick">确定</el-button>
    </template>
  </el-dialog>

  <RuleProductPicker v-model="productPickerVisible" :sku-codes="formData.skuCodes" :distributor-codes="formData.distributorCodes" :project-codes="formData.projectCodes"
    :product-type-codes="formData.productTypeCodes" @confirm="confirmProducts" />
</template>

<script lang="ts" setup>
  import draggable from 'vuedraggable'
  import { RoutingApi, RouteProductVO, RouteRuleVO, RouteStrategy, ScopeMode } from '@/api/routing'
  import { SupplierApi } from '@/api/supplier/manage'
  import { getDictLabel, getStrDictOptions } from '@/utils/dict'
  import RuleProductPicker from './RuleProductPicker.vue'
  import RuleProductTable from './RuleProductTable.vue'
  import RuleProductsDialog from './RuleProductsDialog.vue'
  import { resolveRuleProducts } from './products'

  defineOptions({ name: 'RoutingRuleForm' })

  interface CodeNameOption {
    code: string
    name: string
  }

  const ROUTE_STRATEGY_META: Record<RouteStrategy, { label: string; hint: string }> = {
    STABLE: { label: '稳定优先', hint: '稳定性评分越高，越优先分配' },
    PRICE: { label: '价格优先', hint: '供货价越低，越优先分配' },
    COMPOSITE: { label: '综合排序', hint: '按权重综合计算最优供应商' }
  }

  /** 七级范围模式；次序由后端匹配层级定义，不由页面推断优先级。 */
  const SUPPORTED_ROUTING_SCOPE_KEYS = new Set([
    'SPECIFIED:SPECIFIED:SPECIFIED:SPECIFIED',
    'SPECIFIED:SPECIFIED:SPECIFIED:ALL',
    'SPECIFIED:ALL:SPECIFIED:ALL',
    'ALL:SPECIFIED:SPECIFIED:ALL',
    'ALL:ALL:SPECIFIED:ALL',
    'SPECIFIED:SPECIFIED:ALL:ALL',
    'ALL:ALL:ALL:ALL'
  ])

  const createPriorities = () => [
    { id: 'STABLE', strategy: 'STABLE' as RouteStrategy },
    { id: 'PRICE', strategy: 'PRICE' as RouteStrategy },
    { id: 'COMPOSITE', strategy: 'COMPOSITE' as RouteStrategy }
  ]
  // 仅为未初始化的控件占位；读取当前版本成功前禁止保存，不作为业务权重。
  const createWeights = () => ({ stability: 0, price: 0, timeliness: 0 })
  const getStrategyLabel = (value?: RouteStrategy) =>
    (value && ROUTE_STRATEGY_META[value]?.label) || '-'
  const getStrategyHint = (value?: RouteStrategy) => (value && ROUTE_STRATEGY_META[value]?.hint) || ''

  /** 保存前检查四个范围模式是否能被后端七级路由匹配。 */
  const getRoutingScopeError = (
    distributorMode: ScopeMode,
    projectMode: ScopeMode,
    productTypeMode: ScopeMode,
    supplierMode: ScopeMode
  ): string | null => {
    const key = [distributorMode, projectMode, productTypeMode, supplierMode].join(':')
    return SUPPORTED_ROUTING_SCOPE_KEYS.has(key)
      ? null
      : '当前适用范围组合不支持，请选择四维、分销商+项目+商品类型、分销商+商品类型、项目+商品类型、商品类型、分销商+项目或全局默认'
  }

  const message = useMessage()
  const emit = defineEmits(['success'])
  const dialogVisible = ref(false)
  const pickerVisible = ref(false)
  const formLoading = ref(false)
  const initialized = ref(false)
  const loadError = ref('')
  const editingRuleCode = ref<string>()
  const productPickerVisible = ref(false)
  const CONFIGURED_PRODUCT_PAGE_SIZE = 20
  const productPage = ref(1)
  const productPageSize = ref(CONFIGURED_PRODUCT_PAGE_SIZE)
  const productRows = reactive(new Map<string, RoutingProductVO>())
  const originalSkuCodes = ref<string[]>([])
  const productError = ref('')
  const productsLoading = ref(false)
  const removedProducts = ref(false)
  const formRef = ref()
  const productPickerRef = ref<InstanceType<typeof RuleProductPicker>>()
  const allProductsDialogRef = ref<InstanceType<typeof RuleProductsDialog>>()
  const selectedProducts = ref<RouteProductVO[]>([])
  const selectedProductsVisible = ref(false)
  const selectedProductsLoading = ref(false)
  const pickedCodes = ref<string[]>([])
  const supplierTableRef = ref()
  const supplierOptions = ref<CodeNameOption[]>([])
  const formData = reactive<RouteRuleDetailVO>({
    ruleCode: '',
    policyVersionId: 0,
    productMode: 'SPECIFIED',
    productCount: 0,
    skuCodes: [],
    name: '',
    distributorMode: 'ALL',
    distributorCodes: [],
    projectMode: 'ALL',
    projectCodes: [],
    productTypeMode: 'ALL',
    productTypeCodes: [],
    routeMode: 'AUTO',
    supplierMode: 'ALL',
    supplierCodes: [],
    priorities: createPriorities(),
    weights: createWeights(),
    status: 'ENABLED'
  })
  const formRules = {
    name: [{ required: true, whitespace: true, message: '请输入规则名称', trigger: 'blur' }],
    routeMode: [{ required: true, message: '请选择路由模式', trigger: 'change' }],
    primarySupplierCode: [{ required: true, message: '请选择主供应商', trigger: 'change' }]
  }
  const productScope = computed(() => ({
    distributorCodes: formData.distributorCodes,
    projectCodes: formData.projectCodes,
    productTypeCodes: formData.productTypeCodes
  }))
  const showWeights = computed(() =>
    formData.priorities.some((item) => item.strategy === 'COMPOSITE')
  )
  const weightSum = computed(
    () =>
      (formData.weights.stability || 0) +
      (formData.weights.price || 0) +
      (formData.weights.timeliness || 0)
  )
  const getStrategyTagType = (strategy?: string) => {
    if (strategy === 'STABLE') return 'success'
    if (strategy === 'PRICE') return 'warning'
    return undefined
  }
  const selectedSupplierNames = computed(() =>
    (formData.supplierCodes || []).map((code, index) => {
      return (
        supplierOptions.value.find((item) => item.code === code)?.name ||
        formData.supplierNames?.[index] ||
        code
      )
    })
  )

  const selectedProductRows = computed(() =>
    formData.skuCodes
      .slice(
        (productPage.value - 1) * productPageSize.value,
        productPage.value * productPageSize.value
      )
      .map((skuCode) => productRows.get(skuCode) || { skuCode })
  )

  const productState = (row: Partial<RoutingProductVO>) => {
    const reasons = {
      SKU_INACTIVE: '已下架（原关联可保留）',
      SKU_DRAFT: '草稿，请移除',
      SKU_ARCHIVED: '已归档，请移除',
      SKU_MISSING: '商品缺失，请移除',
      SPU_UNAVAILABLE: 'SPU 不可用，请处理'
    }
    return row.unavailableReason
      ? reasons[row.unavailableReason] || row.unavailableReason
      : row.status === '10'
      ? '已上架'
      : '待加载当前信息'
  }

  /** 完整身份集合来自详情；仅按当前展示页补投影，绝不以明细页覆盖 skuCodes。
   * 设计：docs/superpowers/specs/2026-11-09-routing-sku-configuration-detailed-design.md#9-前端状态与交互。
   */
  const loadProductPage = async () => {
    if (!initialized.value || formData.protectedRule || !editingRuleCode.value) return
    const code = editingRuleCode.value
    const versionId = formData.policyVersionId
    const pages = new Set(
      selectedProductRows.value
        .filter((row) => !productRows.has(row.skuCode))
        .map(
          (row) =>
            Math.floor(originalSkuCodes.value.indexOf(row.skuCode) / CONFIGURED_PRODUCT_PAGE_SIZE) + 1
        )
        .filter((page) => page > 0)
    )
    if (!pages.size) return
    productsLoading.value = true
    productError.value = ''
    try {
      for (const pageNo of pages) {
        const data = await RoutingApi.getProducts(code, {
          policyVersionId: versionId,
          pageNo,
          pageSize: CONFIGURED_PRODUCT_PAGE_SIZE
        })
        if (editingRuleCode.value !== code || formData.policyVersionId !== versionId) return
        data.list.forEach((row) => productRows.set(row.skuCode, row))
      }
    } catch (error: any) {
      productError.value = error?.message || '商品明细读取失败，请重试'
    } finally {
      productsLoading.value = false
    }
  }
  watch([productPage, productPageSize], loadProductPage)

  const confirmProducts = (codes: string[], rows: RoutingProductVO[]) => {
    if (formData.skuCodes.length && !codes.length) removedProducts.value = true
    formData.skuCodes = [...codes]
    rows.forEach((row) => productRows.set(row.skuCode, row))
    productPage.value = 1
    loadProductPage()
  }
  const removeProduct = (code: string) => {
    formData.skuCodes = formData.skuCodes.filter((item) => item !== code)
    removedProducts.value = true
    productPage.value = Math.min(
      productPage.value,
      Math.max(1, Math.ceil(formData.skuCodes.length / productPageSize.value))
    )
    loadProductPage()
  }
  const removeAllProducts = () => {
    formData.skuCodes = []
    removedProducts.value = true
    productPage.value = 1
  }

  const toCodeName = (code?: string, name?: string) => ({
    code: code || '',
    name: name || code || ''
  })

  const loadOptions = async () => {
    const suppliers = await SupplierApi.getSupplierNameList({ view: 'simple' }).catch(() => [])
    const supplierList = Array.isArray(suppliers) ? suppliers : suppliers?.list || []
    supplierOptions.value = supplierList
      .map((item: { supplierCode?: string; code?: string; supplierName?: string; name?: string }) =>
        toCodeName(item.supplierCode || item.code, item.supplierName || item.name)
      )
      .filter((item: CodeNameOption) => item.code)
  }

  const handleSupplierPick = (rows: { code: string }[]) => {
    pickedCodes.value = rows.map((item) => item.code)
  }

  watch(pickerVisible, async (visible) => {
    if (!visible) return
    await nextTick()
    supplierTableRef.value?.clearSelection()
    supplierOptions.value.forEach((item) => {
      if (formData.supplierCodes?.includes(item.code)) {
        supplierTableRef.value?.toggleRowSelection(item, true)
      }
    })
  })

  const confirmSupplierPick = () => {
    formData.supplierCodes = [...pickedCodes.value]
    pickerVisible.value = false
  }

  const removeProduct = (skuCode: string) => {
    selectedProducts.value = selectedProducts.value.filter((row) => row.skuCode !== skuCode)
  }

  let selectedProductsRequestId = 0
  const openSelectedProducts = async () => {
    selectedProductsVisible.value = true
    if (!formData.ruleCode) return
    const requestId = ++selectedProductsRequestId
    const isCurrent = () => requestId === selectedProductsRequestId && selectedProductsVisible.value
    selectedProductsLoading.value = true
    try {
      const products = await resolveRuleProducts(selectedProducts.value, formData, isCurrent)
      if (isCurrent()) selectedProducts.value = products
    } catch {
      if (isCurrent()) message.warning('商品明细加载失败，已保留原 SKU 编码')
    } finally {
      if (requestId === selectedProductsRequestId) selectedProductsLoading.value = false
    }
  }

  const resetForm = () => {
    Object.assign(formData, {
      ruleCode: '',
      policyVersionId: 0,
      productMode: 'SPECIFIED',
      productCount: 0,
      skuCodes: [],
      name: '',
      protectedRule: false,
      distributorMode: 'ALL',
      distributorCodes: [],
      projectMode: 'ALL',
      projectCodes: [],
      productTypeMode: 'ALL',
      productTypeCodes: [],
      productMode: undefined,
      policyVersionId: undefined,
      skuCodes: [],
      routeMode: 'AUTO',
      supplierMode: 'ALL',
      supplierCodes: [],
      primarySupplierCode: undefined,
      priorities: createPriorities(),
      weights: createWeights(),
      status: 'ENABLED'
    })
    initialized.value = false
    loadError.value = ''
    productError.value = ''
    productRows.clear()
    originalSkuCodes.value = []
    removedProducts.value = false
    productPage.value = 1
    productPickerVisible.value = false
    pickedCodes.value = []
    selectedProducts.value = []
    selectedProductsVisible.value = false
    selectedProductsRequestId++
    selectedProductsLoading.value = false
    formRef.value?.resetFields()
  }

  const submitForm = async () => {
    if (!initialized.value || formLoading.value) return
    await formRef.value?.validate()
    if (!formData.protectedRule && !selectedProducts.value.length) {
      message.warning('请至少选择一个适用商品 SKU')
      return
    }
    formData.skuCodes = selectedProducts.value.map((row) => row.skuCode)
    if (!formData.protectedRule) {
      formData.distributorMode = formData.distributorCodes?.length ? 'SPECIFIED' : 'ALL'
      formData.projectMode = formData.projectCodes?.length ? 'SPECIFIED' : 'ALL'
      formData.productTypeMode = formData.productTypeCodes?.length ? 'SPECIFIED' : 'ALL'
    }
    if (formData.routeMode === 'FIXED') {
      if (
        [formData.distributorMode, formData.projectMode, formData.productTypeMode].some(
          (mode) => mode !== 'SPECIFIED'
        )
      ) {
        message.warning('固定供应商仅支持四维全指定，请选择分销商、项目、商品类型及主供应商')
        return
      }
    }
    const scopeError = getRoutingScopeError(
      formData.distributorMode,
      formData.projectMode,
      formData.productTypeMode,
      formData.routeMode === 'FIXED' ? 'SPECIFIED' : formData.supplierMode
    )
    if (scopeError) {
      message.warning(scopeError)
      return
    }
    if (
      formData.routeMode === 'AUTO' &&
      formData.supplierMode === 'SPECIFIED' &&
      (formData.supplierCodes?.length || 0) < 2
    ) {
      message.warning('请选择2个及以上的供应商')
      return
    }
    if (formData.routeMode === 'FIXED' && !formData.primarySupplierCode) {
      message.warning(
        `当路由模式为“${getDictLabel('supply_chain_routing_mode', 'FIXED')}”时，必须指定主供应商`
      )
      return
    }
    const strategies = formData.priorities.map((item) => item.strategy)
    if (new Set(strategies).size !== 3) {
      message.warning('三个优先级需分别选择稳定优先、价格优先、综合排序')
      return
    }
    if (showWeights.value && weightSum.value !== 100) {
      message.warning(`稳定性权重、价格权重、时效权重之和必须等于100%，当前为 ${weightSum.value}%`)
      return
    }
    formLoading.value = true
    try {
      if (formData.ruleCode) await RoutingApi.update(formData.ruleCode, formData)
      else await RoutingApi.create(formData)
      message.success('保存成功')
      dialogVisible.value = false
      emit('success')
    } catch (error: any) {
      if (error?.message) message.error(error.message)
    } finally {
      formLoading.value = false
    }
  }

  let openId = 0
  const open = async (ruleCode?: string) => {
    const currentOpen = ++openId
    const isCurrent = () => currentOpen === openId && dialogVisible.value
    dialogVisible.value = true
    resetForm()
    loadOptions()
    formLoading.value = Boolean(ruleCode)
    if (!ruleCode) return
    try {
      const detail = await RoutingApi.get(ruleCode)
      if (!isCurrent()) return
      Object.assign(formData, detail)
      if (!formData.priorities?.length) formData.priorities = createPriorities()
      if (!formData.weights) formData.weights = createWeights()
      if (!formData.distributorCodes) formData.distributorCodes = []
      if (!formData.projectCodes) formData.projectCodes = []
      if (!formData.productTypeCodes) formData.productTypeCodes = []
      pickedCodes.value = [...(formData.supplierCodes || [])]
      if (detail.productMode === 'SPECIFIED' && !Array.isArray(detail.skuCodes)) {
        throw new Error('规则详情缺少指定商品范围')
      }
      selectedProducts.value = [...new Set(detail.skuCodes || [])].map((skuCode) => ({ skuCode }))
    } catch (error) {
      if (isCurrent()) {
        dialogVisible.value = false
        if (error instanceof Error) message.error(error.message)
      }
    } finally {
      if (currentOpen === openId) formLoading.value = false
    }
  }

  const open = async (ruleCode?: string) => {
    dialogVisible.value = true
    resetForm()
    editingRuleCode.value = ruleCode
    loadOptions()
    await loadDetail()
  }

  defineExpose({ open })
</script>
