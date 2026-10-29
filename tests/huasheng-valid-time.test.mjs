import assert from 'node:assert/strict'
import fs from 'node:fs'
import { createRequire } from 'node:module'
import vm from 'node:vm'
import { test } from 'node:test'
import ts from 'typescript'
import * as vue from 'vue'
import { parse, compileScript } from 'vue/compiler-sfc'

// 延续删除测试前的真实 API / SFC 测试，只隔离 HTTP 与 Element Plus 壳。
const require = createRequire(import.meta.url)
const { renderToString } = createRequire(require.resolve('vue'))('@vue/server-renderer')
function evaluate(file, imports = require) {
  const exports = {}
  const js = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 }
  }).outputText
  vm.runInNewContext(js, { exports, require: imports })
  return exports
}
async function mapped(card) {
  const api = evaluate('src/api/order/index.ts', (name) => {
    if (name === '@/config/axios')
      return { get: async () => ({ items: [{ qty: 1, cardInfos: [card] }] }) }
    if (name === './mock') return { OrderMockApi: {} }
    if (name === './asset-valid-time') return evaluate('src/api/order/asset-valid-time.ts')
    return require(name)
  }).OrderApi
  return (await api.getOrder('FAKE_SC_1')).items[0].cardInfos[0]
}
for (const [state, raw, expected] of [
  ['ABSENT', undefined, '供应商未提供'],
  ['NULL', null, '供应商未提供'],
  ['VALUE', '', '供应商未提供'],
  ['VALUE', '长期有效', '长期有效'],
  ['VALUE', '  长期有效 \n', '  长期有效 \n'],
  ['VALUE', '  ', '  '],
  ['VALUE', '2026/10/10起一年（以供应商说明为准）', '2026/10/10起一年（以供应商说明为准）']
]) {
  test(`实际订单接口映射保留 ${state}/${JSON.stringify(raw)}`, async () => {
    const card = await mapped({
      cardCode: ' CODE ',
      cardSecret: ' PASS ',
      validTimeState: state,
      ...(raw === undefined ? {} : { validTimeRaw: raw }),
      validUntil: '2099-01-01'
    })
    assert.equal(card.expireTime, expected)
    assert.equal(card.cardNo, ' CODE ')
    assert.equal(card.password, ' PASS ')
  })
}
test('旧响应保持日期范围格式及无日期占位行为', async () => {
  assert.equal(
    (await mapped({ validFrom: '2026-10-10T10:00:00', validUntil: '2026-10-11T11:00:00' }))
      .expireTime,
    '2026-10-10 10:00:00 ~ 2026-10-11 11:00:00'
  )
  assert.equal((await mapped({})).expireTime, '')
})
for (const card of [
  { validTimeState: 'VALUE' },
  { validTimeState: 'VALUE', validTimeRaw: null },
  { validTimeState: 'VALUE', validTimeRaw: 201 },
  { validTimeState: 'OTHER', validTimeRaw: '长期有效' },
  { validTimeState: 'NULL', validTimeRaw: '' },
  { validTimeState: 'ABSENT', validTimeRaw: '长期有效' }
]) {
  test(`坏响应拒绝 ${JSON.stringify(card)}`, async () => {
    await assert.rejects(mapped(card), /供应商有效期响应无效/)
  })
}

async function renderCards(cards) {
  const { descriptor } = parse(
    fs.readFileSync('src/views/supplier/order/components/ExclusiveOrderInfo.vue', 'utf8')
  )
  const script = compileScript(descriptor, { id: 'seven-card', inlineTemplate: true })
  const exports = {}
  const js = ts.transpileModule(script.content, {
    compilerOptions: { module: ts.ModuleKind.CommonJS }
  }).outputText
  vm.runInNewContext(js, {
    exports,
    require: (name) =>
      name === '@/api/order/types' ? evaluate('src/api/order/types.ts') : require(name),
    computed: vue.computed
  })
  const app = vue.createSSRApp(exports.default, {
    order: { bizType: 'VIRTUAL_CARD', items: [{ cardInfos: cards }] }
  })
  app.component('ElTable', {
    setup(props, { slots, attrs }) {
      vue.provide('rows', attrs.data)
      return () => vue.h('table', slots.default?.())
    }
  })
  app.component('ElTableColumn', {
    setup(props, { slots, attrs }) {
      const rows = vue.inject('rows')
      return () =>
        vue.h('tbody', [
          vue.h('th', attrs.label),
          ...rows.map((row) => vue.h('td', slots.default?.({ row })))
        ])
    }
  })
  return renderToString(app)
}

const fakeUrl = ' https://example.invalid/redeem?token=FAKE&value=<b>text</b> '
const fixtures = [
  [201, ' CODE201 ', ' PASS201 ', undefined, undefined, ['卡号', '卡密']],
  [202, ' SINGLE202 ', ' SINGLE202 ', undefined, undefined, ['卡号', '卡密']],
  [203, ' CODE203 ', ' PASS203 ', ' CRC203 \n ', undefined, ['卡号', '卡密', '校验码']],
  [301, fakeUrl, fakeUrl, undefined, undefined, ['凭证链接']],
  [302, fakeUrl, ' URLPASS302 ', undefined, undefined, ['凭证链接', '链接验证码']],
  [303, ' CODE303 ', fakeUrl, ' URLPASS303 ', ' URLPASS303 ', ['卡号', '凭证链接', '链接验证码']],
  [304, ' CODE304 ', fakeUrl, undefined, undefined, ['卡号', '凭证链接']]
]
for (const [supplierCardType, cardCode, cardSecret, checkCode, urlPass, labels] of fixtures) {
  test(`七型 ${supplierCardType} 实际映射完整保留授权字段原文`, async () => {
    const card = await mapped({ supplierCardType, cardCode, cardSecret, checkCode, urlPass })
    assert.equal(card.supplierCardType, supplierCardType)
    assert.equal(card.cardNo, cardCode)
    assert.equal(card.password, cardSecret)
    assert.equal(card.checkCode, checkCode)
    assert.equal(card.urlPass, urlPass)
  })
  test(`七型 ${supplierCardType} 真实组件使用准确标签并完整展示凭证`, async () => {
    const card = await mapped({ supplierCardType, cardCode, cardSecret, checkCode, urlPass })
    const html = await renderCards([card])
    assert.match(html, /供应商卡型/)
    assert.match(html, new RegExp(`>${supplierCardType}<`))
    for (const label of labels) assert.ok(html.includes(`<th>${label}</th>`), label)
    for (const value of new Set([cardCode, cardSecret, checkCode, urlPass].filter(Boolean))) {
      const escaped = vue.escapeHtml
        ? vue.escapeHtml(value)
        : value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
      const expectedCount = supplierCardType === 202 ? 2 : 1
      assert.equal(
        html.split(escaped).length - 1,
        expectedCount,
        `凭证应完整且不重复: ${supplierCardType}`
      )
    }
    if (supplierCardType >= 301) assert.ok(!html.includes('<th>卡密</th>'))
    assert.doesNotMatch(html, /<(a|img|iframe)\b|href=|src=/)
  })
}
test('旧无类型响应不猜测卡型，保留卡号/卡密/有效期与转义显示', async () => {
  const card = await mapped({
    cardCode: ' CODE ',
    cardSecret: ' PASS ',
    validTimeState: 'VALUE',
    validTimeRaw: ' 长期有效 <b>原文</b> '
  })
  assert.equal(card.supplierCardType, undefined)
  const html = await renderCards([
    card,
    await mapped({ validTimeState: 'NULL', validTimeRaw: null })
  ])
  assert.match(html, /<th>卡号<\/th>/)
  assert.match(html, /<th>卡密<\/th>/)
  assert.match(html, / CODE /)
  assert.match(html, / PASS /)
  assert.match(html, / 长期有效 &lt;b&gt;原文&lt;\/b&gt; /)
  assert.match(html, /供应商未提供/)
  assert.doesNotMatch(html, /供应商卡型|<b>原文<\/b>/)
})
test('303 仅有兼容 checkCode 时显示一次链接验证码，不猜测缺失凭证', async () => {
  const html = await renderCards([
    { supplierCardType: 303, cardNo: 'FAKE_CODE', password: fakeUrl, checkCode: 'FAKE_CHECK' }
  ])
  assert.match(html, /链接验证码/)
  assert.equal(html.split('FAKE_CHECK').length - 1, 1)
  const missing = await renderCards([
    { supplierCardType: 203, cardNo: 'FAKE_CODE', password: 'FAKE_PASS' }
  ])
  assert.match(missing, /校验码/)
  assert.doesNotMatch(missing, /undefined|null/)
})
test('混合卡型与长链接保持全部文本和空白，不创建外链或凭证日志', async () => {
  const longUrl = ` https://example.invalid/${'FAKE_LONG_TOKEN_'.repeat(150)}?a=1&b=2\n `
  const cards = await Promise.all(
    fixtures.map(([supplierCardType, cardCode, cardSecret, checkCode, urlPass]) =>
      mapped({ supplierCardType, cardCode, cardSecret, checkCode, urlPass })
    )
  )
  const html = await renderCards([
    ...cards,
    await mapped({ supplierCardType: 301, cardCode: longUrl, cardSecret: longUrl })
  ])
  assert.equal(html.split(longUrl.replaceAll('&', '&amp;')).length - 1, 1)
  assert.match(html, /white-space|asset-text/)
  assert.doesNotMatch(html, /<(a|img|iframe)\b|href=|src=/)
  for (const file of [
    'src/api/order/asset-valid-time.ts',
    'src/views/supplier/order/components/ExclusiveOrderInfo.vue'
  ]) {
    assert.doesNotMatch(fs.readFileSync(file, 'utf8'), /console\.|window\.open|fetch\(/)
  }
})
