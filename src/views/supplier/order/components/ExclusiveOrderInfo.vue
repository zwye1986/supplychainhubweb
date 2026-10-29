<template>
  <div v-if="visible" class="mb-16px">
    <div class="mb-8px font-600">专属订单信息</div>
    <el-table v-for="(card, index) in cardRows" :key="index" :data="[card]" class="mb-12px">
      <el-table-column v-if="card.supplierCardType != null" label="供应商卡型" width="110">
        <template #default="{ row }"
          ><span class="asset-text">{{ row.supplierCardType }}</span></template
        >
      </el-table-column>
      <el-table-column
        v-for="(field, fieldIndex) in card.fields"
        :key="fieldIndex"
        :label="field.label"
        min-width="160"
      >
        <template #default
          ><span class="asset-text">{{ field.value || '-' }}</span></template
        >
      </el-table-column>
      <el-table-column label="有效期" min-width="200">
        <template #default="{ row }"
          ><span class="asset-text">{{ row.expireTime || '-' }}</span></template
        >
      </el-table-column>
    </el-table>
    <el-descriptions v-if="rechargeRows.length" :column="3" border class="mb-12px">
      <template v-for="(item, index) in rechargeRows" :key="index">
        <el-descriptions-item label="充值账号">{{ item.account || '-' }}</el-descriptions-item>
        <el-descriptions-item label="充值结果">{{ item.result || '-' }}</el-descriptions-item>
        <el-descriptions-item label="凭证号">{{ item.voucherNo || '-' }}</el-descriptions-item>
      </template>
    </el-descriptions>
    <el-descriptions v-if="ticketCodes.length" :column="2" border class="mb-12px">
      <el-descriptions-item v-for="(code, index) in ticketCodes" :key="index" label="取票码">
        {{ code }}
      </el-descriptions-item>
    </el-descriptions>
    <el-descriptions v-if="pickupCodes.length" :column="2" border class="mb-12px">
      <el-descriptions-item v-for="(code, index) in pickupCodes" :key="index" label="取餐码">
        {{ code }}
      </el-descriptions-item>
    </el-descriptions>
    <el-empty v-if="empty" description="暂无专属订单信息" />
  </div>
</template>

<script lang="ts" setup>
import type { OrderVO } from '@/api/order'
import { SupplierCardType } from '@/api/order/types'

defineOptions({ name: 'ExclusiveOrderInfo' })

const props = defineProps({
  order: { type: Object as PropType<OrderVO>, required: true }
})

/**
 * 每张资产独立表头，混合卡型也不把链接误称为卡密；同一交付凭证只展示一次。
 * 所有原文保持可选取文本，不创建外链或二维码，不裁剪供应商凭证。
 * 设计：后端 docs/superpowers/specs/2026-10-29-huasheng-seven-card-delivery-design.md#5-授权查询与管理端交付。
 */
const cardRows = computed(() =>
  (props.order.items || []).flatMap((item) =>
    (item.cardInfos || []).map((card) => {
      const fields = [
        { label: '卡号', value: card.cardNo },
        { label: '卡密', value: card.password }
      ]
      switch (card.supplierCardType) {
        case SupplierCardType.CODE_SECRET_CHECK:
          fields.push({ label: '校验码', value: card.checkCode })
          break
        case SupplierCardType.URL:
          fields.splice(0, fields.length, { label: '凭证链接', value: card.cardNo })
          break
        case SupplierCardType.URL_PASS:
          fields[0].label = '凭证链接'
          fields[1].label = '链接验证码'
          break
        case SupplierCardType.CODE_URL_PASS:
          fields[1].label = '凭证链接'
          fields.push({ label: '链接验证码', value: card.urlPass ?? card.checkCode })
          break
        case SupplierCardType.CODE_URL:
          fields[1].label = '凭证链接'
          break
      }
      return { supplierCardType: card.supplierCardType, fields, expireTime: card.expireTime }
    })
  )
)
const rechargeRows = computed(() =>
  (props.order.items || []).flatMap((item) => {
    if (item.rechargeInfos?.length) return item.rechargeInfos
    return item.rechargeInfo ? [item.rechargeInfo] : []
  })
)
const collectCodes = (key: 'ticketCode' | 'pickupCode', listKey: 'ticketCodes' | 'pickupCodes') =>
  (props.order.items || []).flatMap((item) => {
    if (item[listKey]?.length) return item[listKey] || []
    return item[key] ? [item[key] as string] : []
  })
const ticketCodes = computed(() => collectCodes('ticketCode', 'ticketCodes'))
const pickupCodes = computed(() => collectCodes('pickupCode', 'pickupCodes'))
const visible = computed(
  () =>
    ['VIRTUAL_CARD', 'VIRTUAL_RECHARGE', 'MOVIE', 'DINING'].includes(props.order.bizType) ||
    cardRows.value.length > 0 ||
    rechargeRows.value.length > 0
)
const empty = computed(
  () =>
    visible.value &&
    !cardRows.value.length &&
    !rechargeRows.value.length &&
    !ticketCodes.value.length &&
    !pickupCodes.value.length
)
</script>

<style scoped>
/* 凭证空白属于交付值；长链接完整换行，七种卡型交付设计 §5。 */
.asset-text {
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
</style>
