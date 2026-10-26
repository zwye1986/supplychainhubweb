/**
 * SKU 是唯一平台销售状态；下架原因只展示后端事实，不从利润或技术诊断推断。
 * 设计见 supply-hub docs/superpowers/specs/2026-10-24-sku-shelf-and-commercial-offer-design.md#3-状态所有权与共同不变量。
 */
export const SKU_STATUS = { DRAFT: 0, ACTIVE: 10, INACTIVE: 20, ARCHIVED: 90 } as const
export const skuStatusLabel = (status?: number | null) =>
  status == null ? '-' : ({ 0: '草稿', 10: '已上架', 20: '已下架', 90: '已归档' }[status] || '-')

export const formatSkuUnshelve = (mode?: string | null, reason?: string | null) => {
  const modes: Record<string, string> = { MANUAL_UNSHELVE: '人工下架', SYSTEM_UNSHELVE: '系统下架' }
  const reasons: Record<string, string> = {
    MANUAL_UNSHELVE: '人工下架', MANUAL: '人工下架', NO_NORMAL_SUPPLIER: '无正常合作供应商',
    LEGACY_PARENT_BLOCKED: '历史父级阻断'
  }
  return [modes[mode || ''] || mode, reasons[reason || ''] || reason].filter(Boolean).join(' / ') || '-'
}
