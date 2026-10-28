import assert from 'node:assert/strict'
import test from 'node:test'
import { createRequire } from 'node:module'
import { mountProductList, flushProductList } from './support/product-list-sfc-harness.mjs'

const require = createRequire(import.meta.url)
const { ElForm, ElFormItem, ID_INJECTION_KEY } = require('element-plus')
const product = (spuCode, names) => ({
  spuCode,
  spuName: spuCode,
  skus: names.map((skuName, index) => ({
    skuCode: `SKU_${spuCode.slice(4)}_00${index + 1}`,
    skuName,
    status: 10,
    marketPrice: 10000,
    faceValue: 10000,
    suggestedSalePriceRule: { mode: 'EQUAL_MARKET_PRICE' }
  }))
})

for (const target of ['SPU_012', undefined]) test(`真实表单从多规格商品切换到${target || '新增商品'}，不回填上一商品的SKU`, async () => {
  const products = {
    SPU_013: product('SPU_013', ['可乐', '雪碧', '芬达']),
    SPU_012: product('SPU_012', ['100元'])
  }
  const view = mountProductList({
    get: async ({ url }) => products[url.split('/').at(-1)] || { list: [] }
  }, undefined, {
    entryFile: 'views/supplier/product/list/form/index.vue',
    components: { ElForm, ElFormItem },
    provides: [[ID_INJECTION_KEY, { prefix: 1, current: 0 }]]
  })
  try {
    await view.exposed.open('SPU_013')
    await flushProductList()
    assert.equal(view.state.formData.skus.length, 3)
    view.state.dialogVisible = false
    await flushProductList()
    await view.exposed.open(target)
    await flushProductList()
    assert.deepEqual(view.state.formData.skus.map(sku => [sku.skuCode, sku.skuName]), [
      target ? ['SKU_012_001', '100元'] : ['', '']
    ])
    assert.equal(view.components('ElTable')[0].props.data.length, 1)
  } finally {
    view.unmount()
  }
})
