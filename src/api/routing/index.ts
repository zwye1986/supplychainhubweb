import request from '@/config/axios'
import qs from 'qs'
import type {
  RouteProductPageParam,
  RouteProductVO,
  RouteRulePageParam,
  RouteRuleProductsPageParam,
  RouteRuleProductsVO,
  RouteRuleSaveParam,
  RouteRuleStatus,
  RouteRuleVO
} from './types'

export type {
  RouteMode,
  RoutePriorityVO,
  RouteProductPageParam,
  RouteProductScope,
  RouteProductVO,
  RouteRulePageParam,
  RouteRuleProductsPageParam,
  RouteRuleProductsVO,
  RouteRuleSaveParam,
  RouteRuleStatus,
  RouteRuleVO,
  RouteStrategy,
  RouteWeightVO,
  RoutingProductOptionsParam,
  RoutingProductVO,
  RoutingRuleProductsParam,
  RoutingRuleProductsVO,
  ScopeMode
} from './types'

const compactList = (list?: string[]) => {
  const values = (list || []).map((item) => String(item || '').trim()).filter(Boolean)
  return values.length ? values : undefined
}

const buildPageQuery = (params: RouteRulePageParam) => {
  const query: Record<string, unknown> = {
    pageNo: params.pageNo || 1,
    pageSize: Math.min(params.pageSize || 10, 100)
  }
  if (params.name?.trim()) query.name = params.name.trim()
  if (params.routeMode) query.routeMode = params.routeMode
  const distributorCodes = compactList(params.distributorCodes)
  if (distributorCodes) query.distributorCodes = distributorCodes
  const projectCodes = compactList(params.projectCodes)
  if (projectCodes) query.projectCodes = projectCodes
  const productTypeCodes = compactList(params.productTypeCodes)
  if (productTypeCodes) query.productTypeCodes = productTypeCodes
  const supplierCodes = compactList(params.supplierCodes)
  if (supplierCodes) query.supplierCodes = supplierCodes
  if (params.routeMode) query.routeMode = params.routeMode
  if (params.status) query.status = params.status
  const updaters = compactList(params.updaters)
  if (updaters) query.updaters = updaters
  if (params.updateFrom) query.updateFrom = params.updateFrom
  if (params.updateTo) query.updateTo = params.updateTo
  return query
}

const serializeQuery = (query: Record<string, unknown>) =>
  qs.stringify(query, { arrayFormat: 'repeat', skipNulls: true, allowDots: true })

/** 保存时只提交接口字段，名称类回显字段由服务端返回 */
const toSaveBody = (data: RouteRuleSaveParam) => ({
  name: data.name?.trim(),
  skuCodes: data.skuCodes,
  distributorMode: data.distributorMode,
  distributorCodes: data.distributorCodes || [],
  projectMode: data.projectMode,
  projectCodes: data.projectCodes || [],
  productTypeMode: data.productTypeMode,
  productTypeCodes: data.productTypeCodes || [],
  skuCodes: [...new Set(compactList(data.skuCodes))],
  routeMode: data.routeMode,
  supplierMode: data.routeMode === 'FIXED' ? 'SPECIFIED' : data.supplierMode,
  supplierCodes:
    data.routeMode === 'FIXED'
      ? data.primarySupplierCode
        ? [data.primarySupplierCode]
        : []
      : data.supplierMode === 'SPECIFIED'
        ? data.supplierCodes || []
        : [],
  primarySupplierCode: data.routeMode === 'FIXED' ? data.primarySupplierCode : undefined,
  status: data.status,
  priorities: data.priorities.map((item) => ({
    id: item.strategy,
    strategy: item.strategy
  })),
  weights: data.weights,
  maxSupplyPriceCents: data.maxSupplyPriceCents
})

export const RoutingApi = {
  /** 查询可配置 SKU 目录；配置资格不代表当前可履约。 */
  getProductOptions: async (params: RoutingProductOptionsParam) => {
    return await request.get<{ list: RoutingProductVO[]; total: number }>({
      url: '/supply-chain/routing-rules/product-options',
      params: {
        pageNo: params.pageNo || 1,
        pageSize: params.pageSize || 20,
        distributorCodes: compactList(params.distributorCodes),
        projectCodes: compactList(params.projectCodes),
        productTypeCodes: compactList(params.productTypeCodes),
        keyword: params.keyword?.trim() || undefined
      },
      paramsSerializer: serializeQuery
    })
  },
  /** 固定版本关联集合；展示字段为当前商品投影，不是历史快照。 */
  getProducts: async (ruleCode: string, params: RoutingRuleProductsParam) => {
    return await request.get<RoutingRuleProductsVO>({
      url: `/supply-chain/routing-rules/${encodeURIComponent(ruleCode)}/products`,
      params: { ...params, pageNo: params.pageNo || 1, pageSize: params.pageSize || 20 },
      paramsSerializer: serializeQuery
    })
  },
  /** 分页查询当前生效的标准商品路由规则 */
  getPage: async (params: RouteRulePageParam) => {
    return await request.get<{ list: RouteRuleVO[]; total: number }>({
      url: '/supply-chain/routing-rules',
      headersType: 'application/x-www-form-urlencoded',
      params: buildPageQuery(params),
      paramsSerializer: serializeQuery
    })
  },
  /** 分页查询可配置的平台 SKU */
  getProductOptions: (params: RouteProductPageParam) =>
    request.get<{ list: RouteProductVO[]; total: number }>({
      url: '/supply-chain/routing-rules/product-options',
      headersType: 'application/x-www-form-urlencoded',
      params: {
        distributorCodes: compactList(params.distributorCodes),
        projectCodes: compactList(params.projectCodes),
        productTypeCodes: compactList(params.productTypeCodes),
        keyword: params.keyword?.trim() || undefined,
        pageNo: params.pageNo,
        pageSize: params.pageSize
      },
      paramsSerializer: serializeQuery
    }),
  /** 分页查询已发布版本中规则已配置的 SKU */
  getProducts: (ruleCode: string, params: RouteRuleProductsPageParam) =>
    request.get<RouteRuleProductsVO>({
      url: `/supply-chain/routing-rules/${encodeURIComponent(ruleCode)}/products`,
      headersType: 'application/x-www-form-urlencoded',
      params
    }),
  /** 查询当前生效版本内的一条规则 */
  get: async (ruleCode: string) => {
    return await request.get<RouteRuleDetailVO>({
      url: `/supply-chain/routing-rules/${encodeURIComponent(ruleCode)}`
    })
  },
  /** 新增路由规则，忽略 body.ruleCode */
  create: async (data: RouteRuleSaveParam) => {
    return await request.post<RouteRuleVO>({
      url: '/supply-chain/routing-rules',
      data: toSaveBody(data)
    })
  },
  /** 编辑路由规则，ruleCode 须与路径一致 */
  update: async (ruleCode: string, data: RouteRuleSaveParam) => {
    return await request.put<RouteRuleVO>({
      url: `/supply-chain/routing-rules/${encodeURIComponent(ruleCode)}`,
      data: { ...toSaveBody(data), ruleCode }
    })
  },
  /** 删除路由规则并立即补丁发布 */
  delete: async (ruleCode: string) => {
    return await request.delete<boolean>({
      url: `/supply-chain/routing-rules/${encodeURIComponent(ruleCode)}`
    })
  },
  /** 启停路由规则：ENABLED 启用 / DISABLED 停用 */
  changeStatus: async (ruleCode: string, status: RouteRuleStatus) => {
    return await request.put<RouteRuleVO>({
      url: `/supply-chain/routing-rules/${encodeURIComponent(ruleCode)}/status`,
      data: { status }
    })
  }
}
