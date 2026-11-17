/**
 * 项目选择组件
 */
<template>
  <div class="project-select flex items-center gap-8px" :class="{ 'w-full': showPicker }">
    <el-select
      v-model="model"
      :multiple="multiple"
      :collapse-tags="collapseTags"
      :filterable="filterable"
      :disabled="selectionDisabled || loading"
      :loading="loading"
      :placeholder="placeholder"
      class="min-w-0 flex-1"
      clearable
      @change="emit('change', $event)"
    >
      <el-option v-for="item in options" :key="item.code" :label="item.name" :value="item.code" />
    </el-select>
    <el-button v-if="showPicker" link type="primary" :disabled="selectionDisabled || loading" @click="openPicker">选择</el-button>
  </div>

  <el-dialog v-if="showPicker" v-model="pickerVisible" title="选择项目" width="1000px" append-to-body>
    <div class="mb-12px flex items-center gap-8px">
      <el-input
        v-model="keyword"
        class="min-w-0 flex-1"
        placeholder="搜索项目名称"
        clearable
      />
      <el-button :disabled="!multiple || !filteredOptions.length" @click="selectAll">全选</el-button>
      <el-button :disabled="!hasPicked" @click="clearPick">取消勾选</el-button>
    </div>
    <div v-loading="loading" class="max-h-420px overflow-y-auto">
      <el-empty v-if="!filteredOptions.length" description="暂无项目" :image-size="64" />
      <el-checkbox-group v-else-if="multiple" v-model="pickedCodes" class="project-select__list">
        <el-checkbox
          v-for="item in filteredOptions"
          :key="item.code"
          :value="item.code"
          border
          class="project-select__item"
        >
          {{ item.name }}
        </el-checkbox>
      </el-checkbox-group>
      <el-radio-group v-else v-model="pickedSingle" class="project-select__list">
        <el-radio
          v-for="item in filteredOptions"
          :key="item.code"
          :value="item.code"
          border
          class="project-select__item"
        >
          {{ item.name }}
        </el-radio>
      </el-radio-group>
    </div>
    <template #footer>
      <el-button @click="pickerVisible = false">取消</el-button>
      <el-button type="primary" @click="confirmPick">确定</el-button>
    </template>
  </el-dialog>
</template>

<script lang="ts" setup>
import { ProjectApi } from '@/api/supplier/distribution'

/** 项目选择 */
defineOptions({ name: 'ProjectSelect' })

interface CodeNameOption {
  code: string
  name: string
}

const props = withDefaults(
  defineProps<{
    multiple?: boolean
    collapseTags?: boolean
    filterable?: boolean
    disabled?: boolean
    placeholder?: string
    buyerCodes?: string[]
    status?: string[]
    showPicker?: boolean
  }>(),
  {
    multiple: true,
    collapseTags: true,
    filterable: true,
    disabled: false,
    placeholder: '请选择项目',
    showPicker: true
  }
)

const emit = defineEmits<{
  change: [value: string | string[] | undefined]
}>()

const model = defineModel<string | string[] | undefined>()
const options = ref<CodeNameOption[]>([])
const loading = ref(false)
const pickerVisible = ref(false)
const keyword = ref('')
const pickedCodes = ref<string[]>([])
const pickedSingle = ref<string>('')

const filteredOptions = computed(() => {
  const key = keyword.value.trim().toLowerCase()
  if (!key) return options.value
  return options.value.filter((item) => item.name.toLowerCase().includes(key))
})

const selectedCodes = computed(() => {
  const value = model.value
  if (Array.isArray(value)) return value
  return value ? [value] : []
})

const hasPicked = computed(() =>
  props.multiple ? pickedCodes.value.length > 0 : !!pickedSingle.value
)

const selectAll = () => {
  if (!props.multiple) return
  pickedCodes.value = filteredOptions.value.map((item) => item.code)
}

const clearPick = () => {
  pickedCodes.value = []
  pickedSingle.value = ''
}

let optionsRequestId = 0
const missingBuyerCodes = computed(() => props.buyerCodes?.length === 0)
const selectionDisabled = computed(() => props.disabled || missingBuyerCodes.value)
const loadOptions = async () => {
  const requestId = ++optionsRequestId
  if (missingBuyerCodes.value) {
    loading.value = false
    return
  }
  loading.value = true
  try {
    const list = await ProjectApi.getProjectNameList(props.buyerCodes, props.status).catch(() => [])
    if (requestId !== optionsRequestId) return
    options.value = (list || [])
      .map((item) => ({
        code: item.code || '',
        name: item.label || item.value || item.code || ''
      }))
      .filter((item) => item.code)
  } finally {
    if (requestId === optionsRequestId) loading.value = false
  }
}

const openPicker = () => {
  if (selectionDisabled.value) return
  if (!options.value.length) void loadOptions()
  keyword.value = ''
  if (props.multiple) {
    pickedCodes.value = [...selectedCodes.value]
  } else {
    pickedSingle.value = selectedCodes.value[0] || ''
  }
  pickerVisible.value = true
}

const confirmPick = () => {
  if (props.multiple) {
    const next = [...pickedCodes.value]
    model.value = next
    emit('change', next)
  } else {
    const next = pickedSingle.value || undefined
    model.value = next
    emit('change', next)
  }
  pickerVisible.value = false
}

watch(
  () => [props.buyerCodes, props.status],
  () => {
    options.value = []
    pickerVisible.value = false
    void loadOptions()
  },
  { immediate: true, deep: true }
)
</script>

<style scoped>
.project-select__list {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.project-select__item {
  margin-right: 0 !important;
  height: 36px;
  padding: 0 12px;
  white-space: nowrap;
}
</style>
