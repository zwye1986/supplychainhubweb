import assert from 'node:assert/strict'
import test from 'node:test'
import { mountProductList, flushProductList } from './support/product-list-sfc-harness.mjs'

const entryFile = 'views/supplier/product/category/CategoryForm.vue'
const parent = { id: 1, categoryCode: 'CAT_001', categoryName: '父分类', categoryNodeNo: 1 }

function mountCategoryForm(detail = {}) {
  const writes = []
  const view = mountProductList({
    get: async ({ url }) => url.endsWith('/management-tree') ? [parent] : detail,
    post: async (request) => { writes.push(request); return 'CAT_002' },
    put: async (request) => { writes.push(request); return true }
  }, undefined, { entryFile })
  return { view, writes }
}

test('分类表单按编码、名称、父分类、类型展示，排序紧跟状态', async () => {
  const { view } = mountCategoryForm()
  try {
    await view.exposed.open('create')
    await flushProductList()
    assert.deepEqual(view.components('ElFormItem').map((item) => item.props.prop), [
      'categoryCode', 'categoryName', 'parentCategoryCode', 'typeCodes', 'status', 'sort', 'remark'
    ])
    assert.equal(view.components('ElForm')[0].props.rules.typeCodes[0].required, true)
    assert.equal(view.components('ProductType').length, 1)
  } finally { view.unmount() }
})

test('子分类不要求商品类型，隐藏选择器且不提交残留类型或内部父段', async () => {
  const { view, writes } = mountCategoryForm()
  try {
    await view.exposed.open('create', undefined, parent.categoryCode)
    view.state.formData.categoryName = '新建商品子分类'
    view.state.formData.typeCodes = ['STALE_TYPE']
    view.state.formData.sort = 0
    view.state.formData.visible = 1
    await flushProductList()
    assert.equal(view.components('ProductType').length, 0)
    assert.equal(view.components('ElForm')[0].props.rules.typeCodes[0].required, false)
    assert.ok(view.components('ElFormItem').some((item) => item.text.includes('自动继承父分类')))
    await view.state.submitForm()
    assert.equal(writes.length, 1)
    assert.equal(writes[0].url, '/supply-chain/categories')
    const payload = writes[0].data
    assert.equal(payload.parentCategoryCode, 'CAT_001')
    assert.equal(payload.categoryName, '新建商品子分类')
    assert.equal(payload.sort, 0)
    assert.equal(payload.visible, 1)
    for (const field of ['typeCodes', 'productType', 'categoryNodeNo']) {
      assert.equal(field in payload, false)
    }
  } finally { view.unmount() }
})

test('清除父分类后恢复类型必填，顶级分类提交完整多类型', async () => {
  const { view, writes } = mountCategoryForm()
  try {
    await view.exposed.open('create', undefined, parent.categoryCode)
    view.state.formData.parentCategoryCode = undefined
    await flushProductList()
    assert.equal(view.components('ProductType').length, 1)
    assert.equal(view.components('ElForm')[0].props.rules.typeCodes[0].required, true)
    view.state.formData.categoryName = '顶级分类'
    view.state.formData.typeCodes = ['TYPE_A', 'TYPE_B']
    await view.state.submitForm()
    assert.deepEqual(writes[0].data.typeCodes, ['TYPE_A', 'TYPE_B'])
  } finally { view.unmount() }
})

test('编辑子分类兼容旧parentId，不要求或提交继承类型', async () => {
  const { view, writes } = mountCategoryForm({
    categoryCode: 'CAT_001_001', categoryName: '子分类', parentId: 1,
    typeCodes: ['TYPE_A', 'TYPE_B'], status: 0
  })
  try {
    await view.exposed.open('update', 'CAT_001_001')
    await flushProductList()
    assert.equal(view.state.formData.parentCategoryCode, 'CAT_001')
    assert.equal(view.components('ProductType').length, 0)
    assert.equal(view.components('ElForm')[0].props.rules.typeCodes[0].required, false)
    await view.state.submitForm()
    assert.equal(writes[0].url, '/supply-chain/categories/CAT_001_001')
    assert.equal('typeCodes' in writes[0].data, false)
  } finally { view.unmount() }
})

test('编辑历史单值顶级分类时回显商品类型', async () => {
  const { view, writes } = mountCategoryForm({
    categoryCode: 'CAT_001', categoryName: '历史顶级分类', productType: 'TYPE_A', status: 0
  })
  try {
    await view.exposed.open('update', 'CAT_001')
    await flushProductList()
    assert.deepEqual(view.state.formData.typeCodes, ['TYPE_A'])
    assert.equal(view.components('ProductType').length, 1)
    await view.state.submitForm()
    assert.deepEqual(writes[0].data.typeCodes, ['TYPE_A'])
  } finally { view.unmount() }
})
