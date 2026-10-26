import { ElMessageBox } from 'element-plus'
import { h } from 'vue'
import type { PricingPreview } from '@/api/product/types'
import { formatCentsYuan } from './money'

/**
 * 只消费后端试算事实，不在页面重算利润或阈值。MARGIN_HIDDEN 以未舍入的后端判定为准。
 * 设计见 supply-hub docs/superpowers/specs/2026-10-24-sku-shelf-and-commercial-offer-design.md#62-保存交互。
 */
export const pricingRiskLines = (rows: PricingPreview[]): string[] => rows.flatMap(row => {
  const missingCost = row.supplyPriceCents == null || row.supplyPriceCents <= 0
  const negative = !missingCost && row.distributionMarginPercent != null && row.distributionMarginPercent < 0
  const hidden = row.status === 'MARGIN_HIDDEN'
  if (!missingCost && !negative && !hidden && row.status === 'READY') return []
  const percent = (value?: number | null) => value == null ? '未设置' : `${value}%`
  const reason = missingCost ? '暂无可计算的有效供货价' : negative ? '负利润' : hidden ? '低于生效阈值' : row.unavailableReason || row.status
  return [`${row.platformSkuCode}：${reason}；成本 ${formatCentsYuan(row.supplyPriceCents)} 元，分销价 ${formatCentsYuan(row.distributionPriceCents)} 元，利润率 ${missingCost ? '不可计算' : percent(row.distributionMarginPercent)}，阈值 ${percent(row.effectiveHideThresholdPercent)}`]
})

/** 取消仅返回 false；试算/确认组件故障必须显式失败，不伪装成用户取消。 */
export async function confirmPricingRisk(rows: PricingPreview[], scope: string): Promise<boolean> {
  if (!Array.isArray(rows) || !rows.length || rows.some(row => !row?.platformSkuCode || !row.status)) {
    throw new Error('定价试算回执不完整，请刷新后重试')
  }
  const lines = pricingRiskLines(rows)
  if (!lines.length) return true
  try {
    await ElMessageBox.confirm(
      h('div', { style: 'white-space:pre-wrap;max-height:55vh;overflow-y:auto;overflow-wrap:anywhere' },
        `影响范围：${scope}\n${lines.join('\n')}\n保存成功不等于该范围可售；亏损货源不参与路由。不会因此修改平台 SKU 状态。`),
      '定价风险确认',
      { confirmButtonText: '仍然保存', cancelButtonText: '返回修改', type: 'warning',
        dangerouslyUseHTMLString: false, customClass: 'pricing-risk-confirm',
        closeOnClickModal: false }
    )
    return true
  } catch (error) {
    if (error === 'cancel' || error === 'close') return false
    throw error
  }
}

/** 锁后保存结果可与试算不同；独立提示，不能覆盖分销商/项目原有目录刷新回执。 */
export function notifySavedPricing(rows: PricingPreview[] | undefined, scope: string,
  message: { warning: (text: string) => void }) {
  if (!Array.isArray(rows) || !rows.length) {
    message.warning(`${scope}已返回保存回执，但缺少实际定价结果，请刷新核对价格及范围可售状态`)
    return
  }
  const lines = pricingRiskLines(rows)
  if (lines.length) message.warning(`${scope}已保存，锁后实际结果：${lines.join('；')}。保存不等于可售，亏损货源不参与路由`)
}
