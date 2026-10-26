import assert from 'node:assert/strict'
import test from 'node:test'
import { mountProductList, flushProductList } from './support/product-list-sfc-harness.mjs'

const detail = () => ({
  spuCode: 'SPU_1',
  spuName: '商品',
  status: 10,
  skus: [
    { skuCode: 'SKU_001_001', skuName: '月卡', status: 10, faceValue: 100, marketPrice: 100 },
    { skuCode: 'SKU_001_002', skuName: '季卡', status: 20, faceValue: 300, marketPrice: 300 }
  ]
})

function mountForm(remove = async () => true) {
  const writes = []
  const view = mountProductList(
    {
      get: async (request) => (request.url.endsWith('/spus/SPU_1') ? detail() : []),
      delete: async (request) => {
        writes.push(request)
        return remove(request)
      }
    },
    undefined,
    { entryFile: 'views/supplier/product/list/form/index.vue' }
  )
  return { view, writes }
}

async function openForm(remove) {
  const mounted = mountForm(remove)
  await mounted.view.state.open('SPU_1')
  await flushProductList()
  return mounted
}

test('已保存SKU确认后调用专用删除接口并移除行', async () => {
  const { view, writes } = await openForm()
  try {
    const button = view.allButtons().find((item) => item.text.trim() === '删除')
    assert.ok(button, '缺少SKU删除按钮')
    await button.props.onClick()
    await flushProductList()

    assert.equal(view.confirmations.length, 1)
    assert.match(view.confirmations[0], /SKU_001_001/)
    assert.match(view.confirmations[0], /不可恢复/)
    assert.deepEqual(
      writes.map((item) => item.url),
      ['/supply-chain/products/skus/SKU_001_001']
    )
    assert.deepEqual(
      view.state.formData.skus.map((item) => item.skuCode),
      ['SKU_001_002']
    )
    assert.ok(
      view.messages.some((item) => item.type === 'success' && item.text.includes('SKU 删除成功'))
    )
  } finally {
    view.unmount()
  }
})

test('引用校验拒绝删除时保留SKU且不提示成功', async () => {
  const reason = new Error(
    'SKU「月卡」（SKU_001_001）仍被供应商「测试供应商」（SUP_1）的未退役报价「OFR_1」引用，禁止删除'
  )
  const { view, writes } = await openForm(async () => {
    throw reason
  })
  try {
    await view.state.removeSku(0)
    await flushProductList()

    assert.equal(writes.length, 1)
    assert.deepEqual(
      view.state.formData.skus.map((item) => item.skuCode),
      ['SKU_001_001', 'SKU_001_002']
    )
    assert.equal(
      view.messages.some((item) => item.type === 'success'),
      false
    )
  } finally {
    view.unmount()
  }
})

test('新增未保存SKU直接移除且不调用删除接口', async () => {
  const { view, writes } = await openForm()
  try {
    view.state.addSku()
    await view.state.removeSku(2)

    assert.equal(view.confirmations.length, 0)
    assert.equal(writes.length, 0)
    assert.deepEqual(
      view.state.formData.skus.map((item) => item.skuCode),
      ['SKU_001_001', 'SKU_001_002']
    )
  } finally {
    view.unmount()
  }
})

test('删除请求在途重复操作只发送一次且结束后恢复', async () => {
  let resolveDelete
  const pending = new Promise((resolve) => {
    resolveDelete = resolve
  })
  const { view, writes } = await openForm(() => pending)
  try {
    const first = view.state.removeSku(0)
    await flushProductList()
    const duplicate = view.state.removeSku(0)
    assert.equal(view.confirmations.length, 1)
    assert.equal(writes.length, 1)
    assert.equal(view.allButtons().find((item) => item.text.trim() === '保存').props.disabled, true)
    await view.state.submitForm()
    assert.equal(writes.length, 1, '删除在途不得并发提交商品保存')

    resolveDelete(true)
    await Promise.all([first, duplicate])
    await flushProductList()
    assert.equal(view.state.skuDeleteBusy, false)
    assert.equal(view.state.skuDeleteIndex, null)
  } finally {
    view.unmount()
  }
})

test('仅剩一个SKU时禁止删除', async () => {
  const { view, writes } = await openForm()
  try {
    view.state.formData.skus.splice(1, 1)
    await view.state.removeSku(0)

    assert.equal(view.confirmations.length, 0)
    assert.equal(writes.length, 0)
    assert.equal(view.state.formData.skus.length, 1)
  } finally {
    view.unmount()
  }
})
