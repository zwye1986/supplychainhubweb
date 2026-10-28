import assert from 'node:assert/strict'
import { test } from 'node:test'
import { mountProductList, flushProductList } from './support/product-list-sfc-harness.mjs'

test('分销商品直接展示SKU规格，移除目录供给状态及刷新操作', async () => {
  const row = {
    buyerProductCode: 'BPD_1',
    platformSkuCode: 'SKU_011_001',
    skuName: '优惠卡券测试',
    spuCode: 'SPU_011',
    managementMode: 'AUTO_SELECTION',
    publicationState: 'PUBLISHED',
    availabilityStatus: 'UNKNOWN',
    catalogRefreshReason: 'SOURCE_CHANGED'
  }
  const view = mountProductList({ get: async () => ({ list: [row], total: 1 }) }, undefined, {
    props: { buyerCode: 'BYR_1' },
    entryFile: 'views/supplier/distribution/distributor/detail/ProductList.vue'
  })
  try {
    await flushProductList()
    const sku = view.components('ElTableColumn').find((item) => item.props.label === 'SKU规格')
    assert.ok(sku.text.includes('优惠卡券测试'))
    assert.ok(sku.text.includes('SKU_011_001'))
    assert.ok(!view.text().includes('v2下单编码'))
    assert.ok(
      !view.components('ElTableColumn').some((item) => item.props.label === '分销商品编号(BPD)'),
      '分销列表不渲染分销商品编号(BPD)列'
    )
    assert.ok(!view.components('ElTableColumn').some((item) => item.props.label === '目录/供给状态'))
    const labels = view.components('ElTableColumn').map((item) => item.props.label)
    assert.equal(labels.indexOf('分销价(元)') + 1, labels.indexOf('是否含税'))
    assert.ok(!view.allButtons().some((item) => item.text.trim() === '刷新状态'))
    assert.ok(!view.allButtons().some((item) => item.text.trim() === '重算'))
    assert.ok(view.allButtons().some((item) => item.text.trim() === '改价'))
    assert.ok(view.allButtons().some((item) => item.text.trim() === '移除'))
    assert.ok(!view.text().includes('已发布'))
    assert.ok(!view.text().includes('供给待确认'))
    assert.ok(!view.text().includes('定价来源已更新，需重新评估'))
  } finally {
    view.unmount()
  }
})

for (const kind of ['distributor', 'project']) {
  test(`${kind}真实列表直接展示SKU规格且不出现下单编码文案`, async () => {
    const row = {
      listingCode: 'PLT_2',
      buyerProductCode: 'BPD_1',
      canonicalBuyerSkuCode: 'BPD_1',
      platformSkuCode: 'SKU_011_001',
      skuName: '卡券规格',
      spuCode: 'SPU_011',
      acceptanceListingNo: 'LST_3'
    }
    const view = mountProductList({ get: async () => ({ list: [row], total: 1 }) }, undefined, {
      props: { buyerCode: 'BYR_1', projectCode: 'PRJ_1' },
      entryFile: `views/supplier/distribution/${kind}/detail/ProductList.vue`
    })
    try {
      await flushProductList()
      const sku = view.components('ElTableColumn').find((item) => item.props.label === 'SKU规格')
      assert.ok(sku.text.includes('卡券规格'))
      assert.ok(sku.text.includes('SKU_011_001'))
      assert.ok(!view.text().includes('v2下单编码'))
      assert.ok(!view.text().includes('旧 v1'))
      if (kind === 'distributor') {
        assert.ok(
          !view
            .components('ElTableColumn')
            .some((item) => item.props.label === '分销商品编号(BPD)'),
          '分销列表不渲染分销商品编号(BPD)列'
        )
      }
    } finally {
      view.unmount()
    }
  })
}
