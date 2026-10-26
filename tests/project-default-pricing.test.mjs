import assert from 'node:assert/strict'
import { test } from 'node:test'
import { mountProductList, flushProductList } from './support/product-list-sfc-harness.mjs'

test('项目新增留空保留上游90元继承，不把建议价100元提交为项目覆盖', async () => {
  const requests = []
  const view = mountProductList(
    {
      post: async (request) => {
        requests.push(request)
        return { saveState: 'COMMITTED', catalogResults: [] }
      }
    },
    undefined,
    {
      entryFile: 'views/supplier/distribution/project/detail/ProductSelectDialog.vue',
      props: { projectCode: 'PRJ_1', buyerCode: 'BYR_1' }
    }
  )
  try {
    view.state.handleSelectionChange([
      {
        platformSkuCode: 'SKU_1',
        skuName: '测试规格',
        marketPriceCents: 12000,
        suggestedSalePriceCents: 10000,
        distPriceCents: 9000
      }
    ])
    await flushProductList()
    await view.state.handleSubmit()

    assert.equal(requests.length, 1)
    assert.equal(requests[0].url, '/supply-chain/projects/PRJ_1/products')
    assert.deepEqual(requests[0].data, { items: [{ platformSkuCode: 'SKU_1' }] })
  } finally {
    view.unmount()
  }
})
