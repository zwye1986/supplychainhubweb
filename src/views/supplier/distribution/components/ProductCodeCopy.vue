<template>
  <button
    v-if="code"
    type="button"
    class="copy-code"
    :title="`点击复制 ${label} 编码`"
    @click.stop="copyCode(code)"
  >
    {{ code }}
  </button>
  <div v-else class="text-12px text-gray-500">-</div>
</template>

<script setup lang="ts">
import { useClipboard } from '@vueuse/core'

const props = defineProps<{
  code?: string
  label: 'SPU' | 'SKU'
}>()

const message = useMessage()
const { copy } = useClipboard({ legacy: true })

const copyCode = async (code: string) => {
  try {
    await copy(code)
    message.success(`${props.label} 编码已复制`)
  } catch {
    message.error(`${props.label} 编码复制失败`)
  }
}
</script>

<style scoped>
.copy-code {
  padding: 0;
  font-size: 12px;
  line-height: 18px;
  color: var(--el-color-primary);
  text-align: left;
  word-break: break-all;
  white-space: normal;
  cursor: pointer;
  background: transparent;
  border: 0;
}

.copy-code:hover {
  text-decoration: underline;
}
</style>
