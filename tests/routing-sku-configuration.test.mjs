import assert from 'node:assert/strict'
import fs from 'node:fs'
import { createRequire } from 'node:module'
import vm from 'node:vm'
import { test } from 'node:test'
import ts from 'typescript'
import * as vue from 'vue'
import { parse, compileScript, compileTemplate } from 'vue/compiler-sfc'

const require = createRequire(import.meta.url)
const evaluate = (source, imports = require) => {
  const exports = {}
  vm.runInNewContext(
    ts.transpileModule(source, {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 }
    }).outputText,
    { exports, require: imports, ...vue }
  )
  return exports
}
const plain = (value) => JSON.parse(JSON.stringify(value))
const settle = async () => {
  await new Promise((resolve) => setImmediate(resolve))
  await vue.nextTick()
}
const row = (skuCode) => ({
  skuCode,
  skuName: skuCode,
  marketPrice: 1234,
  suggestedSalePrice: null
})

test('真实 API：目录重复键、routeMode、版本分页与完整 SKU 保存', async () => {
  const calls = []
  const request = Object.fromEntries(
    ['get', 'post', 'put', 'delete'].map((method) => [
      method,
      async (data) => {
        calls.push({ method, ...data })
        return data
      }
    ])
  )
  const { RoutingApi } = evaluate(fs.readFileSync('src/api/routing/index.ts', 'utf8'), (name) =>
    name === '@/config/axios' ? request : require(name)
  )
  await RoutingApi.getPage({ routeMode: 'FIXED' })
  assert.equal(calls.at(-1).params.routeMode, 'FIXED')
  await RoutingApi.getProductOptions({
    distributorCodes: [' A ', 'B'],
    projectCodes: [' P '],
    productTypeCodes: [' T '],
    keyword: ' sku ',
    pageNo: 2,
    pageSize: 20
  })
  const options = calls.at(-1)
  assert.equal(options.url, '/supply-chain/routing-rules/product-options')
  assert.equal(options.params.keyword, 'sku')
  assert.match(options.paramsSerializer(options.params), /distributorCodes=A&distributorCodes=B/)
  assert.deepEqual(plain(options.params.projectCodes), ['P'])
  await RoutingApi.getProducts('R/1', { policyVersionId: 12, pageNo: 3, pageSize: 20 })
  assert.equal(calls.at(-1).url, '/supply-chain/routing-rules/R%2F1/products')
  assert.equal(calls.at(-1).params.policyVersionId, 12)
  const data = {
    ruleCode: 'R1',
    name: '规则',
    skuCodes: ['SKU_1', 'SKU_2'],
    priorities: [],
    routeMode: 'AUTO'
  }
  await RoutingApi.create(data)
  assert.deepEqual(plain(calls.at(-1).data.skuCodes), data.skuCodes)
  await RoutingApi.update('R1', data)
  assert.deepEqual(plain(calls.at(-1).data.skuCodes), data.skuCodes)
  assert.equal(calls.at(-1).data.ruleCode, 'R1')
  const fixed = {
    ...data,
    routeMode: 'FIXED',
    supplierMode: 'ALL',
    supplierCodes: ['AUTO_CACHE'],
    primarySupplierCode: 'PRIMARY'
  }
  const before = plain(fixed)
  for (const save of [() => RoutingApi.create(fixed), () => RoutingApi.update('R1', fixed)]) {
    await save()
    assert.equal(calls.at(-1).data.supplierMode, 'SPECIFIED')
    assert.deepEqual(plain(calls.at(-1).data.supplierCodes), ['PRIMARY'])
    assert.deepEqual(fixed, before, '保存映射不得修改表单的 AUTO 本地缓存')
  }
})

// 编译并挂载真实 SFC；仅隔离 HTTP 和 Element Plus 表格/弹窗外壳。
async function mount(file, api, input = {}) {
  const imports = (name) => {
    if (name === '@/api/routing') return { RoutingApi: api }
    if (name === '@/utils/money') return evaluate(fs.readFileSync('src/utils/money.ts', 'utf8'))
    if (name === '@/utils/dict') return { getDictLabel: (_type, value) => value }
    if (name === '@/utils/sku-shelf') return evaluate(fs.readFileSync('src/utils/sku-shelf.ts', 'utf8'))
    if (name === './products') return evaluate(fs.readFileSync('src/views/supplier/routing/rule/products.ts', 'utf8'), imports)
    if (name === './RuleProductTable.vue') {
      return {
        __esModule: true,
        default: loadComponent('src/views/supplier/routing/rule/RuleProductTable.vue')
      }
    }
    return require(name)
  }
  const loadComponent = (filename) => {
    const { descriptor } = parse(fs.readFileSync(filename, 'utf8'))
    const script = compileScript(descriptor, { id: filename })
    const component = evaluate(script.content, imports).default
    const template = compileTemplate({
      source: descriptor.template.content,
      filename,
      id: filename,
      compilerOptions: { bindingMetadata: script.bindings }
    })
    assert.deepEqual(template.errors, [])
    component.render = evaluate(template.code, imports).render
    return component
  }
  const component = loadComponent(file)
  const node = (type, text = '') => ({ type, text, children: [], props: {}, parent: null })
  const renderer = vue.createRenderer({
    createElement: node,
    createText: (text) => node('#text', text),
    createComment: () => node('#comment'),
    setText: (n, text) => (n.text = text),
    setElementText: (n, text) => (n.text = text),
    parentNode: (n) => n.parent,
    nextSibling: (n) => n.parent?.children[n.parent.children.indexOf(n) + 1] ?? null,
    patchProp: (n, key, _old, value) => (n.props[key] = value),
    insert(n, parent, anchor) {
      if (n.parent) n.parent.children.splice(n.parent.children.indexOf(n), 1)
      n.parent = parent
      const index = anchor ? parent.children.indexOf(anchor) : -1
      parent.children.splice(index < 0 ? parent.children.length : index, 0, n)
    },
    remove(n) {
      n.parent.children.splice(n.parent.children.indexOf(n), 1)
    }
  })
  const props = vue.reactive(input)
  let instance
  const events = []
  const app = renderer.createApp({
    setup: () => () =>
      vue.h(component, {
        ...props,
        ref: (value) => (instance = value),
        onConfirm: (...args) => events.push(args),
        'onUpdate:modelValue': (value) => (props.modelValue = value)
      })
  })
  for (const name of ['ElDialog', 'ElButton', 'ElInput', 'ElAlert', 'ElForm', 'ElFormItem', 'ElCheckbox', 'Pagination']) {
    app.component(name, {
      setup:
        (_, { slots, attrs }) =>
        () =>
          vue.h('div', attrs, [attrs.title, slots.default?.(), slots.footer?.()])
    })
  }
  app.component('ElTable', {
    setup(_, { attrs, slots, expose }) {
      expose({ clearSelection() {}, toggleRowSelection() {} })
      vue.provide('rows', () => attrs.data)
      return () => vue.h('table', attrs, slots.default?.())
    }
  })
  app.component('ElTableColumn', {
    setup(_, { attrs, slots }) {
      const rows = vue.inject('rows')
      return () =>
        vue.h(
          'td',
          { label: attrs.label },
          rows().map((row) => slots.default?.({ row }) ?? row[attrs.prop] ?? '')
        )
    }
  })
  app.directive('loading', {})
  const root = node('root')
  app.mount(root)
  await settle()
  return {
    props,
    events,
    root,
    get exposed() {
      return instance
    },
    get state() {
      return instance.$.setupState
    },
    close: () => app.unmount(),
    text: () => {
      const read = (n) => n.text + n.children.map(read).join('')
      return read(root)
    }
  }
}

test('SKU 选择器跨页差分、取消丢弃、重新打开复制完整集合', async () => {
  const calls = []
  const picker = await mount(
    'src/views/supplier/routing/rule/RuleProductPicker.vue',
    {
      getProductOptions: async (params) => {
        calls.push(plain(params))
        return { list: [row(params.pageNo === 1 ? 'A' : 'B')], total: 2 }
      }
    }
  )
  const s = picker.state
  const scope = { distributorCodes: ['D'], projectCodes: ['P'], productTypeCodes: ['T'] }
  picker.exposed.open([row('UNLOADED')], scope)
  await settle()
  s.toggleProduct(row('A'), true)
  s.pageNo = 2
  await s.loadProducts()
  s.toggleProduct(row('B'), true)
  s.pageNo = 1
  await s.loadProducts()
  s.toggleProduct(row('A'), false)
  s.confirm()
  assert.deepEqual(
    plain(picker.events[0][0]).map((r) => r.skuCode).sort(),
    ['B', 'UNLOADED']
  )
  assert.deepEqual(calls[0].distributorCodes, ['D'])
  assert.deepEqual(calls[0].projectCodes, ['P'])
  assert.deepEqual(calls[0].productTypeCodes, ['T'])
  picker.exposed.open([row('UNLOADED')], scope)
  await settle()
  s.toggleProduct(row('A'), true)
  s.visible = false
  await settle()
  picker.exposed.open([row('UNLOADED')], scope)
  await settle()
  s.confirm()
  assert.deepEqual(plain(picker.events.at(-1)[0]).map((r) => r.skuCode), ['UNLOADED'])
  picker.close()
})

test('选择器加载失败显示失败与重试，不伪装为空结果；价格只分转元', async () => {
  let fail = true
  const picker = await mount(
    'src/views/supplier/routing/rule/RuleProductPicker.vue',
    {
      getProductOptions: async () => {
        if (fail) throw new Error('网络错误')
        return {
          list: [{ ...row('A'), suggestedSalePriceUnavailableReason: 'NOT_READY' }],
          total: 1
        }
      }
    }
  )
  picker.exposed.open([], {})
  await settle()
  assert.match(picker.text(), /加载失败/)
  assert.match(picker.text(), /重试/)
  assert.equal(picker.state.rows.length, 0)
  fail = false
  await picker.state.loadProducts()
  await settle()
  assert.match(picker.text(), /12\.34/)
  assert.match(picker.text(), /NOT_READY/)
  picker.close()
})

test('只读商品固定版本分页，失败可重试，ALL 展示可配置商品', async () => {
  const calls = []
  let fail = true
  let all = false
  const viewer = await mount('src/views/supplier/routing/rule/RuleProductsDialog.vue', {
    getProductOptions: async () => ({ list: [row('AVAILABLE')], total: 1 }),
    getProducts: async (code, params) => {
      calls.push([code, plain(params)])
      if (fail) throw new Error('网络错误')
      return {
        ruleCode: code,
        policyVersionId: 42,
        productMode: all ? 'ALL' : 'SPECIFIED',
        total: all ? null : 2,
        list: all ? [] : [{ ...row('MISSING'), unavailableReason: 'SKU_MISSING' }]
      }
    }
  })
  viewer.exposed.open({ ruleCode: 'R1', policyVersionId: 42 })
  await settle()
  assert.match(viewer.text(), /加载失败/)
  assert.match(viewer.text(), /重试/)
  fail = false
  await viewer.state.loadProducts()
  await settle()
  assert.match(viewer.text(), /SKU 不存在/)
  viewer.state.pageNo = 2
  await viewer.state.loadProducts()
  assert.equal(calls.at(-1)[1].policyVersionId, 42)
  assert.equal(calls.at(-1)[1].pageNo, 2)
  all = true
  viewer.exposed.open({ ruleCode: 'DEFAULT', policyVersionId: 43 })
  await settle()
  assert.match(viewer.text(), /全部.*可配置/)
  assert.match(viewer.text(), /AVAILABLE/)
  assert.equal(calls.at(-1)[1].policyVersionId, 43)
  assert.equal(calls.at(-1)[1].pageNo, 1)
  viewer.close()
})

test('目录切换保留完整已选集合，迟到的旧目录响应不得覆盖当前候选', async () => {
  const pending = []
  const picker = await mount(
    'src/views/supplier/routing/rule/RuleProductPicker.vue',
    {
      getProductOptions: () => new Promise((resolve) => pending.push(resolve))
    }
  )
  picker.exposed.open([row('KEEP')], { distributorCodes: ['OLD'] })
  picker.exposed.open([row('KEEP')], { distributorCodes: ['NEW'] })
  await settle()
  pending[1]({ list: [row('NEW')], total: 1 })
  await settle()
  pending[0]({ list: [row('OLD')], total: 1 })
  await settle()
  assert.deepEqual(
    plain(picker.state.rows).map((item) => item.skuCode),
    ['NEW']
  )
  picker.state.confirm()
  assert.deepEqual(plain(picker.events[0][0]).map((r) => r.skuCode), ['KEEP'])
  picker.close()
})

test('快速打开其它规则时，旧版本迟到响应不能覆盖当前版本商品', async () => {
  const pending = []
  const viewer = await mount('src/views/supplier/routing/rule/RuleProductsDialog.vue', {
    getProducts: () => new Promise((resolve) => pending.push(resolve))
  })
  viewer.exposed.open({ ruleCode: 'OLD', policyVersionId: 1 })
  viewer.exposed.open({ ruleCode: 'NEW', policyVersionId: 2 })
  pending[1]({ productMode: 'SPECIFIED', list: [row('NEW')], total: 1 })
  await settle()
  pending[0]({ productMode: 'SPECIFIED', list: [row('OLD')], total: 1 })
  await settle()
  assert.deepEqual(
    plain(viewer.state.rows).map((item) => item.skuCode),
    ['NEW']
  )
  viewer.close()
})
