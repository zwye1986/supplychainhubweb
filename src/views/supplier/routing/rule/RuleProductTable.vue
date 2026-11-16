<template>
  <el-table :data="groupedRows" :span-method="spanMethod" :max-height="maxHeight" row-key="skuCode" border>
    <slot name="selection" />
    <el-table-column label="商品名称(SPU)" prop="spuName" min-width="200">
      <template #default="{ row }">
        <div class="flex items-center gap-8px">
          <el-image v-if="row.coverUrl" :src="row.coverUrl" class="h-36px w-36px flex-none rounded" fit="cover" />
          <div>
            <div>{{ row.spuName || '-' }}</div>
            <div v-if="row.spuCode" class="text-12px text-gray-500">{{ row.spuCode }}</div>
          </div>
        </div>
      </template>
    </el-table-column>
    <el-table-column label="SKU规格" prop="skuName" min-width="130">
      <template #default="{ row }">
        <div v-if="row.skuName">{{ row.skuName }}</div>
        <div class="text-12px text-gray-500">{{ row.skuCode }}</div>
      </template>
    </el-table-column>
    <el-table-column label="商品类型" prop="productType" min-width="100">
      <template #default="{ row }">
        <span v-if="row.productTypeName">{{ row.productTypeName }}</span>
        <ProductType v-else-if="row.productType" :model-value="row.productType" :multiple="false" text />
        <span v-else>-</span>
      </template>
    </el-table-column>
    <el-table-column label="商品分类" prop="primaryCategoryName" min-width="110" />
    <el-table-column label="品牌" prop="brandName" min-width="90" />
    <el-table-column label="市场价(元)" min-width="100" align="right">
      <template #default="{ row }">{{ formatCentsYuan(row.marketPrice) }}</template>
    </el-table-column>
    <el-table-column label="销售建议价(元)" min-width="180" align="right">
      <template #default="{ row }">
        {{ formatCentsYuan(row.suggestedSalePriceCents ?? row.suggestedSalePrice) }}
        <div v-if="(row.suggestedSalePriceCents ?? row.suggestedSalePrice) == null" class="text-12px text-gray-500">
          {{ row.suggestedSalePriceUnavailableReason || row.suggestedSalePriceStatus || '建议价不可用' }}
        </div>
      </template>
    </el-table-column>
    <el-table-column label="总库存" min-width="80" align="right">
      <template #default="{ row }">{{ row.totalInventory ?? '-' }}</template>
    </el-table-column>
    <el-table-column label="兑换方式" min-width="100">
      <template #default="{ row }">
        {{ row.fulfillmentTypeDisplay || getDictLabel('supply_chain_fulfillment_type', row.fulfillmentType) || '-' }}
      </template>
    </el-table-column>
    <el-table-column label="商品状态" min-width="95">
      <template #default="{ row }">
        <span>{{ row.status == null ? '-' : skuStatusLabel(Number(row.status)) }}</span>
        <div v-if="row.unavailableReason" class="text-12px text-gray-500">
          {{ unavailableLabels[row.unavailableReason] || '不可配置' }}
        </div>
      </template>
    </el-table-column>
    <slot />
  </el-table>
</template>

<script setup lang="ts">
import type { RouteProductVO } from '@/api/routing'
import { getDictLabel } from '@/utils/dict'
import { formatCentsYuan } from '@/utils/money'
import { skuStatusLabel } from '@/utils/sku-shelf'
const props = defineProps<{ rows: RouteProductVO[]; maxHeight?: number }>()

const unavailableLabels: Partial<Record<string, string>> = {
  SKU_DRAFT: 'SKU 为草稿',
  SKU_INACTIVE: 'SKU 已下架',
  SKU_ARCHIVED: 'SKU 已归档',
  SKU_MISSING: 'SKU 不存在',
  SPU_UNAVAILABLE: '所属商品不可用'
}

const groupedRows = computed(() => {
  const groups = new Map<string, RouteProductVO[]>()
  for (const row of props.rows) {
    const key = row.spuCode || row.skuCode
    const group = groups.get(key)
    if (group) group.push(row)
    else groups.set(key, [row])
  }
  return Array.from(groups.values()).flatMap((group) =>
    group.map((row, index) => ({ ...row, rowspan: index === 0 ? group.length : 0 }))
  )
})

const spuColumns = ['spuName', 'productType', 'primaryCategoryName', 'brandName']
const spanMethod = ({
  row,
  column
}: {
  row: RouteProductVO & { rowspan: number }
  column: { property: string }
}) => {
  if (spuColumns.includes(column.property)) return [row.rowspan, row.rowspan ? 1 : 0]
}
</script>
