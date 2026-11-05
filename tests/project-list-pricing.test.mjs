import assert from 'node:assert/strict'
import fs from 'node:fs'
import { createRequire } from 'node:module'
import vm from 'node:vm'
import { test } from 'node:test'
import ts from 'typescript'
import * as vue from 'vue'
import { parse, compileScript } from 'vue/compiler-sfc'

const require = createRequire(import.meta.url)
const { descriptor } = parse(
  fs.readFileSync('src/views/supplier/distribution/project/detail/ProductList.vue', 'utf8')
)
const script = compileScript(descriptor, { id: 'project-pricing', inlineTemplate: true })
const js = ts.transpileModule(script.content, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 }
}).outputText
const money = { exports: {} }
vm.runInNewContext(
  ts.transpileModule(fs.readFileSync('src/utils/money.ts', 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS }
  }).outputText,
  money
)
const rule = { mode: 'CUSTOM', base: 'MARKET_PRICE', percentage: 90, operator: 'ADD', operand: 5 }

// 执行真实 SFC 和模板；只隔离查询接口、未打开的弹窗及表格外壳。
async function render(row) {
  const exports = {}
  vm.runInNewContext(js, {
    exports,
    ...vue,
    useMessage: () => ({}),
    require: (name) => {
      if (name === '@/api/supplier/distribution')
        return { ProjectApi: { getProductPage: async () => ({ list: [row], total: 1 }) } }
      if (name === './projectPricing') return { createEmptyProjectPricing: () => ({}) }
      if (name === '@/utils/money') return money.exports
      if (name === '@/utils/dict') return { getDictLabel: () => '', DICT_TYPE: {} }
      if (name.endsWith('.vue')) return { default: { render: () => null } }
      if (name.startsWith('@/')) return {}
      return require(name)
    }
  })
  const node = (type, text = '') => ({ type, text, children: [], props: {}, parent: null })
  const renderer = vue.createRenderer({
    createElement: node,
    createText: (text) => node('#text', text),
    createComment: () => node('#comment'),
    setText: (target, text) => (target.text = text),
    setElementText: (target, text) => (target.text = text),
    parentNode: (target) => target.parent,
    nextSibling: () => null,
    patchProp: (target, key, _old, value) => (target.props[key] = value),
    insert: (target, parent, anchor) => {
      target.parent = parent
      const index = parent.children.indexOf(anchor)
      parent.children.splice(index < 0 ? parent.children.length : index, 0, target)
    },
    remove: (target) => target.parent.children.splice(target.parent.children.indexOf(target), 1)
  })
  const app = renderer.createApp(exports.default, { projectCode: 'PRJ_TEST' })
  for (const name of ['ContentWrap', 'ElButton', 'Pagination']) {
    app.component(name, {
      setup:
        (_, { slots }) =>
        () =>
          vue.h('div', slots.default?.())
    })
  }
  app.component('Dialog', { render: () => null })
  app.component('ElTable', {
    setup(_, { attrs, slots }) {
      vue.provide('rows', () => attrs.data)
      return () => vue.h('table', slots.default?.())
    }
  })
  app.component('ElTableColumn', {
    setup(_, { attrs, slots }) {
      const rows = vue.inject('rows')
      return () =>
        vue.h(
          'td',
          { label: attrs.label },
          rows().map((row) => slots.default?.({ row }))
        )
    }
  })
  app.directive('loading', {})
  const root = node('root')
  app.mount(root)
  await new Promise((resolve) => setImmediate(resolve))
  await vue.nextTick()
  const text = (target) => target.text + target.children.map(text).join('')
  const cells = {}
  const collect = (target) => {
    if (target.type === 'td') cells[target.props.label] = text(target)
    target.children.forEach(collect)
  }
  collect(root)
  app.unmount()
  return cells
}

for (const config of [undefined, { distributionInherited: true, distributionRule: rule }]) {
  test(`无专属价规则为空，不展示默认文案或继承残留公式：${JSON.stringify(config)}`, async () => {
    const cells = await render({
      listingCode: 'PLT_TEST',
      distPriceCents: 9500,
      finalPriceCents: 9500,
      projectPriceCovered: false,
      pricingRule: '分销价=建议销售价',
      projectPricingConfig: config
    })
    assert.equal(cells['项目专属价规则'], '-')
    assert.equal(cells['项目专属价（元）'], '—')
    assert.equal(cells['基础分销价(元)'], '95.00')
    assert.equal(cells['最终结算价（元）'], '95.00')
  })
}

for (const [price, expected] of [
  [9500, '95.00'],
  [0, '0.00'],
  [null, '-']
]) {
  test(`项目显式覆盖保留公式和金额：${expected}`, async () => {
    const cells = await render({
      listingCode: 'PLT_TEST',
      distPriceCents: 9100,
      projectPriceCovered: true,
      projectPriceCents: price,
      finalPriceCents: price,
      projectPricingConfig: { distributionInherited: false, distributionRule: rule }
    })
    assert.equal(cells['项目专属价规则'], '分销价=市场价*90%+5元')
    assert.equal(cells['项目专属价（元）'], expected)
    assert.equal(cells['最终结算价（元）'], expected)
    assert.equal(cells['基础分销价(元)'], '91.00')
  })
}
