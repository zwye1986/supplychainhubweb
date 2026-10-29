import type { CardInfoVO, OrderCardAssetView } from './types'

const NOT_PROVIDED = '供应商未提供'
const INVALID_RESPONSE = '供应商有效期响应无效'

/**
 * 授权资产到页面值的唯一映射：主值与附加凭证均原样透传，不从内容猜测卡型。
 * 旧资产继续使用日期范围；链接仅作为文本交付，不访问供应商链接。
 * 设计：后端 docs/superpowers/specs/2026-10-29-huasheng-seven-card-delivery-design.md#5-授权查询与管理端交付。
 */
export function mapCardAsset(
  card: OrderCardAssetView,
  formatDateTime: (value?: string | null) => string | undefined
): CardInfoVO {
  let expireTime: string
  switch (card.validTimeState) {
    case 'VALUE':
      if (typeof card.validTimeRaw !== 'string') throw new Error(INVALID_RESPONSE)
      expireTime = card.validTimeRaw === '' ? NOT_PROVIDED : card.validTimeRaw
      break
    case 'ABSENT':
    case 'NULL':
      if (card.validTimeRaw != null) throw new Error(INVALID_RESPONSE)
      expireTime = NOT_PROVIDED
      break
    case undefined:
    case null:
      if (card.validTimeRaw != null) throw new Error(INVALID_RESPONSE)
      expireTime = [formatDateTime(card.validFrom), formatDateTime(card.validUntil)]
        .filter(Boolean)
        .join(' ~ ')
      break
    default:
      throw new Error(INVALID_RESPONSE)
  }
  return {
    cardNo: card.cardCode,
    password: card.cardSecret,
    supplierCardType: card.supplierCardType,
    checkCode: card.checkCode,
    urlPass: card.urlPass,
    expireTime
  }
}
