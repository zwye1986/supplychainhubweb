import assert from 'node:assert/strict'
import test from 'node:test'
import { mountProductList, flushProductList } from './support/product-list-sfc-harness.mjs'

test('项目列表搜索重置保留在查询表单原位置，仅按钮内部居中，创建项目独立置于下方', async () => {
  const view = mountProductList({
    get: async () => ({ list: [], total: 0 })
  }, undefined, {
    entryFile: 'views/supplier/distribution/project/index.vue'
  })
  try {
    await flushProductList()
    let actions
    let toolbar
    const buttonContents = []
    const visit = (node) => {
      if (node.props?.class?.includes('project-query-actions')) actions = node
      if (node.props?.class?.includes('project-toolbar')) toolbar = node
      if (node.props?.class?.includes('project-query-button-content')) buttonContents.push(node)
      node.children?.forEach(visit)
    }
    visit(view.container)
    assert.ok(!actions.props.class.includes('justify-center'))
    assert.ok(!toolbar.props.class.includes('justify-center'))
    assert.ok(toolbar.props.class.includes('pl-28px'))
    assert.equal(view.components('ElForm')[0].props['label-width'], '96px')
    assert.ok(actions.parent.props.class.includes('search-form'))
    assert.equal(actions.parent.parent, toolbar.parent)
    assert.ok(toolbar.parent.children.indexOf(actions.parent) < toolbar.parent.children.indexOf(toolbar))
    assert.equal(buttonContents.length, 2)
    assert.ok(buttonContents.every((node) => ['inline-flex', 'items-center', 'justify-center'].every((name) => node.props.class.includes(name))))
    assert.ok(buttonContents.every((node) => node.props.class.includes('leading-none')))
    for (const content of buttonContents) {
      const label = content.children.find((node) => node.tag === 'span' && node.text?.trim())
      assert.ok(label.props.class.includes('!ml-0'))
      assert.ok(label.props.class.includes('leading-none'))
    }
    const text = (node) => [node.text || '', ...(node.children || []).map(text)].join(' ')
    assert.match(text(actions), /搜索.*重置/)
    assert.ok(!text(actions).includes('创建项目'))
    assert.match(text(toolbar), /创建项目/)
    assert.ok(!view.components('ElForm')[0].text.includes('创建项目'))
    view.allButtons().find((item) => item.text.includes('创建项目')).props.onClick()
    assert.equal(view.state.formVisible, true)
    assert.equal(view.state.formMode, 'create')
    assert.equal(view.state.formProjectCode, undefined)
  } finally { view.unmount() }
})
