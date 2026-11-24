import request from '@/config/axios'

/** 卡管原单观察；金额为整数字符串分，版本不转为 JS number。 */
export interface SupplierOrderObservation {
  supplierOrderState?: string
  supplierChargeState?: string
  chargedAmountFen?: string
  refundedAmountFen?: string
  supplierObservedVersion?: string
  supplierObservedAt?: string
  supplierPaymentRecordId?: string
  refundRecordId?: string
  canVerifyOriginalOrder?: boolean
}

/** 金额始终为分；缺失预留是未知，不是零。后端失败关单设计 §6/8。 */
export interface FailureClosure extends SupplierOrderObservation {
  caseNo?: string
  terminalReasonCode?: string
  terminalReasonNote?: string
  externalSupplierStatus?: string
  expectedSupplierSettlementAmount?: number | null
  reportedSupplierSettlementAmount?: number | null
  supplierSettlementDifferenceAmount?: number | null
  fundDisposition?: {
    remainingAmount: number
    committedAmount: number
    releasedAmount: number
  } | null
}
export interface CaseDetail extends FailureClosure {
  caseNo: string
  caseVersion: number
  generation: number
  reasonCode?: string
  orderNo: string
  bOrderNo: string
  /** 源尝试冻结身份，非当前供给配置。 */
  sourceSupplierId?: number | null
  sourceOfferId?: number | null
  sourceOfferVersionId?: number | null
  sourceConnectorVersionId?: number | null
  quantity?: number | null
  /** 平台单原冻结结算金额（分），不等于剩余资金预留。 */
  buyerSettlementAmount?: number | null
  latestActionNo?: string
  latestActionStatus?: string
  latestVerifyConclusion?: string
  canVerify: boolean
  canConfirmFailure: boolean
  canManualFail: boolean
  canRefulfillSameSupplier: boolean
  canRefulfillReroute: boolean
  manualFailUnavailableReason?: string
  refulfillSameSupplierUnavailableReason?: string
  refulfillRerouteUnavailableReason?: string
}
export interface CaseAction extends SupplierOrderObservation {
  actionNo: string
  commandType?: string
  bOrderId?: number
  operationNo?: string
  targetBOrderId?: number
  targetBOrderNo?: string
  targetSupplierId?: number | null
  targetBillno?: string
  targetOperationNo?: string
  targetRoutingRoundId?: number
  resolutionSource?: string
  resolutionSnapshotJson?: string
  completedAt?: string
  requestReason?: string
  actorId?: number
  executionStatus: string
  verifyConclusion?: string
  externalSupplierStatus?: string
  validNotCreatedCount?: number
  freshUntil?: string
  actualCaseVersion?: number
  actualGeneration?: number
  completionSummary?: string
}
export interface CaseCommand {
  actionNo: string
  expectedCaseVersion: number
  expectedGeneration: number
  reason: string
  verifyActionNo?: string
}
/** 线下命令不接受在线核实引用或客户端指定的资金、供应商、操作人。 */
export type ManualCaseCommand = Omit<CaseCommand, 'verifyActionNo'>
export type RefulfillMode = 'SAME_SUPPLIER' | 'REROUTE'
export interface CaseActionPage {
  list: CaseAction[]
  total: number
}
const path = (caseNo: string) => `/supply-chain/fulfillment-cases/${encodeURIComponent(caseNo)}`
export const CaseApi = {
  detail: (caseNo: string): Promise<CaseDetail> => request.get({ url: path(caseNo) }),
  actions: (
    caseNo: string,
    params: { pageNo: number; pageSize: number }
  ): Promise<CaseActionPage> => request.get({ url: `${path(caseNo)}/actions`, params }),
  manualFailure: (caseNo: string, data: ManualCaseCommand): Promise<CaseAction> =>
    request.post({ url: `${path(caseNo)}/manual-failure`, data }),
  refulfill: (
    caseNo: string,
    data: ManualCaseCommand & { mode: RefulfillMode }
  ): Promise<CaseAction> => request.post({ url: `${path(caseNo)}/refulfill`, data }),
  action: (caseNo: string, actionNo: string): Promise<CaseAction> =>
    request.get({ url: `${path(caseNo)}/actions/${encodeURIComponent(actionNo)}` }),
  verify: (caseNo: string, data: CaseCommand): Promise<CaseAction> =>
    request.post({ url: `${path(caseNo)}/verify`, data }),
  confirmFailure: (caseNo: string, data: CaseCommand): Promise<CaseAction> =>
    request.post({ url: `${path(caseNo)}/confirm-failure`, data })
}
