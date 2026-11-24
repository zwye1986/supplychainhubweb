import type {
  CaseAction,
  CaseCommand,
  CaseDetail,
  RefulfillMode
} from '../../src/api/order/failure-closure'

// 卡管样例只包含安全观察，不含凭据或资产；所有API仍在浏览器内执行。
export const cardshopSamples: Record<string, Partial<CaseDetail>> = {
  'cardshop-pending': {
    canVerifyOriginalOrder: true,
    supplierOrderState: 'FAILED_FINAL',
    supplierChargeState: 'REFUND_PENDING',
    chargedAmountFen: '900719925474099301',
    refundedAmountFen: '0',
    supplierPaymentRecordId: 'PAY_FIXTURE',
    supplierObservedVersion: '9007199254740993123',
    supplierObservedAt: '2026-11-15T10:00:00+08:00'
  },
  'cardshop-refunded': {
    canVerifyOriginalOrder: false,
    supplierOrderState: 'FAILED_FINAL',
    supplierChargeState: 'REFUNDED',
    chargedAmountFen: '2002',
    refundedAmountFen: '2002',
    supplierPaymentRecordId: 'PAY_FIXTURE',
    refundRecordId: 'REFUND_FIXTURE',
    supplierObservedVersion: '12',
    supplierObservedAt: '2026-11-15T10:05:00+08:00',
    fundDisposition: { remainingAmount: 0, committedAmount: 0, releasedAmount: 2002 }
  },
  'cardshop-unknown': { canVerifyOriginalOrder: true, fundDisposition: null }
}
export const fixtureCalls: { method: string; no: string; data: CaseCommand }[] = []
export const hasPermission = (permissions: string[]) =>
  new URLSearchParams(location.search).get('permission') !== 'query' ||
  permissions.every((p) => p.endsWith(':query'))
const records = new Map<string, CaseAction[]>()
const closed = new Set<string>()
const history = (no: string) => records.get(no) || []
const save = (no: string, action: CaseAction) => {
  records.set(no, [action, ...history(no)])
  return action
}
export const CaseApi = {
  detail: async (caseNo: string): Promise<CaseDetail> => {
    const readonly = ['historical', 'cancelled'].includes(caseNo) || closed.has(caseNo)
    return {
      caseNo,
      caseVersion: 2,
      generation: 3,
      orderNo: 'SO_FIXTURE',
      bOrderNo: 'BO_FIXTURE',
      sourceSupplierId: 101,
      sourceOfferId: 201,
      sourceOfferVersionId: 301,
      sourceConnectorVersionId: 401,
      quantity: 1,
      buyerSettlementAmount: 2750,
      canVerify: !readonly,
      canConfirmFailure: caseNo === 'confirmable' && !readonly,
      canManualFail: !readonly,
      canRefulfillSameSupplier: !readonly,
      canRefulfillReroute: !readonly,
      manualFailUnavailableReason: readonly ? '历史非活动尝试只读，不能操作当前新尝试' : undefined,
      refulfillSameSupplierUnavailableReason: readonly ? '原尝试已结束' : undefined,
      refulfillRerouteUnavailableReason: readonly ? '原尝试已结束' : undefined,
      latestActionNo:
        history(caseNo)[0]?.actionNo ||
        (['verifying', 'confirmable'].includes(caseNo) ? caseNo : undefined),
      fundDisposition: {
        remainingAmount:
          closed.has(caseNo) && history(caseNo)[0]?.commandType === 'OFFLINE_CONFIRM_FAILURE'
            ? 0
            : 2002,
        committedAmount: 0,
        releasedAmount:
          closed.has(caseNo) && history(caseNo)[0]?.commandType === 'OFFLINE_CONFIRM_FAILURE'
            ? 2002
            : 0
      },
      ...cardshopSamples[caseNo]
    }
  },
  actions: async (caseNo: string, { pageNo, pageSize }: { pageNo: number; pageSize: number }) => {
    const rows: CaseAction[] = cardshopSamples[caseNo]
      ? history(caseNo)
      : [
          ...history(caseNo),
          ...Array.from({ length: 23 }, (_, i) => ({
            actionNo: `OLD_${i + 1}`,
            commandType: 'VERIFY_ORIGIN',
            executionStatus: 'SUCCEEDED',
            externalSupplierStatus: 'SUCCESS',
            completionSummary: '仅供应商观察，不代表本地已交付',
            requestReason: '历史核实',
            actorId: 7
          }))
        ]
    return { list: rows.slice((pageNo - 1) * pageSize, pageNo * pageSize), total: rows.length }
  },
  action: async (caseNo: string, actionNo: string): Promise<CaseAction> =>
    history(caseNo).find((a) => a.actionNo === actionNo) || {
      actionNo,
      commandType: 'VERIFY_ORIGIN',
      executionStatus: actionNo === 'verifying' ? 'STARTED' : 'SUCCEEDED',
      externalSupplierStatus: 'CANCEL',
      verifyConclusion: 'TRUSTED_FAILURE',
      completionSummary: '仅 fixture；未调用真实供应商'
    },
  verify: async (no: string, data: CaseCommand) => {
    fixtureCalls.push({ method: 'verify', no, data })
    return save(no, {
      actionNo: data.actionNo,
      commandType: 'VERIFY_ORIGIN',
      executionStatus: 'SUCCEEDED',
      externalSupplierStatus: 'CANCEL',
      verifyConclusion: cardshopSamples[no] ? 'SUPPLIER_REFUND_PENDING' : 'TRUSTED_FAILURE',
      completionSummary: cardshopSamples[no]
        ? '仅查询原单，未重新下单；fixture未调用真实供应商'
        : undefined
    })
  },
  confirmFailure: async (no: string, data: CaseCommand) => {
    closed.add(no)
    return save(no, {
      actionNo: data.actionNo,
      commandType: 'CONFIRM_FAILURE',
      executionStatus: 'SUCCEEDED'
    })
  },
  manualFailure: async (no: string, data: CaseCommand) => {
    closed.add(no)
    return save(no, {
      actionNo: data.actionNo,
      commandType: 'OFFLINE_CONFIRM_FAILURE',
      executionStatus: 'SUCCEEDED',
      resolutionSource: 'OFFLINE',
      requestReason: data.reason,
      actorId: 7,
      completedAt: '2026-11-13 12:00:00',
      externalSupplierStatus: 'SUCCESS',
      resolutionSnapshotJson: JSON.stringify({
        before: { reservedCents: 2002 },
        after: { releasedCents: 2002 }
      }),
      completionSummary: '本地失败已完成，释放20.02元；不代表供应商退款'
    })
  },
  refulfill: async (no: string, data: CaseCommand & { mode: RefulfillMode }) => {
    const failed = data.mode === 'REROUTE'
    if (!failed) closed.add(no)
    return save(no, {
      actionNo: data.actionNo,
      commandType: `REFULFILL_${data.mode}`,
      executionStatus: failed ? 'FAILED' : 'SUCCEEDED',
      requestReason: data.reason,
      actorId: 7,
      resolutionSource: 'OFFLINE',
      externalSupplierStatus: 'SUCCESS',
      targetBOrderNo: failed ? undefined : 'BO_NEW_FIXTURE',
      targetSupplierId: failed ? undefined : 101,
      targetBillno: failed ? undefined : 'BILL_NEW_FIXTURE',
      completionSummary: failed
        ? '无合格候选：采购成本高于原冻结结算价，原单保持人工态和原冻结'
        : '原供应商ID 101的新尝试已提交，资金仍冻结20.02元',
      resolutionSnapshotJson: JSON.stringify({
        before: { reservedCents: 2002 },
        after: { reservedCents: 2002 }
      })
    })
  }
}
