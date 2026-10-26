import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import test from 'node:test'
import { mountProductList, flushProductList } from './support/product-list-sfc-harness.mjs'

const require = createRequire(import.meta.url)
const axios = require('axios')
const dictionaries = {
  supply_chain_sellable_category: [
    { value: 'PHYSICAL', label: '实物' }, { value: 'JD', label: '京东' }
  ],
  supply_chain_supply_mode: [
    { value: 'API_DIRECT', label: 'API直发' }, { value: 'H5', label: 'H5' }
  ],
  supply_chain_supplier_status: [
    { value: 'ACTIVE', label: '正常' }, { value: 'SUSPENDED', label: '暂停供货' }
  ]
}

function mountSupplierList() {
  const requests = []
  const view = mountProductList({
    get: async (request) => {
      requests.push(request)
      return request.params?.view === 'simple'
        ? [{ supplierCode: 'SPL_008', supplierName: '测试供应商' }]
        : { list: [], total: 0 }
    }
  }, undefined, {
    entryFile: 'views/supplier/manage/index.vue',
    modules: {
      '@/utils/dict': {
        getDictLabel: () => '',
        getStrDictOptions: (type) => dictionaries[type] || []
      }
    }
  })
  return { view, requests, latest: () => requests.filter((request) => request.params?.view !== 'simple').at(-1) }
}

function queryString(request) {
  // Use real Axios serialization, not just the captured JS array parameters.
  return axios.getUri({ ...request, baseURL: '/admin-api' }).split('?')[1] || ''
}

test('供应商列表可售品类绑定sellableCategories，选项使用字典英文值', async () => {
  const { view, requests } = mountSupplierList()
  try {
    await flushProductList()
    const category = view.components('ElFormItem').find((item) => item.props.label === '可售品类')
    assert.equal(category.props.prop, 'sellableCategories')
    assert.equal(Object.hasOwn(view.state.queryParams, 'categoryL1Ids'), false)
    assert.ok(view.components('ElOption').some((item) => item.props.value === 'PHYSICAL' && item.props.label === '实物'))
    assert.ok(view.components('ElOption').some((item) => item.props.value === 'JD' && item.props.label === '京东'))
    assert.deepEqual(view.state.nameOptions, [{ supplierCode: 'SPL_008', supplierName: '测试供应商' }])
    assert.deepEqual(requests.find((request) => request.params?.view === 'simple').params, { view: 'simple' })
  } finally { view.unmount() }
})

test('三项多选通过真实Axios序列化为重复键，名称、编号和日期原样绑定', async () => {
  const { view, latest } = mountSupplierList()
  try {
    await flushProductList()
    Object.assign(view.state.queryParams, {
      pageNo: 5,
      supplierName: '供应商 & A',
      supplierCode: '008',
      sellableCategories: ['PHYSICAL', 'JD'],
      supplyModes: ['API_DIRECT', 'H5'],
      status: ['ACTIVE', 'SUSPENDED'],
      // Even a stale caller cannot leak the removed parameter into the API query.
      categoryL1Ids: [123]
    })
    view.state.updatedRange = ['2026-10-20 00:00:00', '2026-10-20 23:59:59']
    view.state.handleQuery()
    await flushProductList()
    const request = latest()
    assert.equal(request.url, '/supply-chain/suppliers')
    const raw = queryString(request)
    const params = new URLSearchParams(raw)
    assert.deepEqual(params.getAll('sellableCategories'), ['PHYSICAL', 'JD'])
    assert.deepEqual(params.getAll('supplyModes'), ['API_DIRECT', 'H5'])
    assert.deepEqual(params.getAll('status'), ['ACTIVE', 'SUSPENDED'])
    assert.equal(params.get('supplierName'), '供应商 & A')
    assert.equal(params.get('supplierCode'), '008')
    assert.equal(params.get('pageNo'), '1')
    assert.equal(params.get('pageSize'), '20')
    assert.equal(params.get('updatedFrom'), '2026-10-20 00:00:00')
    assert.equal(params.get('updatedTo'), '2026-10-20 23:59:59')
    assert.match(raw, /updatedFrom=2026-10-20%2000%3A00%3A00/)
    assert.ok(!raw.includes('categoryL1Ids'))
    assert.ok(!raw.includes('%5B') && !raw.includes('['), raw)
    assert.equal(Object.hasOwn(request.params, 'categoryL1Ids'), false)
    view.state.queryParams.pageNo = 2
    await view.state.getList()
    assert.equal(new URLSearchParams(queryString(latest())).get('pageNo'), '2')
    assert.deepEqual(new URLSearchParams(queryString(latest())).getAll('status'), ['ACTIVE', 'SUSPENDED'])
  } finally { view.unmount() }
})

test('未选择或清空的多选不提交，清空日期后省略起止时间', async () => {
  const { view, latest } = mountSupplierList()
  try {
    await flushProductList()
    const assertNoFilters = () => {
      const params = new URLSearchParams(queryString(latest()))
      for (const key of ['sellableCategories', 'supplyModes', 'status', 'updatedFrom', 'updatedTo', 'categoryL1Ids']) {
        assert.equal(params.has(key), false, key)
        assert.equal(Object.hasOwn(latest().params, key), false, key)
      }
    }
    assertNoFilters()
    Object.assign(view.state.queryParams, {
      sellableCategories: ['PHYSICAL'], supplyModes: ['API_DIRECT'], status: ['ACTIVE']
    })
    view.state.updatedRange = ['2026-10-20 00:00:00', '2026-10-20 23:59:59']
    await view.state.getList()
    Object.assign(view.state.queryParams, { sellableCategories: [], supplyModes: [], status: [] })
    view.state.updatedRange = []
    await view.state.getList()
    assertNoFilters()
  } finally { view.unmount() }
})

test('供应商查询兼容ISO本地日期字符串，不转换为UTC', async () => {
  const { view, latest } = mountSupplierList()
  try {
    await flushProductList()
    Object.assign(view.state.queryParams, {
      updatedFrom: '2026-10-20T00:00:00', updatedTo: '2026-10-20T23:59:59'
    })
    await view.state.getList()
    const params = new URLSearchParams(queryString(latest()))
    assert.equal(params.get('updatedFrom'), '2026-10-20T00:00:00')
    assert.equal(params.get('updatedTo'), '2026-10-20T23:59:59')
  } finally { view.unmount() }
})
