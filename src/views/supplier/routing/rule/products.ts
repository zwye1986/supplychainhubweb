import { RoutingApi, type RouteProductScope, type RouteProductVO, type RouteRuleVO } from '@/api/routing'

export const getRuleProductScope = (rule: RouteRuleVO): RouteProductScope => ({
  distributorCodes: rule.distributorMode === 'SPECIFIED' ? rule.distributorCodes : undefined,
  projectCodes: rule.projectMode === 'SPECIFIED' ? rule.projectCodes : undefined,
  productTypeCodes: rule.productTypeMode === 'SPECIFIED' ? rule.productTypeCodes : undefined
})

export const resolveRuleProducts = async (
  rows: RouteProductVO[],
  rule: Pick<RouteRuleVO, 'ruleCode' | 'policyVersionId'>,
  isCurrent: () => boolean
) => {
  const missing = new Set(
    rows.filter((row) => !row.spuCode && !row.unavailableReason).map((row) => row.skuCode)
  )
  const matches = new Map<string, RouteProductVO>()
  const pageSize = 100
  let scanned = 0
  for (let pageNo = 1; missing.size && isCurrent(); pageNo++) {
    const data = await RoutingApi.getProducts(rule.ruleCode, {
      policyVersionId: rule.policyVersionId,
      pageNo,
      pageSize
    })
    if (!isCurrent()) return rows
    const products = data.list || []
    for (const product of products) {
      if (missing.delete(product.skuCode)) matches.set(product.skuCode, product)
    }
    scanned += products.length
    if (!products.length || scanned >= (data.total ?? 0)) break
  }
  return rows.map((row) => matches.get(row.skuCode) || row)
}
