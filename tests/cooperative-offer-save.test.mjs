import assert from 'node:assert/strict'
import fs from 'node:fs'
import { createRequire } from 'node:module'
import { test } from 'node:test'
import vm from 'node:vm'
import ts from 'typescript'
import * as vue from 'vue'
import { parse, compileScript, compileTemplate } from 'vue/compiler-sfc'

const require = createRequire(import.meta.url)
const read = (path) => fs.readFileSync(path, 'utf8')
const plain = (value) => JSON.parse(JSON.stringify(value))
const evaluate = (source, imports = {}, globals = {}) => {
  const exports = {}
  vm.runInNewContext(
    ts.transpileModule(source, {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 }
    }).outputText,
    { exports, require: (name) => imports[name] ?? require(name), ...vue, ...globals }
  )
  return exports
}

const NO_CAPABILITY = 'SKU B：缺少匹配履约能力，请重新发布连接器'
const NO_WHITELIST = 'SKU C：适配器白名单未启用，请联系管理员'
const rejected = (msg) => ({ code: 1050001209, msg })
const success = (data) => ({ code: 0, data })
const scope = [{ productType: 'CARD' }]
const row = (code, fields = {}) => ({
  offerNo: code,
  platformSkuCode: code,
  platformSkuName: `SKU ${code}`,
  platformSpuName: '面额商品',
  externalSkuCode: `EXT-${code}`,
  priceMode: 'FIXED',
  unitPriceCents: 9500,
  suggestedSalePriceCents: 10000,
  offerSupplyMode: 'API',
  ...fields
})

// 使用真实 Axios 拦截器与 SupplierApi，只替换 HTTP 传输和消息出口。
function transport(respond) {
  const calls = []
  const notifications = []
  let intercept
  let reject
  const service = async (config) => {
    calls.push(config)
    let data
    try {
      data = await respond(config)
    } catch (error) {
      return reject({ ...error, config, message: error.message })
    }
    return intercept({ data, config, request: {}, headers: { 'trace-id': 'trace-test' } })
  }
  service.interceptors = {
    request: { use() {} },
    response: {
      use(onResponse, onError) {
        intercept = onResponse
        reject = onError
      }
    }
  }
  const config = { result_code: 200, default_headers: 'application/json' }
  const axiosService = evaluate(
    read('src/config/axios/service.ts').replace('import.meta.env', 'env'),
    {
      axios: { create: () => service },
      'element-plus': {
        ElMessage: { error: (title) => notifications.push({ title }) },
        ElNotification: { error: (notification) => notifications.push(notification) }
      },
      '@/config/axios/config': { config },
      '@/utils/auth': {},
      './errorCode': evaluate(read('src/config/axios/errorCode.ts')),
      '@/router': {},
      '@/hooks/web/useCache': {},
      '@/utils/encrypt': { ApiEncrypt: { getEncryptHeader: () => 'isEncrypt' } }
    },
    { env: {}, useI18n: () => ({ t: (key) => key }), console }
  )
  const request = evaluate(read('src/config/axios/index.ts'), {
    './service': axiosService,
    './config': { config }
  })
  const supplierModule = evaluate(read('src/api/supplier/manage/index.ts'), {
    '@/config/axios': request
  })
  return { supplierModule, SupplierApi: supplierModule.SupplierApi, calls, notifications }
}

// 编译并挂载真实 SFC；外壳保留插槽、文案、事件和输入值，不加载浏览器或共享环境。
async function mount(t, filename, respond) {
  const http = transport((config) => {
    if (config.url.endsWith('/supply-scopes')) return success(scope)
    if (config.method === 'GET') return success({ list: [], total: 0 })
    return respond(config)
  })
  const messages = []
  const modeLabels = { FIXED: '固定值', DISCOUNT: '按供货折扣', REALTIME: '实时更新' }
  const imports = {
    '@/api/supplier/manage': http.supplierModule,
    '@/api/product': {
      ProductTypeApi: { getTypeList: async () => [{ typeCode: 'CARD', typeName: '卡券' }] },
      ProductApi: { getProductPage: async () => ({ list: [], total: 0 }) }
    },
    '@/utils/money': evaluate(read('src/utils/money.ts')),
    '@/utils/sku-shelf': evaluate(read('src/utils/sku-shelf.ts')),
    '@/utils/dict': {
      DICT_TYPE: { SUPPLY_CHAIN_TAX_RATE: 'supply_chain_tax_rate' },
      getDictLabel: (_type, value) => modeLabels[value],
      // 刻意让旧模式排第一，验证新增默认选择不取决于字典排序。
      getStrDictOptions: (type) =>
        type === 'supply_chain_offer_price_mode'
          ? ['DISCOUNT', 'REALTIME', 'FIXED'].map((value) => ({ value, label: modeLabels[value] }))
          : [{ value: 'API', label: 'API' }]
    },
    './utils/fulfillment': evaluate(read('src/views/supplier/manage/detail/utils/fulfillment.ts')),
    './ProductSelectDialog.vue': { render: () => null }
  }
  const file = `src/views/supplier/manage/detail/${filename}.vue`
  const { descriptor } = parse(read(file))
  const script = compileScript(descriptor, { id: filename })
  const { default: component } = evaluate(script.content, imports, {
    useMessage: () => ({
      success: (text) => messages.push(['success', text]),
      error: (text) => messages.push(['error', text]),
      warning: (text) => messages.push(['warning', text])
    })
  })
  const template = compileTemplate({
    source: descriptor.template.content,
    filename: file,
    id: filename,
    compilerOptions: { bindingMetadata: script.bindings }
  })
  assert.deepEqual(template.errors, [])
  component.render = evaluate(template.code, imports).render

  const node = (type, text = '') => ({
    type, text, children: [], props: {}, parent: null, style: {}, querySelector: () => null
  })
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
  let successes = 0
  const app = renderer.createApp(component, { supplierCode: 'SUP', onSuccess: () => successes++ })
  for (const name of [
    'Dialog', 'ContentWrap', 'Pagination', 'ElRow', 'ElCol', 'ElTable', 'ElTableColumn',
    'ElButton', 'ElAlert', 'ElTag', 'ElEmpty', 'ElTooltip', 'ElForm', 'ElFormItem',
    'ElInput', 'ElInputNumber', 'ElSelect', 'ElOption', 'ElRadioGroup', 'ElRadioButton', 'Icon',
    'ProductType', 'ProductCategory'
  ]) {
    app.component(name, {
      inheritAttrs: false,
      setup: (_, { slots, attrs, expose }) => {
        if (name === 'ElTable') expose({ clearSelection() {} })
        return () => {
          if ((name === 'Dialog' && !attrs.modelValue) || name === 'ElTableColumn') return null
          return vue.h(name, { ...attrs }, [
            attrs.title,
            name === 'ElOption' ? attrs.label : null,
            slots.default?.(),
            slots.footer?.()
          ])
        }
      }
    })
  }
  app.directive('loading', {})
  const root = node('root')
  const instance = app.mount(root)
  t.after(() => app.unmount())
  await new Promise((resolve) => setImmediate(resolve))
  const text = (n) => n.text + n.children.map(text).join('')
  const descendants = (n) => [n, ...n.children.flatMap(descendants)]
  return {
    state: instance.$.setupState,
    exposed: instance,
    successes: () => successes,
    text: () => text(root),
    batchRows: () =>
      descendants(root).filter((n) => n.props.class === 'price-editor__sku').map(text),
    click: (label) => {
      const button = descendants(root).find((n) => n.type === 'ElButton' && text(n).trim() === label)
      assert.ok(button, `应渲染按钮：${label}`)
      assert.notEqual(button.props.disabled, true)
      return button.props.onClick()
    },
    writes: () => http.calls.filter(({ method }) => method !== 'GET'),
    notifications: http.notifications,
    messages
  }
}

test('新增只显示固定价；服务端拒绝时保留报价、提示与追踪号，不触发成功回调', async (t) => {
  const view = await mount(t, 'ProductSelectDialog', () => rejected('SKU A：请发布连接器'))
  await view.exposed.open()
  view.state.handleSelectionChange([{ skuCode: 'A', skuName: 'SKU A' }])
  Object.assign(view.state.selectedList[0], { externalSkuCode: 'EXT-A', unitPriceCents: 9210 })
  await vue.nextTick()
  await view.state.handleSubmit()
  await vue.nextTick()
  assert.equal(view.state.dialogVisible, true)
  assert.equal(view.state.selectedList[0].unitPriceCents, 9210)
  assert.equal(view.successes(), 0)
  assert.doesNotMatch(view.text(), /按供货折扣|实时更新/)
  assert.doesNotMatch(view.text(), /生成履约版本|履约恢复/)
  assert.equal(view.writes()[0].data.items[0].priceMode, 'FIXED')
  assert.equal(view.writes()[0].data.items[0].unitPriceCents, 9210)
  assert.equal(view.notifications[0].title, 'SKU A：请发布连接器')
  assert.match(view.notifications[0].message, /trace-test/)
})

test('历史折扣改价需明确切换固定值，不能把旧金额当成新报价；失败保留报价和追踪号', async (t) => {
  const view = await mount(t, 'ProductList', () => rejected(NO_CAPABILITY))
  view.state.openEdit(row('B', { priceMode: 'DISCOUNT', discountBp: 8000 }))
  await vue.nextTick()
  await view.state.submitPrice()
  assert.equal(view.writes().length, 0, '历史折扣不得直接提交')
  assert.match(view.text(), /按供货折扣.*80/)
  view.click('切换为固定价')
  assert.equal(view.state.priceForm.unitPriceYuan, undefined, '不得复用旧供应价字段')
  await view.state.submitPrice()
  assert.equal(view.writes().length, 0, '切换后仍需填写固定价')
  view.state.priceForm.unitPriceYuan = 91.25
  await view.state.submitPrice()
  assert.equal(view.state.priceVisible, true)
  assert.equal(view.state.priceForm.unitPriceYuan, 91.25)
  assert.equal(view.writes()[0].data.unitPriceCents, 9125)
  assert.equal(view.writes()[0].retainBusinessError, undefined)
  assert.equal(view.notifications[0].title, NO_CAPABILITY)
  assert.match(view.notifications[0].message, /trace-test/)
  assert.equal(view.messages.some(([level]) => level === 'success'), false)
})

test('新增成功无需手动生成版本，已下架 SKU 仍需手动上架', async (t) => {
  const view = await mount(t, 'ProductSelectDialog', () => success(['OFFER_A']))
  await view.exposed.open()
  view.state.handleSelectionChange([{ skuCode: 'A' }])
  Object.assign(view.state.selectedList[0], { externalSkuCode: 'EXT-A', unitPriceCents: 9200 })
  await view.state.handleSubmit()
  await vue.nextTick()
  assert.equal(view.state.dialogVisible, false)
  assert.equal(view.successes(), 1)
  assert.equal(view.writes().length, 1)
  assert.match(view.messages.at(-1)[1], /已下架 SKU.*手动上架/)
})

test('批量改价保留历史实时模式，应用用户填写的固定价前不发出任何写请求', async (t) => {
  const view = await mount(t, 'ProductList', () => success(true))
  view.state.handleSelectionChange([row('A'), row('B', { priceMode: 'REALTIME' })])
  view.state.openBatchPrice()
  await vue.nextTick()
  await view.state.submitPrice()
  assert.equal(view.writes().length, 0)
  assert.match(view.text(), /当前供应价：实时更新/)
  view.state.priceForm.unitPriceYuan = 91.5
  view.click('应用固定价')
  await view.state.submitPrice()
  assert.deepEqual(view.writes().map(({ data }) => [data.priceMode, data.unitPriceCents]), [
    ['FIXED', 9150], ['FIXED', 9150]
  ])
})

test('逐条改价展示两条业务拒绝的各自原因，取消已成功行的重放', async (t) => {
  let retry = false
  const view = await mount(t, 'ProductList', ({ url }) => {
    if (retry || url.endsWith('/A')) return success(true)
    return rejected(url.endsWith('/B') ? NO_CAPABILITY : NO_WHITELIST)
  })
  view.state.handleSelectionChange(['A', 'B', 'C'].map((code) => row(code)))
  view.state.openBatchPrice()
  await view.state.submitPrice()
  await vue.nextTick()
  assert.match(view.text(), /已保存 1 个 SKU，2 个失败/)
  assert.match(view.text(), /已选商品 · 2 个 SKU/)
  const [rowB, rowC] = view.batchRows()
  assert.match(rowB, new RegExp(`^SKU B${NO_CAPABILITY}`))
  assert.match(rowC, new RegExp(`^SKU C${NO_WHITELIST}`))
  assert.deepEqual(view.writes().map(({ retainBusinessError }) => retainBusinessError), [true, true, true])
  retry = true
  await view.state.submitPrice()
  assert.deepEqual(view.writes().map(({ url }) => url.split('/').at(-1)), ['A', 'B', 'C', 'B', 'C'])
  assert.equal(view.state.priceVisible, false)
})

test('单项改价成功只保存一次，已下架商品提示人工上架', async (t) => {
  const { SKU_STATUS } = evaluate(read('src/utils/sku-shelf.ts'))
  const view = await mount(t, 'ProductList', () => success(true))
  view.state.openEdit(row('A', { platformSkuStatus: SKU_STATUS.INACTIVE }))
  await view.state.submitPrice()
  assert.equal(view.writes().length, 1)
  assert.equal(view.state.priceVisible, false)
  assert.match(view.messages.at(-1)[1], /仍为已下架，需手动上架/)
})

test('系统和网络结果未确认，保留原追踪提示且重试不重放未确认行', async (t) => {
  const view = await mount(t, 'ProductList', ({ url }) => {
    if (url.endsWith('/B')) return rejected(NO_CAPABILITY)
    if (url.endsWith('/C')) throw new Error('Network Error')
    return { code: 500, msg: '不应展示在失败行里的系统详情' }
  })
  view.state.handleSelectionChange(['A', 'B', 'C'].map((code) => row(code)))
  view.state.openBatchPrice()
  await view.state.submitPrice()
  await vue.nextTick()
  assert.match(view.text(), /2 个结果未确认/)
  assert.match(view.text(), /未确认保存结果，请核对后重试/)
  assert.doesNotMatch(view.text(), /不应展示在失败行里的系统详情/)
  assert.match(view.notifications[0].title, /sys.api.errMsg500.*trace-test/)
  assert.equal(view.notifications.at(-1).title, 'sys.api.errorMessage')
  await view.state.submitPrice()
  assert.deepEqual(view.writes().map(({ url }) => url.split('/').at(-1)), ['A', 'B', 'C', 'B'])
})

test('只有 opt-in 改价保留普通业务错误对象；其他请求仍通知并拒绝为原字符串', async () => {
  const { SupplierApi, notifications } = transport(() => rejected(NO_CAPABILITY))
  const payload = { platformSkuCode: 'B', priceMode: 'FIXED', unitPriceCents: 9000 }
  await assert.rejects(
    SupplierApi.updateOffer('SUP', 'B', payload, { retainBusinessError: true }),
    (error) => {
      assert.deepEqual(plain(error), { kind: 'business', code: 1050001209, message: NO_CAPABILITY })
      return true
    }
  )
  await assert.rejects(SupplierApi.updateOffer('SUP', 'B', payload), (error) => error === 'error')
  await assert.rejects(SupplierApi.createOffers('SUP', { items: [payload] }), (error) => error === 'error')
  assert.equal(notifications.length, 3)
  assert.ok(notifications.every((item) => item.message.includes('trace-test')))
})
