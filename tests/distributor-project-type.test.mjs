import assert from 'node:assert/strict'
import test from 'node:test'
import { mountProductList, flushProductList } from './support/product-list-sfc-harness.mjs'

test('分销商关联项目展示项目类型字典名称，未知类型保留原值，缺失时显示占位符', async () => {
  const view = mountProductList({
    get: async () => ({ list: [
      { projectCode: 'P_001', projectType: 'KNOWN_TYPE' },
      { projectCode: 'P_002', projectType: 'UNKNOWN_TYPE' },
      { projectCode: 'P_003' }
    ] })
  }, undefined, {
    entryFile: 'views/supplier/distribution/distributor/detail/ProjectList.vue',
    props: { buyerCode: 'BUY_001' },
    modules: {
      '@/utils/dict': {
        getDictLabel: (type, value) => type === 'supply_chain_project_type' && value === 'KNOWN_TYPE' ? '测试项目类型' : ''
      }
    }
  })
  try {
    await flushProductList()
    const cards = view.components('ElCard')
    assert.equal(cards.length, 3)
    assert.match(cards[0].text, /项目类型：测试项目类型/)
    assert.match(cards[1].text, /项目类型：UNKNOWN_TYPE/)
    assert.match(cards[2].text, /项目类型：-/)
  } finally { view.unmount() }
})
