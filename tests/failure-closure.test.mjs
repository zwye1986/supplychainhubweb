import assert from 'node:assert/strict'
import fs from 'node:fs'
import vm from 'node:vm'
import { createRequire } from 'node:module'
import { test } from 'node:test'
import ts from 'typescript'
import * as vue from 'vue'
import { parse, compileScript } from 'vue/compiler-sfc'

const require = createRequire(import.meta.url)
const snapshot = (value) => JSON.parse(JSON.stringify(value))
const flush = async () => {
  await new Promise(setImmediate)
  await vue.nextTick()
}
const base = {
  caseNo: 'A',
  caseVersion: 2,
  generation: 3,
  orderNo: 'SO1',
  bOrderNo: 'BO1',
  sourceSupplierId: 101,
  sourceOfferId: 201,
  sourceOfferVersionId: 301,
  sourceConnectorVersionId: 401,
  quantity: 1,
  buyerSettlementAmount: 2750,
  canVerify: true,
  canConfirmFailure: false,
  canManualFail: true,
  canRefulfillSameSupplier: true,
  canRefulfillReroute: true,
  fundDisposition: { remainingAmount: 2002, committedAmount: 0, releasedAmount: 0 }
}
async function mount({ permissions, detail = {}, api = {}, summary: initialSummary = {} } = {}) {
  const calls = [],
    events = []
  const service = {
    detail: async (caseNo) => ({ ...base, ...detail, caseNo }),
    actions: async (_, page) => {
      calls.push(['actions', page])
      return {
        list: [
          {
            actionNo: `H${page.pageNo}`,
            commandType: 'OFFLINE_CONFIRM_FAILURE',
            executionStatus: 'FAILED',
            requestReason: '历史原因',
            actorId: 9
          }
        ],
        total: 21
      }
    },
    action: async (_, actionNo) => ({ actionNo, executionStatus: 'SUCCEEDED' }),
    manualFailure: async (_, data) => {
      calls.push(['manual', snapshot(data)])
      return {
        actionNo: data.actionNo,
        commandType: 'OFFLINE_CONFIRM_FAILURE',
        executionStatus: 'SUCCEEDED'
      }
    },
    refulfill: async (_, data) => {
      calls.push(['refulfill', snapshot(data)])
      return {
        actionNo: data.actionNo,
        commandType: `REFULFILL_${data.mode}`,
        executionStatus: 'SUCCEEDED',
        targetBOrderNo: 'BO2',
        targetBillno: 'BILL2',
        targetSupplierId: 501
      }
    },
    verify: async (_, data) => {
      calls.push(['verify', data])
      return { actionNo: data.actionNo, executionStatus: 'SUCCEEDED' }
    },
    ...api
  }
  const { descriptor } = parse(
    fs.readFileSync('src/views/supplier/order/components/FailureClosurePanel.vue', 'utf8')
  )
  const js = ts.transpileModule(
    compileScript(descriptor, { id: 'failure', inlineTemplate: true }).content,
    { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }
  ).outputText
  const exports = {}
  vm.runInNewContext(js, {
    exports,
    crypto: globalThis.crypto,
    setTimeout,
    clearTimeout,
    require: (name) =>
      name === '@/api/order/failure-closure'
        ? { CaseApi: service }
        : name.includes('hasPermi')
          ? { hasPermission: ([p]) => !permissions || permissions.includes(p.split(':').at(-1)) }
          : require(name)
  })
  const node = (type, text = '') => ({ type, text, children: [], props: {}, parent: null })
  const renderer = vue.createRenderer({
    createElement: node,
    createText: (text) => node('#text', text),
    createComment: () => node('#comment'),
    setText: (n, text) => (n.text = text),
    setElementText: (n, text) => {
      n.text = text
      n.children = []
    },
    parentNode: (n) => n.parent,
    nextSibling: (n) => n.parent?.children[n.parent.children.indexOf(n) + 1] ?? null,
    patchProp: (n, k, _, v) => (n.props[k] = v),
    insert: (n, p, a) => {
      if (n.parent) n.parent.children.splice(n.parent.children.indexOf(n), 1)
      n.parent = p
      const i = p.children.indexOf(a)
      p.children.splice(i < 0 ? p.children.length : i, 0, n)
    },
    remove: (n) => n.parent.children.splice(n.parent.children.indexOf(n), 1)
  })
  const summary = vue.ref({ caseNo: 'A', externalSupplierStatus: 'SUCCESS', ...initialSummary })
  const app = renderer.createApp({
    render: () =>
      vue.h(exports.default, {
        summary: summary.value,
        onChanged: () => events.push('changed'),
        onOpenSupplier: (no) => events.push(no)
      })
  })
  const names = [
    'ElCard',
    'ElAlert',
    'ElDescriptions',
    'ElDescriptionsItem',
    'ElInput',
    'ElButton',
    'ElDialog',
    'ElPagination'
  ]
  for (const name of names)
    app.component(name, {
      inheritAttrs: false,
      setup(_, { attrs, slots }) {
        return () =>
          name === 'ElDialog' && !attrs.modelValue
            ? null
            : vue.h(name, attrs, [
                name === 'ElAlert' ? attrs.title : '',
                slots.default?.(),
                slots.footer?.()
              ])
      }
    })
  const root = node('root')
  app.mount(root)
  await flush()
  const text = (n = root) => String(n.text) + n.children.map(text).join('')
  const all = (type, n = root) => [
    ...(n.type === type ? [n] : []),
    ...n.children.flatMap((c) => all(type, c))
  ]
  const button = (label) => all('ElButton').find((n) => text(n) === label)
  const click = async (label) => {
    const b = button(label)
    assert.ok(b, label)
    assert.equal(!!b.props.disabled, false, `${label} disabled`)
    b.props.onClick()
    await flush()
  }
  const input = async (value, index = 0) => {
    all('ElInput')[index].props['onUpdate:modelValue'](value)
    await flush()
  }
  return { calls, events, text, all, button, click, input, summary, stop: () => app.unmount() }
}

test('无verify且供应商SUCCESS仍可线下失败；原因与强确认必填，发送精确契约', async () => {
  const p = await mount()
  try {
    assert.ok(p.button('人工确认失败'))
    assert.equal(p.button('人工确认失败').props.disabled, true)
    await p.input('  线下核实  ')
    await p.click('人工确认失败')
    assert.match(p.text(), /20.02/)
    await p.input('人工确认失败', 1)
    await p.click('提交人工处置')
    assert.deepEqual(Object.keys(p.calls.find(([k]) => k === 'manual')[1]).sort(), [
      'actionNo',
      'expectedCaseVersion',
      'expectedGeneration',
      'reason'
    ])
    assert.equal(p.calls.find(([k]) => k === 'manual')[1].reason, '线下核实')
    assert.ok(p.button('核实原单'))
  } finally {
    p.stop()
  }
})
test('三权限互相独立', async () => {
  for (const [permission, label] of [
    ['manual-failure', '人工确认失败'],
    ['refulfill-same-supplier', '同供应商重新采购'],
    ['refulfill-reroute', '按当前路由重新采购']
  ]) {
    const p = await mount({ permissions: ['query', permission] })
    try {
      assert.ok(p.button(label))
      assert.equal(
        ['人工确认失败', '同供应商重新采购', '按当前路由重新采购'].filter((v) => p.button(v))
          .length,
        1
      )
    } finally {
      p.stop()
    }
  }
})
test('同供新尝试完成不显示采购成功，并可导航；完整分页历史', async () => {
  const p = await mount()
  try {
    await p.input('重采')
    await p.click('同供应商重新采购')
    assert.match(p.text(), /新供应商单号/)
    assert.match(p.text(), /继续占用原冻结资金/)
    await p.input('同供应商重新采购', 1)
    await p.click('提交人工处置')
    assert.equal(p.calls.find(([k]) => k === 'refulfill')[1].mode, 'SAME_SUPPLIER')
    assert.match(p.text(), /新尝试已提交/)
    await p.click('查看新尝试 BO2')
    assert.ok(p.events.includes('BO2'))
    assert.match(p.text(), /历史原因/)
    p.all('ElPagination')[0].props['onUpdate:currentPage'](2)
    await flush()
    assert.ok(p.calls.some(([k, v]) => k === 'actions' && v.pageNo === 2))
  } finally {
    p.stop()
  }
})
test('无候选保留人工资格与资金并展示服务端原因', async () => {
  const p = await mount({
    api: {
      refulfill: async () => ({
        actionNo: 'FAIL',
        commandType: 'REFULFILL_REROUTE',
        executionStatus: 'FAILED',
        completionSummary: '无合格候选'
      })
    }
  })
  try {
    await p.input('换供')
    await p.click('按当前路由重新采购')
    await p.input('按当前路由重新采购', 1)
    await p.click('提交人工处置')
    assert.match(p.text(), /无合格候选/)
    assert.match(p.text(), /20.02/)
    assert.equal(p.button('人工确认失败').props.disabled, false)
  } finally {
    p.stop()
  }
})
test('历史非活动尝试只读并解释不可执行原因', async () => {
  const p = await mount({
    detail: {
      canVerify: false,
      canManualFail: false,
      canRefulfillSameSupplier: false,
      canRefulfillReroute: false,
      manualFailUnavailableReason: '历史非活动尝试只读'
    }
  })
  try {
    await p.input('test')
    for (const label of ['核实原单', '人工确认失败', '同供应商重新采购', '按当前路由重新采购'])
      assert.equal(p.button(label).props.disabled, true)
    assert.match(p.text(), /历史非活动尝试只读/)
  } finally {
    p.stop()
  }
})
test('网络未知锁定原指纹，查询原action后同号重放，不允许切换命令', async () => {
  let attempts = 0
  const sent = []
  const p = await mount({
    api: {
      manualFailure: async (_, data) => {
        sent.push(snapshot(data))
        if (++attempts === 1) throw Error('timeout')
        return { actionNo: data.actionNo, executionStatus: 'SUCCEEDED' }
      },
      action: async () => {
        throw Error('unknown')
      }
    }
  })
  try {
    await p.input('原原因')
    await p.click('人工确认失败')
    await p.input('人工确认失败', 1)
    await p.click('提交人工处置')
    assert.match(p.text(), /未知/)
    assert.equal(p.button('同供应商重新采购').props.disabled, true)
    await p.click('重放原命令')
    assert.equal(sent.length, 2)
    assert.deepEqual(sent[0], sent[1])
  } finally {
    p.stop()
  }
})
test('切单后迟到的写结果不覆盖新单', async () => {
  let finish
  const p = await mount({
    api: { manualFailure: () => new Promise((resolve) => (finish = resolve)) }
  })
  try {
    await p.input('原原因')
    await p.click('人工确认失败')
    await p.input('人工确认失败', 1)
    await p.click('提交人工处置')
    p.summary.value = { caseNo: 'B' }
    await flush()
    finish({ actionNo: 'OLD', executionStatus: 'SUCCEEDED', completionSummary: '旧单结果' })
    await flush()
    assert.doesNotMatch(p.text(), /旧单结果/)
    assert.equal(p.events.length, 0)
  } finally {
    p.stop()
  }
})
test('异步受理不是完成，锁住新命令并跟踪原action', async () => {
  const p = await mount({
    api: {
      manualFailure: async (_, data) => ({ actionNo: data.actionNo, executionStatus: 'ACCEPTED' }),
      action: async (_, actionNo) => ({ actionNo, executionStatus: 'STARTED' })
    }
  })
  try {
    await p.input('原因')
    await p.click('人工确认失败')
    await p.input('人工确认失败', 1)
    await p.click('提交人工处置')
    assert.equal(p.button('同供应商重新采购').props.disabled, true)
    assert.match(p.text(), /STARTED/)
    assert.ok(p.button('重放原命令'))
  } finally {
    p.stop()
  }
})
test('仅查询权限不渲染写按钮，原核实仍是独立命令', async () => {
  const p = await mount({ permissions: ['query'] })
  try {
    assert.equal(p.button('人工确认失败'), undefined)
    assert.equal(p.button('核实原单'), undefined)
    assert.match(p.text(), /完整动作历史/)
  } finally {
    p.stop()
  }
  const q = await mount()
  try {
    await q.input('在线核实')
    await q.click('核实原单')
    assert.equal(q.calls.filter(([k]) => k === 'verify').length, 1)
    assert.equal(q.calls.filter(([k]) => k === 'manual').length, 0)
  } finally {
    q.stop()
  }
})
test('真实API使用新端点与分页，保留旧verify/confirm端点', async () => {
  const exports = {},
    calls = []
  const js = ts.transpileModule(fs.readFileSync('src/api/order/failure-closure.ts', 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS }
  }).outputText
  vm.runInNewContext(js, {
    exports,
    require: () => ({
      get: async (options) => calls.push(snapshot(options)),
      post: async (options) => calls.push(snapshot(options))
    })
  })
  const command = {
    actionNo: 'ACT1',
    expectedCaseVersion: 2,
    expectedGeneration: 3,
    reason: '线下原因'
  }
  await exports.CaseApi.manualFailure('A/B', command)
  await exports.CaseApi.refulfill('A/B', { ...command, mode: 'REROUTE' })
  await exports.CaseApi.actions('A/B', { pageNo: 2, pageSize: 10 })
  await exports.CaseApi.verify('A/B', command)
  await exports.CaseApi.confirmFailure('A/B', { ...command, verifyActionNo: 'V1' })
  assert.deepEqual(
    calls.map((c) => c.url),
    [
      '/supply-chain/fulfillment-cases/A%2FB/manual-failure',
      '/supply-chain/fulfillment-cases/A%2FB/refulfill',
      '/supply-chain/fulfillment-cases/A%2FB/actions',
      '/supply-chain/fulfillment-cases/A%2FB/verify',
      '/supply-chain/fulfillment-cases/A%2FB/confirm-failure'
    ]
  )
  assert.deepEqual(calls[2].params, { pageNo: 2, pageSize: 10 })
})
test('真实供应商详情映射不隐藏SUCCESS尝试上的后端Case', async () => {
  const exports = {}
  const js = ts.transpileModule(fs.readFileSync('src/api/order/index.ts', 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS }
  }).outputText
  vm.runInNewContext(js, {
    exports,
    require: (name) =>
      name === '@/config/axios'
        ? {
            get: async () => ({
              bOrderNo: 'BO1',
              fulfillmentStatus: 'SUCCEEDED',
              failureClosure: { caseNo: 'C1' }
            })
          }
        : name === './mock'
          ? {}
          : name === './asset-valid-time'
            ? {}
            : require(name)
  })
  assert.equal((await exports.OrderApi.getSupplierOrder('BO1')).failureClosures[0].caseNo, 'C1')
})
test('网络未知后刷新查到终结结果，同步刷新父订单且不重发命令', async () => {
  let sent
  const p = await mount({
    api: {
      manualFailure: async (_, data) => {
        sent = snapshot(data)
        throw Error('timeout')
      }
    }
  })
  try {
    await p.input('线下原因')
    await p.click('人工确认失败')
    await p.input('人工确认失败', 1)
    await p.click('提交人工处置')
    assert.match(p.text(), new RegExp(sent.actionNo))
    await p.click('刷新核实结果')
    assert.deepEqual(p.events, ['changed'])
    assert.equal(p.button('重放原命令'), undefined)
  } finally {
    p.stop()
  }
})
test('同供强确认展示源尝试冻结身份与数量，不将只读字段发送到写接口', async () => {
  const p = await mount()
  try {
    await p.input('按原冻结参数重新采购')
    await p.click('同供应商重新采购')
    const dialog = p.text(p.all('ElDialog')[0])
    for (const expected of [
      /原供应商ID：\s*101/,
      /原供给ID：\s*201/,
      /原供给版本ID：\s*301/,
      /原连接器版本ID：\s*401/,
      /数量：\s*1/
    ])
      assert.match(dialog, expected)
    assert.doesNotMatch(dialog, /当前接口未提供冻结版本明细/)
    await p.input('同供应商重新采购', 1)
    await p.click('提交人工处置')
    assert.deepEqual(Object.keys(p.calls.find(([k]) => k === 'refulfill')[1]).sort(), [
      'actionNo',
      'expectedCaseVersion',
      'expectedGeneration',
      'mode',
      'reason'
    ])
  } finally {
    p.stop()
  }
})
test('重路由确认按原冻结结算金额显示，不用剩余预留代替；零结算不是未知', async () => {
  for (const [amount, expected] of [
    [2750, '27.50'],
    [0, '0.00'],
    [undefined, '未知']
  ]) {
    const p = await mount({ detail: { buyerSettlementAmount: amount } })
    try {
      await p.input('按当前规则采购')
      await p.click('按当前路由重新采购')
      const dialog = p.text(p.all('ElDialog')[0])
      assert.match(dialog, new RegExp(`原冻结结算金额：\\s*${expected.replace('.', '\\.')}`))
      assert.doesNotMatch(dialog, /原冻结结算金额：\s*20\.02/)
      assert.match(dialog, /继续占用原冻结资金\s*20\.02/)
    } finally {
      p.stop()
    }
  }
})
test('命令结果与完整历史展示目标供应商ID，保留各自新尝试链接', async () => {
  const p = await mount({
    api: {
      actions: async () => ({
        list: [
          {
            actionNo: 'H_NEW',
            commandType: 'REFULFILL_REROUTE',
            executionStatus: 'SUCCEEDED',
            targetSupplierId: 601,
            targetBOrderNo: 'BO_HISTORY'
          }
        ],
        total: 1
      })
    }
  })
  try {
    await p.input('重采')
    await p.click('同供应商重新采购')
    await p.input('同供应商重新采购', 1)
    await p.click('提交人工处置')
    assert.match(p.text(), /目标供应商ID：\s*501/)
    assert.match(p.text(), /目标供应商ID：\s*601/)
    await p.click('查看新尝试 BO2')
    await p.click('查看新尝试 BO_HISTORY')
    assert.ok(p.events.includes('BO2'))
    assert.ok(p.events.includes('BO_HISTORY'))
  } finally {
    p.stop()
  }
})

test('卡管待退款保留预占，只能核实原单，即使旧操作资格全部为true', async () => {
  const p = await mount({
    detail: {
      canVerifyOriginalOrder: true,
      canVerify: false,
      canConfirmFailure: true,
      supplierOrderState: 'FAILED_FINAL',
      supplierChargeState: 'REFUND_PENDING',
      chargedAmountFen: '900719925474099301',
      refundedAmountFen: '0',
      supplierObservedVersion: '9007199254740993123',
      supplierObservedAt: '2026-11-15T10:00:00+08:00',
      supplierPaymentRecordId: 'PAY_CARD'
    }
  })
  try {
    assert.match(p.text(), /卡管履约已失败，退款未到账，采购商资金仍预占/)
    assert.match(p.text(), /9007199254740993\.01/)
    assert.match(p.text(), /9007199254740993123/)
    assert.match(p.text(), /2026-11-15T10:00:00\+08:00/)
    assert.match(p.text(), /PAY_CARD/)
    for (const label of ['人工确认失败', '同供应商重新采购', '按当前路由重新采购', '确认失败关单'])
      assert.equal(p.button(label), undefined, label)
    assert.doesNotMatch(p.text(), /人工处置以本人线下/)
    await p.input('核实卡管原单')
    await p.click('核实原单')
    assert.equal(p.calls.filter(([k]) => k === 'verify').length, 1)
    assert.equal(p.calls.filter(([k]) => ['manual', 'refulfill'].includes(k)).length, 0)
  } finally {
    p.stop()
  }
})

test('卡管退款到账显示退款流水和服务端资金释放，不按退款状态推算释放', async () => {
  const p = await mount({
    detail: {
      canVerifyOriginalOrder: false,
      supplierOrderState: 'FAILED_FINAL',
      supplierChargeState: 'REFUNDED',
      chargedAmountFen: '2002',
      refundedAmountFen: '2002',
      refundRecordId: 'REFUND_CARD',
      fundDisposition: { remainingAmount: 0, committedAmount: 0, releasedAmount: 2002 }
    }
  })
  try {
    assert.match(p.text(), /REFUND_CARD/)
    assert.match(p.text(), /REFUNDED/)
    assert.match(p.text(), /已释放 20\.02/)
    assert.doesNotMatch(p.text(), /退款未到账/)
    await p.input('核实')
    assert.equal(p.button('核实原单').props.disabled, true)
    assert.equal(p.button('人工确认失败'), undefined)
  } finally {
    p.stop()
  }
})

test('卡管未知金额和观察不显示零；summary在详情未知时保持卡管门禁', async () => {
  const p = await mount({
    summary: { canVerifyOriginalOrder: false },
    detail: { fundDisposition: null, canConfirmFailure: true }
  })
  try {
    assert.match(p.text(), /未知/)
    assert.doesNotMatch(p.text(), /0\.00/)
    assert.equal(p.button('人工确认失败'), undefined)
    assert.equal(p.button('确认失败关单'), undefined)
    await p.input('核实')
    assert.equal(p.button('核实原单').props.disabled, true)
  } finally {
    p.stop()
  }
})

test('卡管无写权限不会发核实命令，无查询权限不读详情', async () => {
  for (const permissions of [['query'], []]) {
    let reads = 0
    const p = await mount({
      permissions,
      summary: { canVerifyOriginalOrder: true },
      api: {
        detail: async () => {
          reads++
          return { ...base, canVerifyOriginalOrder: true }
        }
      }
    })
    try {
      assert.equal(p.button('核实原单'), undefined)
      assert.equal(p.calls.filter(([k]) => k === 'verify').length, 0)
      assert.equal(reads, permissions.length)
    } finally {
      p.stop()
    }
  }
})

test('卡管刷新失败不回退为华昇人工按钮，切单后仍重新识别', async () => {
  let fail = false
  const p = await mount({
    api: {
      detail: async (caseNo) => {
        if (fail) throw Error('read failed')
        return { ...base, caseNo, ...(caseNo === 'A' ? { canVerifyOriginalOrder: true } : {}) }
      }
    }
  })
  try {
    fail = true
    await p.click('刷新核实结果')
    assert.match(p.text(), /查询失败/)
    assert.equal(!!p.button('人工确认失败'), false)
    assert.equal(!!p.button('确认失败关单'), false)
    fail = false
    p.summary.value = { caseNo: 'B' }
    await flush()
    assert.ok(p.button('人工确认失败'))
  } finally {
    p.stop()
  }
})

test('卡管迟到的旧读取不覆盖较新退款观察与操作资格', async () => {
  let finish,
    reads = 0
  const p = await mount({
    api: {
      detail: async () => {
        if (++reads === 1)
          return new Promise((resolve) => {
            finish = resolve
          })
        return {
          ...base,
          canVerifyOriginalOrder: false,
          supplierChargeState: 'REFUNDED',
          refundRecordId: 'NEW_REFUND'
        }
      }
    }
  })
  try {
    await p.click('刷新核实结果')
    finish({ ...base, canVerifyOriginalOrder: true, supplierChargeState: 'REFUND_PENDING' })
    await flush()
    assert.match(p.text(), /NEW_REFUND/)
    assert.doesNotMatch(p.text(), /REFUND_PENDING/)
    await p.input('核实')
    assert.equal(p.button('核实原单').props.disabled, true)
  } finally {
    p.stop()
  }
})

test('核实UNKNOWN终结释放资格，可立即用新编号再次核实', async () => {
  const sent = []
  const p = await mount({
    api: {
      verify: async (_, data) => {
        sent.push(snapshot(data))
        return { actionNo: data.actionNo, executionStatus: 'UNKNOWN' }
      },
      action: async (_, actionNo) => ({ actionNo, executionStatus: 'UNKNOWN' })
    }
  })
  try {
    await p.input('核实原因')
    await p.click('核实原单')
    assert.equal(sent.length, 1)
    assert.match(p.text(), /结果未知，本次资格已释放/)
    assert.equal(p.button('重放原命令'), undefined)
    assert.equal(p.button('核实原单').props.disabled, false)
    await p.input('再次核实')
    await p.click('核实原单')
    assert.equal(sent.length, 2)
    assert.notEqual(sent[0].actionNo, sent[1].actionNo)
  } finally {
    p.stop()
  }
})

test('网络未知后刷新查到UNKNOWN终结，解锁新核实且不重发命令', async () => {
  const sent = []
  const p = await mount({
    api: {
      verify: async (_, data) => {
        sent.push(snapshot(data))
        throw Error('timeout')
      },
      action: async (_, actionNo) => ({ actionNo, executionStatus: 'UNKNOWN' })
    }
  })
  try {
    await p.input('核实原因')
    await p.click('核实原单')
    assert.ok(p.button('重放原命令'))
    await p.click('刷新核实结果')
    assert.deepEqual(p.events, ['changed'])
    assert.equal(sent.length, 1)
    assert.equal(p.button('重放原命令'), undefined)
    assert.equal(p.button('核实原单').props.disabled, false)
  } finally {
    p.stop()
  }
})

test('网络未知后重放查到UNKNOWN终结，清除pending不重发旧命令', async () => {
  const sent = []
  const p = await mount({
    api: {
      verify: async (_, data) => {
        sent.push(snapshot(data))
        throw Error('timeout')
      },
      action: async (_, actionNo) => ({ actionNo, executionStatus: 'UNKNOWN' })
    }
  })
  try {
    await p.input('核实原因')
    await p.click('核实原单')
    assert.equal(sent.length, 1)
    await p.click('重放原命令')
    assert.equal(sent.length, 1)
    assert.equal(p.button('重放原命令'), undefined)
    assert.equal(p.button('核实原单').props.disabled, false)
  } finally {
    p.stop()
  }
})
