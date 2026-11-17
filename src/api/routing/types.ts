import type { SuggestedSalePriceView } from '@/api/product/types'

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
  updateTime?: string | number
  productMode?: ScopeMode
  skuCodes?: string[]
  policyVersionId?: number
  productCount?: number | null
}

export interface RouteRulePageParam {
  pageNo?: number
  pageSize?: number
  name?: string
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

export type RouteProductScope = Pick<
  RouteRulePageParam,
  'distributorCodes' | 'projectCodes' | 'productTypeCodes'
>

export interface RouteProductPageParam extends RouteProductScope {
  keyword?: string
  pageNo?: number
  pageSize?: number
}

export interface RouteProductVO extends SuggestedSalePriceView {
  skuCode: string
  skuName?: string
  spuCode?: string
  spuName?: string
  coverUrl?: string
  productType?: string
  productTypeName?: string
  primaryCategoryName?: string
  brandName?: string
  marketPrice?: number | null
  totalInventory?: number | null
  fulfillmentType?: string
  fulfillmentTypeDisplay?: string
  status?: number | string | null
  unavailableReason?: 'SKU_DRAFT' | 'SKU_INACTIVE' | 'SKU_ARCHIVED' | 'SKU_MISSING' | 'SPU_UNAVAILABLE' | null
}

export interface RouteRuleProductsPageParam {
  policyVersionId?: number
  pageNo?: number
  pageSize?: number
}

export interface RouteRuleProductsVO {
  ruleCode: string
  policyVersionId: number
  productMode: ScopeMode
  total: number | null
  list: RouteProductVO[]
}

export type RouteRuleSaveParam = Pick<RouteRuleVO, 'name' | 'routeMode' | 'priorities'> &
  Partial<
    Pick<
      RouteRuleVO,
      | 'ruleCode'
      | 'distributorMode'
      | 'distributorCodes'
      | 'projectMode'
      | 'projectCodes'
      | 'productTypeMode'
      | 'productTypeCodes'
      | 'skuCodes'
      | 'primarySupplierCode'
      | 'supplierCodes'
      | 'supplierMode'
      | 'status'
      | 'weights'
    >
  > & { maxSupplyPriceCents?: number | null }
