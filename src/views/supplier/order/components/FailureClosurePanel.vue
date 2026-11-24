<template>
  <el-card
    class="mb-16px failure-closure"
    :header="isCardshop ? '卡管原单核实' : '原单核实与人工处置'"
  >
    <el-alert
      v-if="!isCardshop"
      title="原单核实仅查询原单；人工处置以本人线下核实结论为依据。重新采购创建新尝试，不代表采购成功，也不代表原供应商已退款或核账。"
      type="warning"
      :closable="false"
    />
    <el-alert
      v-else
      :title="
        refundPending
          ? '卡管履约已失败，退款未到账，采购商资金仍预占'
          : '仅核实卡管原单，不重新下单；资金处置以服务端预留快照为准。'
      "
      type="warning"
      :closable="false"
    />
    <el-descriptions :column="2" border class="mt-12px">
      <template v-if="isCardshop">
        <el-descriptions-item label="卡管履约状态">{{
          observation.supplierOrderState ?? '未知'
        }}</el-descriptions-item>
        <el-descriptions-item label="机构扣退款状态">{{
          observation.supplierChargeState ?? '未知'
        }}</el-descriptions-item>
        <el-descriptions-item label="机构扣款（元）">{{
          supplierMoney(observation.chargedAmountFen)
        }}</el-descriptions-item>
        <el-descriptions-item label="机构退款（元）">{{
          supplierMoney(observation.refundedAmountFen)
        }}</el-descriptions-item>
        <el-descriptions-item label="支付流水号">{{
          observation.supplierPaymentRecordId ?? '未知'
        }}</el-descriptions-item>
        <el-descriptions-item label="退款流水号">{{
          observation.refundRecordId ?? '未知'
        }}</el-descriptions-item>
        <el-descriptions-item label="观察版本">{{
          observation.supplierObservedVersion ?? '未知'
        }}</el-descriptions-item>
        <el-descriptions-item label="最后核实时间">{{
          observation.supplierObservedAt ?? '未知'
        }}</el-descriptions-item>
      </template>
      <el-descriptions-item label="终结原因">{{
        detail?.terminalReasonNote ||
        summary.terminalReasonNote ||
        detail?.reasonCode ||
        summary.terminalReasonCode ||
        '未知'
      }}</el-descriptions-item>
      <el-descriptions-item label="Case">{{
        summary.caseNo || '无关联处置单'
      }}</el-descriptions-item>
      <el-descriptions-item label="预期 / 实报 / 价差（元）"
        >{{ money(summary.expectedSupplierSettlementAmount) }} /
        {{ money(summary.reportedSupplierSettlementAmount) }} /
        {{ money(summary.supplierSettlementDifferenceAmount) }}</el-descriptions-item
      >
      <el-descriptions-item label="资金处置">{{ fundText }}</el-descriptions-item>
      <el-descriptions-item label="异步执行状态">{{
        action?.executionStatus || detail?.latestActionStatus || '尚未核实'
      }}</el-descriptions-item>
      <el-descriptions-item label="原单证据"
        >{{ action?.externalSupplierStatus || summary.externalSupplierStatus || '未知' }} /
        {{
          action?.verifyConclusion || detail?.latestVerifyConclusion || '未知'
        }}</el-descriptions-item
      >
      <el-descriptions-item label="证据有效期">{{
        action?.freshUntil || '未知'
      }}</el-descriptions-item>
      <el-descriptions-item label="核实摘要">{{
        action?.completionSummary || '无'
      }}</el-descriptions-item>
    </el-descriptions>
    <el-alert v-if="error" :title="error" type="error" :closable="false" class="mt-12px" />
    <template v-if="summary.caseNo && hasPermission(['supply-chain:fulfillment-case:query'])">
      <el-input
        v-model="reason"
        placeholder="请输入处置原因（必填，最多512字）"
        maxlength="512"
        :disabled="busy || !!pending"
        class="mt-12px"
      />
      <p v-if="pending"
        >待确认命令：{{
          pending.command.actionNo
        }}；结果未知或执行中，禁止另发新命令。查询或重放始终沿用此编号与原参数。</p
      >
      <div class="mt-12px manual-buttons">
        <el-button :disabled="busy" @click="refresh">刷新核实结果</el-button>
        <el-button v-if="pending" :disabled="busy" @click="replay">重放原命令</el-button>
        <el-button
          v-for="item in manualOperations.filter(
            (operation) =>
              !isCardshop &&
              hasPermission([`supply-chain:fulfillment-case:${operation.permission}`])
          )"
          :key="item.kind"
          :type="item.kind === 'manual' ? 'danger' : 'warning'"
          :disabled="busy || !!pending || !allowed(item.kind) || !reason.trim()"
          @click="openManual(item.kind)"
          >{{ item.label }}</el-button
        >
        <el-button
          v-if="hasPermission(['supply-chain:fulfillment-case:verify'])"
          :disabled="busy || !!pending || !canVerify || !reason.trim()"
          @click="submit(false)"
          >核实原单</el-button
        >
        <el-button
          v-if="!isCardshop && hasPermission(['supply-chain:fulfillment-case:confirm-failure'])"
          type="danger"
          :disabled="busy || !!pending || !detail?.canConfirmFailure || !action || !reason.trim()"
          @click="confirmVisible = true"
          >确认失败关单</el-button
        >
      </div>
      <p v-if="!isCardshop && detail?.manualFailUnavailableReason"
        >人工失败不可用：{{ detail.manualFailUnavailableReason }}</p
      >
      <p v-if="!isCardshop && detail?.refulfillSameSupplierUnavailableReason"
        >同供重采不可用：{{ detail.refulfillSameSupplierUnavailableReason }}</p
      >
      <p v-if="!isCardshop && detail?.refulfillRerouteUnavailableReason"
        >路由重采不可用：{{ detail.refulfillRerouteUnavailableReason }}</p
      >
      <el-alert
        v-if="action"
        :title="actionText(action)"
        :type="action.executionStatus === 'FAILED' ? 'error' : 'info'"
        :closable="false"
        class="mt-12px"
      />
      <el-button
        v-if="action?.targetBOrderNo"
        class="mt-12px"
        @click="emit('open-supplier', action.targetBOrderNo)"
        >查看新尝试 {{ action.targetBOrderNo }}</el-button
      >
      <p v-if="action?.targetSupplierId != null">目标供应商ID：{{ action.targetSupplierId }}</p>
      <p v-if="action?.targetBillno">新供应商请求单号：{{ action.targetBillno }}</p>
      <h3>完整动作历史</h3>
      <p v-if="historyError">{{ historyError }}</p>
      <article v-for="row in history" :key="row.actionNo" class="action-history">
        <p>{{ row.actionNo }} · {{ row.commandType || '旧动作' }} · {{ actionText(row) }}</p>
        <p
          >人工结论：{{ row.resolutionSource || '在线/旧动作' }}；原因：{{
            row.requestReason || '未记录'
          }}；操作人：{{ row.actorId ?? '未知' }}；完成时间：{{ row.completedAt || '未完成' }}</p
        >
        <p
          >供应商观察：{{ row.externalSupplierStatus || '未知' }} /
          {{ row.verifyConclusion || '未知' }}</p
        >
        <p
          >源尝试：{{ row.bOrderId ?? '未知' }} / {{ row.operationNo || '未知' }}；目标：{{
            row.targetBOrderId ?? '无'
          }}
          / {{ row.targetOperationNo || '无' }}；路由轮次：{{ row.targetRoutingRoundId ?? '无' }}</p
        >
        <el-button v-if="row.targetBOrderNo" @click="emit('open-supplier', row.targetBOrderNo)"
          >查看新尝试 {{ row.targetBOrderNo }}</el-button
        >
        <p v-if="row.targetSupplierId != null">目标供应商ID：{{ row.targetSupplierId }}</p>
        <p v-if="row.targetBillno">新供应商请求单号：{{ row.targetBillno }}</p>
        <details v-if="row.resolutionSnapshotJson"
          ><summary>本地状态与资金处置快照（服务端审计）</summary
          ><pre>{{ row.resolutionSnapshotJson }}</pre>
        </details>
      </article>
      <el-pagination
        :current-page="pageNo"
        :page-size="pageSize"
        :total="total"
        layout="prev, pager, next, total"
        small
        @update:current-page="changePage"
      />
    </template>
    <el-dialog
      v-if="!isCardshop"
      v-model="manualVisible"
      :title="manualLabel"
      width="min(560px, 94vw)"
      append-to-body
    >
      <p
        >本人已线下核实原尝试失败，对本次人工结论负责。原尝试
        {{ detail?.bOrderNo }} 的供应商观察仍保留。</p
      >
      <p v-if="manualKind === 'manual'"
        >将终结订单并释放剩余冻结
        {{ money(detail?.fundDisposition?.remainingAmount) }} 元，不代表供应商已退款或核账。</p
      >
      <p v-else
        >创建新采购尝试，使用新供应商单号，继续占用原冻结资金
        {{ money(detail?.fundDisposition?.remainingAmount) }}
        元，不释放、不重新冻结。提交成功不代表采购成功。</p
      >
      <template v-if="manualKind === 'same'">
        <p>以下为源尝试的实际冻结参数；不读取当前商品配置，不调用路由，履约目标仍沿用原目标。</p>
        <p
          >原供应商ID：{{ detail?.sourceSupplierId ?? '未知' }}；原供给ID：{{
            detail?.sourceOfferId ?? '未知'
          }}</p
        >
        <p
          >原供给版本ID：{{ detail?.sourceOfferVersionId ?? '未知' }}；原连接器版本ID：{{
            detail?.sourceConnectorVersionId ?? '未知'
          }}</p
        >
        <p>数量：{{ detail?.quantity ?? '未知' }}</p>
      </template>
      <template v-if="manualKind === 'reroute'">
        <p
          >原冻结结算金额：{{
            money(detail?.buyerSettlementAmount)
          }}
          元（原平台单结算口径，不是剩余资金预留）。</p
        >
        <p
          >按当前规则选择，可能仍选原供应商；成本约束沿用上述原冻结结算金额，不按最新涨价扩大预算。</p
        >
      </template>
      <p>原因：{{ reason }}。请输入“{{ manualLabel }}”确认。</p>
      <el-input v-model="confirmation" :placeholder="manualLabel" :disabled="busy" />
      <template #footer>
        <el-button :disabled="busy" @click="manualVisible = false">取消</el-button>
        <el-button
          type="danger"
          :disabled="
            busy ||
            !!pending ||
            confirmation !== manualLabel ||
            !reason.trim() ||
            !allowed(manualKind)
          "
          @click="submitManual"
          >提交人工处置</el-button
        >
      </template>
    </el-dialog>
    <el-dialog
      v-if="!isCardshop"
      v-model="confirmVisible"
      title="确认失败关单"
      width="min(520px, 94vw)"
      append-to-body
    >
      <p>将基于最近一次原单核实证据终结履约失败，仅释放本单剩余预留，不代表供应商已核账。</p>
      <p
        >原单：{{ detail?.bOrderNo }}；证据：{{ action?.externalSupplierStatus }} /
        {{ action?.verifyConclusion }}</p
      >
      <p
        >剩余预留：{{
          money(detail?.fundDisposition?.remainingAmount)
        }}
        元。请核对原因并输入“确认失败关单”。</p
      >
      <el-input v-model="confirmation" placeholder="确认失败关单" />
      <template #footer>
        <el-button @click="confirmVisible = false">取消</el-button>
        <el-button
          type="danger"
          :disabled="busy || confirmation !== '确认失败关单' || !detail?.canConfirmFailure"
          @click="submit(true)"
          >确认失败关单</el-button
        >
      </template>
    </el-dialog>
  </el-card>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import {
  CaseApi,
  type CaseAction,
  type CaseCommand,
  type CaseDetail,
  type FailureClosure
} from '@/api/order/failure-closure'
import { hasPermission } from '@/directives/permission/hasPermi'

const props = defineProps<{ summary: FailureClosure }>()
const emit = defineEmits(['changed', 'open-supplier'])
const detail = ref<CaseDetail>()
const action = ref<CaseAction>()
const busy = ref(false)
const error = ref('')
const reason = ref('')
const confirmation = ref('')
const confirmVisible = ref(false)
let epoch = 0
let readVersion = 0
let poll: ReturnType<typeof setTimeout> | undefined
type ManualKind = 'manual' | 'same' | 'reroute'
type CommandKind = ManualKind | 'verify' | 'confirm'
const pending = ref<{ kind: CommandKind; command: CaseCommand; caseNo: string }>()
const manualOperations = [
  { kind: 'manual' as const, label: '人工确认失败', permission: 'manual-failure' },
  { kind: 'same' as const, label: '同供应商重新采购', permission: 'refulfill-same-supplier' },
  { kind: 'reroute' as const, label: '按当前路由重新采购', permission: 'refulfill-reroute' }
]
const manualKind = ref<ManualKind>('manual')
const manualVisible = ref(false)
const manualLabel = computed(
  () => manualOperations.find((item) => item.kind === manualKind.value)!.label
)
const history = ref<CaseAction[]>([])
const historyError = ref('')
// docs/superpowers/specs/2026-11-13-cardshop-aggregate-supplier-integration-design.md §6.3：
// 已识别的卡管单在刷新失败时也不能回退为人工处置；身份随页面代次清除。
const cardshopCase = ref(false)
const isCardshop = computed(
  () => cardshopCase.value || props.summary.canVerifyOriginalOrder != null
)
const observation = computed(() => detail.value ?? props.summary)
const canVerify = computed(() =>
  isCardshop.value ? detail.value?.canVerifyOriginalOrder === true : !!detail.value?.canVerify
)
const refundPending = computed(
  () =>
    observation.value.supplierOrderState === 'FAILED_FINAL' &&
    observation.value.supplierChargeState === 'REFUND_PENDING'
)
/** 直接分割整数字符串，超安全整数范围的分值也不丢精度。 */
const supplierMoney = (value?: string) => {
  if (value == null) return '未知'
  const padded = value.padStart(3, '0')
  return `${padded.slice(0, -2)}.${padded.slice(-2)}`
}
const pageNo = ref(1)
const pageSize = 10
const total = ref(0)
let historyVersion = 0
const allowed = (kind: ManualKind) =>
  !isCardshop.value &&
  !!detail.value?.[
    kind === 'manual'
      ? 'canManualFail'
      : kind === 'same'
        ? 'canRefulfillSameSupplier'
        : 'canRefulfillReroute'
  ]
const actionText = (row: CaseAction) => {
  const refulfill = row.commandType?.startsWith('REFULFILL_') || !!row.targetBOrderNo
  const status =
    row.executionStatus === 'SUCCEEDED'
      ? refulfill
        ? '新尝试已提交（不是采购成功）'
        : '本地命令已完成'
      : row.executionStatus === 'FAILED'
        ? '动作失败，原状态与资金以服务端为准'
        : row.executionStatus === 'UNKNOWN'
          ? '结果未知，本次资格已释放，可提交新的核实'
          : `执行结果 ${row.executionStatus}`
  return `${status}；${row.completionSummary || '无补充摘要'}`
}
function openManual(kind: ManualKind) {
  manualKind.value = kind
  confirmation.value = ''
  manualVisible.value = true
}
async function loadHistory() {
  const no = props.summary.caseNo
  if (!no || !hasPermission(['supply-chain:fulfillment-case:query'])) return
  const token = epoch,
    version = ++historyVersion
  try {
    const result = await CaseApi.actions(no, { pageNo: pageNo.value, pageSize })
    if (token !== epoch || version !== historyVersion) return
    history.value = result.list
    total.value = result.total
    historyError.value = ''
  } catch {
    if (token === epoch && version === historyVersion) {
      history.value = []
      historyError.value = '动作历史读取失败，请刷新；不表示没有历史。'
    }
  }
}
function changePage(page: number) {
  pageNo.value = page
  void loadHistory()
}
const money = (value?: number | null) => (value == null ? '未知' : (value / 100).toFixed(2))
const fundText = computed(() => {
  const fund = detail.value?.fundDisposition ?? props.summary.fundDisposition
  return !fund
    ? '未知（无预留快照）'
    : `仍冻结 ${money(fund.remainingAmount)} / 已扣款 ${money(fund.committedAmount)} / 已释放 ${money(fund.releasedAmount)} 元`
})
const active = (status?: string) =>
  ['RECEIVED', 'ACCEPTED', 'PENDING', 'STARTED', 'RUNNING'].includes(status || '')
/** UNKNOWN 是后端已释放活动意图的终结态（可提交新 actionNo），与 SUCCEEDED/FAILED 同样解除 pending 锁定。 */
const terminal = (status?: string) =>
  ['SUCCEEDED', 'FAILED', 'UNKNOWN'].includes(status || '')

/** 页面代次隔离所有读取与提交返回；不让旧订单、旧动作覆盖新页面。 */
async function refresh() {
  const no = props.summary.caseNo
  if (!no || !hasPermission(['supply-chain:fulfillment-case:query'])) return
  const token = epoch
  const readToken = ++readVersion
  try {
    const next = await CaseApi.detail(no)
    const actionNo = pending.value?.command.actionNo || next.latestActionNo
    const nextAction = actionNo ? await CaseApi.action(no, actionNo) : undefined
    if (token !== epoch || readToken !== readVersion) return
    detail.value = next
    cardshopCase.value = next.canVerifyOriginalOrder != null
    action.value = nextAction ?? action.value
    const completedPending =
      pending.value &&
      nextAction &&
      !active(nextAction.executionStatus) &&
      terminal(nextAction.executionStatus)
    if (completedPending) pending.value = undefined
    error.value = ''
    clearTimeout(poll)
    if (active(action.value?.executionStatus)) poll = setTimeout(refresh, 2000)
    await loadHistory()
    if (completedPending && token === epoch) emit('changed')
  } catch {
    if (token === epoch && readToken === readVersion) {
      detail.value = undefined
      error.value = '查询失败，操作资格未知，请刷新。'
    }
  }
}
async function submit(confirm: boolean) {
  if (busy.value || pending.value || !detail.value || !reason.value.trim()) return
  if (
    !Number.isSafeInteger(detail.value.caseVersion) ||
    !Number.isSafeInteger(detail.value.generation)
  )
    return
  if (!hasPermission([`supply-chain:fulfillment-case:${confirm ? 'confirm-failure' : 'verify'}`]))
    return
  if (
    confirm
      ? isCardshop.value ||
        !detail.value.canConfirmFailure ||
        !action.value ||
        confirmation.value !== '确认失败关单'
      : !canVerify.value
  )
    return
  pending.value = {
    kind: confirm ? 'confirm' : 'verify',
    caseNo: detail.value.caseNo,
    command: {
      actionNo: crypto.randomUUID().replaceAll('-', ''),
      expectedCaseVersion: detail.value.caseVersion,
      expectedGeneration: detail.value.generation,
      reason: reason.value.trim(),
      ...(confirm ? { verifyActionNo: action.value!.actionNo } : {})
    }
  }
  await sendPending()
}
async function submitManual() {
  const item = manualOperations.find((item) => item.kind === manualKind.value)!
  if (
    busy.value ||
    pending.value ||
    !detail.value ||
    !allowed(item.kind) ||
    !hasPermission([`supply-chain:fulfillment-case:${item.permission}`]) ||
    !reason.value.trim() ||
    confirmation.value !== item.label
  )
    return
  if (
    !Number.isSafeInteger(detail.value.caseVersion) ||
    !Number.isSafeInteger(detail.value.generation)
  )
    return
  pending.value = {
    kind: item.kind,
    caseNo: detail.value.caseNo,
    command: {
      actionNo: crypto.randomUUID().replaceAll('-', ''),
      expectedCaseVersion: detail.value.caseVersion,
      expectedGeneration: detail.value.generation,
      reason: reason.value.trim()
    }
  }
  await sendPending()
}
/** 网络未知保留完整请求指纹；先查原action，仍未知时只允许显式同号重放。设计 §8。 */
async function replay() {
  if (!pending.value || busy.value) return
  const token = epoch,
    original = pending.value
  busy.value = true
  try {
    const result = await CaseApi.action(original.caseNo, original.command.actionNo)
    if (token !== epoch) return
    action.value = result
    if (terminal(result.executionStatus)) {
      pending.value = undefined
      manualVisible.value = false
      confirmVisible.value = false
      await refresh()
      if (token === epoch) emit('changed')
      return
    }
    if (active(result.executionStatus)) {
      await refresh()
      return
    }
  } catch {
    if (token !== epoch) return
    error.value = '原命令查询仍未知，将沿用原编号与原参数重放。'
  } finally {
    if (token === epoch) busy.value = false
  }
  if (token === epoch && pending.value) await sendPending()
}
async function sendPending() {
  if (!pending.value || busy.value) return
  const token = epoch
  const { kind, command, caseNo: no } = pending.value
  busy.value = true
  try {
    const result = await (kind === 'verify'
      ? CaseApi.verify(no, command)
      : kind === 'confirm'
        ? CaseApi.confirmFailure(no, command)
        : kind === 'manual'
          ? CaseApi.manualFailure(no, command)
          : CaseApi.refulfill(no, {
              ...command,
              mode: kind === 'same' ? 'SAME_SUPPLIER' : 'REROUTE'
            }))
    if (token !== epoch) return
    action.value = result
    if (terminal(result.executionStatus)) pending.value = undefined
    confirmVisible.value = false
    manualVisible.value = false
    confirmation.value = ''
    await refresh()
    if (token === epoch) emit('changed')
  } catch {
    if (token === epoch) {
      manualVisible.value = false
      confirmVisible.value = false
      error.value = '命令结果未知或已被拒绝，请刷新核实结果；重试沿用原命令编号，不表示关单成功。'
    }
  } finally {
    if (token === epoch) busy.value = false
  }
}
watch(
  () => props.summary.caseNo,
  () => {
    epoch++
    clearTimeout(poll)
    cardshopCase.value = false
    detail.value = undefined
    action.value = undefined
    pending.value = undefined
    manualVisible.value = false
    history.value = []
    historyError.value = ''
    pageNo.value = 1
    total.value = 0
    busy.value = false
    reason.value = ''
    error.value = ''
    confirmation.value = ''
    confirmVisible.value = false
    void refresh()
  },
  { immediate: true }
)
onBeforeUnmount(() => {
  epoch++
  clearTimeout(poll)
})
</script>

<style scoped>
.failure-closure {
  overflow-wrap: anywhere;
}

.manual-buttons {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.action-history {
  padding: 8px 0;
  border-top: 1px solid var(--el-border-color);
}

.action-history pre {
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}

.failure-closure :deep(.el-button + .el-button) {
  margin-left: 0;
}

.failure-closure :deep(.el-descriptions__table) {
  table-layout: fixed;
}

@media (width <= 600px) {
  .failure-closure :deep(.el-descriptions__table tr) {
    display: grid;
    grid-template-columns: 100px minmax(0, 1fr);
  }
}
</style>
