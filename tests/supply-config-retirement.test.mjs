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
  fs.readFileSync('src/views/supplier/manage/detail/SupplyConfig.vue', 'utf8')
)
const script = compileScript(descriptor, { id: 'supply-config', inlineTemplate: true })
const js = ts.transpileModule(script.content, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 }
}).outputText
const row = (id = 1) => ({
  id,
  sellableCategory: 'virtual',
  productType: 'card',
  productClassification: `category-${id}`,
  supplyModes: ['API'],
  maxQuantity: 100,
  minQuantity: 1
})
const flush = async () => {
  await new Promise((resolve) => setImmediate(resolve))
  await vue.nextTick()
}

// 与已有 SFC 探针一致：执行真实模板与事件，只隔离 HTTP、字典和 UI 外壳。
async function mount(rows = [row()]) {
  const calls = []
  const confirmations = []
  let cancel = false
  let resolveConfirmation
  const api = {
    getSupplyScopes: async () => structuredClone(rows),
    saveSupplyScopes: async (...args) => calls.push(args)
  }
  const exports = {}
  vm.runInNewContext(js, {
    exports,
    ...vue,
    useMessage: () => ({
      confirm: (text) => {
        confirmations.push(text)
        if (cancel) return Promise.reject(new Error('cancel'))
        return new Promise((resolve) => (resolveConfirmation = resolve))
      },
      success() {},
      error() {},
      warning() {}
    }),
    require: (name) => {
      if (name === '@/api/supplier/manage') return { SupplierApi: api }
      if (name === '@/utils/dict') return { getStrDictOptions: () => [] }
      if (name === '@/api/system/dict/dict.data')
        return { getDictDataPage: async () => ({ list: [], total: 0 }) }
      return require(name)
    }
  })
  const node = (type, text = '') => ({ type, text, children: [], props: {}, parent: null })
  const renderer = vue.createRenderer({
    createElement: node,
    createText: (text) => node('#text', text),
    createComment: (text) => node('#comment', text),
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
  const app = renderer.createApp(exports.default, { supplierCode: 'SUP_TEST' })
  for (const name of [
    'ContentWrap',
    'ElButton',
    'ElAlert',
    'ElSelect',
    'ElOption',
    'ElInputNumber',
    'ProductType',
    'ProductCategory',
    'Icon'
  ]) {
    app.component(name, {
      setup:
        (_, { attrs, slots }) =>
        () =>
          vue.h(name === 'ElButton' ? 'button' : name, attrs, slots.default?.())
    })
  }
  app.component('ElTable', {
    setup(_, { attrs, slots }) {
      vue.provide('rows', () => attrs.data)
      return () => vue.h('table', slots.default?.())
    }
  })
  app.component('ElTableColumn', {
    setup(_, { slots }) {
      const getRows = vue.inject('rows')
      return () =>
        vue.h(
          'tbody',
          getRows().map((row, $index) => vue.h('td', slots.default?.({ row, $index })))
        )
    }
  })
  app.directive('loading', {})
  const root = node('root')
  const instance = app.mount(root)
  await flush()
  const text = (target) => target.text + target.children.map(text).join('')
  const find = (target, label) =>
    target.type === 'button' && text(target).replaceAll(' ', '') === label
      ? target
      : target.children.map((child) => find(child, label)).find(Boolean)
  return {
    instance,
    calls,
    confirmations,
    cancel: () => (cancel = true),
    confirm: () => resolveConfirmation(),
    click: async (label) => {
      const button = find(root, label)
      assert.ok(button, `存在可操作按钮：${label}`)
      button.props.onClick()
      await flush()
    },
    close: () => app.unmount()
  }
}

test('删除持久行后保存必须先确认；确认前不请求，确认后发送剩余行', async () => {
  const page = await mount([row(1), row(2)])
  try {
    await page.click('删除')
    await page.click('保存')
    assert.equal(page.confirmations.length, 1)
    assert.match(page.confirmations[0], /删除/)
    assert.match(page.confirmations[0], /变更/)
    assert.match(page.confirmations[0], /移除原配置对应的全部合作商品/)
    assert.match(page.confirmations[0], /重新添加相同配置也不会恢复/)
    assert.equal(page.calls.length, 0)
    page.confirm()
    await flush()
    assert.equal(page.calls.length, 1)
    assert.deepEqual(
      Array.from(page.calls[0][1].lines, (line) => line.id),
      [2]
    )
  } finally {
    page.close()
  }
})

test('删除全部持久行后取消不请求；再次保存仍需确认', async () => {
  const page = await mount()
  try {
    page.cancel()
    await page.click('删除')
    await page.click('保存')
    await page.click('保存')
    assert.equal(page.confirmations.length, 2)
    assert.equal(page.calls.length, 0)
  } finally {
    page.close()
  }
})

for (const change of ['unchanged', 'quantity', 'mode', 'new-row-removed', 'sellable-category']) {
  test(`${change} 不引入额外确认`, async () => {
    const page = await mount()
    try {
      if (change === 'quantity') page.instance.list[0].maxQuantity = 200
      if (change === 'mode') page.instance.list[0].supplyModes = ['MANUAL']
      if (change === 'sellable-category') page.instance.list[0].sellableCategory = 'other'
      if (change === 'new-row-removed') {
        await page.click('添加供货配置')
        page.instance.list.splice(1, 1)
      }
      await page.click('保存')
      assert.equal(page.confirmations.length, 0)
      assert.equal(page.calls.length, 1)
    } finally {
      page.close()
    }
  })
}

for (const field of ['productType', 'productClassification']) {
  test(`${field} 变更仍需确认，取消不请求`, async () => {
    const page = await mount()
    try {
      page.cancel()
      page.instance.list[0][field] = 'changed'
      await page.click('保存')
      assert.equal(page.confirmations.length, 1)
      assert.equal(page.calls.length, 0)
    } finally {
      page.close()
    }
  })
}
