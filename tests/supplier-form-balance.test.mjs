import assert from 'node:assert/strict'
import test from 'node:test'
import { mountProductList, flushProductList } from './support/product-list-sfc-harness.mjs'

const emptyComponent = { render: () => null }
function mountForm(mode, data = {}, get) {
  const writes = []
  const view = mountProductList({
    get: get || (async () => ({ supplierCode: 'SPL_008', ...data })),
    put: async (request) => { writes.push(request); return true },
    post: async (request) => { writes.push(request); return 'SPL_009' }
  }, undefined, {
    entryFile: 'views/supplier/manage/form/index.vue',
    props: { modelValue: true, mode, supplierCode: mode === 'create' ? undefined : 'SPL_008' },
    modules: {
      '@/components/UploadFile': { UploadFile: emptyComponent, UploadImg: emptyComponent, UploadImgs: emptyComponent },
      '@/views/system/area/components/AreaSelect.vue': { __esModule: true, default: emptyComponent },
      '@/utils/dict': { getBoolDictOptions: () => [], getStrDictOptions: () => [] }
    }
  })
  return { view, writes }
}
const balanceInput = (view) => view.components('ElInputNumber').find((item) => item.props.precision === 2)

for (const [data, expected] of [
  [{ settlementBalanceCents: 12345 }, 123.45],
  [{ settlementBalanceCents: 0, openingBalanceCents: 99900 }, 0],
  [{ openingBalanceCents: 6000 }, 60],
  [{ settlementBalanceCents: null, openingBalanceCents: 8000 }, 80],
  [{}, undefined],
  [{ settlementBalanceCents: '' }, undefined],
  [{ settlementBalanceCents: 'invalid' }, undefined]
]) {
  test(`编辑供应商回显当前余额 ${JSON.stringify(data)}，允许修改并转换为分`, async () => {
    const { view } = mountForm('edit', data)
    try {
      await view.state.loadDetail('SPL_008')
      await flushProductList()
      assert.ok(view.components('ElFormItem').some((item) => item.props.label === '当前账户余额'))
      assert.equal(view.components('ElForm')[0].props.disabled, false)
      const input = balanceInput(view)
      assert.equal(input.props.modelValue, expected)
      assert.equal(input.props.min, 0)
      input.props['onUpdate:modelValue'](999.12)
      const payload = view.state.buildSavePayload()
      assert.equal(payload.openingBalanceCents, 99912)
      assert.equal(Object.hasOwn(payload, 'settlementBalanceCents'), false)
    } finally { view.unmount() }
  })
}

test('编辑保存请求使用openingBalanceCents，明确输入0可以清零', async () => {
  const { view, writes } = mountForm('edit', { settlementBalanceCents: 12345 })
  try {
    await view.state.loadDetail('SPL_008')
    await flushProductList()
    balanceInput(view).props['onUpdate:modelValue'](0)
    await view.state.submitForm()
    assert.equal(writes.length, 1)
    assert.equal(writes[0].url, '/supply-chain/suppliers/SPL_008')
    assert.equal(writes[0].data.openingBalanceCents, 0)
    assert.equal(Object.hasOwn(writes[0].data, 'settlementBalanceCents'), false)
  } finally { view.unmount() }
})

test('编辑时余额未修改或清空不提交，避免覆盖后台发生的账户变动', async () => {
  const { view, writes } = mountForm('edit', { settlementBalanceCents: 12345 })
  try {
    await view.state.loadDetail('SPL_008')
    await flushProductList()
    view.state.formData.supplierName = '仅修改名称'
    await view.state.submitForm()
    assert.equal(Object.hasOwn(writes[0].data, 'openingBalanceCents'), false)
    view.state.openingBalanceYuan = undefined
    assert.equal(Object.hasOwn(view.state.buildSavePayload(), 'openingBalanceCents'), false)
  } finally { view.unmount() }
})

test('新增余额仍按元转分，空值不默认初始化为0', async () => {
  const { view, writes } = mountForm('create')
  try {
    await flushProductList()
    assert.ok(balanceInput(view))
    assert.equal(Object.hasOwn(view.state.buildSavePayload(), 'openingBalanceCents'), false)
    balanceInput(view).props['onUpdate:modelValue'](0.29)
    await view.state.submitForm()
    assert.equal(writes[0].url, '/supply-chain/suppliers')
    assert.equal(writes[0].data.openingBalanceCents, 29)
  } finally { view.unmount() }
})

test('详情模式余额只读且不能提交，重置后清除余额快照', async () => {
  const { view, writes } = mountForm('view', { settlementBalanceCents: 5000 })
  try {
    await view.state.loadDetail('SPL_008')
    await flushProductList()
    assert.equal(balanceInput(view).props.modelValue, 50)
    assert.equal(view.components('ElForm')[0].props.disabled, true)
    assert.equal(Object.hasOwn(view.state.buildSavePayload(), 'openingBalanceCents'), false)
    await view.state.submitForm()
    assert.equal(writes.length, 0)
    view.state.resetForm()
    assert.equal(view.state.openingBalanceYuan, undefined)
    assert.equal(view.state.loadedAccountBalanceCents, undefined)
  } finally { view.unmount() }
})

test('重新加载失败时不保留旧余额，也不自动写入0', async () => {
  let fail = false
  const { view } = mountForm('edit', {}, async () => {
    if (fail) throw new Error('加载失败')
    return { supplierCode: 'SPL_008', settlementBalanceCents: 10000 }
  })
  try {
    await view.state.loadDetail('SPL_008')
    assert.equal(view.state.openingBalanceYuan, 100)
    fail = true
    await assert.rejects(view.state.loadDetail('SPL_009'), /加载失败/)
    assert.equal(view.state.openingBalanceYuan, undefined)
    assert.equal(view.state.loadedAccountBalanceCents, undefined)
    assert.equal(Object.hasOwn(view.state.buildSavePayload(), 'openingBalanceCents'), false)
  } finally { view.unmount() }
})

for (const amount of [-1, NaN, Infinity, 1e20]) {
  test(`无效余额${amount}阻止保存`, async () => {
    const { view, writes } = mountForm('edit', { settlementBalanceCents: 10000 })
    try {
      await view.state.loadDetail('SPL_008')
      await flushProductList()
      view.state.openingBalanceYuan = amount
      await assert.rejects(view.state.submitForm(), /有效的非负账户余额/)
      assert.equal(writes.length, 0)
    } finally { view.unmount() }
  })
}
