<template>
  <el-dialog v-model="visible" title="已配置商品" width="1200px" append-to-body>
    <el-alert v-if="loadError" title="商品加载失败，请重试" type="error" :closable="false">
      <el-button :loading="loading" @click="loadProducts">重试</el-button>
    </el-alert>
    <div v-else v-loading="loading">
      <el-alert
        v-if="result?.productMode === 'ALL'"
        title="全部 SKU（含后续新增）"
        type="info"
        :closable="false"
      />
      <template v-else-if="result">
        <div class="mb-12px"
          >版本 {{ policyVersionId }} 的配置集合；商品信息为当前投影，并非历史快照。</div
        >
        <el-table :data="result.list" row-key="skuCode">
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
          :total="result.total ?? 0"
          @pagination="loadProducts"
        />
      </template>
    </div>
  </el-dialog>
</template>

<script setup lang="ts">
import { reactive, ref } from 'vue'
import { RoutingApi, type RoutingRuleProductsVO } from '@/api/routing'
import { formatCentsYuan } from '@/utils/money'

/** 固定已发布版本的只读关联集合。
 * 设计：docs/superpowers/specs/2026-11-09-routing-sku-configuration-detailed-design.md#43-get-routing-rulesrulecodeproducts。
 */
const visible = ref(false)
const loading = ref(false)
const loadError = ref(false)
const ruleCode = ref('')
const policyVersionId = ref<number>()
const query = reactive({ pageNo: 1, pageSize: 20 })
const result = ref<RoutingRuleProductsVO>()
// 同一弹窗可被列表重复打开，上一规则的迟到响应不能覆盖当前固定版本。
let loadSequence = 0

const loadProducts = async () => {
  const sequence = ++loadSequence
  loading.value = true
  loadError.value = false
  try {
    const page = await RoutingApi.getProducts(ruleCode.value, {
      ...query,
      policyVersionId: policyVersionId.value
    })
    if (sequence === loadSequence) result.value = page
  } catch {
    if (sequence === loadSequence) loadError.value = true
  } finally {
    if (sequence === loadSequence) loading.value = false
  }
}
const open = async (code: string, versionId: number) => {
  ruleCode.value = code
  policyVersionId.value = versionId
  query.pageNo = 1
  result.value = undefined
  visible.value = true
  await loadProducts()
}
defineExpose({ open })
</script>
