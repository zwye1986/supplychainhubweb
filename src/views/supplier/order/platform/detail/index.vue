<template>
  <el-drawer v-model="drawerVisible" title="订单详情" size="80%" append-to-body destroy-on-close>
    <div v-loading="loading" class="p-16px">
      <div class="order-status-row">
        <strong>订单状态：{{ getOptionLabel(ORDER_STATUS_OPTIONS, order.status) }}</strong>
        <el-button type="primary" plain @click="copyInfo">一键复制</el-button>
      </div>
      <el-descriptions title="下单人信息" :column="3" class="order-info-section">
        <el-descriptions-item label="下单人">{{ order.buyerName || '-' }}</el-descriptions-item>
        <el-descriptions-item label="下单人手机号">{{
          order.buyerMobile || '-'
        }}</el-descriptions-item>
        <el-descriptions-item label="下单时间">{{ order.createTime || '-' }}</el-descriptions-item>
      </el-descriptions>
      <el-descriptions title="收货人信息" :column="3" class="order-info-section">
        <el-descriptions-item label="收货人">{{ order.receiverName || '-' }}</el-descriptions-item>
        <el-descriptions-item label="收货人手机号">{{
          order.receiverMobile || '-'
        }}</el-descriptions-item>
        <el-descriptions-item label="收货地址">{{
          order.receiverAddress || '-'
        }}</el-descriptions-item>
      </el-descriptions>

      <el-descriptions title="支付信息" :column="1" class="order-info-section">
        <el-descriptions-item label="用户支付方式">{{
          unpaid ? '--' : order.payMethod || '--'
        }}</el-descriptions-item>
        <el-descriptions-item label="支付流水号">{{
          unpaid ? '--' : order.payTradeNo || '--'
        }}</el-descriptions-item>
        <el-descriptions-item label="项目支付金额">
          <template v-if="unpaid">--</template>
          <template v-else-if="order.projectPayAmount == null">—</template>
          <template v-else>{{ formatAmount(order.projectPayAmount) }}元</template>
        </el-descriptions-item>
        <el-descriptions-item label="分销商支付金额">
          <template v-if="unpaid">--</template>
          <template v-else-if="order.distributorPayAmount == null">—</template>
          <template v-else>{{ formatAmount(order.distributorPayAmount) }}元</template>
        </el-descriptions-item>
      </el-descriptions>

      <el-descriptions title="订单来源信息" :column="3" class="order-info-section">
        <el-descriptions-item label="所属项目">{{ order.projectName || '-' }}</el-descriptions-item>
        <el-descriptions-item label="所属分销商">{{
          order.distributorName || '-'
        }}</el-descriptions-item>
        <el-descriptions-item label="供应商">{{ order.supplierName || '-' }}</el-descriptions-item>
        <el-descriptions-item label="订单编号">{{ order.orderNo }}</el-descriptions-item>
        <el-descriptions-item label="分销商订单编号">{{
          order.distributorOrderNo || '-'
        }}</el-descriptions-item>
        <el-descriptions-item label="供应商订单编号">
          <template v-if="supplierOrderLinks.length">
            <el-button
              v-for="item in supplierOrderLinks"
              :key="item.supplierOrderNo"
              link
              type="primary"
              @click="emit('open-supplier', item.supplierOrderNo)"
            >
              {{ item.supplierOrderNo }}
            </el-button>
          </template>
          <span v-else>-</span>
        </el-descriptions-item>
      </el-descriptions>

      <div class="order-remark"><strong>订单备注：</strong>{{ order.remark || '-' }}</div>
      <div class="mb-8px font-600">商品详情</div>
      <el-table :data="order.items" class="mb-16px">
        <el-table-column label="商品详情" min-width="200">
          <template #default="{ row }">
            <div class="flex items-center gap-8px">
              <el-image
                v-if="row.picUrl"
                :src="row.picUrl"
                class="h-40px w-40px rounded"
                fit="cover"
              />
              <span>{{ row.name }}</span>
            </div>
          </template>
        </el-table-column>
        <el-table-column label="商品编码(SKU)" prop="skuCode" min-width="130" />
        <el-table-column label="规格" prop="spec" min-width="100" />
        <el-table-column label="数量" prop="qty" width="80" />
        <el-table-column label="供应价（元）" min-width="110">
          <template #default="{ row }">{{
            row.supplyPrice == null ? '—' : formatMoney(row.supplyPrice)
          }}</template>
        </el-table-column>
        <el-table-column label="基础分销价（元）" min-width="140">
          <template #default="{ row }">{{
            row.baseDistPrice == null ? '—' : formatMoney(row.baseDistPrice)
          }}</template>
        </el-table-column>
        <el-table-column label="项目专属价（元）" min-width="130">
          <template #default="{ row }">{{
            row.projectPrice == null ? '—' : formatMoney(row.projectPrice)
          }}</template>
        </el-table-column>
        <el-table-column label="销售价（元）" min-width="110">
          <template #default="{ row }">{{ formatMoney(row.salePrice) }}</template>
        </el-table-column>
        <el-table-column label="服务费（元）" min-width="110">
          <template #default="{ row }">{{ formatMoney(row.serviceFee) }}</template>
        </el-table-column>
        <el-table-column label="优惠券金额（元）" min-width="130">
          <template #default="{ row }">{{ formatMoney(row.couponAmount) }}</template>
        </el-table-column>
        <el-table-column label="订单类型" min-width="110">
          <template #default="{ row }">{{
            getOptionLabel(ORDER_BIZ_TYPE_OPTIONS, row.orderType)
          }}</template>
        </el-table-column>
        <el-table-column label="物流状态" min-width="100">
          <template #default="{ row }">{{
            getOptionLabel(LOGISTICS_STATUS_OPTIONS, row.logisticsStatus)
          }}</template>
        </el-table-column>
      </el-table>

      <ExclusiveOrderInfo :order="order" />
      <el-alert
        v-if="order.terminalReasonCode"
        :title="`平台失败原因：${order.terminalReasonCode}`"
        type="error"
        :closable="false"
        class="mb-16px"
      />
      <FailureClosurePanel
        v-for="(summary, index) in order.failureClosures"
        :key="`${orderNo}-${index}`"
        :summary="summary"
        @changed="load"
        @open-supplier="emit('open-supplier', $event)"
      />

      <div class="mb-8px font-600">包裹信息</div>
      <el-timeline v-if="order.traces?.length">
        <el-timeline-item v-for="item in order.traces" :key="item.time" :timestamp="item.time">
          {{ item.content }}
        </el-timeline-item>
      </el-timeline>
      <el-empty v-else description="暂无物流信息" />
    </div>
  </el-drawer>
</template>

<script lang="ts" setup>
import { OrderApi, OrderVO } from '@/api/order'
import ExclusiveOrderInfo from '@/views/supplier/order/components/ExclusiveOrderInfo.vue'
import FailureClosurePanel from '@/views/supplier/order/components/FailureClosurePanel.vue'
import {
  LOGISTICS_STATUS_OPTIONS,
  ORDER_BIZ_TYPE_OPTIONS,
  ORDER_STATUS_OPTIONS,
  formatAmount,
  formatMoney,
  getOptionLabel,
  isUnpaidStatus
} from '@/views/supplier/order/utils/constants'

defineOptions({ name: 'OrderPlatformDetail' })

const emit = defineEmits(['open-supplier'])
const message = useMessage()
const drawerVisible = ref(false)
const loading = ref(false)
const orderNo = ref('')
const order = ref<OrderVO>({
  orderNo: '',
  bizType: 'VIRTUAL_CARD',
  status: 'WAIT_PAY',
  amount: 0,
  qty: 0,
  items: []
})
const unpaid = computed(() => isUnpaidStatus(order.value.status))
const supplierOrderLinks = computed(() => {
  if (order.value.supplierOrders?.length)
    return order.value.supplierOrders.filter((item) => item.supplierOrderNo)
  return order.value.supplierOrderNo ? [{ supplierOrderNo: order.value.supplierOrderNo }] : []
})

const load = async () => {
  if (!orderNo.value) return
  const no = orderNo.value
  const token = ++loadVersion
  loading.value = true
  try {
    const result = await OrderApi.getOrder(no)
    if (token === loadVersion) order.value = result
  } finally {
    if (token === loadVersion) loading.value = false
  }
}

let loadVersion = 0
watch(drawerVisible, (visible) => {
  if (!visible) loadVersion++
})
const open = (no: string) => {
  order.value.failureClosures = []
  orderNo.value = no
  drawerVisible.value = true
  load()
}

const copyInfo = async () => {
  const text = `订单编号：${order.value.orderNo}\n商品：${order.value.items.map((item) => item.name).join('、')}\n金额：${formatMoney(order.value.amount)}`
  await navigator.clipboard.writeText(text)
  message.success('已复制订单核心信息')
}

defineExpose({ open })
</script>

<style scoped lang="scss">
.order-status-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  margin-bottom: 28px;
}
.order-info-section {
  margin-bottom: 30px;
  :deep(.el-descriptions__header) {
    margin-bottom: 18px;
  }
  :deep(.el-descriptions__title) {
    font-size: 14px;
  }
  :deep(.el-descriptions__table) {
    table-layout: fixed;
  }
  :deep(.el-descriptions__cell) {
    padding: 0 24px 18px;
    overflow-wrap: anywhere;
  }
}
.order-remark {
  margin: 8px 24px 32px;
}
</style>
