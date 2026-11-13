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
const deferred = () => {
  let resolve, reject
  const promise = new Promise((yes, no) => {
    resolve = yes
    reject = no
  })
  return { promise, resolve, reject }
}
const po = 'PO_202611130102030100000001'
const compile = (source) =>
  ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 }
  }).outputText

async function mount(overrides = {}) {
  const { descriptor } = parse(
    fs.readFileSync('src/views/supplier/order/platform/OrderEntryDialog.vue', 'utf8')
  )
  const exports = {},
    errors = [],
    calls = []
  const api = {
    generateOrderNo: async () => {
      calls.push(['generate'])
      return po
    },
    projects: async () => ({ list: [{ projectCode: 'P1', projectName: '测试项目' }], total: 1 }),
    products: async () => ({
      list: [
        {
          platformSkuCode: 'SKU1',
          targetSchemaCode: 'VOUCHER_DELIVERY_TARGET',
          targetSchemaVersion: 1
        }
      ],
      total: 1
    }),
    create: async (code, data) => {
      calls.push(['create', code, data])
      return { buyerOrderNo: data.buyerOrderNo, receiptStatus: 'PROCESSING', receiptVersion: 1 }
    },
    ...overrides
  }
  vm.runInNewContext(
    compile(compileScript(descriptor, { id: 'order-entry', inlineTemplate: true }).content),
    {
      exports,
      ...vue,
      crypto: { randomUUID: () => 'old-local-id' },
      useMessage: () => ({
        error: (message) => errors.push(message),
        warning() {},
        confirm: async () => true
      }),
      require: (name) => (name === '@/api/order/entry' ? { OrderEntryApi: api } : require(name))
    }
  )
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
  const app = renderer.createApp(exports.default)
  for (const name of [
    'ElDialog',
    'ElAlert',
    'ElForm',
    'ElFormItem',
    'ElInput',
    'ElButton',
    'ElSelect',
    'ElOption',
    'Pagination',
    'ElDescriptions',
    'ElDescriptionsItem'
  ]) {
    app.component(name, {
      inheritAttrs: false,
      setup:
        (_, { attrs, slots }) =>
        () =>
          vue.h(name, attrs, [slots.default?.(), slots.footer?.()])
    })
  }
  const root = node('root'),
    exposed = app.mount(root)
  const text = (target) => String(target.text) + target.children.map(text).join('')
  const find = (predicate, target = root) =>
    predicate(target)
      ? target
      : target.children.map((child) => find(predicate, child)).find(Boolean)
  const button = (label) => find((target) => target.type === 'ElButton' && text(target) === label)
  const input = (label) => find((target) => target.props['aria-label'] === label)
  const edit = async (label, value) => {
    input(label).props['onUpdate:modelValue'](value)
    await flush()
  }
  const click = async (label) => {
    await button(label).props.onClick()
    await flush()
  }
  const choose = async () => {
    await edit('录入项目', 'P1')
    await edit('录入商品', 'SKU1')
  }
  return {
    exposed,
    root,
    find,
    text,
    button,
    input,
    edit,
    click,
    choose,
    errors,
    calls,
    stop: () => app.unmount()
  }
}

test('取号 API 发无正文 POST，直接返回已解包的编号', async () => {
  const exports = {},
    requests = []
  vm.runInNewContext(compile(fs.readFileSync('src/api/order/entry.ts', 'utf8')), {
    exports,
    require: () => ({
      __esModule: true,
      default: {
        post: async (options) => {
          requests.push(options)
          return po
        }
      }
    })
  })
  assert.equal(typeof exports.OrderEntryApi.generateOrderNo, 'function')
  assert.equal(await exports.OrderEntryApi.generateOrderNo(), po)
  assert.equal(
    JSON.stringify(requests),
    JSON.stringify([{ url: '/supply-chain/orders/entry/projects/order-numbers' }])
  )
})

test('打开异步取号，等待中禁提交与重复生成但允许手工输入，成功渲染 PO', async () => {
  const pending = deferred()
  let count = 0
  const ui = await mount({
    generateOrderNo: () => {
      count++
      return pending.promise
    }
  })
  try {
    ui.exposed.open()
    await flush()
    await ui.choose()
    assert.equal(count, 1)
    assert.equal(ui.button('重新生成').props.disabled, true)
    assert.equal(ui.button('重新生成').props.loading, true)
    assert.equal(ui.input('项目订单号').props.disabled, undefined)
    await ui.edit('项目订单号', 'manual')
    assert.equal(ui.button('提交订单').props.disabled, true)
    await ui.click('提交订单')
    assert.equal(
      ui.calls.some(([name]) => name === 'create'),
      false
    )
    const duplicate = ui.button('重新生成').props.onClick()
    assert.equal(count, 1)
    pending.resolve(po)
    await duplicate
    await flush()
    assert.equal(ui.input('项目订单号').props.modelValue, 'manual')
    assert.equal(ui.button('提交订单').props.disabled, false)
    await ui.click('重新生成')
    assert.equal(ui.input('项目订单号').props.modelValue, po)
  } finally {
    ui.stop()
  }
})

test('取号失败提示、清除新表单旧号且不降级本地号；允许重新取号', async () => {
  let fail = false
  const ui = await mount({
    generateOrderNo: async () => {
      if (fail) throw new Error('offline')
      return po
    }
  })
  try {
    ui.exposed.open()
    await flush()
    assert.equal(ui.input('项目订单号').props.modelValue, po)
    await ui.click('关闭')
    fail = true
    ui.exposed.open()
    await flush()
    await ui.choose()
    assert.equal(ui.input('项目订单号').props.modelValue, '')
    assert.equal(ui.errors.length, 1)
    assert.match(ui.errors[0], /失败/)
    assert.equal(ui.button('提交订单').props.disabled, true)
    assert.equal(ui.button('重新生成').props.disabled, false)
    fail = false
    await ui.click('重新生成')
    assert.equal(ui.input('项目订单号').props.modelValue, po)
  } finally {
    ui.stop()
  }
})

for (const reopen of [false, true]) {
  test(`关闭${reopen ? '并重开' : ''}后旧成功及失败均无效`, async () => {
    for (const fail of [false, true]) {
      const pending = deferred()
      let count = 0
      const ui = await mount({
        generateOrderNo: () => (++count === 1 ? pending.promise : Promise.resolve(po))
      })
      try {
        ui.exposed.open()
        await flush()
        await ui.click('关闭')
        assert.equal(count, 1)
        if (reopen) {
          ui.exposed.open()
          await flush()
        }
        const before = ui.input('项目订单号').props.modelValue
        if (fail) pending.reject(new Error('late'))
        else pending.resolve('PO_OLD')
        await flush()
        assert.equal(ui.input('项目订单号').props.modelValue, before)
        assert.equal(ui.errors.length, 0)
      } finally {
        ui.stop()
      }
    }
  })
}

test('下一次打开使前次请求失效，旧 finally 不提前解除新取号状态', async () => {
  const old = deferred(),
    current = deferred()
  let count = 0
  const ui = await mount({ generateOrderNo: () => (++count === 1 ? old.promise : current.promise) })
  try {
    ui.exposed.open()
    await flush()
    ui.exposed.open()
    await flush()
    assert.equal(count, 2)
    old.resolve('PO_OLD')
    await flush()
    assert.equal(ui.input('项目订单号').props.modelValue, '')
    assert.equal(ui.button('重新生成').props.disabled, true)
    current.resolve(po)
    await flush()
    assert.equal(ui.input('项目订单号').props.modelValue, po)
    assert.equal(ui.button('重新生成').props.disabled, false)
  } finally {
    ui.stop()
  }
})

test('等待时手工修改再改回原值也不被覆盖；失败保留手工号', async () => {
  const pending = deferred()
  const ui = await mount({ generateOrderNo: () => pending.promise })
  try {
    ui.exposed.open()
    await flush()
    await ui.edit('项目订单号', 'changed')
    await ui.edit('项目订单号', '')
    pending.resolve(po)
    await flush()
    assert.equal(ui.input('项目订单号').props.modelValue, '')
  } finally {
    ui.stop()
  }
  const failing = deferred()
  const ui2 = await mount({ generateOrderNo: () => failing.promise })
  try {
    ui2.exposed.open()
    await flush()
    await ui2.edit('项目订单号', 'ADMIN_existing')
    failing.reject(new Error('failed'))
    await flush()
    assert.equal(ui2.input('项目订单号').props.modelValue, 'ADMIN_existing')
    assert.equal(ui2.errors.length, 1)
  } finally {
    ui2.stop()
  }
})

test('卸载使请求失效，不写回或提示迟到失败', async () => {
  for (const fail of [false, true]) {
    const pending = deferred()
    const ui = await mount({ generateOrderNo: () => pending.promise })
    ui.exposed.open()
    await flush()
    assert.equal(ui.button('重新生成').props.loading, true)
    const field = ui.input('项目订单号')
    const before = field.props.modelValue
    ui.stop()
    if (fail) pending.reject(new Error('unmounted'))
    else pending.resolve(po)
    await flush()
    assert.equal(field.props.modelValue, before)
    assert.equal(ui.errors.length, 0)
  }
})

for (const status of ['UNKNOWN', 'PROCESSING', 'REJECTED_RETRYABLE']) {
  test(`${status} 保留已有 ADMIN 号，同号重试不取号`, async () => {
    const ui = await mount({
      create: async (code, data) => {
        ui.calls.push(['create', code, data])
        if (status === 'UNKNOWN') throw new Error('timeout')
        return { buyerOrderNo: data.buyerOrderNo, receiptStatus: status, receiptVersion: 3 }
      }
    })
    try {
      ui.exposed.open()
      await flush()
      await ui.choose()
      await ui.edit('项目订单号', 'ADMIN_existing')
      await ui.click('提交订单')
      if (status !== 'REJECTED_RETRYABLE') {
        await ui.click('关闭')
        ui.exposed.open()
        await flush()
        assert.equal(ui.input('项目订单号').props.modelValue, 'ADMIN_existing')
        assert.equal(ui.button('重新生成').props.disabled, true)
        await ui.click('重新生成')
      }
      await ui.click(status === 'REJECTED_RETRYABLE' ? '条件修复后原单重试' : '同号查询或续跑')
      assert.equal(ui.calls.filter(([name]) => name === 'generate').length, 1)
      const creates = ui.calls.filter(([name]) => name === 'create')
      assert.equal(creates.length, 2)
      assert.equal(creates[1][2].buyerOrderNo, 'ADMIN_existing')
      assert.equal(
        creates[1][2].previousReceiptVersion,
        status === 'REJECTED_RETRYABLE' ? 3 : undefined
      )
    } finally {
      ui.stop()
    }
  })
}
