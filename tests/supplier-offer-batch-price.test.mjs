import assert from 'node:assert/strict'
import test from 'node:test'
import { mountProductList, flushProductList } from './support/product-list-sfc-harness.mjs'

const offer = (number, overrides = {}) => ({
  offerNo: `OFR_${number}`,
  platformSkuCode: `SKU_${number}`,
  platformSpuName: `商品${number}`,
  platformSkuName: `规格${number}`,
  externalSkuCode: `EXT_${number}`,
  priceMode: 'FIXED',
  unitPriceCents: 1200,
  suggestedSalePriceCents: 2000,
  offerSupplyMode: 'API_DIRECT',
  maxQuantity: 100,
  minQuantity: 2,
  status: 'PUBLISHED',
  ...overrides
})

async function mountOffers(rows = [offer(1), offer(2)], put = async () => true) {
  const writes = []
  const view = mountProductList({
    get: async ({ url }) => url.endsWith('/offers') ? { list: rows, total: rows.length } : [],
    put: async (request) => {
      writes.push(request)
      return await put(request)
    },
    post: async () => { assert.fail('改价不应自动发布或新建商品') }
  }, undefined, {
    entryFile: 'views/supplier/manage/detail/ProductList.vue',
    props: { supplierCode: 'SUP_001' },
    modules: {
      './ProductSelectDialog.vue': { __esModule: true, default: { render: () => null } },
      '@/utils/dict': {
        getDictLabel: () => '',
        getStrDictOptions: (type) => type === 'supply_chain_offer_price_mode' ? [
          { value: 'FIXED', label: '固定值' },
          { value: 'REALTIME', label: '实时更新' },
          { value: 'DISCOUNT', label: '按供货折扣' }
        ] : type === 'supply_chain_tax_rate' ? [
          { value: 'RATE_6', label: '6%' }, { value: 'RATE_13', label: '13%' }
        ] : [{ value: 'API_DIRECT', label: 'API直发' }]
      }
    }
  })
  await flushProductList()
  return { view, writes }
}

const openBatch = (view) => {
  view.state.handleSelectionChange(view.state.list)
  view.state.openBatchPrice()
}

test('批量改价入口需勾选商品，打开后快照去重且不受后续勾选变化影响', async () => {
  const { view } = await mountOffers()
  try {
    const button = () => view.allButtons().find((item) => item.text.includes('批量改价'))
    assert.equal(button().props.disabled, true)
    view.state.openBatchPrice()
    assert.equal(view.state.priceVisible, false)
    view.state.handleSelectionChange([view.state.list[0], ...view.state.list])
    await flushProductList()
    assert.equal(button().props.disabled, false)
    view.state.openBatchPrice()
    assert.equal(view.state.batchPriceRows.length, 2)
    assert.equal(view.state.priceForm.unitPriceYuan, undefined)
    view.state.handleSelectionChange([])
    assert.equal(view.state.batchPriceRows.length, 2)
  } finally { view.unmount() }
})

test('批量改价只在已选商品区域滚动，顶部批量配置位于滚动区域之外', async () => {
  const { view } = await mountOffers()
  try {
    openBatch(view)
    await flushProductList()
    assert.equal(view.components('Dialog').find((item) => item.props.title === '批量改价').props.scroll, false)
    let selected
    let batch
    const cards = []
    const visit = (node) => {
      if (node.props?.class === 'price-editor__selected') selected = node
      if (node.props?.class === 'price-editor__batch') batch = node
      if (node.props?.class === 'price-editor__spu') cards.push(node)
      node.children?.forEach(visit)
    }
    visit(view.container)
    assert.ok(selected)
    assert.ok(batch)
    assert.equal(cards.length, 2)
    assert.ok(cards.every((card) => card.parent === selected))
    assert.equal(selected.parent, batch.parent)
    assert.notEqual(batch.parent, selected)
  } finally { view.unmount() }
})

test('单个改价使用模式按钮和紧凑输入框，不显示新旧价格对比，保留供货设置', async () => {
  const { view, writes } = await mountOffers()
  try {
    view.state.openEdit(view.state.list[0])
    await flushProductList()
    assert.ok(view.components('Dialog').some((item) => item.props.title === '修改供应价'))
    assert.equal(view.components('Dialog').find((item) => item.props.title === '修改供应价').props.width, '640px')
    assert.deepEqual(view.components('ElRadioButton').map((item) => item.text.trim()), [
      '固定值', '实时更新', '按供货折扣'
    ])
    assert.ok(!view.text().includes('当前供应价（元）'))
    assert.ok(!view.text().includes('调整后（元）'))
    assert.ok(!view.text().includes('供货设置'))
    assert.equal(view.components('Dialog').find((item) => item.props.title === '修改供应价').props.scroll, false)
    const grids = []
    const visit = (node) => {
      if (node.props?.class === 'price-editor__grid') grids.push(node)
      node.children?.forEach(visit)
    }
    visit(view.container)
    assert.equal(grids.length, 1)
    assert.deepEqual(grids[0].children.filter((node) => node.tag).map((node) => node.props.label), ['供货模式', '供货上限', '最低起购量'])
    assert.equal(view.components('ElInputNumber').find((item) => item.props.placeholder === '请输入供应价').props.class, 'price-editor__number')
    assert.equal(view.components('ElInput').find((item) => item.props.placeholder === '请输入供应商商品编码').props.class, 'price-editor__code')
    view.state.priceForm.unitPriceYuan = 15.5
    await view.state.submitPrice()
    assert.equal(writes.length, 1)
    assert.equal(writes[0].data.unitPriceCents, 1550)
    assert.equal(writes[0].data.externalSkuCode, 'EXT_1')
    assert.equal(view.state.priceVisible, false)
  } finally { view.unmount() }
})

test('批量改价按SPU分组展示全部已选SKU，每个SKU独立回显和编辑，保存各自配置', async () => {
  const { view, writes } = await mountOffers([
    offer(1, { platformSpuCode: 'SPU_1', platformSpuName: '薯片' }),
    offer(2, { platformSpuCode: 'SPU_1', platformSpuName: '薯片', priceMode: 'DISCOUNT', discountBp: 9000 }),
    offer(3, { platformSpuCode: 'SPU_2', platformSpuName: '可乐', priceMode: 'REALTIME' })
  ])
  try {
    openBatch(view)
    await flushProductList()
    assert.deepEqual(view.state.batchPriceGroups.map((group) => [group.name, group.items.length]), [['薯片', 2], ['可乐', 1]])
    const modes = view.components('ElRadioGroup').filter((item) => item.props['aria-label'] === '供应价模式')
    assert.deepEqual(modes.map((item) => item.props.modelValue), ['FIXED', 'DISCOUNT', 'REALTIME'])
    assert.equal(view.components('ElInput').filter((item) => item.props['aria-label'] === '供应商商品编码').length, 3)
    modes[0].props['onUpdate:modelValue']('DISCOUNT')
    await flushProductList()
    const discounts = view.components('ElInputNumber').filter((item) => item.props['aria-label'] === '供货折扣（%）')
    discounts[0].props['onUpdate:modelValue'](85)
    view.components('ElInput').find((item) => item.props['aria-label'] === '供应商商品编码').props['onUpdate:modelValue']('NEW_EXT_1')
    view.components('ElSelect').find((item) => item.props['aria-label'] === '供货模式').props['onUpdate:modelValue']('MANUAL')
    view.components('ElInputNumber').find((item) => item.props['aria-label'] === '供货上限').props['onUpdate:modelValue'](50)
    view.components('ElInputNumber').find((item) => item.props['aria-label'] === '最低起购量').props['onUpdate:modelValue'](5)
    assert.equal(view.state.batchPriceRows[1].form.discountPercent, 90)
    assert.equal(view.state.list[0].externalSkuCode, 'EXT_1')
    assert.equal(view.state.list[0].priceMode, 'FIXED')
    await view.state.submitPrice()
    assert.equal(writes.length, 3)
    assert.equal(writes[0].data.discountBp, 8500)
    assert.equal(writes[0].data.externalSkuCode, 'NEW_EXT_1')
    assert.equal(writes[0].data.supplyMode, 'MANUAL')
    assert.equal(writes[0].data.maxQuantity, 50)
    assert.equal(writes[0].data.minQuantity, 5)
    assert.equal(writes[1].data.discountBp, 9000)
    assert.equal(writes[2].data.priceMode, 'REALTIME')
  } finally { view.unmount() }
})

test('顶部统一设置仅在点击应用后修改SKU，应用后仍可单独调整且不会被保存覆盖', async () => {
  const { view, writes } = await mountOffers()
  try {
    openBatch(view)
    view.state.priceForm.unitPriceYuan = 20
    assert.ok(view.state.batchPriceRows.every((row) => row.form.unitPriceYuan === 12))
    view.state.applyBatchPrice()
    assert.ok(view.state.batchPriceRows.every((row) => row.form.unitPriceYuan === 20))
    view.state.batchPriceRows[0].form.unitPriceYuan = 18
    await view.state.submitPrice()
    assert.deepEqual(writes.map(({ data }) => data.unitPriceCents), [1800, 2000])
  } finally { view.unmount() }
})

test('统一价格留空时点击应用不清除各SKU原有价格', async () => {
  const { view, writes } = await mountOffers()
  try {
    openBatch(view)
    view.state.applyBatchPrice()
    assert.ok(view.state.batchPriceRows.every((row) => row.form.unitPriceYuan === 12))
    assert.equal(writes.length, 0)
    assert.ok(view.messages.some((item) => item.type === 'warning'))
  } finally { view.unmount() }
})

test('批量配置将价格与供货设置同步到各SKU，保留各自编码和建议价，不发布', async () => {
  const { view, writes } = await mountOffers([
    offer(1), offer(2, { offerSupplyMode: 'MANUAL', minQuantity: 3, maxQuantity: 200, suggestedSalePriceCents: 3000 })
  ])
  try {
    openBatch(view)
    view.state.priceForm.unitPriceYuan = 19.9
    view.state.applyBatchPrice()
    await flushProductList()
    assert.equal(view.components('ElTable').length, 1)
    assert.ok(view.text().includes('已选商品'))
    assert.ok(!view.components('ElTableColumn').some((item) => ['当前供应价（元）', '调整后（元）'].includes(item.props.label)))
    assert.equal(view.components('ElFormItem').filter((item) => item.props.label === '供货模式').length, 2)
    await view.state.submitPrice()
    assert.equal(writes.length, 2)
    assert.deepEqual(writes.map((item) => item.url), [
      '/supply-chain/suppliers/SUP_001/offers/OFR_1', '/supply-chain/suppliers/SUP_001/offers/OFR_2'
    ])
    for (const { data } of writes) {
      assert.equal(data.priceMode, 'FIXED')
      assert.equal(data.unitPriceCents, 1990)
      assert.equal(Object.hasOwn(data, 'discountBp'), false)
      assert.equal(Object.hasOwn(data, 'status'), false)
    }
    assert.deepEqual(writes.map(({ data }) => [data.externalSkuCode, data.supplyMode, data.maxQuantity, data.minQuantity, data.suggestedPriceCents]), [
      ['EXT_1', 'API_DIRECT', 9999999, 1, 2000], ['EXT_2', 'API_DIRECT', 9999999, 1, 3000]
    ])
    assert.equal(view.state.priceVisible, false)
  } finally { view.unmount() }
})

test('批量配置使用紧凑控件，默认价格留空，不含税时禁用税率，清空不改动SKU', async () => {
  const { view } = await mountOffers()
  try {
    openBatch(view)
    await flushProductList()
    const select = (label) => view.components('ElSelect').find((item) => item.props['aria-label'] === label)
    assert.ok(view.text().includes('批量配置'))
    assert.equal(select('批量供应价模式').props.modelValue, 'FIXED')
    assert.equal(select('批量是否含税').props.modelValue, false)
    assert.equal(select('批量税率').props.disabled, true)
    assert.equal(view.components('ElInputNumber').find((item) => item.props['aria-label'] === '批量供应价').props.placeholder, '供应价/折扣')
    assert.equal(view.state.priceForm.unitPriceYuan, undefined)
    select('批量是否含税').props['onUpdate:modelValue'](true)
    select('批量是否含税').props.onChange(true)
    await flushProductList()
    assert.equal(select('批量税率').props.disabled, false)
    Object.assign(view.state.priceForm, { taxRateCode: 'RATE_13', unitPriceYuan: 25, maxQuantity: 500, minQuantity: 10 })
    view.state.resetBatchPriceConfig()
    assert.equal(view.state.priceForm.unitPriceYuan, undefined)
    assert.equal(view.state.priceForm.taxIncluded, false)
    assert.equal(view.state.priceForm.taxRateCode, undefined)
    assert.equal(view.state.priceForm.maxQuantity, 9999999)
    assert.equal(view.state.priceForm.minQuantity, 1)
    assert.ok(view.state.batchPriceRows.every((row) => row.form.unitPriceYuan === 12 && row.form.maxQuantity === 100 && row.form.minQuantity === 2))
  } finally { view.unmount() }
})

test('点击应用同步税务与供货配置，各SKU仍可独立调整，保存携带正确税率', async () => {
  const { view, writes } = await mountOffers()
  try {
    openBatch(view)
    Object.assign(view.state.priceForm, {
      unitPriceYuan: 25, taxIncluded: true, taxRateCode: 'RATE_6',
      supplyMode: 'MANUAL', maxQuantity: 500, minQuantity: 10
    })
    assert.ok(view.state.batchPriceRows.every((row) => row.form.taxIncluded === false))
    view.state.applyBatchPrice()
    assert.ok(view.state.batchPriceRows.every((row) => row.form.taxIncluded && row.form.taxRateCode === 'RATE_6' && row.form.supplyMode === 'MANUAL' && row.form.maxQuantity === 500 && row.form.minQuantity === 10))
    await flushProductList()
    const included = view.components('ElSelect').find((item) => item.props['aria-label'] === '是否含税')
    included.props['onUpdate:modelValue'](false)
    included.props.onChange(false)
    assert.equal(view.state.batchPriceRows[0].form.taxRateCode, undefined)
    assert.equal(view.state.batchPriceRows[1].form.taxRateCode, 'RATE_6')
    await view.state.submitPrice()
    assert.equal(writes[0].data.taxIncluded, false)
    assert.equal(Object.hasOwn(writes[0].data, 'taxRateCode'), false)
    assert.equal(writes[1].data.taxIncluded, true)
    assert.equal(writes[1].data.taxRateCode, 'RATE_6')
    assert.ok(writes.every(({ data }) => data.supplyMode === 'MANUAL' && data.maxQuantity === 500 && data.minQuantity === 10))
  } finally { view.unmount() }
})

test('含税缺税率或数量范围错误时阻止整批应用，不部分覆盖SKU', async () => {
  const { view } = await mountOffers()
  try {
    openBatch(view)
    Object.assign(view.state.priceForm, { unitPriceYuan: 25, taxIncluded: true })
    view.state.applyBatchPrice()
    assert.ok(view.state.batchPriceRows.every((row) => row.form.unitPriceYuan === 12))
    assert.ok(view.messages.some((item) => item.type === 'warning' && item.text.includes('请选择税率')))
    Object.assign(view.state.priceForm, { taxIncluded: false, taxRateCode: 'RATE_6', maxQuantity: 1, minQuantity: 2 })
    view.state.onBatchPriceTaxChange()
    assert.equal(view.state.priceForm.taxRateCode, undefined)
    view.state.applyBatchPrice()
    assert.ok(view.state.batchPriceRows.every((row) => row.form.unitPriceYuan === 12))
    assert.ok(view.messages.some((item) => item.type === 'warning' && item.text.includes('供货上限不能小于最低起购量')))
  } finally { view.unmount() }
})

test('批量折扣提交基点且保留各SKU销售建议价，不携带固定价', async () => {
  const { view, writes } = await mountOffers([offer(1), offer(2, { suggestedSalePriceCents: 9600 })])
  try {
    openBatch(view)
    Object.assign(view.state.priceForm, { priceMode: 'DISCOUNT', discountPercent: 90 })
    view.state.applyBatchPrice()
    await view.state.submitPrice()
    assert.equal(writes.length, 2)
    assert.ok(writes.every(({ data }) => data.discountBp === 9000 && !Object.hasOwn(data, 'unitPriceCents')))
    assert.deepEqual(writes.map(({ data }) => data.suggestedPriceCents), [2000, 9600])
  } finally { view.unmount() }
})

test('批量实时价不发送历史固定价或折扣', async () => {
  const { view, writes } = await mountOffers()
  try {
    openBatch(view)
    Object.assign(view.state.priceForm, { priceMode: 'REALTIME', unitPriceYuan: 12, discountPercent: 90 })
    view.state.applyBatchPrice()
    await view.state.submitPrice()
    assert.ok(writes.every(({ data }) => data.priceMode === 'REALTIME' && !Object.hasOwn(data, 'unitPriceCents') && !Object.hasOwn(data, 'discountBp')))
    assert.equal(writes.length, 2)
  } finally { view.unmount() }
})

for (const [label, changes, form] of [
  ['缺失建议价', { suggestedSalePriceCents: null }, { priceMode: 'DISCOUNT', discountPercent: 90 }],
  ['零建议价', { suggestedSalePriceCents: 0 }, { priceMode: 'DISCOUNT', discountPercent: 90 }],
  ['无商品编码', { externalSkuCode: '' }, { unitPriceYuan: 10 }],
  ['无供货模式', { offerSupplyMode: '' }, { unitPriceYuan: 10 }],
  ['数量范围错误', { maxQuantity: 1, minQuantity: 2 }, { unitPriceYuan: 10 }],
  ['含税缺税率', { taxIncluded: true }, { unitPriceYuan: 10 }],
  ['未填固定价', {}, {}],
  ['零固定价', {}, { unitPriceYuan: 0 }],
  ['无限固定价', {}, { unitPriceYuan: Infinity }],
  ['超范围折扣', {}, { priceMode: 'DISCOUNT', discountPercent: 101 }],
  ['无效折扣', {}, { priceMode: 'DISCOUNT', discountPercent: NaN }]
]) {
  test(`批量改价${label}时整批校验失败，不发送任何请求`, async () => {
    const { view, writes } = await mountOffers([offer(1), offer(2, changes)])
    try {
      openBatch(view)
      view.state.batchPriceRows.forEach((row) => Object.assign(row.form, { unitPriceYuan: undefined }, form))
      await view.state.submitPrice()
      assert.equal(writes.length, 0)
      assert.equal(view.state.priceVisible, true)
      assert.ok(view.messages.some((item) => item.type === 'warning'))
    } finally { view.unmount() }
  })
}

test('部分保存失败明确提示并仅保留失败商品，重试不重复写成功商品', async () => {
  let fail = true
  const { view, writes } = await mountOffers([offer(1), offer(2), offer(3)], async ({ url }) => {
    if (fail && url.endsWith('OFR_2')) throw new Error('保存失败')
    return true
  })
  try {
    openBatch(view)
    view.state.priceForm.unitPriceYuan = 15
    view.state.applyBatchPrice()
    await view.state.submitPrice()
    assert.equal(writes.length, 3)
    assert.equal(view.state.priceVisible, true)
    assert.match(view.state.priceSaveError, /已保存 2 个 SKU，1 个失败/)
    assert.deepEqual(view.state.batchPriceRows.map((item) => item.offerNo), ['OFR_2'])
    assert.equal(view.state.selectedRows.length, 0)
    fail = false
    await view.state.submitPrice()
    assert.equal(writes.length, 4)
    assert.ok(writes[3].url.endsWith('OFR_2'))
    assert.equal(view.state.priceVisible, false)
  } finally { view.unmount() }
})

test('保存过程中防重复提交和关闭，切回单个改价清除批量状态', async () => {
  let resolveWrite
  const { view, writes } = await mountOffers([offer(1)], () => new Promise((resolve) => { resolveWrite = resolve }))
  try {
    openBatch(view)
    view.state.priceForm.unitPriceYuan = 10
    view.state.applyBatchPrice()
    const saving = view.state.submitPrice()
    await view.state.submitPrice()
    let closed = false
    view.state.beforePriceClose(() => { closed = true })
    assert.equal(closed, false)
    assert.equal(writes.length, 1)
    resolveWrite(true)
    await saving
    view.state.openEdit(view.state.list[0])
    assert.equal(view.state.priceIsBatch, false)
    assert.equal(view.state.batchPriceRows.length, 0)
    assert.equal(view.state.priceForm.unitPriceYuan, 12)
    view.state.beforePriceClose(() => { closed = true })
    assert.equal(closed, true)
  } finally { view.unmount() }
})
