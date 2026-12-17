<template>
  <ContentWrap>
    <div class="mb-12px flex flex-wrap items-center justify-between gap-10px">
      <div class="flex flex-wrap items-center gap-10px">
        <button
          v-for="tag in categoryTags"
          :key="tag.value"
          type="button"
          class="filter-pill"
          :class="{ 'is-active': activeTag === tag.value }"
          @click="handleTagChange(tag.value)"
        >
          {{ tag.label }}
        </button>
      </div>
      <div class="flex items-center gap-10px">
        <el-button :disabled="!selectedRows.length" @click="openBatchPrice">
          <Icon icon="ep:edit-pen" class="mr-5px" />批量改价
        </el-button>
        <el-button :disabled="!selectedRows.length" @click="openBatchScore">批量修改评分</el-button>
        <el-button type="primary" round @click="openSelectDialog">+新增商品</el-button>
      </div>
    </div>

    <el-alert class="mb-12px" type="info" :closable="false" title="新增和改价仅支持固定供应价">
      <div class="leading-22px">
        历史的实时更新和按供货折扣仍按原模式展示；修改时须切换为固定价并填写金额。
      </div>
    </el-alert>

    <el-table
      ref="tableRef"
      v-loading="loading"
      :data="list"
      :row-key="getRowKey"
      :stripe="true"
      :show-overflow-tooltip="true"
      @selection-change="handleSelectionChange"
    >
      <el-table-column type="selection" width="48" :reserve-selection="true" />
      <el-table-column label="商品名称" min-width="180">
        <template #default="{ row }">
          <div>{{ row.platformSpuName || '-' }}</div>
          <div class="text-12px text-gray-500 whitespace-normal break-all leading-18px">
            {{ row.platformSpuCode || '-' }}
          </div>
        </template>
      </el-table-column>
      <el-table-column label="SKU规格" min-width="190">
        <template #default="{ row }">
          <div>{{ row.platformSkuName || '-' }}</div>
          <div class="text-12px text-gray-500 whitespace-normal break-all leading-18px">
            {{ row.platformSkuCode || '-' }}
          </div>
        </template>
      </el-table-column>
      <el-table-column label="供应商商品编码" prop="externalSkuCode" min-width="140">
        <template #default="{ row }">
          <span v-if="row.externalSkuCode">{{ row.externalSkuCode }}</span>
          <span v-else class="text-gray-400">-</span>
        </template>
      </el-table-column>
      <el-table-column label="类型/分类" min-width="180">
        <template #default="{ row }">
          <el-tag v-if="row.productType || row.productClassification" size="small" type="info">
            <ProductType
              v-if="row.productType"
              :model-value="row.productType"
              :multiple="false"
              text
            />
            <template v-if="row.productType && row.productClassification"> / </template>
            <ProductCategory
              v-if="row.productClassification"
              :model-value="row.productClassification"
              text
            />
          </el-tag>
          <span v-else>-</span>
        </template>
      </el-table-column>
      <el-table-column label="销售建议价（元）" min-width="150" align="right">
        <template #default="{ row }">
          {{ formatCentsYuan(row.suggestedSalePriceCents) }}
        </template>
      </el-table-column>
      <el-table-column label="供应价模式" min-width="110">
        <template #default="{ row }">
          <el-tag size="small">
            {{ getDictLabel('supply_chain_offer_price_mode', row.priceMode) || '-' }}
          </el-tag>
        </template>
      </el-table-column>
      <el-table-column label="供应价（元）" min-width="110" align="right">
        <template #header>
          <span class="inline-flex items-center gap-4px">
            供应价（元）
            <el-tooltip content="按当前商业条款展示；已发布履约版本按冻结价执行" placement="top">
              <Icon icon="ep:question-filled" />
            </el-tooltip>
          </span>
        </template>
        <template #default="{ row }">
          {{ formatSupplyPrice(row) }}
        </template>
      </el-table-column>
      <el-table-column label="供货模式" min-width="180">
        <template #default="{ row }">
          <el-tag v-if="row.offerSupplyMode" size="small" type="success">
            {{
              getDictLabel('supply_chain_supply_mode', row.offerSupplyMode) || row.offerSupplyMode
            }}
          </el-tag>
          <span v-else>-</span>
        </template>
      </el-table-column>
      <el-table-column label="供货上限" prop="maxQuantity" min-width="100" align="right" />
      <el-table-column label="最低起购量" prop="minQuantity" min-width="100" align="right" />
      <el-table-column label="稳定性评分" min-width="130" align="center">
        <template #default="{ row }">
          <el-input-number
            :controls="false"
            v-model="row.stabilityScore"
            :disabled="scoreSavingKey === getScoreKey(row, 'stabilityScore')"
            placeholder="0-100"
            class="!w-100px"
            @click.stop
            @change="
              (val: number | undefined, oldVal: number | undefined) =>
                handleScoreChange(row, 'stabilityScore', val, oldVal)
            "
          />
        </template>
      </el-table-column>
      <el-table-column label="时效性评分" min-width="130" align="center">
        <template #default="{ row }">
          <el-input-number
            :controls="false"
            v-model="row.timelinessScore"
            :disabled="scoreSavingKey === getScoreKey(row, 'timelinessScore')"
            placeholder="0-100"
            class="!w-100px"
            @click.stop
            @change="
              (val: number | undefined, oldVal: number | undefined) =>
                handleScoreChange(row, 'timelinessScore', val, oldVal)
            "
          />
        </template>
      </el-table-column>
      <el-table-column
        label="平台商品状态"
        min-width="190"
        align="center"
        :show-overflow-tooltip="false"
      >
        <template #default="{ row }">
          <el-tag size="small">
            {{ skuStatusLabel(row.platformSkuStatus) }}
          </el-tag>
          <div v-if="row.platformSkuStatus === SKU_STATUS.INACTIVE" class="text-12px text-gray-500">
            {{ formatSkuUnshelve(row.platformSkuUnshelveMode, row.platformSkuUnshelveReason) }}
          </div>
          <div v-if="['DRAFT', 'SUSPENDED'].includes(row.status)" class="text-12px text-orange-500">
            历史合作未生效，保存合作信息后生效
          </div>
        </template>
      </el-table-column>
      <el-table-column label="操作" width="140" align="center" fixed="right">
        <template #default="{ row }">
          <el-button link type="primary" @click="openEdit(row)">改价</el-button>
          <el-button link type="danger" @click="handleDelete(row.offerNo)">移除</el-button>
        </template>
      </el-table-column>
    </el-table>
    <Pagination
      v-model:page="queryParams.pageNo"
      v-model:limit="queryParams.pageSize"
      :total="total"
      @pagination="getList"
    />

    <ProductSelectDialog ref="selectDialogRef" :supplier-code="supplierCode" @success="getList" />

    <Dialog
      v-model="priceVisible"
      :title="priceIsBatch ? '批量改价' : '修改供应价'"
      :width="priceIsBatch ? '1000px' : '640px'"
      :scroll="false"
      :before-close="beforePriceClose"
      :close-on-press-escape="!priceSubmitting"
    >
      <div class="price-editor" :class="{ 'price-editor--batch': priceIsBatch }">
        <div class="price-editor__summary">
          <div class="price-editor__icon"><Icon icon="ep:price-tag" :size="24" /></div>
          <div class="min-w-0 flex-1">
            <div class="price-editor__name">
              {{
                priceIsBatch
                  ? `批量修改 ${batchPriceRows.length} 个 SKU`
                  : priceRow?.platformSpuName || '-'
              }}
            </div>
            <div class="price-editor__meta">
              {{
                priceIsBatch
                  ? '每个 SKU 独立配置，也可在上方批量配置后点击应用'
                  : `${priceRow?.platformSkuName || '-'} · ${priceForm.platformSkuCode}`
              }}
            </div>
          </div>
          <el-tag size="small" type="success" effect="plain">保存即生效</el-tag>
        </div>
        <el-alert class="mb-12px" type="info" :closable="false">
          保存成功后合作报价和履约版本同时生效，无需额外发布。已下架 SKU 仍需在商品中心手动上架。
        </el-alert>
        <el-alert
          v-if="priceSaveError"
          class="mb-16px"
          type="warning"
          :closable="false"
          :title="priceSaveError"
          show-icon
        />
        <el-form
          v-if="priceIsBatch && retryablePriceRows.length"
          :disabled="priceSubmitting"
          size="small"
          class="price-editor__batch"
        >
          <div class="price-editor__batch-title">
            <span>批量配置</span>
            <span class="price-editor__batch-hint">为可提交的商品应用固定供应价等设置</span>
          </div>
          <div class="price-editor__batch-row">
            <el-input-number
              v-model="priceForm.unitPriceYuan"
              aria-label="批量固定供应价（元）"
              :controls="false"
              :min="0"
              :precision="2"
              placeholder="固定供应价（元）"
              class="!w-130px"
            />
            <el-select
              v-model="priceForm.taxIncluded"
              aria-label="批量是否含税"
              placeholder="是否含税"
              class="!w-100px"
              @change="onBatchPriceTaxChange"
            >
              <el-option label="含税" :value="true" />
              <el-option label="不含税" :value="false" />
            </el-select>
            <el-select
              v-model="priceForm.taxRateCode"
              aria-label="批量税率"
              placeholder="税率"
              clearable
              :disabled="!priceForm.taxIncluded"
              class="!w-100px"
            >
              <el-option
                v-for="option in taxRateOptions"
                :key="option.value"
                :label="option.label"
                :value="option.value"
              />
            </el-select>
            <el-select
              v-model="priceForm.supplyMode"
              aria-label="批量供货模式"
              placeholder="供货模式"
              class="!w-120px"
            >
              <el-option
                v-for="option in supplyModeOptions"
                :key="option.value"
                :label="option.label"
                :value="option.value"
              />
            </el-select>
          </div>
          <div class="price-editor__batch-row">
            <label class="price-editor__batch-field">
              <span>供货上限</span>
              <el-input-number
                v-model="priceForm.maxQuantity"
                aria-label="批量供货上限"
                :controls="false"
                :min="1"
                :precision="0"
                class="!w-110px"
              />
            </label>
            <label class="price-editor__batch-field">
              <span>最低起购量</span>
              <el-input-number
                v-model="priceForm.minQuantity"
                aria-label="批量最低起购量"
                :controls="false"
                :min="1"
                :precision="0"
                class="!w-90px"
              />
            </label>
          </div>
          <div class="price-editor__batch-actions">
            <el-button @click="resetBatchPriceConfig">清空</el-button>
            <el-button type="primary" @click="applyBatchPrice">应用固定价</el-button>
          </div>
        </el-form>
        <el-form
          v-else-if="!priceIsBatch"
          label-position="top"
          :disabled="priceSubmitting"
          class="price-editor__form"
        >
          <el-form-item label="供应商商品编码" required>
            <el-input
              v-model="priceForm.externalSkuCode"
              maxlength="128"
              placeholder="请输入供应商商品编码"
              class="price-editor__code"
              clearable
            />
          </el-form-item>
          <el-form-item
            v-if="priceRow && priceRow.priceMode !== FIXED_OFFER_PRICE_MODE"
            label="历史供应价"
          >
            <span>{{ describeHistoricalPrice(priceRow) }}</span>
            <el-button
              v-if="priceForm.priceMode !== FIXED_OFFER_PRICE_MODE"
              class="ml-12px"
              @click="priceForm.priceMode = FIXED_OFFER_PRICE_MODE"
            >
              切换为固定价
            </el-button>
          </el-form-item>
          <el-form-item
            v-if="priceForm.priceMode === FIXED_OFFER_PRICE_MODE"
            label="固定供应价（元）"
            required
          >
            <el-input-number
              v-model="priceForm.unitPriceYuan"
              :controls="false"
              :min="0"
              :precision="2"
              placeholder="请输入供应价"
              class="price-editor__number"
            />
          </el-form-item>
          <div v-if="!priceIsBatch" class="price-editor__hint mb-16px">
            销售建议价：{{ formatCentsYuan(priceForm.suggestedPriceCents) }} 元
          </div>
          <template v-if="!priceIsBatch">
            <div class="price-editor__grid">
              <el-form-item label="供货模式" required>
                <el-select
                  v-model="priceForm.supplyMode"
                  class="price-editor__select"
                  placeholder="请选择供货模式"
                >
                  <el-option
                    v-for="item in supplyModeOptions"
                    :key="item.value"
                    :label="item.label"
                    :value="item.value"
                  />
                </el-select>
              </el-form-item>
              <el-form-item label="供货上限">
                <el-input-number
                  v-model="priceForm.maxQuantity"
                  :controls="false"
                  :min="1"
                  :precision="0"
                  placeholder="空则继承供货配置"
                  class="price-editor__number"
                />
              </el-form-item>
              <el-form-item label="最低起购量">
                <el-input-number
                  v-model="priceForm.minQuantity"
                  :controls="false"
                  :min="1"
                  :precision="0"
                  placeholder="空则取 1"
                  class="price-editor__number"
                />
              </el-form-item>
            </div>
          </template>
        </el-form>
        <template v-if="priceIsBatch">
          <div class="price-editor__section-title"
            >已选商品 · {{ batchPriceRows.length }} 个 SKU</div
          >
          <div class="price-editor__selected" role="region" aria-label="已选商品">
            <div v-for="group in batchPriceGroups" :key="group.key" class="price-editor__spu">
              <div class="price-editor__spu-header">
                <span>{{ group.name }}</span>
                <span class="price-editor__sku-count">{{ group.items.length }}个SKU</span>
              </div>
              <div v-for="row in group.items" :key="row.offerNo" class="price-editor__sku">
                <div class="price-editor__sku-name">{{
                  row.platformSkuName || row.platformSkuCode
                }}</div>
                <el-alert
                  v-if="row.saveFailure"
                  class="mb-12px break-words"
                  type="warning"
                  :closable="false"
                  :title="row.saveFailure.message"
                  show-icon
                />
                <el-form
                  :disabled="priceSubmitting || row.saveFailure?.kind === 'uncertain'"
                  size="small"
                  :inline="true"
                  class="price-editor__sku-form"
                >
                  <div v-if="row.priceMode !== FIXED_OFFER_PRICE_MODE" class="mb-12px">
                    当前供应价：{{ describeHistoricalPrice(row) }}
                    <el-button
                      v-if="row.form.priceMode !== FIXED_OFFER_PRICE_MODE"
                      class="ml-12px"
                      @click="row.form.priceMode = FIXED_OFFER_PRICE_MODE"
                    >
                      切换为固定价
                    </el-button>
                  </div>
                  <div class="price-editor__sku-fields">
                    <el-form-item label="供应商商品编码">
                      <el-input
                        v-model="row.form.externalSkuCode"
                        aria-label="供应商商品编码"
                        maxlength="128"
                        placeholder="请输入商品编码"
                        clearable
                        class="!w-150px"
                      />
                    </el-form-item>
                    <el-form-item
                      v-if="row.form.priceMode === FIXED_OFFER_PRICE_MODE"
                      label="固定供应价（元）"
                    >
                      <el-input-number
                        v-model="row.form.unitPriceYuan"
                        aria-label="固定供应价（元）"
                        :controls="false"
                        :min="0"
                        :precision="2"
                        placeholder="供应价"
                        class="!w-110px"
                      />
                    </el-form-item>
                    <el-form-item label="是否含税">
                      <el-select
                        v-model="row.form.taxIncluded"
                        aria-label="是否含税"
                        class="!w-100px"
                        @change="() => onPriceRowTaxChange(row)"
                      >
                        <el-option label="含税" :value="true" />
                        <el-option label="不含税" :value="false" />
                      </el-select>
                    </el-form-item>
                    <el-form-item label="税率">
                      <el-select
                        v-model="row.form.taxRateCode"
                        aria-label="税率"
                        placeholder="请选择"
                        clearable
                        :disabled="!row.form.taxIncluded"
                        class="!w-110px"
                      >
                        <el-option
                          v-for="option in taxRateOptions"
                          :key="option.value"
                          :label="option.label"
                          :value="option.value"
                        />
                      </el-select>
                    </el-form-item>
                    <el-form-item label="供货模式">
                      <el-select
                        v-model="row.form.supplyMode"
                        aria-label="供货模式"
                        placeholder="请选择"
                        class="!w-120px"
                      >
                        <el-option
                          v-for="option in supplyModeOptions"
                          :key="option.value"
                          :label="option.label"
                          :value="option.value"
                        />
                      </el-select>
                    </el-form-item>
                    <el-form-item label="供货上限">
                      <el-input-number
                        v-model="row.form.maxQuantity"
                        aria-label="供货上限"
                        :controls="false"
                        :min="1"
                        :precision="0"
                        class="!w-110px"
                      />
                    </el-form-item>
                    <el-form-item label="最低起购量">
                      <el-input-number
                        v-model="row.form.minQuantity"
                        aria-label="最低起购量"
                        :controls="false"
                        :min="1"
                        :precision="0"
                        class="!w-100px"
                      />
                    </el-form-item>
                  </div>
                </el-form>
              </div>
            </div>
          </div>
        </template>
      </div>
      <template #footer>
        <el-button :disabled="priceSubmitting" @click="priceVisible = false">
          {{ priceIsBatch && !retryablePriceRows.length ? '关闭' : '取 消' }}
        </el-button>
        <el-button
          v-if="!priceIsBatch || retryablePriceRows.length"
          type="primary"
          :loading="priceSubmitting"
          @click="submitPrice"
        >
          {{ priceIsBatch ? `保存 ${retryablePriceRows.length} 个 SKU 的变更` : '保存变更' }}
        </el-button>
      </template>
    </Dialog>

    <Dialog v-model="batchScoreVisible" title="批量修改评分" width="480px">
      <el-alert class="mb-12px" type="info" :closable="false">
        将覆盖已选 {{ selectedRows.length }} 个 SKU 的履约评分。未填写的项不会修改。
      </el-alert>
      <el-form
        ref="batchScoreFormRef"
        :model="batchScoreForm"
        :rules="batchScoreRules"
        label-width="120px"
      >
        <el-form-item label="稳定性评分" prop="stabilityScore">
          <el-input-number
            v-model="batchScoreForm.stabilityScore"
            :controls="false"
            placeholder="0-100，允许小数"
            class="!w-full"
          />
        </el-form-item>
        <el-form-item label="时效性评分" prop="timelinessScore">
          <el-input-number
            v-model="batchScoreForm.timelinessScore"
            :controls="false"
            placeholder="0-100，允许小数"
            class="!w-full"
          />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="batchScoreVisible = false">取 消</el-button>
        <el-button type="primary" :loading="batchScoreSubmitting" @click="submitBatchScore"
          >确 定</el-button
        >
      </template>
    </Dialog>
  </ContentWrap>
</template>

<script lang="ts" setup>
import {
  FIXED_OFFER_PRICE_MODE,
  SupplierApi,
  type DraftReqVO,
  type OfferListItem,
  type SupplyScopeView
} from '@/api/supplier/manage'
import { ProductTypeApi } from '@/api/product'
import { skuStatusLabel, formatSkuUnshelve, SKU_STATUS } from '@/utils/sku-shelf'
import { bpToPercent, centsToYuan, formatCentsYuan, yuanToCents } from '@/utils/money'
import { getDictLabel, getStrDictOptions } from '@/utils/dict'
import type { FormInstance, FormRules } from 'element-plus'
import ProductSelectDialog from './ProductSelectDialog.vue'
import { validateExternalSkuCode } from './utils/fulfillment'

defineOptions({ name: 'SupplierProductList' })

const props = defineProps<{
  supplierCode: string
}>()

const message = useMessage()
const loading = ref(false)
const list = ref<OfferListItem[]>([])
const total = ref(0)
const activeTag = ref('')
const selectDialogRef = ref<InstanceType<typeof ProductSelectDialog>>()
const tableRef = ref()
const selectedRows = ref<OfferListItem[]>([])
const scoreSavingKey = ref('')
const batchScoreVisible = ref(false)
const batchScoreSubmitting = ref(false)
const batchScoreFormRef = ref<FormInstance>()
const priceVisible = ref(false)
const priceSubmitting = ref(false)
const priceRow = ref<OfferListItem>()
const priceIsBatch = ref(false)
const batchPriceRows = ref<BatchPriceRow[]>([])
const batchSavedCount = ref(0)
const retryablePriceRows = computed(() =>
  batchPriceRows.value.filter((row) => row.saveFailure?.kind !== 'uncertain')
)
const priceSaveError = computed(() => {
  const uncertainCount = batchPriceRows.value.length - retryablePriceRows.value.length
  const failureCount = retryablePriceRows.value.filter((row) => row.saveFailure).length
  if (!failureCount && !uncertainCount) return ''
  const summary = [`已保存 ${batchSavedCount.value} 个 SKU`]
  if (failureCount) summary.push(`${failureCount} 个失败`)
  if (uncertainCount) summary.push(`${uncertainCount} 个结果未确认`)
  return `${summary.join('，')}。${failureCount ? '可在此重试明确失败的商品。' : ''}${
    uncertainCount ? '请回到合作商品列表核对未确认的商品，再决定是否重新改价。' : ''
  }`
})

const queryParams = reactive({
  pageNo: 1,
  pageSize: 20
})

const supplyModeOptions = computed(() => getStrDictOptions('supply_chain_supply_mode'))
const taxRateOptions = computed(() => getStrDictOptions('supply_chain_tax_rate'))

const batchScoreForm = reactive({
  stabilityScore: undefined as number | undefined,
  timelinessScore: undefined as number | undefined
})

/** 履约评分：允许小数，必须在 0-100 之间 */
const SCORE_RANGE_MESSAGE = '评分必须在0-100分之间'

const parseScore = (value?: number | string | null) => {
  if (value == null || value === '') return undefined
  const num = typeof value === 'number' ? value : Number(String(value).trim())
  if (!Number.isFinite(num) || num < 0 || num > 100) return undefined
  return num
}

const validateScoreField = (
  _rule: unknown,
  value: number | undefined,
  callback: (error?: Error) => void
) => {
  if (value == null) {
    callback()
    return
  }
  if (parseScore(value) == null) {
    callback(new Error(SCORE_RANGE_MESSAGE))
    return
  }
  callback()
}

const batchScoreRules: FormRules = {
  stabilityScore: [{ validator: validateScoreField, trigger: ['blur', 'change'] }],
  timelinessScore: [{ validator: validateScoreField, trigger: ['blur', 'change'] }]
}

const priceForm = reactive({
  offerNo: '',
  platformSkuCode: '',
  externalSkuCode: '',
  priceMode: '',
  unitPriceYuan: undefined as number | undefined,
  suggestedPriceCents: undefined as number | null | undefined,
  taxIncluded: false,
  taxRateCode: undefined as string | undefined,
  supplyMode: '',
  maxQuantity: undefined as number | undefined,
  minQuantity: undefined as number | undefined
})

type BatchPriceRow = OfferListItem & {
  form: typeof priceForm
  saveFailure?: { kind: 'business' | 'uncertain'; message: string }
}

const resetBatchPriceConfig = () => {
  if (priceSubmitting.value) return
  Object.assign(priceForm, {
    offerNo: '',
    platformSkuCode: '',
    externalSkuCode: '',
    priceMode: FIXED_OFFER_PRICE_MODE,
    unitPriceYuan: undefined,
    suggestedPriceCents: undefined,
    taxIncluded: false,
    taxRateCode: undefined,
    supplyMode: supplyModeOptions.value[0]?.value || '',
    maxQuantity: 9999999,
    minQuantity: 1
  })
}

const onBatchPriceTaxChange = () => {
  if (!priceForm.taxIncluded) priceForm.taxRateCode = undefined
}

const onPriceRowTaxChange = (row: BatchPriceRow) => {
  if (!row.form.taxIncluded) row.form.taxRateCode = undefined
}

const batchPriceGroups = computed(() => {
  const groups = new Map<string, { key: string; name: string; items: BatchPriceRow[] }>()
  for (const row of batchPriceRows.value) {
    const key = row.platformSpuCode || row.platformSpuName || row.offerNo!
    if (!groups.has(key)) groups.set(key, { key, name: row.platformSpuName || '-', items: [] })
    groups.get(key)!.items.push(row)
  }
  return [...groups.values()]
})

const applyBatchPrice = () => {
  if (priceSubmitting.value) return
  const cents = yuanToCents(priceForm.unitPriceYuan)
  if (!cents || !Number.isFinite(cents) || cents <= 0) {
    message.warning('固定值模式下供应价必须大于 0')
    return
  }
  if (priceForm.taxIncluded && !priceForm.taxRateCode) {
    message.warning('批量配置含税时请选择税率')
    return
  }
  if (!priceForm.supplyMode) {
    message.warning('请选择供货模式')
    return
  }
  if (
    priceForm.maxQuantity != null &&
    priceForm.minQuantity != null &&
    priceForm.maxQuantity < priceForm.minQuantity
  ) {
    message.warning('供货上限不能小于最低起购量')
    return
  }
  for (const row of retryablePriceRows.value) {
    row.form.priceMode = FIXED_OFFER_PRICE_MODE
    row.form.unitPriceYuan = priceForm.unitPriceYuan
    row.form.taxIncluded = priceForm.taxIncluded
    row.form.taxRateCode = priceForm.taxIncluded ? priceForm.taxRateCode : undefined
    row.form.supplyMode = priceForm.supplyMode
    row.form.maxQuantity = priceForm.maxQuantity
    row.form.minQuantity = priceForm.minQuantity
  }
  message.success('批量配置已应用到可提交的 SKU，请确认后保存变更')
}

const beforePriceClose = (done: () => void) => {
  if (!priceSubmitting.value) done()
}

/** 顶部筛选：来自供货配置的商品类型 */
const categoryTags = ref<{ value: string; label: string }[]>([])

const toScopeCode = (value?: string | number | null) => {
  if (value == null || value === '') return ''
  return String(value)
}

const lastSavedScores = new Map<string, { stabilityScore?: number; timelinessScore?: number }>()

const getRowKey = (row: OfferListItem) => row.offerNo || row.platformSkuCode || ''

const getScoreKey = (row: OfferListItem, field: 'stabilityScore' | 'timelinessScore') => {
  return `${getRowKey(row)}-${field}`
}

const rememberRowScore = (row: OfferListItem) => {
  const key = getRowKey(row)
  if (!key) return
  lastSavedScores.set(key, {
    stabilityScore: row.stabilityScore,
    timelinessScore: row.timelinessScore
  })
}

const toDraftNumber = (value?: number | null) => {
  if (value == null) return undefined
  const num = Number(value)
  return Number.isFinite(num) ? num : undefined
}

const loadCategoryTags = async () => {
  if (!props.supplierCode) {
    categoryTags.value = []
    activeTag.value = ''
    return
  }
  try {
    const [data, typeList] = await Promise.all([
      SupplierApi.getSupplyScopes(props.supplierCode),
      ProductTypeApi.getTypeList()
    ])
    const typeNameMap = new Map(
      (typeList || [])
        .filter((item) => item.typeCode)
        .map((item) => [item.typeCode as string, item.typeName || (item.typeCode as string)])
    )
    const seen = new Set<string>()
    categoryTags.value = (data || []).reduce<{ value: string; label: string }[]>(
      (tags, item: SupplyScopeView) => {
        const value = toScopeCode(item.productType)
        if (!value || seen.has(value)) return tags
        seen.add(value)
        tags.push({
          value,
          label: typeNameMap.get(value) || value
        })
        return tags
      },
      []
    )
  } catch {
    categoryTags.value = []
  }
  if (!categoryTags.value.some((tag) => tag.value === activeTag.value)) {
    activeTag.value = categoryTags.value[0]?.value || ''
  }
}

/**
 * 当前商业条款投影：固定值取身份行供应价；折扣仅按正 SKU 销售建议价 HALF_UP 试算。
 * 履约版本仍按冻结价执行；不得以旧 L1/市场价补齐缺失建议价。
 * 设计见 docs/superpowers/specs/2026-10-11-supplier-offer-sale-price-alignment-design.md#5-前端展示与写入。
 */
const formatSupplyPrice = (row: OfferListItem) => {
  if (row.priceMode === FIXED_OFFER_PRICE_MODE) {
    return formatCentsYuan(row.unitPriceCents)
  }
  if (row.priceMode === 'DISCOUNT') {
    if (
      row.suggestedSalePriceCents != null &&
      row.suggestedSalePriceCents > 0 &&
      row.discountBp != null
    ) {
      return formatCentsYuan(Math.round((row.suggestedSalePriceCents * row.discountBp) / 10000))
    }
    return '-'
  }
  return '-'
}

const describeHistoricalPrice = (row: OfferListItem) => {
  if (row.priceMode === 'DISCOUNT') {
    const percent = bpToPercent(row.discountBp)
    const price = formatSupplyPrice(row)
    return `按供货折扣${percent == null ? '' : ` ${percent}%`}${price === '-' ? '' : `（${price} 元）`}`
  }
  if (row.priceMode === 'REALTIME') return '实时更新（由供应商 API 获取）'
  return getDictLabel('supply_chain_offer_price_mode', row.priceMode) || row.priceMode || '-'
}

const getList = async () => {
  if (!props.supplierCode) return
  loading.value = true
  try {
    const data = await SupplierApi.getOfferPage(props.supplierCode, {
      pageNo: queryParams.pageNo,
      pageSize: queryParams.pageSize,
      productType: activeTag.value || undefined
    })
    list.value = data?.list || []
    total.value = data?.total || 0
    lastSavedScores.clear()
    list.value.forEach(rememberRowScore)
    selectedRows.value = []
    await nextTick()
    tableRef.value?.clearSelection()
  } catch {
    list.value = []
    total.value = 0
    selectedRows.value = []
  } finally {
    loading.value = false
  }
}

const handleSelectionChange = (rows: OfferListItem[]) => {
  selectedRows.value = rows
}

const handleScoreChange = async (
  row: OfferListItem,
  field: 'stabilityScore' | 'timelinessScore',
  value?: number,
  previous?: number
) => {
  const saved = lastSavedScores.get(getRowKey(row))
  const previousValue = previous ?? saved?.[field]
  if (value === previousValue) return
  if (!row.platformSkuCode) {
    row[field] = previousValue
    message.warning('缺少平台 SKU 编号，无法保存评分')
    return
  }
  if (value == null) {
    row[field] = previousValue
    return
  }
  const score = parseScore(value)
  if (score == null) {
    row[field] = previousValue
    message.warning(SCORE_RANGE_MESSAGE)
    return
  }
  const savingKey = getScoreKey(row, field)
  scoreSavingKey.value = savingKey
  try {
    await SupplierApi.saveFulfillmentScores(props.supplierCode, {
      [field]: score,
      platformSkuCodes: [row.platformSkuCode]
    })
    rememberRowScore(row)
    message.success('评分已保存')
  } catch {
    row[field] = previousValue
  } finally {
    if (scoreSavingKey.value === savingKey) scoreSavingKey.value = ''
  }
}

const openBatchScore = async () => {
  if (!selectedRows.value.length) {
    message.warning('请先选择要修改评分的商品')
    return
  }
  batchScoreForm.stabilityScore = undefined
  batchScoreForm.timelinessScore = undefined
  batchScoreVisible.value = true
  await nextTick()
  batchScoreFormRef.value?.clearValidate()
}

const submitBatchScore = async () => {
  if (!selectedRows.value.length) {
    message.warning('请先选择要修改评分的商品')
    return
  }
  const valid = await batchScoreFormRef.value?.validate().catch(() => false)
  if (valid === false) return
  const stabilityScore = parseScore(batchScoreForm.stabilityScore)
  const timelinessScore = parseScore(batchScoreForm.timelinessScore)
  if (stabilityScore == null && timelinessScore == null) {
    message.warning('请至少填写一项评分')
    return
  }
  if (batchScoreForm.stabilityScore != null && stabilityScore == null) {
    message.warning(SCORE_RANGE_MESSAGE)
    return
  }
  if (batchScoreForm.timelinessScore != null && timelinessScore == null) {
    message.warning(SCORE_RANGE_MESSAGE)
    return
  }
  const platformSkuCodes = [
    ...new Set(
      selectedRows.value.map((row) => row.platformSkuCode).filter((code): code is string => !!code)
    )
  ]
  if (!platformSkuCodes.length) {
    message.error('选中商品缺少平台 SKU 编号，无法批量修改评分')
    return
  }
  batchScoreSubmitting.value = true
  try {
    const data = await SupplierApi.saveFulfillmentScores(props.supplierCode, {
      ...(stabilityScore != null ? { stabilityScore } : {}),
      ...(timelinessScore != null ? { timelinessScore } : {}),
      platformSkuCodes
    })
    message.success(`已更新 ${data?.updatedCount ?? platformSkuCodes.length} 个商品评分`)
    batchScoreVisible.value = false
    await getList()
  } finally {
    batchScoreSubmitting.value = false
  }
}

const handleTagChange = (value: string) => {
  if (activeTag.value === value) return
  activeTag.value = value
  queryParams.pageNo = 1
  getList()
}

const openSelectDialog = () => {
  selectDialogRef.value?.open()
}

const openEdit = (row: OfferListItem) => {
  if (priceSubmitting.value) return
  if (!row.offerNo) {
    message.error('缺少合作商品编号，暂无法改价')
    return
  }
  if (!row.platformSkuCode) {
    message.error('缺少平台 SKU 编号，暂无法改价')
    return
  }
  priceRow.value = row
  priceIsBatch.value = false
  batchPriceRows.value = []
  Object.assign(priceForm, getRowPriceForm(row))
  priceVisible.value = true
}

const getRowPriceForm = (row: OfferListItem) => ({
  offerNo: row.offerNo || '',
  platformSkuCode: row.platformSkuCode || '',
  externalSkuCode: row.externalSkuCode || '',
  priceMode: row.priceMode || '',
  // 历史折扣或实时价只展示，不能作为切换后的初始固定价。
  unitPriceYuan: row.priceMode === FIXED_OFFER_PRICE_MODE ? centsToYuan(row.unitPriceCents) : undefined,
  suggestedPriceCents: row.suggestedSalePriceCents,
  taxIncluded: row.taxIncluded ?? false,
  taxRateCode: row.taxIncluded ? row.taxRateCode : undefined,
  supplyMode: row.offerSupplyMode || '',
  maxQuantity: row.maxQuantity,
  minQuantity: row.minQuantity
})

const openBatchPrice = () => {
  if (priceSubmitting.value) return
  if (!selectedRows.value.length) {
    message.warning('请先选择要改价的商品')
    return
  }
  if (selectedRows.value.some((row) => !row.offerNo || !row.platformSkuCode)) {
    message.warning('选中商品缺少合作商品编号或平台 SKU 编号，无法批量改价')
    return
  }
  batchPriceRows.value = [
    ...new Map(
      selectedRows.value.map((row) => [row.offerNo, { ...row, form: getRowPriceForm(row) }])
    ).values()
  ]
  priceIsBatch.value = true
  priceRow.value = undefined
  batchSavedCount.value = 0
  resetBatchPriceConfig()
  priceVisible.value = true
}

/** 单个与批量改价共用校验；批量必须在发出任何请求前校验全部商品。 */
const buildPricePayload = (form: typeof priceForm, skuLabel = ''): DraftReqVO | undefined => {
  const warn = (text: string) => message.warning(skuLabel ? `SKU「${skuLabel}」${text}` : text)
  if (!form.offerNo || !form.platformSkuCode) {
    warn('缺少合作商品编号或平台 SKU 编号')
    return
  }
  if (form.priceMode !== FIXED_OFFER_PRICE_MODE) {
    warn('请先切换为固定价并填写供应价')
    return
  }
  if (!form.supplyMode) {
    warn('请选择供货模式')
    return
  }
  const externalSkuCodeError = validateExternalSkuCode(form.externalSkuCode)
  if (externalSkuCodeError) {
    warn(externalSkuCodeError)
    return
  }
  if (form.taxIncluded && !form.taxRateCode) {
    warn('含税时请选择税率')
    return
  }
  const unitPriceCents = yuanToCents(form.unitPriceYuan)
  if (!unitPriceCents || !Number.isFinite(unitPriceCents) || unitPriceCents <= 0) {
    warn('固定值模式下供应价必须大于 0')
    return
  }
  const payload: DraftReqVO = {
    platformSkuCode: form.platformSkuCode,
    priceMode: form.priceMode,
    unitPriceCents,
    supplyMode: form.supplyMode,
    externalSkuCode: form.externalSkuCode.trim(),
    taxIncluded: form.taxIncluded,
    ...(form.taxIncluded ? { taxRateCode: form.taxRateCode } : {})
  }
  const suggestedPriceCents = toDraftNumber(form.suggestedPriceCents)
  if (suggestedPriceCents != null) payload.suggestedPriceCents = suggestedPriceCents
  const maxQuantity = toDraftNumber(form.maxQuantity)
  if (maxQuantity != null && maxQuantity > 0) payload.maxQuantity = maxQuantity
  const minQuantity = toDraftNumber(form.minQuantity)
  if (minQuantity != null && minQuantity > 0) payload.minQuantity = minQuantity
  if (payload.maxQuantity && payload.minQuantity && payload.maxQuantity < payload.minQuantity) {
    warn('供货上限不能小于最低起购量')
    return
  }
  return payload
}

/**
 * 逐条提交并保留各行回执：只有明确拒绝的行可以在本次对话框内重试；结果未确认的行须先核对。
 * 见 docs/superpowers/plans/2026-12-16-cooperative-offer-save-ready.md#2-管理端把拒绝原因留在当前操作里。
 */
const submitBatchPrice = async () => {
  const supplierCode = props.supplierCode
  if (!retryablePriceRows.value.length) return
  const requests: { row: BatchPriceRow; payload: DraftReqVO }[] = []
  for (const row of retryablePriceRows.value) {
    const payload = buildPricePayload(row.form, row.platformSkuName || row.platformSkuCode)
    if (!payload) return
    requests.push({ row, payload })
  }
  priceSubmitting.value = true
  const saved = new Set<string>()
  let savedInactiveSku = false
  try {
    for (const { row, payload } of requests) {
      try {
        const confirmed = await SupplierApi.updateOffer(supplierCode, row.form.offerNo, payload, {
          retainBusinessError: true
        })
        if (confirmed === true) {
          saved.add(row.form.offerNo)
          savedInactiveSku ||= row.platformSkuStatus === SKU_STATUS.INACTIVE
          continue
        }
      } catch (error) {
        if (
          typeof error === 'object' &&
          error !== null &&
          'kind' in error &&
          error.kind === 'business' &&
          'message' in error &&
          typeof error.message === 'string'
        ) {
          row.saveFailure = { kind: 'business', message: error.message }
          continue
        }
      }
      row.saveFailure = { kind: 'uncertain', message: '未确认保存结果，请核对后重试' }
    }
    batchSavedCount.value += saved.size
    batchPriceRows.value = batchPriceRows.value.filter((row) => !saved.has(row.form.offerNo))
    if (batchPriceRows.value.length) {
      message.warning(priceSaveError.value)
    } else {
      message.success(`已保存 ${batchSavedCount.value} 个 SKU 的合作报价并已生效`)
      priceVisible.value = false
    }
    if (savedInactiveSku) message.warning('合作报价已生效，平台商品仍为已下架，需手动上架')
    if (saved.size || batchPriceRows.value.some((row) => row.saveFailure?.kind === 'uncertain')) {
      await getList()
    }
  } finally {
    priceSubmitting.value = false
  }
}

const submitPrice = async () => {
  if (priceSubmitting.value) return
  if (!props.supplierCode) {
    message.error('缺少供应商编号，暂无法改价')
    return
  }
  if (priceIsBatch.value) {
    await submitBatchPrice()
    return
  }
  const payload = buildPricePayload(priceForm)
  if (!payload) return
  priceSubmitting.value = true
  try {
    await SupplierApi.updateOffer(props.supplierCode, priceForm.offerNo, payload)
  } catch {
    // 拦截器已显示服务端错误与追踪号；保留弹窗及本次输入。
    return
  } finally {
    priceSubmitting.value = false
  }
  message.success('合作报价已保存并已生效')
  if (priceRow.value?.platformSkuStatus === SKU_STATUS.INACTIVE) {
    message.warning('合作报价已生效，平台商品仍为已下架，需手动上架')
  }
  priceVisible.value = false
  await getList()
}

const handleDelete = async (offerNo?: string) => {
  if (!offerNo) return
  try {
    await message.delConfirm('确认移除该合作商品吗？')
    await SupplierApi.deleteOffer(props.supplierCode, offerNo)
    message.success('移除成功')
    await getList()
  } catch {}
}

const reload = async () => {
  queryParams.pageNo = 1
  await loadCategoryTags()
  await getList()
}

watch(
  () => props.supplierCode,
  () => reload(),
  { immediate: true }
)

defineExpose({ reload })
</script>

<style scoped>
.price-editor--batch {
  display: flex;
  max-height: 65vh;
  flex-direction: column;
}

.price-editor--batch > :not(.price-editor__selected) {
  flex-shrink: 0;
}

.price-editor__selected {
  min-height: 0;
  padding-right: 4px;
  overflow: hidden auto;
  overscroll-behavior: contain;
  flex: 1 1 auto;
}

.price-editor__summary {
  display: flex;
  padding: 16px;
  margin-bottom: 16px;
  background: var(--el-fill-color-light);
  border: 1px solid var(--el-border-color-lighter);
  border-radius: 8px;
  align-items: center;
  gap: 12px;
}

.price-editor__icon {
  display: flex;
  width: 44px;
  height: 44px;
  color: var(--el-color-primary);
  background: var(--el-color-primary-light-9);
  border-radius: 10px;
  flex-shrink: 0;
  align-items: center;
  justify-content: center;
}

.price-editor__name {
  font-size: 16px;
  font-weight: 600;
  color: var(--el-text-color-primary);
  overflow-wrap: anywhere;
}

.price-editor__meta,
.price-editor__hint {
  margin-top: 6px;
  font-size: 12px;
  line-height: 1.6;
  color: var(--el-text-color-secondary);
  overflow-wrap: anywhere;
}

.price-editor__code {
  width: 280px;
  max-width: 100%;
}

.price-editor__select {
  width: 220px;
  max-width: 100%;
}

.price-editor__number {
  width: 180px;
  max-width: 100%;
}

.price-editor__grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 0 12px;
}

.price-editor__form :deep(.el-form-item) {
  margin-bottom: 12px;
}

.price-editor__form :deep(.el-form-item__label) {
  margin-bottom: 6px;
}

.price-editor__section-title {
  padding-top: 16px;
  margin-bottom: 16px;
  font-size: 14px;
  font-weight: 600;
  color: var(--el-text-color-primary);
  border-top: 1px solid var(--el-border-color-lighter);
}

.price-editor__batch {
  padding: 12px;
  margin-bottom: 16px;
  background: var(--el-fill-color-light);
  border: 1px solid var(--el-border-color);
  border-radius: 6px;
}

.price-editor__batch-title {
  display: flex;
  margin-bottom: 10px;
  font-size: 14px;
  font-weight: 600;
  align-items: center;
  gap: 8px;
}

.price-editor__batch-hint {
  font-size: 12px;
  font-weight: 400;
  color: var(--el-text-color-secondary);
}

.price-editor__batch-row {
  display: flex;
  margin-bottom: 8px;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

.price-editor__batch-field {
  display: flex;
  font-size: 12px;
  color: var(--el-text-color-regular);
  align-items: center;
  gap: 8px;
}

.price-editor__batch-actions {
  display: flex;
  margin-top: 10px;
  gap: 8px;
}

.price-editor__spu {
  margin-bottom: 12px;
  overflow: hidden;
  border: 1px solid var(--el-border-color);
  border-radius: 6px;
}

.price-editor__spu-header {
  display: flex;
  padding: 10px 12px;
  font-weight: 600;
  background: var(--el-fill-color-light);
  align-items: center;
  gap: 8px;
}

.price-editor__sku-count {
  font-size: 12px;
  font-weight: 400;
  color: var(--el-text-color-secondary);
}

.price-editor__sku {
  padding: 12px 16px 0;
  border-top: 1px solid var(--el-border-color-lighter);
}

.price-editor__sku-name {
  margin-bottom: 12px;
  font-weight: 600;
  overflow-wrap: anywhere;
}

.price-editor__sku-fields {
  display: flex;
  flex-wrap: wrap;
  gap: 0 16px;
}

.price-editor__sku-form :deep(.el-form-item) {
  margin-right: 0;
  margin-bottom: 12px;
}

@media (width <= 600px) {
  .price-editor__grid {
    grid-template-columns: minmax(0, 1fr);
  }
}

.filter-pill {
  display: inline-flex;
  height: 32px;
  padding: 0 18px;
  font-size: 14px;
  line-height: 1;
  color: var(--el-color-primary);
  cursor: pointer;
  background: #fff;
  border: 1px solid var(--el-color-primary-light-5);
  border-radius: 999px;
  transition:
    background-color 0.2s,
    border-color 0.2s,
    color 0.2s;
  align-items: center;
  justify-content: center;
}

.filter-pill:hover {
  background: var(--el-color-primary-light-9);
  border-color: var(--el-color-primary);
}

.filter-pill.is-active {
  font-weight: 500;
  color: var(--el-color-primary);
  background: var(--el-color-primary-light-8);
  border-color: var(--el-color-primary);
}
</style>
