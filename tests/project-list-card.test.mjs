import assert from 'node:assert/strict'
import test from 'node:test'
import { mountProductList, flushProductList } from './support/product-list-sfc-harness.mjs'

test('项目卡片展示项目类型及底部分销商信息，保留详情入口但不显示列表编辑按钮', async () => {
  const rows = [
    { projectCode: 'PRJ_1', projectName: '项目一', projectType: 'TYPE_A', buyerName: '宜宾三江汇海', settlementBuyerName: '结算分销商' },
    { projectCode: 'PRJ_2', projectName: '项目二', projectType: 'UNKNOWN_TYPE', settlementBuyerCode: 'BUY_002' },
    { projectCode: 'PRJ_3', projectName: '项目三' }
  ]
  const view = mountProductList({
    get: async () => ({ list: rows, total: rows.length })
  }, undefined, {
    entryFile: 'views/supplier/distribution/project/index.vue',
    modules: {
      '@/utils/dict': {
        getStrDictOptions: () => [],
        getDictLabel: (type, value) => type === 'supply_chain_project_type' && value === 'TYPE_A' ? '测试项目类型' : ''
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
    const footers = []
    const visit = (node) => {
      if (node.props?.class === 'project-card__footer') footers.push(node)
      node.children?.forEach(visit)
    }
    visit(view.container)
    const text = (node) => [node.text || '', ...(node.children || []).map(text)].join(' ')
    assert.equal(footers.length, 3)
    assert.match(text(footers[0]), /关联分销商：宜宾三江汇海.*结算方：结算分销商.*查看详情.*→/)
    assert.match(text(footers[1]), /结算方：BUY_002/)
    assert.match(text(footers[2]), /结算方：-/)
    assert.ok(footers.every((footer) => !text(footer).includes('编辑')))
    assert.equal(footers[0].children.filter((node) => node.tag)[0].props.class, 'project-card__parties')
    view.allButtons().find((item) => item.props.class === 'project-card__detail').props.onClick()
    assert.equal(view.state.detailVisible, true)
    assert.equal(view.state.detailProjectCode, 'PRJ_1')
    assert.ok(!view.allButtons().some((item) => item.text.trim() === '编辑'))
  } finally { view.unmount() }
})
