import assert from 'node:assert/strict'
import test from 'node:test'
import { mountProductList, flushProductList } from './support/product-list-sfc-harness.mjs'

// 设计：supply-hub docs/superpowers/specs/2026-10-24-sku-shelf-and-commercial-offer-design.md §9。
test('默认横向位置连续固定SKU状态、下架原因和操作，分页仍按SPU计数', async () => {
  const view = mountProductList({ get: async req => req.url.endsWith('management-page')
    ? { list: [{ spuCode: 'SPU', skus: [{ skuCode: 'MONTH', status: 0 }, { skuCode: 'YEAR', status: 20 }] }], total: 1 }
    : [] })
  try {
    await flushProductList()
    const columns = view.components('ElTableColumn')
    const index = columns.findIndex(column => column.props.label === 'SKU状态')
    const pinned = columns.slice(index, index + 3)
    assert.deepEqual(pinned.map(column => column.props.label), ['SKU状态', '下架方式/原因', '操作'])
    assert.deepEqual(pinned.map(column => column.props.fixed), ['right', 'right', 'right'])
    assert.equal(view.state.total, 1)
    assert.equal(view.state.tableRows.length, 2)
  } finally { view.unmount() }
})

test('草稿无人工上架，选中月卡只提交月卡SKU且不合并勾选列', async () => {
  const writes = []
  const view = mountProductList({ get: async () => [], put: async req => {
    writes.push(req); return { succeeded: ['MONTH'], failed: [] }
  } })
  try {
    await flushProductList()
    view.state.list = [{ spuCode: 'SPU', status: 20, skus: [
      { skuCode: 'MONTH', status: 0 }, { skuCode: 'QUARTER', status: 20 }
    ] }]
    await flushProductList()
    assert.equal(view.allButtons().filter(b => b.text.trim() === '上架').length, 1)
    assert.equal(view.text().includes('父商品未上架'), false)
    const statusColumn = view.components('ElTableColumn').find(column => column.props.label === 'SKU状态')
    assert.ok(statusColumn?.text.includes('草稿'))
    assert.ok(statusColumn?.text.includes('已下架'))
    assert.equal(view.state.spanMethod({ row: { _rowspan: 2 }, columnIndex: 0 }), undefined)
    view.state.handleSelectionChange([{ spuCode: 'SPU', skuCode: 'MONTH', status: 0 }])
    await view.state.handleBatchStatus(10)
    assert.equal(writes.length, 0, '批量不能绕过草稿首次自动上架')
    view.state.handleSelectionChange([{ spuCode: 'SPU', skuCode: 'QUARTER', status: 20 }])
    await view.state.handleBatchStatus(20)
    assert.deepEqual(writes[0].data.spuCodes, [])
    assert.deepEqual(writes[0].data.skuCodes, ['QUARTER'])
    assert.equal(view.state.batchStatusResultVisible, false, '未知编码回执不得误报成功')
  } finally { view.unmount() }
})

test('合作状态取平台SKU，历史合作未生效提示且技术未就绪不阻止保存', async () => {
  const writes = []
  const view = mountProductList({ get: async req => req.url.endsWith('/offers') ? { list: [{
    offerNo: 'OF', platformSkuCode: 'MONTH', status: 'SUSPENDED', platformSkuStatus: 10,
    priceMode: 'FIXED', unitPriceCents: 10000, offerSupplyMode: 'API_DIRECT', externalSkuCode: 'EXT', canPublish: false
  }], total: 1 } : [], put: async req => { writes.push(req); return true } }, undefined, {
    entryFile: 'views/supplier/manage/detail/ProductList.vue', props: { supplierCode: 'SUP' }
  })
  try {
    await flushProductList()
    const stateColumn = view.components('ElTableColumn').find(c => c.props.label === '平台商品状态')
    assert.ok(stateColumn?.text.includes('已上架'))
    assert.ok(view.text().includes('保存合作信息后生效'))
    for (const label of ['上架', '下架', '发布变更']) assert.equal(view.allButtons().some(b => b.text.trim() === label), false)
    view.state.openEdit(view.state.list[0]); await view.state.submitPrice()
    assert.equal(writes.length, 1)
    assert.ok(view.messages.some(m => m.text.includes('已生效')))
  } finally { view.unmount() }
})

for (const cancel of [true, false]) test(`真实试算低利润${cancel ? '返回修改不写' : '仍然保存并提示锁后结果'}`, async () => {
  const reads = [], writes = [], confirmations = []
  const preview = { platformSkuCode: 'MONTH', scopeItemCode: 'MONTH', supplyPriceCents: 10000,
    distributionPriceCents: 9000, distributionMarginPercent: -10, effectiveHideThresholdPercent: 5, status: 'MARGIN_HIDDEN' }
  const view = mountProductList({ get: async () => ({}), post: async req => { reads.push(req); return [preview] },
    put: async req => { writes.push(req); return [{ ...preview, distributionMarginPercent: -20 }] } }, undefined, {
    pricing: true, entryFile: 'views/supplier/product/list/components/PriceDialog.vue',
    modules: { 'element-plus': { ElMessageBox: { confirm: async (...args) => {
      confirmations.push(args); if (cancel) throw 'cancel'
    } } } }
  })
  try {
    await view.state.open(['MONTH'], true)
    view.state.pricingFormRef.applyDetail({ distributionRule: { mode: 'DIRECT_MARKET_PRICE' },
      salesRule: { mode: 'DIRECT_MARKET_PRICE' }, serviceFeeRule: { percentage: 100, operator: 'MULTIPLY', operand: 0 },
      taxMetadata: { taxIncluded: false, taxRateCode: 'NON_TAXABLE' } })
    await view.state.submit()
    assert.equal(reads[0]?.url, '/supply-chain/products/skus/pricing/preview')
    assert.equal(confirmations.length, 1)
    assert.equal(confirmations[0][2].confirmButtonText, '仍然保存')
    assert.equal(confirmations[0][2].cancelButtonText, '返回修改')
    assert.equal(writes.length, cancel ? 0 : 1)
    if (!cancel) assert.ok(view.messages.some(m => m.text.includes('-20')))
  } finally { view.unmount() }
})

test('供应商选品允许三态且过滤归档，不带固定上架查询', async () => {
  const requests = []
  const view = mountProductList({ get: async req => {
    if (req.url.endsWith('management-page')) {
      requests.push(req); return { list: [{ spuCode: 'SPU', status: 20, skus: [0, 10, 20, 90].map(status => ({ skuCode: `SKU_${status}`, status })) }], total: 1 }
    }
    return []
  } }, undefined, { entryFile: 'views/supplier/manage/detail/ProductSelectDialog.vue', props: { supplierCode: 'SUP' } })
  try {
    await view.exposed.open()
    assert.equal(requests[0].params.status, undefined)
    assert.deepEqual(view.state.skuList.map(row => row.skuCode), ['SKU_0', 'SKU_10', 'SKU_20'])
  } finally { view.unmount() }
})

for (const layer of ['distributor', 'project']) test(`${layer}改价先真实试算，保留目录刷新回执并提示锁后风险`, async () => {
  const posts = [], writes = []
  const preview = { platformSkuCode: 'SKU', scopeItemCode: 'CODE', supplyPriceCents: 10000,
    distributionPriceCents: 9000, distributionMarginPercent: -10, status: 'MARGIN_HIDDEN' }
  const view = mountProductList({ get: async () => ({ list: [], total: 0 }),
    post: async req => { posts.push(req); return [preview] },
    put: async req => { writes.push(req); return { saveState: 'COMMITTED', savedCodes: ['CODE'],
      catalogResults: [{ savedCode: 'CODE', refreshOutcome: 'FAILED' }], automaticRecoveryEnabled: false,
      pricingResults: [{ ...preview, distributionMarginPercent: -25 }] } }
  }, undefined, {
    entryFile: `views/supplier/distribution/${layer}/detail/ProductList.vue`, pricing: true,
    props: { buyerCode: 'BUYER', projectCode: 'PROJECT' },
    modules: { 'element-plus': { ElMessageBox: { confirm: async () => {} } } }
  })
  try {
    await flushProductList()
    if (layer === 'project') {
      view.state.adjustRow = { listingCode: 'CODE' }
    } else {
      view.state.openAdjust({ buyerProductCode: 'CODE', currentPricingVersionId: 1, pricingStatus: 'READY',
        buyerPricingConfig: { distributionInherited: false, distributionRule: { mode: 'DIRECT_MARKET_PRICE' },
          salesInherited: true, serviceFeeInherited: true, hideInherited: true, taxInherited: false,
          taxMetadata: { taxIncluded: false, taxRateCode: 'NON_TAXABLE' } } })
    }
    await flushProductList()
    await view.state.submitAdjust()
    assert.ok(posts[0]?.url.endsWith('/products/pricing/preview'))
    assert.equal(writes.length, 1)
    assert.ok(view.messages.some(m => m.text.includes('目录刷新失败')))
    assert.ok(view.messages.some(m => m.text.includes('-25')))
  } finally { view.unmount() }
})

for (const layer of ['distributor', 'project']) for (const cancel of [true, false]) test(`${layer}关联行内定价${cancel ? '取消不关联' : '确认后关联'}并使用后端利润事实`, async () => {
  const posts = [], confirmations = []
  const view = mountProductList({ get: async req => req.url.endsWith('/pricing') ? {
    distributionRule: { mode: 'DIRECT_MARKET_PRICE' }, salesRule: { mode: 'DIRECT_MARKET_PRICE' },
    serviceFeeRule: { percentage: 100, operator: 'MULTIPLY', operand: 0 },
    taxMetadata: { taxIncluded: false, taxRateCode: 'NON_TAXABLE' }
  } : [], post: async req => {
    posts.push(req)
    if (req.url.endsWith('/preview')) return [{ platformSkuCode: 'SKU', supplyPriceCents: 10000,
      distributionPriceCents: 9000, distributionMarginPercent: -10, status: 'MARGIN_HIDDEN' }]
    return { saveState: 'COMMITTED', savedCodes: ['SAVED'], catalogResults: [], pricingResults: [{ platformSkuCode: 'SKU',
      supplyPriceCents: 10000, distributionPriceCents: 9000, distributionMarginPercent: -10, status: 'MARGIN_HIDDEN' }] }
  } }, undefined, {
    entryFile: `views/supplier/distribution/${layer}/detail/ProductSelectDialog.vue`, pricing: true,
    props: { buyerCode: 'BUYER', projectCode: 'PROJECT' },
    modules: { 'element-plus': { ElMessageBox: { confirm: async (...args) => { confirmations.push(args); if (cancel) throw 'cancel' } } } }
  })
  try {
    view.state.selectedList = [{ platformSkuCode: 'SKU', buyerProductCode: 'BPD', currentPricingVersionId: 1,
      pricingStatus: 'READY', buyerPricingConfig: { distributionInherited: false, distributionRule: { mode: 'DIRECT_MARKET_PRICE' },
        salesInherited: true, serviceFeeInherited: true, hideInherited: true, taxInherited: true },
      price: { distributionRule: { mode: 'DIRECT_MARKET_PRICE' }, taxIncluded: false, taxRateCode: '', distributionHideThresholdPercent: 5 } }]
    view.state.skuFormRefs.set('SKU', { validate: async () => true })
    await view.state.handleSubmit()
    assert.equal(posts.filter(req => req.url.endsWith('/preview')).length, 1)
    assert.equal(confirmations.length, 1)
    assert.equal(posts.filter(req => req.url.endsWith('/products')).length, cancel ? 0 : 1)
    if (!cancel) assert.ok(view.messages.some(m => m.text.includes('锁后实际结果')))
  } finally { view.unmount() }
})

for (const [name, preview, expected] of [
  ['阈值相等由后端READY判定', { supplyPriceCents: 10000, distributionMarginPercent: 5, effectiveHideThresholdPercent: 5, status: 'READY' }, 0],
  ['显示舍入相等但后端严格低阈值', { supplyPriceCents: 10000, distributionMarginPercent: 5, effectiveHideThresholdPercent: 5, status: 'MARGIN_HIDDEN' }, 1],
  ['无阈值但负利润仍提示', { supplyPriceCents: 10000, distributionMarginPercent: -1, effectiveHideThresholdPercent: null, status: 'READY' }, 1],
  ['零利润不按负利润', { supplyPriceCents: 10000, distributionMarginPercent: 0, effectiveHideThresholdPercent: null, status: 'READY' }, 0],
  ['无供货价允许保存但不能虚构利润', { supplyPriceCents: null, distributionMarginPercent: null, status: 'DEPENDENCY_MISSING' }, 1],
  ['零供货价不可计算百分比', { supplyPriceCents: 0, distributionMarginPercent: null, status: 'DEPENDENCY_MISSING' }, 1]
]) test(name, async () => {
  const confirmations = [], writes = []
  const row = { platformSkuCode: 'SKU', scopeItemCode: 'SKU', distributionPriceCents: 9000, ...preview }
  const view = mountProductList({ get: async () => ({}), post: async () => [row], put: async req => { writes.push(req); return [row] } }, undefined, {
    pricing: true, entryFile: 'views/supplier/product/list/components/PriceDialog.vue',
    modules: { 'element-plus': { ElMessageBox: { confirm: async (...args) => { confirmations.push(args) } } } }
  })
  try {
    await view.state.open(['SKU'], true)
    view.state.pricingFormRef.applyDetail({ distributionRule: { mode: 'DIRECT_MARKET_PRICE' }, salesRule: { mode: 'DIRECT_MARKET_PRICE' },
      serviceFeeRule: { percentage: 100, operator: 'MULTIPLY', operand: 0 }, taxMetadata: { taxIncluded: false, taxRateCode: 'NON_TAXABLE' } })
    await view.state.submit()
    assert.equal(confirmations.length, expected)
    assert.equal(writes.length, 1)
    if (preview.supplyPriceCents == null || preview.supplyPriceCents === 0) assert.ok(confirmations[0][0].children.includes('不可计算'))
  } finally { view.unmount() }
})

test('商品详情不再宣称SPU销售状态，SKU状态只读展示', async () => {
  const view = mountProductList({ get: async () => ({ spuCode: 'SPU', status: 20, skus: [
    { skuCode: 'SKU', skuName: '草稿规格', status: 0 }
  ] }) }, undefined, { entryFile: 'views/supplier/product/list/detail/index.vue' })
  try {
    await view.exposed.open('SPU'); await flushProductList()
    assert.equal(view.text().includes('商品状态：'), false)
    const column = view.components('ElTableColumn').find(item => item.props.label === 'SKU状态')
    assert.ok(column?.text.includes('草稿'))
  } finally { view.unmount() }
})
