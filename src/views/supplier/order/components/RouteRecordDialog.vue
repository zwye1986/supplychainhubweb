<template>
  <el-dialog
    v-model="dialogVisible"
    :title="`订单路由记录-${record.orderNo || ''}`"
    width="920px"
    append-to-body
    destroy-on-close
  >
    <div v-loading="loading">
      <div class="route-summary">
        <div class="route-summary__header">
          <div class="route-summary__name"
            >{{ record.productName || '-' }}<span v-if="record.qty">×{{ record.qty }}</span></div
          >
          <el-tag :type="routeStatusType(record.status)" round size="small">
            {{ routeStatusLabel(record.status) }}
          </el-tag>
        </div>
        <div class="route-summary__fields">
          <div
            ><div class="route-summary__label">商品类型</div
            ><div>{{ getOptionLabel(ORDER_BIZ_TYPE_OPTIONS, record.productType) }}</div></div
          >
          <div
            ><div class="route-summary__label">尝试次数</div
            ><div
              >{{ record.tryCount || 0 }}次<span
                v-if="record.failCount"
                class="route-summary__failure"
                >（失败{{ record.failCount }}次）</span
              ></div
            ></div
          >
          <div
            ><div class="route-summary__label">最终供应商</div
            ><div>{{ record.finalSupplierName || '-' }}</div></div
          >
          <div
            ><div class="route-summary__label">供应商订单</div
            ><div>{{ record.supplierOrderNo || '-' }}</div></div
          >
          <div
            ><div class="route-summary__label">累计耗时</div
            ><div>{{ formatDuration(record.durationSec) }}</div></div
          >
        </div>
      </div>
      <div class="mb-8px font-600">路由步骤详情</div>
      <el-empty v-if="!record.steps?.length" description="订单未进入路由或暂无尝试记录" />
      <div v-for="step in record.steps" :key="step.index" class="mb-12px rounded border p-12px">
        <div class="mb-8px flex flex-wrap items-center gap-12px">
          <el-tag round>{{ step.index }}</el-tag>
          <span class="font-600">{{ step.supplierName }}</span>
          <el-tag :type="step.result === 'SUCCESS' ? 'success' : 'danger'" size="small">
            {{ step.result === 'SUCCESS' ? '路由成功' : '路由失败' }}
          </el-tag>
          <span class="text-13px text-gray-500">{{ step.time }}</span>
        </div>
        <el-descriptions :column="3" border size="small">
          <el-descriptions-item label="供应价">{{
            formatMoney(step.supplyPrice)
          }}</el-descriptions-item>
          <el-descriptions-item label="分配数量">{{ step.assignQty }}件</el-descriptions-item>
          <el-descriptions-item label="失败原因">
            <el-tag v-if="step.failReason" type="danger" size="small">
              {{ getOptionLabel(ROUTE_FAIL_REASON_OPTIONS, step.failReason) }}
            </el-tag>
            <span v-else>-</span>
          </el-descriptions-item>
          <el-descriptions-item label="备注" :span="3">{{
            step.remark || '-'
          }}</el-descriptions-item>
        </el-descriptions>
        <el-table :data="step.calls || []" class="mt-12px" border>
          <el-table-column prop="action" label="外呼动作" width="100" />
          <el-table-column prop="attemptRef" label="供应商订单" min-width="180" />
          <el-table-column label="开始时间" min-width="170"
            ><template #default="{ row }">{{
              row.startedAt == null ? '-' : formatDate(new Date(row.startedAt))
            }}</template></el-table-column
          >
          <el-table-column prop="elapsedMs" label="耗时(ms)" width="100" />
          <el-table-column prop="httpStatus" label="HTTP状态" width="100" />
          <el-table-column prop="resultCode" label="结果" min-width="110" />
          <el-table-column prop="requestStatus" label="请求报文状态" min-width="130" />
          <el-table-column prop="responseStatus" label="响应报文状态" min-width="130" />
          <el-table-column label="操作" width="110" fixed="right"
            ><template #default="{ row }"
              ><el-button
                link
                type="primary"
                :loading="payloadLoading[row.callId]"
                @click="viewPayload(row.callId)"
                >查看原文</el-button
              ></template
            ></el-table-column
          >
          <template #empty>暂无外呼记录</template>
        </el-table>
      </div>
    </div>
    <el-dialog
      v-model="payloadVisible"
      title="外呼原文"
      width="760px"
      append-to-body
      destroy-on-close
    >
      <pre class="m-0 max-h-500px overflow-auto rounded bg-gray-50 p-12px text-12px">{{
        formatJson(payload)
      }}</pre>
    </el-dialog>
  </el-dialog>
</template>

<script lang="ts" setup>
import { OrderApi } from '@/api/order'
import { formatDate } from '@/utils/formatTime'
import type { OrderRouteRecordVO } from '@/api/order'
import {
  ORDER_BIZ_TYPE_OPTIONS,
  ROUTE_FAIL_REASON_OPTIONS,
  formatMoney,
  getOptionLabel
} from '@/views/supplier/order/utils/constants'

defineOptions({ name: 'RouteRecordDialog' })

const message = useMessage()
const dialogVisible = ref(false)
const loading = ref(false)
const payloadLoading = reactive<Record<string, boolean>>({})
const record = ref<OrderRouteRecordVO>({
  orderNo: '',
  productName: '',
  qty: 0,
  status: '' as OrderRouteRecordVO['status'],
  productType: 'VIRTUAL_CARD',
  tryCount: 0,
  failCount: 0,
  durationSec: 0,
  steps: []
})

const formatDuration = (value?: number) => (value == null ? '-' : `${Number(value).toFixed(1)}s`)
const formatJson = (value?: string | Record<string, any>) => {
  if (value == null || value === '') return '-'
  if (typeof value === 'string') {
    try {
      return JSON.stringify(JSON.parse(value), null, 2)
    } catch {
      return value
    }
  }
  return JSON.stringify(value, null, 2)
}
const routeStatusLabel = (status?: string) => {
  if (status === 'SUCCESS') return '路由成功'
  if (status === 'FAILED') return '路由失败'
  return '未进入路由'
}
const routeStatusType = (status?: string) => {
  if (status === 'SUCCESS') return 'success'
  if (status === 'FAILED') return 'danger'
  return 'info'
}
const payloadVisible = ref(false)
const payload = ref<Record<string, any>>({})
const sourceOrderNo = ref('')
const viewPayload = async (callId: string) => {
  if (payloadLoading[callId]) return
  const orderNo = sourceOrderNo.value
  payloadLoading[callId] = true
  try {
    const result = await OrderApi.getRouteCallPayload(orderNo, callId)
    if (sourceOrderNo.value !== orderNo || !dialogVisible.value) return
    payload.value = result
    payloadVisible.value = true
  } finally {
    payloadLoading[callId] = false
  }
}
const open = async (orderNo: string) => {
  dialogVisible.value = true
  loading.value = true
  sourceOrderNo.value = orderNo
  payloadVisible.value = false
  try {
    record.value = await OrderApi.getRouteRecord(orderNo)
  } catch (error: any) {
    record.value = {
      orderNo,
      productName: '',
      qty: 0,
      status: '' as OrderRouteRecordVO['status'],
      productType: 'VIRTUAL_CARD',
      tryCount: 0,
      failCount: 0,
      durationSec: 0,
      steps: []
    }
    if (error?.message) message.error(error.message)
  } finally {
    loading.value = false
  }
}

defineExpose({ open })
</script>

<style scoped lang="scss">
.route-summary {
  margin-bottom: 16px;
  padding: 16px 18px 28px;
  min-height: 164px;
  border: 1px solid var(--el-border-color-lighter);
  border-radius: 4px;
  background: #edf9fc;
  color: var(--el-text-color-primary);
}
.route-summary__header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
  margin-bottom: 20px;
}
.route-summary__name {
  padding-top: 8px;
  font-weight: 600;
  overflow-wrap: anywhere;
}
.route-summary__fields {
  display: grid;
  grid-template-columns: 1fr 1fr 1fr 1.4fr 0.65fr;
  gap: 20px;
  font-size: 13px;
  line-height: 1.6;
  overflow-wrap: anywhere;
}
.route-summary__label {
  margin-bottom: 6px;
}
.route-summary__failure {
  color: var(--el-color-danger);
}
@media (max-width: 700px) {
  .route-summary__fields {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
</style>
