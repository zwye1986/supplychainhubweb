import assert from 'node:assert/strict'
import test from 'node:test'
import { mountProductList, flushProductList } from './support/product-list-sfc-harness.mjs'

const mountAttachments = (props) => mountProductList({}, undefined, {
  entryFile: 'components/AttachmentList/index.vue', props
})

test('附件使用URL中的文件名，解码中文和空格，隐藏签名参数并保留原下载链接', async () => {
  const names = ['资质证明 2026.pdf', '合作协议.docx', '报价表.xlsx']
  const urls = [
    `https://files.example/uploads/${encodeURIComponent(names[0])}?token=secret#download`,
    `/uploads/${encodeURIComponent(names[1])}?signature=secret`,
    `uploads/${encodeURIComponent(names[2])}`
  ]
  const view = mountAttachments({ urls })
  try {
    await flushProductList()
    const links = view.components('ElLink')
    assert.deepEqual(links.map((link) => link.text.trim()), names)
    assert.deepEqual(links.map((link) => link.props.title), names)
    assert.deepEqual(links.map((link) => link.props.href), urls)
    assert.ok(links.every((link) => link.props.target === '_blank'))
    assert.ok(links.every((link) => !/附件\d|secret|token=|signature=/.test(link.text)))
  } finally { view.unmount() }
})

test('图片预览和替代文字使用文件名，仍然只预览图片', async () => {
  const image = `/uploads/${encodeURIComponent('营业执照 正本.JPG')}?token=secret`
  const view = mountAttachments({ urls: [image, '/qualification.pdf'] })
  try {
    await flushProductList()
    const images = view.components('ElImage')
    assert.equal(images.length, 1)
    assert.equal(images[0].props.alt, '营业执照 正本.JPG')
    assert.equal(images[0].props.src, image)
    assert.deepEqual(images[0].props['preview-src-list'], [image])
    assert.equal(images[0].props['initial-index'], 0)
    assert.equal(view.state.attachments[0].fileName, '营业执照 正本.JPG')
  } finally { view.unmount() }
})

test('显式设置的查看正反面标签保留，悬停仍可查看文件名', async () => {
  const view = mountAttachments({ urls: ['/front.pdf'], linkLabel: '查看正面' })
  try {
    await flushProductList()
    const link = view.components('ElLink')[0]
    assert.equal(link.text.trim(), '查看正面')
    assert.equal(link.props.title, 'front.pdf')
  } finally { view.unmount() }
})

test('无法解析名称或编码损坏时不崩溃，不再显示附件序号', async () => {
  const view = mountAttachments({ urls: ['https://files.example/download/', '/bad%ZZ.pdf?token=secret'] })
  try {
    await flushProductList()
    assert.deepEqual(view.components('ElLink').map((link) => link.text.trim()), ['查看附件', 'bad%ZZ.pdf'])
  } finally { view.unmount() }
})

test('无有效附件时保持占位展示', async () => {
  const view = mountAttachments({ urls: ['', '  '] })
  try {
    await flushProductList()
    assert.equal(view.components('ElLink').length, 0)
    assert.equal(view.components('ElImage').length, 0)
  } finally { view.unmount() }
})
