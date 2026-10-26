import assert from 'node:assert/strict'
import test from 'node:test'
import { mountProductList, flushProductList } from './support/product-list-sfc-harness.mjs'

/** 真实合作 SFC/API：平台状态与内部商业状态分离；技术就绪度不阻塞商业保存。 */
async function mountOffer(overrides = {}, requestError) {
  const reads = [], writes = []
  const offer = { offerNo: 'OF_1', platformSkuCode: 'SKU_1', platformSkuName: '卡券测试',
    platformSpuName: '测试商品', platformSpuCode: 'SPU_1', platformSkuStatus: 10,
    priceMode: 'FIXED', unitPriceCents: 9500, suggestedSalePriceCents: 9600,
    externalSkuCode: 'EXT', offerSupplyMode: 'API_DIRECT', fulfillmentStatus: 'NOT_CONFIGURED', ...overrides }
  const view = mountProductList({ get: async req => {
    reads.push(req); return req.url.endsWith('/offers') ? { list: [offer], total: 1 } : []
  }, put: async req => { writes.push(req); if (requestError) throw requestError; return true } }, undefined, {
    props: { supplierCode: 'SPL_004' }, entryFile: 'views/supplier/manage/detail/ProductList.vue'
  })
  await flushProductList()
  return { view, reads, writes }
}
for (const [platformSkuStatus, label] of [[0, '草稿'], [10, '已上架'], [20, '已下架'], [undefined, '-']]) {
  for (const status of ['PUBLISHED', 'SUSPENDED', 'DRAFT']) test(`平台SKU=${platformSkuStatus} 商业=${status}显示${label}且只有改价/移除`, async () => {
    const { view } = await mountOffer({ platformSkuStatus, status, canPublish: false })
    try {
      const column = view.components('ElTableColumn').find(item => item.props.label === '平台商品状态')
      assert.ok(column.text.trim().startsWith(label))
      const actions = view.components('ElTableColumn').find(item => item.props.label === '操作')
      assert.equal(actions.text.trim().replace(/\s+/g, ' '), '改价 移除')
      assert.equal(view.text().includes('保存合作信息后生效'), status !== 'PUBLISHED')
    } finally { view.unmount() }
  })
}
test('合作商品名称与SPU编码、SKU规格与编号独立展示和占位', async () => {
  const { view } = await mountOffer()
  try {
    const text = label => view.components('ElTableColumn').find(item => item.props.label === label).text.trim().replace(/\s+/g, ' ')
    assert.equal(text('商品名称'), '测试商品 SPU_1')
    assert.equal(text('SKU规格'), '卡券测试 SKU_1')
    Object.assign(view.state.list[0], { platformSpuName: undefined, platformSkuCode: undefined })
    await flushProductList()
    assert.equal(text('商品名称'), '- SPU_1')
    assert.equal(text('SKU规格'), '卡券测试 -')
  } finally { view.unmount() }
})
for (const status of ['PUBLISHED', 'SUSPENDED', 'DRAFT']) test(`${status}技术未就绪仍可一次保存商业信息，不调用旧发布接口`, async () => {
  const { view, reads, writes } = await mountOffer({ status, canPublish: false, platformSkuStatus: 20 })
  try {
    view.state.openEdit(view.state.list[0])
    await flushProductList()
    assert.ok(view.text().includes('合作报价保存即生效'))
    assert.ok(view.text().includes('需在商品中心手动上架'))
    assert.equal(view.text().includes('待发布变更'), false)
    await view.state.submitPrice()
    assert.equal(writes.length, 1)
    assert.equal(writes[0].url, '/supply-chain/suppliers/SPL_004/offers/OF_1')
    assert.equal(reads.filter(req => req.url.endsWith('/offers')).length, 2)
    assert.ok(view.messages.some(item => item.text.includes('已生效')))
    assert.ok(view.messages.some(item => item.text.includes('仍为已下架')))
  } finally { view.unmount() }
})
test('批量改价保留保存即生效与手动上架提示，不恢复旧发布流程', async () => {
  const { view, reads, writes } = await mountOffer({ status: 'DRAFT', canPublish: false, platformSkuStatus: 20 })
  try {
    view.state.handleSelectionChange(view.state.list)
    view.state.openBatchPrice()
    await flushProductList()
    assert.ok(view.components('Dialog').some(item => item.props.title === '批量改价'))
    assert.ok(view.text().includes('合作报价保存即生效'))
    assert.ok(view.text().includes('需在商品中心手动上架'))
    assert.equal(view.text().includes('待发布变更'), false)
    await view.state.submitPrice()
    assert.equal(writes.length, 1)
    assert.equal(writes[0].url, '/supply-chain/suppliers/SPL_004/offers/OF_1')
    assert.equal(writes[0].data.unitPriceCents, 9500)
    assert.equal(Object.hasOwn(writes[0].data, 'status'), false)
    assert.equal(reads.filter(req => req.url.endsWith('/offers')).length, 2)
    assert.ok(view.messages.some(item => item.type === 'success' && item.text.includes('已生效')))
    assert.equal(view.messages.some(item => item.text.includes('待发布变更')), false)
    assert.equal(view.state.priceVisible, false)
  } finally { view.unmount() }
})
test('明确业务拒绝不报告商业保存成功', async () => {
  const { view, writes } = await mountOffer({ status: 'DRAFT' }, new Error('供应商已暂停'))
  try {
    view.state.openEdit(view.state.list[0])
    await assert.rejects(() => view.state.submitPrice(), /供应商已暂停/)
    assert.equal(writes.length, 1)
    assert.equal(view.messages.filter(item => item.type === 'success').length, 0)
    assert.equal(view.state.priceVisible, true)
  } finally { view.unmount() }
})
