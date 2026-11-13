import assert from 'node:assert/strict'
import fs from 'node:fs'
import { createRequire } from 'node:module'
import vm from 'node:vm'
import { test } from 'node:test'
import ts from 'typescript'
import * as vue from 'vue'
import { parse, compileScript } from 'vue/compiler-sfc'

const require = createRequire(import.meta.url)
const routingPath = 'src/views/supplier/distribution/distributor/detail/RoutingConfig.vue'
const projectPath = 'src/views/supplier/distribution/project/detail/index.vue'
const flush = async () => {
  await new Promise((resolve) => setImmediate(resolve))
  await vue.nextTick()
}
const rule = (overrides = {}) => ({
  ruleCode: 'RULE_1',
  name: '规则一',
  status: 'ENABLED',
  distributorMode: 'SPECIFIED',
  distributorCodes: ['BUY_OTHER', 'BUY_CURRENT'],
  distributorNames: ['其他分销商', '当前分销商'],
  productTypeMode: 'ALL',
  productMode: 'SPECIFIED',
  productCount: 3,
  routeMode: 'AUTO',
  priorities: [{ strategy: 'PRICE' }, { strategy: 'STABLE' }, { strategy: 'COMPOSITE' }],
  ...overrides
})

// 执行真实 SFC 模板和事件；仅隔离 HTTP、字典及 UI 外壳，项目入口加载真实路由组件。
async function mount({ project = false, props = { buyerCode: 'BUY_CURRENT' }, getPage } = {}) {
  const calls = []
  const load = (path) => {
    const { descriptor } = parse(fs.readFileSync(path, 'utf8'))
    const script = compileScript(descriptor, { id: path, inlineTemplate: true })
    const exports = {}
    vm.runInNewContext(
      ts.transpileModule(script.content, {
        compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 }
      }).outputText,
      {
        exports,
        ...vue,
        require: (name) => {
          if (name === '@/api/routing')
            return {
              RoutingApi: {
                getPage: async (params) => {
                  calls.push(JSON.parse(JSON.stringify(params)))
                  return getPage ? getPage(params) : { list: [rule()], total: 1 }
                }
              }
            }
          if (name === '@/api/supplier/distribution')
            return {
              ProjectApi: {
                getProject: async (code) => ({ projectCode: code, buyerCode: 'BUY_CURRENT' })
              },
              toProductTypeItems: () => []
            }
          if (name === '@/utils/dict') return { getDictLabel: (_type, value) => value }
          if (name.endsWith('RoutingConfig.vue'))
            return { __esModule: true, default: load(routingPath) }
          if (name.endsWith('.vue')) return { __esModule: true, default: { render: () => null } }
          return require(name)
        }
      }
    )
    return exports.default
  }
  const node = (type, text = '') => ({ type, text, children: [], props: {}, parent: null })
  const renderer = vue.createRenderer({
    createElement: node,
    createText: (text) => node('#text', text),
    createComment: () => node('#comment'),
    setText: (target, text) => (target.text = text),
    setElementText: (target, text) => {
      target.text = text
      target.children = []
    },
    parentNode: (target) => target.parent,
    nextSibling: (target) =>
      target.parent?.children[target.parent.children.indexOf(target) + 1] || null,
    patchProp: (target, key, _old, value) => (target.props[key] = value),
    insert: (target, parent, anchor) => {
      if (target.parent) target.parent.children.splice(target.parent.children.indexOf(target), 1)
      target.parent = parent
      const index = parent.children.indexOf(anchor)
      parent.children.splice(index < 0 ? parent.children.length : index, 0, target)
    },
    remove: (target) => target.parent.children.splice(target.parent.children.indexOf(target), 1)
  })
  const currentProps = vue.reactive(props)
  const component = load(project ? projectPath : routingPath)
  const app = renderer.createApp({ render: () => vue.h(component, currentProps) })
  for (const name of [
    'ElButton',
    'ElAlert',
    'ElTag',
    'ElDescriptions',
    'ElDescriptionsItem',
    'ElForm',
    'ElFormItem',
    'ElRow',
    'ElCol',
    'DictTag',
    'Pagination'
  ]) {
    app.component(name, {
      setup:
        (_, { attrs, slots }) =>
        () =>
          vue.h(name === 'ElButton' ? 'button' : name, attrs, [slots.title?.(), slots.default?.()])
    })
  }
  app.component('ElEmpty', {
    setup:
      (_, { attrs }) =>
      () =>
        vue.h('empty', attrs.description)
  })
  app.component('ElDrawer', {
    setup:
      (_, { attrs, slots }) =>
      () =>
        attrs.modelValue ? slots.default?.() : null
  })
  app.component('ElTabs', {
    setup(_, { attrs, slots, emit }) {
      vue.provide('tabs', {
        active: () => attrs.modelValue,
        select: (value) => emit('update:modelValue', value)
      })
      return () => vue.h('tabs', slots.default?.())
    }
  })
  app.component('ElTabPane', {
    setup(_, { attrs, slots }) {
      const tabs = vue.inject('tabs')
      return () =>
        vue.h('pane', [
          vue.h('button', { onClick: () => tabs.select(attrs.name) }, attrs.label),
          !('lazy' in attrs) || tabs.active() === attrs.name ? slots.default?.() : null
        ])
    }
  })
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
  await flush()
  const text = (target) => target.text + target.children.map(text).join('')
  const find = (predicate, target = root) =>
    predicate(target)
      ? target
      : target.children.map((child) => find(predicate, child)).find(Boolean)
  return {
    calls,
    props: currentProps,
    close: () => app.unmount(),
    text: () => text(root),
    cell: (label) => {
      const target = find((node) => node.type === 'td' && node.props.label === label)
      return target ? text(target) : undefined
    },
    click: async (label) => {
      const button = find((node) => node.type === 'button' && text(node).trim() === label)
      assert.ok(button, `存在按钮：${label}`)
      button.props.onClick()
      await flush()
    }
  }
}

test('分销商适用列表按code裁剪名称、展示商品数，并澄清非订单唯一命中', async () => {
  const page = await mount()
  try {
    assert.deepEqual(page.calls[0], {
      pageNo: 1,
      pageSize: 10,
      distributorCodes: ['BUY_CURRENT'],
      status: 'ENABLED'
    })
    assert.equal(page.cell('适用分销商'), '当前分销商')
    assert.equal(page.cell('适用商品'), '3个商品')
    assert.match(page.text(), /适用配置/)
    assert.match(page.text(), /不代表.*订单.*唯一.*命中/)
    assert.equal(page.cell('稳定'), '2')
    assert.equal(page.cell('价格'), '1')
  } finally {
    page.close()
  }
})

test('ALL范围保留全部；FIXED不展示自动策略排名', async () => {
  const page = await mount({
    getPage: async () => ({
      list: [rule({ distributorMode: 'ALL', productMode: 'ALL', routeMode: 'FIXED' })],
      total: 1
    })
  })
  try {
    assert.equal(page.cell('适用分销商'), '全部')
    assert.equal(page.cell('适用商品'), '全部商品')
    for (const label of ['稳定', '价格', '综合']) assert.equal(page.cell(label), '-')
  } finally {
    page.close()
  }
})

test('查询失败显示故障且可重试，成功空结果才显示空态', async () => {
  let fail = true
  const page = await mount({
    getPage: async () => {
      if (fail) throw new Error('network failed')
      return { list: [], total: 0 }
    }
  })
  try {
    assert.match(page.text(), /加载失败/)
    assert.doesNotMatch(page.text(), /暂无/)
    fail = false
    await page.click('重试')
    assert.equal(page.calls.length, 2)
    assert.match(page.text(), /暂无.*适用配置/)
    assert.doesNotMatch(page.text(), /加载失败/)
  } finally {
    page.close()
  }
})

test('项目组件单传projectCode，仅查询项目范围并保留完整分销商范围', async () => {
  const page = await mount({ props: { projectCode: 'PRJ_CURRENT' } })
  try {
    assert.deepEqual(page.calls[0], {
      pageNo: 1,
      pageSize: 10,
      projectCodes: ['PRJ_CURRENT'],
      status: 'ENABLED'
    })
    assert.equal(page.cell('适用分销商'), '其他分销商、当前分销商')
  } finally {
    page.close()
  }
})

test('项目详情路由标签lazy加载，并在切换项目后查询当前项目', async () => {
  const page = await mount({
    project: true,
    props: { modelValue: false, projectCode: 'PRJ_FIRST' }
  })
  try {
    page.props.modelValue = true
    await flush()
    assert.equal(page.calls.length, 0)
    await page.click('路由配置')
    assert.deepEqual(page.calls[0], {
      pageNo: 1,
      pageSize: 10,
      projectCodes: ['PRJ_FIRST'],
      status: 'ENABLED'
    })
    page.props.projectCode = 'PRJ_NEXT'
    await flush()
    await page.click('路由配置')
    assert.deepEqual(page.calls.at(-1).projectCodes, ['PRJ_NEXT'])
  } finally {
    page.close()
  }
})
