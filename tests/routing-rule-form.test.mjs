import assert from 'node:assert/strict'
import fs from 'node:fs'
import vm from 'node:vm'
import { createRequire } from 'node:module'
import { test } from 'node:test'
import ts from 'typescript'
import * as vue from 'vue'
import { parse, compileScript } from 'vue/compiler-sfc'

const require = createRequire(import.meta.url)
const flush = async () => {
  await new Promise(setImmediate)
  await vue.nextTick()
}
const detail = (extra = {}) => ({
  ruleCode: 'RR1',
  name: '咖啡券',
  policyVersionId: 21,
  productMode: 'SPECIFIED',
  productCount: 31,
  skuCodes: Array.from({ length: 31 }, (_, index) => `SKU${index + 1}`),
  distributorMode: 'ALL',
  distributorCodes: [],
  projectMode: 'ALL',
  projectCodes: [],
  productTypeMode: 'ALL',
  productTypeCodes: [],
  routeMode: 'AUTO',
  supplierMode: 'ALL',
  supplierCodes: [],
  priorities: ['STABLE', 'PRICE', 'COMPOSITE'].map((strategy, index) => ({
    id: `p${index}`,
    strategy
  })),
  weights: { stability: 60, price: 25, timeliness: 15 },
  status: 'ENABLED',
  ...extra
})

async function mount(api = {}, file = 'RuleForm.vue') {
  const { descriptor } = parse(fs.readFileSync(`src/views/supplier/routing/rule/${file}`, 'utf8'))
  const js = ts.transpileModule(
    compileScript(descriptor, { id: 'routing-form', inlineTemplate: true }).content,
    {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 }
    }
  ).outputText
  const calls = [],
    warnings = [],
    errors = [],
    components = new Map()
  const exports = {}
  const routing = {
    get: async (code) => {
      calls.push(['get', code])
      return detail(
        code === 'GLOBAL_DEFAULT'
          ? { ruleCode: code, protectedRule: true, productMode: 'ALL', skuCodes: [] }
          : {}
      )
    },
    getProducts: async (...args) => {
      calls.push(['products', ...args])
      return {
        list: detail().skuCodes.map((skuCode) => ({ skuCode, skuName: skuCode })),
        total: 31
      }
    },
    getPage: async () => ({ list: [detail()], total: 1 }),
    create: async (body) => {
      calls.push(['create', structuredClone(body)])
      return body
    },
    update: async (code, body) => {
      calls.push(['update', code, structuredClone(body)])
      return body
    },
    ...api
  }
  const stub = (name) =>
    vue.defineComponent({
      inheritAttrs: false,
      setup(_, { attrs, slots, expose, emit }) {
        components.set(name, { attrs, emit })
        expose({
          validate: async () => true,
          resetFields() {},
          clearValidate() {},
          open: (...args) => calls.push([name, ...args])
        })
        if (name === 'ElTable') vue.provide('tableRows', () => attrs.data || [])
        if (name === 'RuleProductTable') return () => vue.h(name, { ...attrs })
        if (name === 'ElTableColumn') {
          const rows = vue.inject('tableRows')
          return () =>
            vue.h(
              name,
              attrs,
              rows().map((row) => slots.default?.({ row }))
            )
        }
        return () => vue.h(name, { ...attrs }, [slots.default?.(), slots.footer?.()])
      }
    })
  vm.runInNewContext(js, {
    exports,
    Error,
    ...vue,
    useMessage: () => ({
      warning: (value) => warnings.push(value),
      error: (value) => errors.push(value),
      success() {},
      confirm: async () => true
    }),
    require: (name) => {
      if (name === '@/api/routing') return { RoutingApi: routing }
      if (name === '@/api/supplier/manage')
        return { SupplierApi: { getSupplierNameList: async () => [] } }
      if (name === '@/api/supplier/distribution')
        return {
          DistributorApi: { getDistributorNameList: async () => [] },
          ProjectApi: { getProjectNameList: async () => [] }
        }
      if (name === '@/api/system/user') return { getSimpleUserList: async () => [] }
      if (name === '@/utils/dict')
        return { getStrDictOptions: () => [], getDictLabel: (_, value) => value }
      if (name === '@/utils/money')
        return { formatCentsYuan: (value) => (value == null ? '-' : (value / 100).toFixed(2)) }
      if (name === '@/utils/formatTime') {
        const exports = {}
        const source = fs.readFileSync('src/utils/formatTime.ts', 'utf8')
        const { outputText } = ts.transpileModule(source, {
          compilerOptions: { module: ts.ModuleKind.CommonJS, esModuleInterop: true }
        })
        vm.runInNewContext(outputText, { exports, require })
        return exports
      }
      if (name === './products') {
        const productExports = {}
        const source = fs.readFileSync('src/views/supplier/routing/rule/products.ts', 'utf8')
        const { outputText } = ts.transpileModule(source, {
          compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 }
        })
        vm.runInNewContext(outputText, {
          exports: productExports,
          require: (dependency) => dependency === '@/api/routing' ? { RoutingApi: routing } : require(dependency)
        })
        return productExports
      }
      if (name.endsWith('.vue'))
        return { __esModule: true, default: stub(name.split('/').pop().replace('.vue', '')) }
      if (name === 'vuedraggable') return { __esModule: true, default: stub('draggable') }
      return require(name)
    }
  })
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
      if (target.parent) {
        const previous = target.parent.children.indexOf(target)
        if (previous >= 0) target.parent.children.splice(previous, 1)
      }
      target.parent = parent
      const index = parent.children.indexOf(anchor)
      parent.children.splice(index < 0 ? parent.children.length : index, 0, target)
    },
    remove: (target) => {
      const index = target.parent.children.indexOf(target)
      if (index >= 0) target.parent.children.splice(index, 1)
    }
  })
  const app = renderer.createApp(exports.default)
  app.config.warnHandler = () => {}
  for (const name of [
    'ContentWrap',
    'ElSwitch',
    'ElDatePicker',
    'ElEmpty',
    'ElDialog',
    'ElForm',
    'ElFormItem',
    'ElDivider',
    'ElInput',
    'ElButton',
    'ElRadioGroup',
    'ElRadio',
    'ElSelect',
    'ElOption',
    'ElAlert',
    'ElTag',
    'ElInputNumber',
    'ElTable',
    'ElTableColumn',
    'DistributorSelect',
    'ProjectSelect',
    'ProductType',
    'Icon',
    'Pagination'
  ])
    app.component(name, stub(name))
  app.directive('loading', {})
  const root = node('root'),
    exposed = app.mount(root)
  const text = (target) => String(target.text) + target.children.map(text).join('')
  const find = (predicate, target = root) =>
    predicate(target)
      ? target
      : target.children.map((child) => find(predicate, child)).find(Boolean)
  const click = async (label) => {
    const button = find((target) => target.type === 'ElButton' && text(target).trim() === label)
    assert.ok(button, `缺少按钮 ${label}`)
    await button.props.onClick()
    await flush()
  }
  return {
    exposed,
    components,
    calls,
    warnings,
    errors,
    root,
    find,
    text,
    click,
    stop: () => app.unmount()
  }
}

test('新增未选 SKU 不能保存', async () => {
  const ui = await mount()
  try {
    await ui.exposed.open()
    await flush()
    const model = ui.components.get('ElForm').attrs.model
    assert.equal(model.weights.stability + model.weights.price + model.weights.timeliness, 100)
    assert.equal(model.skuCodes.length, 0)
    await ui.click('确定')
    assert.match(ui.warnings.join(''), /请至少选择一个适用商品/)
    assert.equal(
      ui.calls.some(([name]) => name === 'create'),
      false
    )
  } finally {
    ui.stop()
  }
})

test('新增路由逐级传入查询范围，清空分销商后重置项目和商品类型', async () => {
  const ui = await mount()
  try {
    await ui.exposed.open()
    await flush()
    const distributor = ui.components.get('DistributorSelect')
    const project = ui.components.get('ProjectSelect')
    const productType = ui.components.get('ProductType')

    assert.deepEqual([...project.attrs['buyer-codes']], [])
    assert.deepEqual([...productType.attrs['project-codes']], [])
    distributor.emit('update:modelValue', ['BUY1'])
    distributor.emit('change', ['BUY1'])
    await flush()
    assert.deepEqual([...project.attrs['buyer-codes']], ['BUY1'])
    assert.deepEqual([...project.attrs.status], ['DRAFT', 'ACTIVE'])
    assert.deepEqual([...productType.attrs['project-codes']], [])

    project.emit('update:modelValue', ['PRJ1'])
    project.emit('change', ['PRJ1'])
    await flush()
    assert.deepEqual([...productType.attrs['project-codes']], ['PRJ1'])
    productType.emit('update:modelValue', ['TYPE1'])
    distributor.emit('update:modelValue', [])
    distributor.emit('change', [])
    await flush()
    assert.deepEqual([...project.attrs['buyer-codes']], [])
    assert.deepEqual([...project.attrs.modelValue], [])
    assert.deepEqual([...productType.attrs['project-codes']], [])
    assert.deepEqual([...productType.attrs.modelValue], [])
  } finally {
    ui.stop()
  }
})

test('规则列表按行版本查看商品，启停失败会报告错误', async () => {
  const ui = await mount(
    {
      getPage: async () => ({
        list: [
          detail({ protectedRule: true, ruleCode: 'GLOBAL_DEFAULT', productMode: 'ALL' }),
          detail({ updateTime: String(new Date(2026, 10, 17, 9, 30).getTime()) })
        ],
        total: 2
      }),
      changeStatus: async () => {
        throw new Error('发布失败')
      }
    },
    'index.vue'
  )
  try {
    await flush()
    const updateTimeColumn = ui.find(
      (target) => target.type === 'ElTableColumn' && target.props.label === '更新时间'
    )
    assert.match(ui.text(updateTimeColumn), /2026-11-17 09:30:00/)
    await ui.click('全部')
    const [, openedRule] = ui.calls.find(([name]) => name === 'RuleProductsDialog')
    assert.equal(openedRule.ruleCode, 'GLOBAL_DEFAULT')
    assert.equal(openedRule.policyVersionId, 21)
    const normalSwitch = ui.find((target) => target.type === 'ElSwitch')
    await normalSwitch.props.onChange('DISABLED')
    assert.equal(normalSwitch.props['model-value'], 'ENABLED')
    assert.match(ui.errors.join(''), /发布失败/)
  } finally {
    ui.stop()
  }
})

test('详情加载失败后关闭表单，重新打开可读取最新规则', async () => {
  let fail = true
  const ui = await mount({
    get: async () => {
      if (fail) throw new Error('读取版本失败')
      return detail()
    }
  })
  try {
    await ui.exposed.open('RR1')
    await flush()
    assert.match(ui.errors.join(''), /读取版本失败/)
    await ui.click('确定')
    assert.equal(ui.calls.some(([name]) => name === 'create' || name === 'update'), false)
    fail = false
    await ui.exposed.open('RR1')
    assert.equal(ui.components.get('ElForm').attrs.model.weights.stability, 60)
  } finally {
    ui.stop()
  }
})

test('选择器取消全部勾选后不能保存为空范围', async () => {
  const ui = await mount()
  try {
    await ui.exposed.open('RR1')
    await flush()
    ui.components.get('RuleProductPicker').emit('confirm', [])
    await flush()
    await ui.click('确定')
    assert.match(ui.warnings.join(''), /请至少选择一个适用商品/)
    assert.equal(
      ui.calls.some(([name]) => name === 'update'),
      false
    )
  } finally {
    ui.stop()
  }
})

test('取消读取中的编辑后打开另一规则，旧响应不能覆盖新表单', async () => {
  let release
  const ui = await mount({
    get: async (code) =>
      code === 'RR1'
        ? new Promise((resolve) => {
            release = () => resolve(detail())
          })
        : detail({ ruleCode: 'RR2', name: '另一规则', skuCodes: ['SKU9'] })
  })
  try {
    const first = ui.exposed.open('RR1')
    await ui.exposed.open('RR2')
    release()
    await first
    await flush()
    assert.equal(ui.components.get('ElForm').attrs.model.ruleCode, 'RR2')
    assert.deepEqual([...ui.components.get('ElForm').attrs.model.skuCodes], ['SKU9'])
  } finally {
    ui.stop()
  }
})

test('编辑按版本加载明细但保存全部31个SKU；服务端拒绝后保留表单', async () => {
  const ui = await mount({
    update: async (code, body) => {
      ui.calls.push(['update', code, [...body.skuCodes]])
      throw new Error('SKU31 目录不匹配')
    }
  })
  try {
    await ui.exposed.open('RR1')
    await flush()
    await ui.click('查看已选商品（31）')
    const productCall = ui.calls.find(([name]) => name === 'products')
    assert.ok(productCall, '编辑应查询已配置商品')
    assert.equal(productCall[2].policyVersionId, 21)
    await ui.click('确定')
    assert.equal(ui.calls.find(([name]) => name === 'update')[2].length, 31)
    assert.equal(ui.components.get('ElForm').attrs.model.skuCodes.length, 31)
    assert.match(ui.errors.join(''), /SKU31/)
    ui.components.get('RuleProductPicker').emit('confirm', [])
    await flush()
    await ui.click('确定')
    assert.match(ui.warnings.join(''), /请至少选择一个适用商品/)
    assert.equal(ui.calls.filter(([name]) => name === 'update').length, 1)
  } finally {
    ui.stop()
  }
})

test('默认范围只读且无选品，切换路由模式时保留策略权重', async () => {
  const ui = await mount()
  try {
    await ui.exposed.open('GLOBAL_DEFAULT')
    await flush()
    assert.ok(ui.find((target) => target.type === 'ElButton' && ui.text(target).trim() === '全部'))
    assert.equal(
      ui.find((target) => target.type === 'ElButton' && ui.text(target) === '新增商品'),
      undefined
    )
    assert.equal(ui.components.get('DistributorSelect').attrs.disabled, true)
    assert.ok(ui.find((target) => target.type === 'ElRadioGroup' && target.props.disabled))
    await ui.exposed.open('RR1')
    await flush()
    const model = ui.components.get('ElForm').attrs.model
    model.routeMode = 'FIXED'
    model.primarySupplierCode = 'SUP1'
    await flush()
    await ui.click('确定')
    assert.match(ui.warnings.join(''), /适用范围组合不支持/)
    assert.equal(model.weights.stability, 60)
    model.routeMode = 'AUTO'
    await flush()
    assert.ok(ui.find((target) => target.type === 'draggable'))
  } finally {
    ui.stop()
  }
})
