import { ProductApi, type PlatformSkuBatchPricingReqVO } from '@/api/product'
import { DistributorApi, type BuyerProductCreatePricingReqVO, type BuyerProductListItem } from '@/api/supplier/distribution'
import { readBuyerPricingEditSnapshot, buildBuyerPricingEditPayload, createBuyerPricingEditForm } from '../distributor/detail/distributionPrice'

/**
 * 尚未关联时没有 BPD / PLT，不能先写关联再确认风险（取消将无法无副作用返回）。
 * 这里只组合规则，不计算价格：分销新增以平台详情为父配置调用真实平台试算；项目新增将本行
 * 项目覆盖叠加到父 BPD 原始配置，再调用真实分销商试算。两者保存仍由后端锁后重新合并计算。
 * 设计见 supply-hub docs/superpowers/specs/2026-10-24-sku-shelf-and-commercial-offer-design.md#62-保存交互。
 */
export async function previewBuyerSelection(platformSkuCode: string, pricing: BuyerProductCreatePricingReqVO) {
  const parent = await ProductApi.getSkuPricing(platformSkuCode)
  const distributionRule = pricing.distributionInherited === false ? pricing.distributionRule : parent.distributionRule
  const salesRule = pricing.salesInherited === false ? pricing.salesRule : parent.salesRule
  const serviceFeeRule = pricing.serviceFeeInherited === false ? pricing.serviceFeeRule : parent.serviceFeeRule
  const tax = pricing.taxInherited === false ? pricing : parent.taxMetadata
  if (!distributionRule || !salesRule || !serviceFeeRule || tax?.taxIncluded == null) {
    throw new Error(`${platformSkuCode} 父级定价配置不完整，无法试算，请刷新商品默认定价`)
  }
  // 分销 DTO 的枚举字段目前声明为 string，实际与平台 DTO 使用同一通用定价线协议。
  const payload = {
    platformSkuCodes: [platformSkuCode], distributionRule, salesRule, serviceFeeRule,
    taxIncluded: tax.taxIncluded,
    taxRateCode: tax.taxIncluded ? tax.taxRateCode || '' : 'NON_TAXABLE',
    distributionHideThresholdPercent: pricing.hideInherited === false ? pricing.distributionHideThresholdPercent : parent.hideRule?.distributionThresholdPercent,
    salesHideThresholdPercent: pricing.hideInherited === false ? pricing.salesHideThresholdPercent : parent.hideRule?.salesThresholdPercent
  } as PlatformSkuBatchPricingReqVO
  return await ProductApi.previewSkuPricing(payload)
}

export async function previewProjectSelection(buyerCode: string, row: BuyerProductListItem,
  pricing?: BuyerProductCreatePricingReqVO) {
  const snapshot = readBuyerPricingEditSnapshot(row)
  if (!snapshot || !row.buyerProductCode) {
    throw new Error(`${row.platformSkuCode} 分销商定价配置不完整，无法试算，请刷新列表`)
  }
  const payload = buildBuyerPricingEditPayload(row.buyerProductCode, createBuyerPricingEditForm(snapshot), snapshot)
  if (pricing) {
    for (const group of ['distribution', 'sales', 'serviceFee'] as const) {
      if (pricing[`${group}Inherited`] === false) {
        Object.assign(payload, { [`${group}Inherited`]: false, [`${group}Rule`]: pricing[`${group}Rule`] })
      }
    }
    if (pricing.hideInherited === false) Object.assign(payload, {
      hideInherited: false, distributionHideThresholdPercent: pricing.distributionHideThresholdPercent,
      salesHideThresholdPercent: pricing.salesHideThresholdPercent
    })
    if (pricing.taxInherited === false) Object.assign(payload, {
      taxInherited: false, taxIncluded: pricing.taxIncluded,
      taxRateCode: pricing.taxIncluded ? pricing.taxRateCode : 'NON_TAXABLE'
    })
  }
  return await DistributorApi.previewBuyerProductPricing(buyerCode, payload)
}
