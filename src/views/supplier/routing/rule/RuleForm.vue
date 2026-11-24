<template>
  <el-dialog
    v-model="dialogVisible"
    :title="formData.ruleCode ? '编辑路由规则' : '新增路由规则'"
    width="860px"
    append-to-body
  >
    <el-form ref="formRef" v-loading="formLoading" :model="formData" :rules="formRules" label-width="130px">
      <el-divider content-position="left">基础信息</el-divider>
      <el-form-item label="规则名称" prop="name">
        <el-input
          v-model="formData.name"
          maxlength="128"
          :disabled="formData.protectedRule"
          placeholder="请输入规则名称"
          clearable
        />
      </el-form-item>
      <el-form-item label="适用分销商">
        <DistributorSelect
          v-model="formData.distributorCodes"
          :disabled="formData.protectedRule"
          placeholder="请选择"
          @change="resetProjectScope"
        />
      </el-form-item>
      <el-form-item label="适用项目">
        <ProjectSelect
          v-model="formData.projectCodes"
          :buyer-codes="projectBuyerCodes"
          :status="formData.ruleCode ? undefined : NEW_RULE_PROJECT_STATUSES"
          :disabled="formData.protectedRule"
          :placeholder="projectBuyerCodes?.length === 0 ? '请先选择分销商' : '请选择'"
          @change="formData.productTypeCodes = []"
        />
      </el-form-item>
      <el-form-item label="适用商品类型">
        <ProductType
          v-model="formData.productTypeCodes"
          :project-codes="productTypeProjectCodes"
          :disabled="formData.protectedRule"
          :placeholder="productTypeProjectCodes?.length === 0 ? '请先选择项目' : '全部'"
        />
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

      <el-divider content-position="left">路由模式与供应商设置</el-divider>
      <el-form-item label="路由模式" prop="routeMode">
        <el-radio-group v-model="formData.routeMode" :disabled="formData.protectedRule">
          <el-radio
            v-for="dict in getStrDictOptions('supply_chain_routing_mode')"
            :key="dict.value"
            :value="dict.value"
          >
            {{ dict.label }}
          </el-radio>
        </el-radio-group>
      </el-form-item>
      <el-form-item v-if="formData.routeMode === 'AUTO'" label="适用供应商" required>
        <div class="w-full">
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
        </div>
      </el-form-item>
      <el-form-item v-if="formData.routeMode === 'FIXED'" label="主供应商" prop="primarySupplierCode">
        <el-select v-model="formData.primarySupplierCode" :disabled="formData.protectedRule" filterable clearable placeholder="请选择固定主供应商">
          <el-option v-for="item in supplierOptions" :key="item.code" :label="item.name" :value="item.code" />
        </el-select>
      </el-form-item>
      <el-form-item label="状态">
        <el-radio-group v-model="formData.status">
          <el-radio
            v-for="dict in getStrDictOptions('supply_chain_routing_rule_status')"
            :key="dict.value"
            :value="dict.value"
          >
            {{ dict.label }}
          </el-radio>
        </el-radio-group>
      </el-form-item>

      <el-divider content-position="left">优先级顺序设置</el-divider>
      <div class="mb-12px text-13px text-gray-500">拖动手柄调整顺序，或在下拉框中选择策略以互换位次。</div>
      <draggable
        v-model="formData.priorities"
        class="priority-list"
        item-key="strategy"
        handle=".drag-handle"
        :animation="200"
      >
        <template #item="{ element, index }">
          <div class="priority-card">
            <span class="drag-handle" aria-hidden="true">
              <Icon icon="ic:round-drag-indicator" :size="32" />
            </span>
            <span class="priority-number" aria-hidden="true">{{ index + 1 }}</span>
            <div class="priority-content">
              <div class="priority-heading">
                <span class="priority-label">第{{ index + 1 }}优先级</span>
                <el-select
                  :model-value="element.strategy"
                  :aria-label="`第${index + 1}优先级`"
                  class="priority-select"
                  size="large"
                  @change="changePriority(index, $event)"
                >
                  <el-option
                    v-for="(meta, strategy) in ROUTE_STRATEGY_META"
                    :key="strategy"
                    :label="meta.label"
                    :value="strategy"
                  />
                </el-select>
              </div>
              <p class="priority-hint">{{ getStrategyHint(element.strategy) }}</p>
            </div>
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
          <span :class="weightSum === 100 ? 'text-[var(--el-color-success)]' : 'text-[var(--el-color-danger)]'">
            {{ weightSum }}%
          </span>
          <div v-if="weightSum !== 100" class="mt-4px text-12px text-[var(--el-color-danger)]">
            稳定性权重、价格权重、时效权重之和必须等于100%，当前为 {{ weightSum }}%
          </div>
        </el-form-item>
      </template>
    </el-form>
    <template #footer>
      <el-button @click="dialogVisible = false">取消</el-button>
      <el-button type="primary" :loading="formLoading" @click="submitForm">确定</el-button>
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
    <el-table
      ref="supplierTableRef"
      :data="supplierOptions"
      row-key="code"
      @selection-change="handleSupplierPick"
    >
      <el-table-column type="selection" width="50" :selectable="() => true" />
      <el-table-column label="供应商编码" prop="code" min-width="140" />
      <el-table-column label="供应商名称" prop="name" min-width="180" />
    </el-table>
    <template #footer>
      <el-button @click="pickerVisible = false">取消</el-button>
      <el-button type="primary" @click="confirmSupplierPick">确定</el-button>
    </template>
  </el-dialog>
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

const NEW_RULE_PROJECT_STATUSES = ['DRAFT', 'ACTIVE']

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
const createWeights = () => ({ stability: 40, price: 30, timeliness: 30 })
const getStrategyHint = (value?: RouteStrategy) =>
  (value && ROUTE_STRATEGY_META[value]?.hint) || ''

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
const formRef = ref()
const productPickerRef = ref<InstanceType<typeof RuleProductPicker>>()
const allProductsDialogRef = ref<InstanceType<typeof RuleProductsDialog>>()
const selectedProducts = ref<RouteProductVO[]>([])
const selectedProductsVisible = ref(false)
const selectedProductsLoading = ref(false)
const pickedCodes = ref<string[]>([])
const supplierTableRef = ref()
const supplierOptions = ref<CodeNameOption[]>([])
const formData = reactive<RouteRuleVO>({
  ruleCode: '',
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
const projectBuyerCodes = computed(() =>
  formData.ruleCode && !formData.distributorCodes?.length ? undefined : formData.distributorCodes ?? []
)
const productTypeProjectCodes = computed(() =>
  formData.ruleCode && !formData.projectCodes?.length ? undefined : formData.projectCodes ?? []
)
const resetProjectScope = () => {
  formData.projectCodes = []
  formData.productTypeCodes = []
}
const showWeights = computed(() => formData.priorities.some((item) => item.strategy === 'COMPOSITE'))
const weightSum = computed(
  () => (formData.weights.stability || 0) + (formData.weights.price || 0) + (formData.weights.timeliness || 0)
)
const changePriority = (index: number, strategy: RouteStrategy) => {
  const priorities = [...formData.priorities]
  const otherIndex = priorities.findIndex((item) => item.strategy === strategy)
  if (otherIndex < 0 || otherIndex === index || !priorities[index]) return

  const current = priorities[index]
  priorities[index] = priorities[otherIndex]
  priorities[otherIndex] = current
  formData.priorities = priorities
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

const toCodeName = (code?: string, name?: string) => ({ code: code || '', name: name || code || '' })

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
  pickedCodes.value = []
  selectedProducts.value = []
  selectedProductsVisible.value = false
  selectedProductsRequestId++
  selectedProductsLoading.value = false
  formRef.value?.resetFields()
}

const submitForm = async () => {
  if (!dialogVisible.value || formLoading.value) return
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
    formData.supplierMode = 'SPECIFIED'
    formData.supplierCodes = formData.primarySupplierCode ? [formData.primarySupplierCode] : []
  }
  const scopeError = getRoutingScopeError(
    formData.distributorMode,
    formData.projectMode,
    formData.productTypeMode,
    formData.supplierMode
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

defineExpose({ open })
</script>

<style scoped>
.priority-list {
  display: grid;
  gap: 12px;
}

.priority-card {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 12px 16px;
  background: var(--el-bg-color);
  border: 1px solid var(--el-border-color);
  border-radius: 8px;
}

.drag-handle {
  display: flex;
  flex-shrink: 0;
  color: var(--el-text-color-placeholder);
  cursor: grab;
  touch-action: none;
}

.drag-handle:active {
  cursor: grabbing;
}

.priority-number {
  display: grid;
  flex: 0 0 40px;
  height: 40px;
  place-items: center;
  font-size: 18px;
  font-weight: 600;
  color: #fff;
  background: #9af000;
  border-radius: 50%;
}

.priority-content {
  min-width: 0;
  color: var(--el-text-color-primary);
}

.priority-heading {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px 24px;
}

.priority-label {
  font-size: 18px;
  font-weight: 600;
}

.priority-select {
  width: 204px;
  max-width: 100%;
}

.priority-hint {
  margin: 8px 0 0;
  font-size: 16px;
  line-height: 1.5;
}
</style>
