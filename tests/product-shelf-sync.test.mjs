import assert from 'node:assert/strict'
import test from 'node:test'
import { mountProductList, flushProductList } from './support/product-list-sfc-harness.mjs'

// 新设计 §3/§4 取代旧 SPU 同步开关；保留真实列表、API、表单的独立 SKU 回归。
async function mount(status = 20) {
  const writes = []
  const view = mountProductList({ get: async () => [], put: async req => { writes.push(req); return true } })
  await flushProductList()
  view.state.list = [{ spuCode: 'SPU_1', status: 20, skus: [{ skuCode: 'SKU_1', status }] }]
  await flushProductList()
  return { view, writes }
}
for (const status of [0, '0', 20, '20', 10, '10']) test(`SKU行状态${status}遵循唯一状态，草稿无人工上架，父下架不阻断`, async () => {
  const { view, writes } = await mount(status)
  try {
    assert.ok(!view.text().includes('SPU：'))
    assert.ok(!view.text().includes('父商品未上架'))
    const label = Number(status) === 10 ? '下架' : '上架'
    const button = view.allButtons().find(item => item.text.trim() === label)
    if (Number(status) === 0) {
      assert.equal(button, undefined)
      await view.state.handleStatus({ skuCode: 'SKU_1', status }, 10)
      assert.equal(writes.length, 0)
    } else {
      assert.ok(button)
      await button.props.onClick()
      assert.equal(writes[0].url, '/supply-chain/products/skus/SKU_1/status')
      assert.deepEqual(writes[0].data, { targetStatus: Number(status) === 10 ? 20 : 10 })
    }
    assert.equal(view.state.spanMethod({ row: { _rowspan: 2 }, columnIndex: 0 }), undefined)
    assert.equal(view.state.spanMethod({ row: { _rowspan: 2 }, columnIndex: 16 }), undefined)
  } finally { view.unmount() }
})

for (const status of [0, '0', 10, '10', 20, '20']) test(`编辑只读SKU状态${status}，所有资料保存不传状态，新SKU固定草稿`, async () => {
  const writes = []
  const detail = { spuCode: 'SPU_1', status: 10, skus: [{ skuCode: 'SKU_1', skuName: '规格', status, faceValue: 100, marketPrice: 200 }] }
  const view = mountProductList({ get: async req => req.url.endsWith('/spus/SPU_1') ? detail : [], put: async req => { writes.push(req); return true } }, undefined, {
    entryFile: 'views/supplier/product/list/form/index.vue', modules: { '@/utils/dict': {
      getStrDictOptions: type => type === 'supply_chain_suggested_sale_price_base' ? [{ value: 'MARKET_PRICE', label: '市场价' }] : [], getDictLabel: () => ''
    } }
  })
  try {
    await view.state.open('SPU_1'); await flushProductList()
    assert.equal(view.state.formData.skus[0].status, Number(status))
    view.state.addSku(); await flushProductList()
    const column = view.components('ElTableColumn').find(item => item.props.label === 'SKU状态（只读）')
    assert.ok(column.text.includes('草稿'))
    assert.equal(view.components('ElSelect').some(item => item.props['onUpdate:modelValue']?.toString().includes('formData.status')), false)
    await view.state.submitForm()
    assert.equal(writes.length, 1)
    assert.equal(Object.hasOwn(writes[0].data, 'status'), false)
    for (const sku of writes[0].data.skus) assert.equal(Object.hasOwn(sku, 'status'), false)
  } finally { view.unmount() }
})

for (const [mode, reason, label] of [
  ['MANUAL_UNSHELVE', 'MANUAL', '人工下架'],
  ['SYSTEM_UNSHELVE', 'NO_NORMAL_SUPPLIER', '无正常合作供应商'],
  ['SYSTEM_UNSHELVE', 'LEGACY_PARENT_BLOCKED', '历史父级阻断']
]) test(`SKU下架原因${reason}不取父商品字段`, async () => {
  const { view } = await mount()
  try {
    view.state.list[0].unshelveMode = 'OTHER_PARENT'
    Object.assign(view.state.list[0].skus[0], { unshelveMode: mode, unshelveReason: reason })
    await flushProductList()
    assert.ok(view.text().includes(label))
    assert.ok(!view.text().includes('OTHER_PARENT'))
  } finally { view.unmount() }
})
