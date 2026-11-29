<template>
  <el-dialog
    v-model="dialogVisible"
    :title="`订单路由记录-${record.orderNo || ''}`"
    width="920px"
    append-to-body
    destroy-on-close
    @close="clearPayload"
  >
    <div v-loading="loading">
      <el-descriptions :column="3" border class="mb-16px">
        <el-descriptions-item label="商品名称">{{ record.productName || '-' }}</el-descriptions-item>
        <el-descriptions-item label="路由状态">
          <el-tag :type="routeStatusType(record.status)" size="small">
            {{ routeStatusLabel(record.status) }}
          </el-tag>
        </el-descriptions-item>
        <el-descriptions-item label="商品类型">
          {{ getOptionLabel(ORDER_BIZ_TYPE_OPTIONS, record.productType) }}
        </el-descriptions-item>
        <el-descriptions-item label="尝试次数">
          {{ record.tryCount || 0 }}次
          <span v-if="record.failCount" class="ml-4px text-[var(--el-color-danger)]">（失败{{ record.failCount }}次）</span>
        </el-descriptions-item>
        <el-descriptions-item label="最终供应商">{{ record.finalSupplierName || '-' }}</el-descriptions-item>
        <el-descriptions-item label="供应商订单">{{ record.supplierOrderNo || '-' }}</el-descriptions-item>
        <el-descriptions-item label="累计耗时">{{ formatDuration(record.durationSec) }}</el-descriptions-item>
      </el-descriptions>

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
          <el-descriptions-item label="供应价">{{ formatMoney(step.supplyPrice) }}</el-descriptions-item>
          <el-descriptions-item label="分配数量">{{ step.assignQty }}件</el-descriptions-item>
          <el-descriptions-item label="失败原因">
            <el-tag v-if="step.failReason" type="danger" size="small">
              {{ getOptionLabel(ROUTE_FAIL_REASON_OPTIONS, step.failReason) }}
            </el-tag>
            <span v-else>-</span>
          </el-descriptions-item>
          <el-descriptions-item label="备注" :span="3">{{ step.remark || '-' }}</el-descriptions-item>
        </el-descriptions>
        <div v-if="step.calls?.length" class="mt-8px">
          <div v-for="call in step.calls" :key="call.callId" class="mb-8px flex flex-wrap items-center gap-8px">
            <span>{{ call.action }}</span>
            <span>{{ call.resultCode ?? '终态未记录' }}</span>
            <span v-if="call.httpStatus">HTTP {{ call.httpStatus }}</span>
            <span v-if="call.elapsedMs != null">{{ call.elapsedMs }} ms</span>
            <span>请求：{{ payloadStatus(call.requestStatus) }} · 响应：{{ payloadStatus(call.responseStatus) }}</span>
            <el-button v-hasPermi="['supply-chain:order-route-payload:query']" link type="primary" @click="loadPayload(call.callId)">
              查看原文
            </el-button>
          </div>
          <div v-if="step.calls.some(call => call.callId === activeCallId)" v-loading="payloadLoading">
            <div v-for="part in payloadParts" :key="part.direction" class="mt-8px">
              <div>{{ part.direction === 'REQUEST' ? '请求原文' : '响应原文' }}</div>
              <pre class="m-0 max-h-240px overflow-auto rounded bg-gray-50 p-12px text-12px">{{ payloadText(part) }}</pre>
            </div>
          </div>
        </div>
        <div v-else-if="step.request != null || step.response != null" class="mt-8px">
          <el-button link type="primary" @click="toggleStep(step.index)">
            {{ expandedMap[step.index] ? '收起请求/响应' : '查看请求/响应' }}
          </el-button>
        </div>
        <div v-else class="mt-8px text-gray-500">暂无外呼原文记录</div>
        <el-tabs v-if="expandedMap[step.index]" class="mt-8px">
          <el-tab-pane label="请求参数">
            <pre class="m-0 max-h-240px overflow-auto rounded bg-gray-50 p-12px text-12px">{{ formatJson(step.request) }}</pre>
          </el-tab-pane>
          <el-tab-pane label="响应结果">
            <pre class="m-0 max-h-240px overflow-auto rounded bg-gray-50 p-12px text-12px">{{ formatJson(step.response) }}</pre>
          </el-tab-pane>
        </el-tabs>
      </div>
    </div>
  </el-dialog>
</template>

<script lang="ts" setup>
import { OrderApi } from '@/api/order'
import type { OrderRouteRecordVO } from '@/api/order'
import type { RouteCallPayload } from '@/api/order/types'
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
const expandedMap = reactive<Record<number, boolean>>({})
const activeCallId = ref('')
const payloadLoading = ref(false)
const payloadParts = ref<RouteCallPayload[]>([])
let payloadEpoch = 0
let orderEpoch = 0
const clearPayload = () => {
  payloadEpoch++
  activeCallId.value = ''
  payloadParts.value = []
  payloadLoading.value = false
}
const payloadStatus = (status?: string) => ({
  AVAILABLE: '可查看', EMPTY: '空正文', ABSENT: '无正文', EXPIRED: '已过期',
  OVER_LIMIT: '超过字节上限', DEADLINE: '超过截止时间', READ_FAILED: '读取失败'
}[status ?? ''] ?? '未记录')
const payloadText = (part: RouteCallPayload) => {
  if (!part.bytes) return payloadStatus(part.status)
  const bytes = Uint8Array.from(atob(part.bytes), char => char.charCodeAt(0))
  try {
    return new TextDecoder(part.charset || 'utf-8', { fatal: true }).decode(bytes)
  } catch {
    return `Base64\n${part.bytes}`
  }
}
const loadPayload = async (callId: string) => {
  if (loading.value || !dialogVisible.value) return
  clearPayload()
  const epoch = payloadEpoch
  activeCallId.value = callId
  payloadLoading.value = true
  try {
    const parts = await OrderApi.getRouteCallPayload(record.value.orderNo, callId)
    if (epoch === payloadEpoch && dialogVisible.value) payloadParts.value = parts
  } catch (error) {
    if (epoch === payloadEpoch && dialogVisible.value) {
      message.error(error instanceof Error ? error.message : '读取外呼原文失败')
    }
  } finally {
    if (epoch === payloadEpoch) payloadLoading.value = false
  }
}
const emptyRecord: OrderRouteRecordVO = {
  orderNo: '',
  productName: '',
  qty: 0,
  status: '' as OrderRouteRecordVO['status'],
  productType: 'VIRTUAL_CARD',
  tryCount: 0,
  failCount: 0,
  durationSec: 0,
  steps: []
}
const record = ref<OrderRouteRecordVO>(emptyRecord)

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
const toggleStep = (index: number) => {
  expandedMap[index] = !expandedMap[index]
}

const open = async (orderNo: string) => {
  const epoch = ++orderEpoch
  clearPayload()
  record.value = { ...emptyRecord, orderNo }
  dialogVisible.value = true
  loading.value = true
  Object.keys(expandedMap).forEach((key) => delete expandedMap[Number(key)])
  try {
    const result = await OrderApi.getRouteRecord(orderNo)
    if (epoch === orderEpoch) record.value = result
  } catch (error: any) {
    if (epoch !== orderEpoch) return
    if (error?.message) message.error(error.message)
  } finally {
    if (epoch === orderEpoch) loading.value = false
  }
}

defineExpose({ open })
</script>
