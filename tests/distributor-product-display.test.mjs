import assert from 'node:assert/strict'
import { test } from 'node:test'
import { mountProductList, flushProductList } from './support/product-list-sfc-harness.mjs'

const pricingConfig = (rule, inherited = false) => ({
  distributionInherited: inherited,
  distributionRule: rule,
  salesInherited: true,
  salesRule: null,
  serviceFeeInherited: true,
  serviceFeeRule: null,
  hideInherited: true,
  hideRule: null,
  taxInherited: true,
  taxMetadata: null
})
const formula = (extra = {}) => ({
  mode: 'CUSTOM',
  base: 'MARKET_PRICE',
  percentage: 95,
  operator: 'ADD',
  operand: 1,
  ...extra
})
const product = (extra = {}) => ({
  buyerProductCode: 'BPD_1',
  platformSkuCode: 'SKU_1',
  spuCode: 'SPU_1',
  spuName: '薯片',
  skuName: '原味',
  productType: 'FOOD',
  marketPriceCents: 18000,
  distPriceCents: 17200,
  pricingRule: '自定义公式',
  currentPricingVersionId: 42,
  pricingStatus: 'READY',
  buyerPricingConfig: pricingConfig(formula()),
  ...extra
})
const tree = [
  {
    categoryCode: 'CAT_016',
    categoryName: '食品',
    children: [
      { id: 999, categoryCode: 'CAT_016_001', categoryName: '零食' },
      { categoryCode: 'CAT_016_004', categoryName: '饮料' }
    ]
  }
]
async function mount(items, options = {}) {
  const requests = []
  const view = mountProductList(
    {
      get: async (request) => {
        requests.push(request)
        if (request.url === '/supply-chain/categories/management-tree')
          return options.categories ? await options.categories() : tree
        assert.equal(request.url, '/supply-chain/buyers/BYR_008/products')
        return { list: items, total: items.length }
      }
    },
    undefined,
    {
      entryFile: 'views/supplier/distribution/distributor/detail/ProductList.vue',
      props: { buyerCode: 'BYR_008', productTypeItems: [{ id: 'FOOD', name: '吃喝玩乐' }] },
      modules: options.dictionary
        ? {
            '@/utils/dict': {
              DICT_TYPE: { SUPPLY_CHAIN_TAX_RATE: 'supply_chain_tax_rate' },
              getStrDictOptions: () => [],
              getDictLabel: (type, value) => options.dictionary[type]?.[value] || ''
            }
          }
        : undefined
    }
  )
  await flushProductList()
  return {
    view,
    requests,
    column: (label) =>
      view
        .components('ElTableColumn')
        .find((c) => c.props.label === label)
        .text.trim(),
    categoryRequests: () => requests.filter((r) => r.url.includes('/categories/'))
  }
}

test('分类编码按树的子节点编码映射为名称，未知编码保留且分页复用映射', async () => {
  const items = ['CAT_016_001', 'CAT_016_004', 'CAT_MISSING'].map((code, index) =>
    product({ buyerProductCode: `BPD_${index}`, productClassification: code })
  )
  const { view, column, categoryRequests } = await mount(items)
  try {
    assert.equal(column('类型/分类'), '吃喝玩乐 / 零食   吃喝玩乐 / 饮料   吃喝玩乐 / CAT_MISSING')
    assert.equal(categoryRequests().length, 1)
    assert.equal(categoryRequests()[0].params, undefined)
    await view.state.getList()
    assert.equal(categoryRequests().length, 1)
  } finally {
    view.unmount()
  }
})

test('历史字典分类显示标签且不额外读取分类树', async () => {
  const { view, column, categoryRequests } = await mount(
    [product({ productClassification: 'SNACK' })],
    {
      dictionary: { supply_chain_product_classification: { SNACK: '零食' } }
    }
  )
  try {
    assert.equal(column('类型/分类'), '吃喝玩乐 / 零食')
    assert.equal(categoryRequests().length, 0)
  } finally {
    view.unmount()
  }
})

test('分类查询失败保留商品与编辑快照，刷新可重试并恢复名称', async () => {
  let fail = true
  const item = product({ productClassification: 'CAT_016_001' })
  const { view, column, categoryRequests } = await mount([item], {
    categories: async () => {
      if (fail) throw new Error('category read failed')
      return tree
    }
  })
  try {
    assert.equal(view.state.total, 1)
    assert.equal(column('类型/分类'), '吃喝玩乐 / CAT_016_001')
    assert.ok(
      view.messages.some((m) => m.type === 'warning' && m.text.includes('分类名称读取失败'))
    )
    view.state.openAdjust(item)
    assert.ok(view.state.adjustSnapshot)
    fail = false
    await view.state.getList()
    assert.equal(column('类型/分类'), '吃喝玩乐 / 零食')
    assert.equal(categoryRequests().length, 2)
  } finally {
    view.unmount()
  }
})

for (const [base, label] of Object.entries({
  MARKET_PRICE: '市场价',
  SUGGESTED_SALE_PRICE: '销售建议价',
  SUPPLY_PRICE: '供应价'
}))
  for (const [operator, symbol, unit] of [
    ['ADD', '+', '元'],
    ['SUBTRACT', '-', '元'],
    ['MULTIPLY', '×', ''],
    ['DIVIDE', '÷', '']
  ])
    test(`列表与改价弹窗展示完整公式：${base}/${operator}`, async () => {
      const item = product({
        buyerPricingConfig: pricingConfig(
          formula({ base, operator, percentage: 95.25, operand: 1.25 })
        )
      })
      const before = JSON.stringify(item)
      const { view, column } = await mount([item])
      try {
        const expected = `分销价=(${label}×95.25%)${symbol}1.25${unit}`
        assert.equal(column('分销价规则'), expected)
        view.state.openAdjust(item)
        await flushProductList()
        assert.ok(view.text().includes(`当前规则：${expected}`))
        assert.equal(view.state.list[0].distPriceCents, 17200)
        assert.equal(JSON.stringify(item), before)
      } finally {
        view.unmount()
      }
    })

for (const operand of [0, 0.01])
  test(`零和小金额完整显示，不丢失百分比或金额项：${operand}`, async () => {
    const { view, column } = await mount([
      product({ buyerPricingConfig: pricingConfig(formula({ percentage: 100, operand })) })
    ])
    try {
      assert.equal(column('分销价规则'), `分销价=(市场价×100%)+${operand}元`)
    } finally {
      view.unmount()
    }
  })

test('直接市场价显示明确等式', async () => {
  const { view, column } = await mount([
    product({
      pricingRule: '等于市场价',
      buyerPricingConfig: pricingConfig({ mode: 'DIRECT_MARKET_PRICE' })
    })
  ])
  try {
    assert.equal(column('分销价规则'), '分销价=市场价')
  } finally {
    view.unmount()
  }
})

test('后端缺少旧文案时，列表与改价弹窗仍按结构化配置显示公式', async () => {
  const item = product({ pricingRule: undefined })
  const { view, column } = await mount([item])
  try {
    const expected = '分销价=(市场价×95%)+1元'
    assert.equal(column('分销价规则'), expected)
    view.state.openAdjust(item)
    await flushProductList()
    assert.ok(view.text().includes(`当前规则：${expected}`))
  } finally {
    view.unmount()
  }
})

test('继承不显示保存但未启用的覆盖公式', async () => {
  const { view, column } = await mount([
    product({ buyerPricingConfig: pricingConfig(formula(), true) })
  ])
  try {
    assert.equal(column('分销价规则'), '继承商品默认')
  } finally {
    view.unmount()
  }
})

for (const [name, extra, expected] of [
  ['历史L2无结构化规则', { buyerPricingConfig: null, currentPricingVersionId: null }, '自定义公式'],
  ['缺少基数', { buyerPricingConfig: pricingConfig(formula({ base: null })) }, '自定义公式'],
  [
    '缺少百分比',
    { buyerPricingConfig: pricingConfig(formula({ percentage: null })) },
    '自定义公式'
  ],
  [
    '未知运算符',
    { buyerPricingConfig: pricingConfig(formula({ operator: 'UNKNOWN' })) },
    '自定义公式'
  ],
  ['缺少运算值', { buyerPricingConfig: pricingConfig(formula({ operand: null })) }, '自定义公式'],
  ['无当前版本忽略旧配置', { currentPricingVersionId: null, pricingRule: '继承L1' }, '继承L1'],
  ['空旧数据', { buyerPricingConfig: null, pricingRule: undefined }, '-']
])
  test(`不猜测残缺或历史公式：${name}`, async () => {
    const { view, column } = await mount([product(extra)])
    try {
      assert.equal(column('分销价规则'), expected)
    } finally {
      view.unmount()
    }
  })
