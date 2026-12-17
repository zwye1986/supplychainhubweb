import request from '@/config/axios'
import qs from 'qs'

export const FIXED_OFFER_PRICE_MODE = 'FIXED'

export type {
  SupplierContactVO,
  SupplierSupplyConfigVO,
  SupplierInvoiceVO,
  InvoiceSaveReqVO,
  SupplierInvoiceView,
  SupplierProductVO,
  SupplierVO,
  SupplierSaveReqVO,
  ChangeStatusReqVO,
  SupplierPageParam,
  PlatformSkuVO,
  SupplyScopeView,
  SupplierSupplyScopeDO,
  SaveScopesReqVO,
  ScopeReqVO,
  OfferListItem,
  OfferFormItem,
  OfferPageParam,
  OfferItemsReqVO,
  DraftReqVO,
  PatchOfferReqVO,
  ListOnShelfReqVO,
  OfferPublishResult,
  FulfillmentScoreSaveReqVO,
  ScoreUpdateResult,
  NamedRef,
  NamedRefOrCode
} from './types'

import type {
  ChangeStatusReqVO,
  DraftReqVO,
  OfferItemsReqVO,
  OfferListItem,
  OfferPageParam,
  PatchOfferReqVO,
  ListOnShelfReqVO,
  OfferPublishResult,
  FulfillmentScoreSaveReqVO,
  ScoreUpdateResult,
  SaveScopesReqVO,
  InvoiceSaveReqVO,
  SupplierInvoiceView,
  SupplierPageParam,
  SupplierProductVO,
  SupplierSaveReqVO,
  SupplierSupplyConfigVO,
  SupplyScopeView
} from './types'

export const SupplierApi = {
  getSupplierPage: async (params: SupplierPageParam = {}) => {
    const query: Record<string, unknown> = {
      pageNo: params.pageNo ?? 1,
      pageSize: params.pageSize ?? 20
    }
    if (params.supplierName?.trim()) query.supplierName = params.supplierName.trim()
    if (params.supplierCode?.trim()) query.supplierCode = params.supplierCode.trim()
    for (const key of ['sellableCategories', 'supplyModes', 'status'] as const) {
      const values = params[key]?.filter((value) => value != null && value !== '')
      if (values?.length) query[key] = values
    }
    // 日期按 Asia/Shanghai 本地时间原样提交，不做 ISO/UTC 转换。
    if (params.updatedFrom) query.updatedFrom = params.updatedFrom
    if (params.updatedTo) query.updatedTo = params.updatedTo
    if (params.view) query.view = params.view
    return await request.get({
      url: '/supply-chain/suppliers',
      params: query,
      paramsSerializer: (query: Record<string, unknown>) =>
        qs.stringify(query, { arrayFormat: 'repeat', skipNulls: true })
    })
  },

  /** 获取正常供应商名称列表（view=simple，字段 supplierCode / supplierName） */
  getSupplierNameList: async (queryParams: any) => {
    return await request.get({
      url: '/supply-chain/suppliers',
      params: queryParams
    })
  },

  /** 供应商详情（身份用 supplierCode） */
  getSupplier: async (supplierCode: string) => {
    return await request.get({ url: `/supply-chain/suppliers/${supplierCode}` })
  },

  /** 新增供应商（含期初） */
  createSupplier: async (data: SupplierSaveReqVO) => {
    return await request.post({ url: '/supply-chain/suppliers', data })
  },

  /** 编辑供应商档案；openingBalanceCents 可设置当前账户余额，省略则不修改余额 */
  updateSupplier: async (supplierCode: string, data: SupplierSaveReqVO) => {
    return await request.put({ url: `/supply-chain/suppliers/${supplierCode}`, data })
  },

  deleteSupplier: async (id: number) => {
    return await request.delete({ url: '/scm/supplier/delete?id=' + id })
  },

  /** 变更合作状态：PUT /suppliers/{supplierCode}/status */
  updateSupplierStatus: async (supplierCode: string, targetStatus: string) => {
    const data: ChangeStatusReqVO = { targetStatus }
    return await request.put({
      url: `/supply-chain/suppliers/${supplierCode}/status`,
      data
    })
  },

  /** 批量暂停或恢复：PUT /suppliers/status/batch（status 仅 ACTIVE / SUSPENDED） */
  batchUpdateSupplierStatus: async (supplierCodes: string[], status: string) => {
    return await request.put({
      url: '/supply-chain/suppliers/status/batch',
      data: { supplierCodes, status }
    })
  },

  exportSupplier: async (params: any) => {
    return await request.download({ url: '/scm/supplier/export-excel', params })
  },

  /** 查询开票信息：GET /suppliers/{supplierCode}/invoice
   *  无开票行时后端用档案预填返回且不落库；已保存行明文回传。不回写档案。
   */
  getInvoice: async (supplierCode: string) => {
    return await request.get<SupplierInvoiceView>({
      url: `/supply-chain/suppliers/${supplierCode}/invoice`
    })
  },

  /** 保存开票信息：PUT /suppliers/{supplierCode}/invoice（upsert，开户账号明文存储） */
  saveInvoice: async (supplierCode: string, data: InvoiceSaveReqVO) => {
    return await request.put<SupplierInvoiceView>({
      url: `/supply-chain/suppliers/${supplierCode}/invoice`,
      data
    })
  },

  /** 查询供货配置：GET /suppliers/{supplierCode}/supply-scopes */
  getSupplyScopes: async (supplierCode: string) => {
    return await request.get<SupplyScopeView[]>({
      url: `/supply-chain/suppliers/${supplierCode}/supply-scopes`
    })
  },

  getSupplyConfigList: async (supplierId: number) => {
    return await request.get({ url: '/scm/supplier/supply-config/list?supplierId=' + supplierId })
  },

  /** 保存供货配置：PUT /suppliers/{supplierCode}/supply-scopes（全量替换） */
  saveSupplyScopes: async (supplierCode: string, data: SaveScopesReqVO) => {
    return await request.put<boolean>({
      url: `/supply-chain/suppliers/${supplierCode}/supply-scopes`,
      data
    })
  },

  saveSupplyConfigs: async (supplierId: number, configs: SupplierSupplyConfigVO[]) => {
    return await request.post({
      url: '/scm/supplier/supply-config/save',
      data: { supplierId, configs }
    })
  },

  /** 合作商品列表：GET /suppliers/{supplierCode}/offers */
  getOfferPage: async (supplierCode: string, params?: OfferPageParam) => {
    return await request.get<{ list: OfferListItem[]; total: number }>({
      url: `/supply-chain/suppliers/${supplierCode}/offers`,
      params
    })
  },

  /** 批量新增合作商品：报价与履约版本一起保存，已下架 SKU 仍需手动上架。 */
  createOffers: async (supplierCode: string, data: OfferItemsReqVO) => {
    return await request.post<string[]>({
      url: `/supply-chain/suppliers/${supplierCode}/offers`,
      data
    })
  },

  /** 改价成功即就绪，不提交评分；仅逐条批量改价选择保留业务拒绝的结构化数据。 */
  updateOffer: async (
    supplierCode: string,
    offerNo: string,
    data: DraftReqVO,
    options?: { retainBusinessError: true }
  ) => {
    return await request.put<boolean>({
      url: `/supply-chain/suppliers/${supplierCode}/offers/${offerNo}`,
      data,
      ...options
    })
  },

  /** 保存履约能力评分：PUT /suppliers/{supplierCode}/fulfillment-scores */
  saveFulfillmentScores: async (supplierCode: string, data: FulfillmentScoreSaveReqVO) => {
    return await request.put<ScoreUpdateResult>({
      url: `/supply-chain/suppliers/${supplierCode}/fulfillment-scores`,
      data
    })
  },

  /** 移除合作商品：DELETE /suppliers/{supplierCode}/offers/{offerNo} */
  deleteOffer: async (supplierCode: string, offerNo: string) => {
    return await request.delete<boolean>({
      url: `/supply-chain/suppliers/${supplierCode}/offers/${offerNo}`
    })
  },

  /** 上架或下架：PATCH /suppliers/{supplierCode}/offers/{offerNo} */
  patchOffer: async (supplierCode: string, offerNo: string, data: PatchOfferReqVO) => {
    return await request.patch<boolean>({
      url: `/supply-chain/suppliers/${supplierCode}/offers/${offerNo}`,
      data
    })
  },

  /**
   * 上架即发布（B1）：POST /suppliers/{supplierCode}/offers/{offerNo}/list-on-shelf。
   * 前端只传 offerNo（路径）+ 可选 validTo（空＝长期有效，k1），其余服务端派生：自动引用唯一已发布连接器版本（C3）、
   * 自动开通/复用库存（c3）、继承身份行结算价（g3）、注入适配器默认执行画像（d2）。
   * 连接器缺失返回 SUPPLIER_NO_PUBLISHED_CONNECTOR、能力缺口返回 OFFER_CAPABILITY_MISSING，由调用方 message.error 透传。
   * 设计见 docs/superpowers/specs/2026-10-03-supplier-offer-publication-admin-design.md#66-上架即发布服务b1核心。
   */
  listOfferOnShelf: async (supplierCode: string, offerNo: string, data?: ListOnShelfReqVO) => {
    return await request.post<OfferPublishResult>({
      url: `/supply-chain/suppliers/${supplierCode}/offers/${offerNo}/list-on-shelf`,
      data: data || {}
    })
  },

  getProductPage: async (params: any) => {
    return await request.get({ url: '/scm/supplier/product/page', params })
  },

  deleteProduct: async (id: number) => {
    return await request.delete({ url: '/scm/supplier/product/delete?id=' + id })
  },

  createProducts: async (supplierId: number, products: SupplierProductVO[]) => {
    return await request.post({
      url: '/scm/supplier/product/create-batch',
      data: { supplierId, products }
    })
  },

  updateProduct: async (data: SupplierProductVO) => {
    return await request.put({ url: '/scm/supplier/product/update', data })
  },

  getPlatformSkuPage: async (params: any) => {
    return await request.get({ url: '/scm/supplier/platform-sku/page', params })
  }
}
