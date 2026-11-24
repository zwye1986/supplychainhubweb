import { createApp, h, ref } from 'vue'
import ElementPlus from 'element-plus'
import 'element-plus/dist/index.css'
import Panel from '../../src/views/supplier/order/components/FailureClosurePanel.vue'
import { cardshopSamples } from './failure-closure-api'

const labels: Record<string, string> = {
  'cardshop-pending': '卡管 · 履约失败 / 退款待到账（超安全整数金额）',
  'cardshop-refunded': '卡管 · 退款到账 / 服务端已释放',
  'cardshop-unknown': '卡管 · 未知观察 / 不推算金额',
  manual: '人工处理 MANUAL · 历史供应商 SUCCESS / 无本地交付',
  verifying: '核实中 STARTED',
  confirmable: '旧证据式确认失败',
  cancelled: '供应商已取消 CANCELLED / 平台失败 FAILED',
  historical: '历史非活动尝试 · 只读'
}
const selected = new URLSearchParams(location.search).get('state')
const states = selected ? [selected] : Object.keys(labels)
createApp({
  setup() {
    const navigation = ref('')
    return () =>
      h(
        'main',
        { style: 'max-width:1100px;margin:24px auto;font-family:sans-serif;padding:0 8px' },
        [
          h('h1', '人工处置 · 无业务网络 fixture'),
          h('p', { id: 'navigation' }, navigation.value),
          ...states.map((state) =>
            h('section', { 'data-state': state, style: 'margin-bottom:32px' }, [
              h('h2', { id: state }, labels[state] || state),
              h(Panel, {
                summary: {
                  caseNo: state,
                  externalSupplierStatus: cardshopSamples[state]
                    ? undefined
                    : state === 'cancelled'
                      ? 'CANCEL'
                      : 'SUCCESS',
                  ...cardshopSamples[state]
                },
                onOpenSupplier: (no: string) => {
                  navigation.value = `已导航新尝试：${no}`
                }
              })
            ])
          )
        ]
      )
  }
})
  .use(ElementPlus)
  .mount('#app')
