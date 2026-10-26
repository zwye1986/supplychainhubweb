import assert from 'node:assert/strict'
import test from 'node:test'
import { mountProductList, flushProductList } from './support/product-list-sfc-harness.mjs'

test('项目详情顶部仅保留四项摘要和状态标签，项目类型与商品类型留在基础信息', async () => {
  const view = mountProductList({
    get: async () => ({
      projectCode: 'PRJ_001', projectName: '中秋福利', status: 'ACTIVE',
      projectType: 'OTHER', buyerName: '关联分销商', settlementBuyerName: '结算分销商',
      startDate: '2026-08-01', endDate: '2027-08-01', skuCount: 5,
      productTypes: [{ id: 'TYPE_1', name: '商品类型一' }]
    })
  }, undefined, {
    entryFile: 'views/supplier/distribution/project/detail/index.vue',
    props: { modelValue: true, projectCode: 'PRJ_001' },
    modules: {
      './ProductList.vue': { __esModule: true, default: { render: () => null } },
      './ProjectApplicationCredentials.vue': { __esModule: true, default: { render: () => null } }
    }
  })
  try {
    await view.exposed.reload()
    await flushProductList()
    const summary = view.components('ElDescriptions')[0]
    assert.equal(summary.props.column, 4)
    assert.equal(summary.props.direction, 'vertical')
    assert.equal(summary.props.border, undefined)
    const fields = view.components('ElDescriptionsItem')
    assert.deepEqual(fields.map((item) => item.props.label), [
      '关联分销商', '结算方', '项目周期', '分销商品SKU数'
    ])
    assert.deepEqual(fields.map((item) => item.text.trim()), [
      '关联分销商', '结算分销商', '2026-08-01 ~ 2027-08-01', '5个'
    ])
    assert.deepEqual(view.components('DictTag').map((item) => item.props.type), ['supply_chain_project_status'])
    const labels = view.components('ElFormItem').map((item) => item.props.label)
    assert.ok(labels.includes('项目类型'))
    assert.ok(labels.includes('商品类型'))
    assert.ok(!labels.includes('目录模式'))
    view.state.project.skuCount = 0
    await flushProductList()
    assert.equal(view.components('ElDescriptionsItem')[3].text.trim(), '0个')
  } finally { view.unmount() }
})
