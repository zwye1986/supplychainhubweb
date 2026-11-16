import type { SuggestedSalePriceRule, SuggestedSalePriceStatus } from '@/api/product/types'

export type RouteMode = 'AUTO' | 'FIXED'
export type ScopeMode = 'ALL' | 'SPECIFIED'
export type RouteStrategy = 'STABLE' | 'PRICE' | 'COMPOSITE'
export type RouteRuleStatus = 'ENABLED' | 'DISABLED'

export interface RoutePriorityVO {
  id: string
  strategy: RouteStrategy
}

export interface RouteWeightVO {
  stability: number
  price: number
  timeliness: number
}

export interface RouteRuleVO {
  ruleCode: string
  name: string
  policyVersionId: number
  productMode: ScopeMode
  /** 指定 SKU 去重数量；ALL 为 null。 */
  productCount: number | null
  protectedRule?: boolean
  distributorMode: ScopeMode
  distributorCodes?: string[]
  distributorNames?: string[]
  projectMode: ScopeMode
  projectCodes?: string[]
  projectNames?: string[]
  productTypeMode: ScopeMode
  productTypeCodes?: string[]
  productTypeNames?: string[]
  routeMode: RouteMode
  supplierMode: ScopeMode
  supplierCodes?: string[]
  supplierNames?: string[]
  primarySupplierCode?: string
  primarySupplierName?: string
  priorities: RoutePriorityVO[]
  weights: RouteWeightVO
  status: RouteRuleStatus
  updater?: string
  updateTime?: string
}

/** 详情完整身份集合不能由商品展示分页重建。 */
export interface RouteRuleDetailVO extends RouteRuleVO {
  skuCodes: string[]
}

export interface RouteRulePageParam {
  pageNo?: number
  pageSize?: number
  name?: string
  routeMode?: RouteMode
  distributorCodes?: string[]
  projectCodes?: string[]
  productTypeCodes?: string[]
  supplierCodes?: string[]
  routeMode?: RouteMode
  status?: RouteRuleStatus
  updaters?: string[]
  updateFrom?: string
  updateTo?: string
}

export interface RoutingProductOptionsParam {
  distributorCodes?: string[]
  projectCodes?: string[]
  productTypeCodes?: string[]
  keyword?: string
  pageNo?: number
  pageSize?: number
}

export interface RoutingRuleProductsParam {
  policyVersionId?: number
  pageNo?: number
  pageSize?: number
}

/** catalog 当前商品投影；金额单位为分，缺失 SKU 仅保留身份，其它字段为 null。 */
export interface RoutingProductVO {
  skuCode: string
  skuName: string | null
  spuCode: string | null
  spuName: string | null
  coverUrl: string | null
  productType: string | null
  productTypeName: string | null
  primaryCategoryName: string | null
  brandName: string | null
  marketPrice: number | null
  suggestedSalePrice: number | null
  suggestedSalePriceRule: SuggestedSalePriceRule | null
  suggestedSalePriceStatus: SuggestedSalePriceStatus | null
  suggestedSalePriceUnavailableReason: string | null
  totalInventory: number | null
  fulfillmentType: string | null
  fulfillmentTypeDisplay: string | null
  status: string | null
  unavailableReason:
    'SKU_DRAFT' | 'SKU_INACTIVE' | 'SKU_ARCHIVED' | 'SKU_MISSING' | 'SPU_UNAVAILABLE' | null
}

export interface RoutingRuleProductsVO {
  ruleCode: string
  policyVersionId: number
  productMode: ScopeMode
  /** ALL 不展开全库，total 为 null、list 为空。 */
  total: number | null
  list: RoutingProductVO[]
}
