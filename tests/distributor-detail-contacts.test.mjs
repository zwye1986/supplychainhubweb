import assert from 'node:assert/strict'
import test from 'node:test'
import { mountProductList, flushProductList } from './support/product-list-sfc-harness.mjs'

// 日期展示沿用浏览器本地时区；固定为联调约定的上海时区，避免测试依赖执行机器设置。
process.env.TZ = 'Asia/Shanghai'

const emptyComponent = { __esModule: true, default: { render: () => null } }
const mountDetail = (get) => mountProductList({ get }, undefined, {
  entryFile: 'views/supplier/distribution/distributor/detail/index.vue',
  props: { modelValue: true, buyerCode: 'BUY_001' },
  modules: {
    './InvoiceInfo.vue': emptyComponent,
    './ProjectList.vue': emptyComponent,
    './ProductList.vue': emptyComponent,
    './RoutingConfig.vue': emptyComponent,
    './HierarchyList.vue': emptyComponent
  }
})

test('分销商详情不显示暂停和移入黑名单按钮，保留编辑与恢复操作', async () => {
  let status = 'ACTIVE'
  const view = mountDetail(async () => ({ buyerCode: 'BUY_001', status }))
  try {
    for (const [nextStatus, expected] of [
      ['ACTIVE', ['编辑']],
      ['SUSPENDED', ['编辑', '恢复']],
      ['BLACKLIST', ['编辑', '移出黑名单']]
    ]) {
      status = nextStatus
      await view.exposed.reload()
      await flushProductList()
      assert.deepEqual(view.allButtons().map((item) => item.text.trim()), expected)
    }
  } finally { view.unmount() }
})

test('分销商详情顶部仅展示五项摘要，统计保留零值，其余字段保留在基础信息中', async () => {
  const view = mountDetail(async () => ({
    buyerCode: 'BUY_001', buyerName: '测试分销商', distributionLevel: 1,
    cooperationModes: ['DIRECT'], projectCount: 5, skuCount: 0,
    sellableCategories: ['FOOD'], productTypes: [{ id: 'TYPE_1', name: '测试类型' }]
  }))
  try {
    await view.exposed.reload()
    await flushProductList()
    const summary = view.components('ElDescriptions')[0]
    assert.equal(summary.props.column, 5)
    assert.equal(summary.props.direction, 'vertical')
    assert.equal(summary.props.border, undefined)
    const items = view.components('ElDescriptionsItem')
    assert.deepEqual(items.map((item) => item.props.label), [
      '分销等级', '上级分销商', '合作模式', '关联项目', '分销商品数（SKU）'
    ])
    assert.equal(items[1].text.trim(), '—（顶级）')
    assert.equal(items[3].text.trim(), '5个')
    assert.equal(items[4].text.trim(), '0个')
    const labels = view.components('ElFormItem').map((item) => item.props.label)
    for (const label of ['分销等级', '上级分销商', '合作模式', '分销商类型']) {
      assert.ok(!labels.includes(label))
    }
    for (const label of ['分销品类', '商品类型', '供货择优倾向']) {
      assert.ok(labels.includes(label))
    }
  } finally { view.unmount() }
})

test('分销商详情联系信息按姓名、手机号、邮箱展示为居中带边框的多行表格', async () => {
  const contacts = [
    { id: 1, name: '张三', mobile: '13245670895', email: '' },
    { id: 2, name: '李四', mobile: '13800000000', email: 'li@example.com' }
  ]
  const view = mountDetail(async () => ({ buyerCode: 'BUY_001', contacts }))
  try {
    await view.exposed.reload()
    await flushProductList()
    const table = view.components('ElTable')[0]
    assert.equal(table.props.border, '')
    assert.equal(table.props['header-cell-class-name'], '!font-400')
    assert.deepEqual(table.props.data, contacts)
    const columns = view.components('ElTableColumn')
    assert.deepEqual(columns.map((item) => item.props.label), ['姓名', '手机号', '邮箱'])
    assert.ok(columns.every((item) => item.props.align === 'center'))
    assert.match(columns[0].text, /张三.*李四/)
    assert.match(columns[1].text, /13245670895.*13800000000/)
    assert.match(columns[2].text, /-.*li@example.com/)
  } finally { view.unmount() }
})

test('分销商详情刷新为无联系人时清除旧联系信息', async () => {
  let contacts = [{ name: '张三', mobile: '13800000000' }]
  const view = mountDetail(async () => ({ buyerCode: 'BUY_001', contacts }))
  try {
    await view.exposed.reload()
    await flushProductList()
    contacts = undefined
    await view.exposed.reload()
    await flushProductList()
    assert.deepEqual(view.components('ElTable')[0].props.data, [])
    assert.ok(!view.components('ElTableColumn')[0].text.includes('张三'))
  } finally { view.unmount() }
})

test('分销商详情两处上级都展示直属名称而不是编码', async () => {
  const view = mountDetail(async () => ({
    buyerCode: 'BYR_CHILD',
    parentBuyerCode: 'BYR_MIDDLE',
    parentBuyerName: '直属二级分销商',
    parentName: '旧名称不能覆盖接口名称'
  }))
  try {
    await view.exposed.reload()
    await flushProductList()
    for (const component of ['ElDescriptionsItem', 'ElFormItem']) {
      const item = view.components(component).find((item) => item.props.label === '上级分销商')
      assert.equal(item.text.trim(), '直属二级分销商')
    }
  } finally { view.unmount() }
})

for (const [label, value] of [
  ['毫秒时间戳', 1792488521812],
  ['数字字符串', '1792488521812'],
  ['日期字符串', '2026-10-20 17:28:41']
]) {
  test(`分销商详情两处合作开始时间都格式化${label}`, async () => {
    const view = mountDetail(async () => ({ cooperationStartedAt: value }))
    try {
      await view.exposed.reload()
      await flushProductList()
      for (const component of ['ElDescriptionsItem', 'ElFormItem']) {
        const item = view.components(component).find((item) => item.props.label === '合作开始时间')
        assert.equal(item.text.trim(), '2026-10-20 17:28:41')
      }
    } finally { view.unmount() }
  })
}

test('分销商详情刷新后缺失上级和空或无效日期显示占位，不残留上一条记录', async () => {
  let detail = { parentBuyerName: '原上级', cooperationStartedAt: 1792488521812 }
  const view = mountDetail(async () => detail)
  try {
    await view.exposed.reload()
    await flushProductList()
    for (const date of [null, '', '不是日期']) {
      detail = { parentBuyerCode: 'BYR_MISSING', parentName: '旧兼容字段', cooperationStartedAt: date }
      await view.exposed.reload()
      await flushProductList()
      for (const component of ['ElDescriptionsItem', 'ElFormItem']) {
        for (const label of ['上级分销商', '合作开始时间']) {
          const item = view.components(component).find((item) => item.props.label === label)
          assert.equal(item.text.trim(), '-')
        }
      }
    }
  } finally { view.unmount() }
})
