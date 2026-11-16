<template>
  <div v-loading="loading" class="routing-config">
    <div class="routing-config__title">生效路由规则</div>
    <el-empty v-if="!loading && !list.length" :description="projectCode ? '暂无命中该项目的启用路由规则' : '暂无命中该分销商的启用路由规则'" :image-size="80" />
    <div v-else class="routing-config__table">
      <el-table :data="list" row-key="ruleCode" :show-overflow-tooltip="true">
        <el-table-column label="规则名称" min-width="180">
          <template #default="{ row }">
            <span>{{ row.name || '-' }}</span>
            <el-tag v-if="row.protectedRule" class="ml-8px" size="small" type="info" effect="plain">
              默认
            </el-tag>
          </template>
        </el-table-column>
        <el-table-column label="适用商品类型" min-width="140">
          <template #default="{ row }">
            {{ formatScope(row.productTypeMode, row.productTypeNames) }}
          </template>
        </el-table-column>
        <el-table-column label="适用商品" width="110">
          <template #default="{ row }">
            <el-button link type="primary" @click="productsDialogRef?.open(row)">
              {{ row.productMode === 'SPECIFIED' ? '查看商品' : '全部' }}
            </el-button>
          </template>
        </el-table-column>
        <el-table-column label="适用分销商" min-width="160">
          <template #default="{ row }">
            {{ formatScope(row.distributorMode, row.distributorNames) }}
          </template>
        </el-table-column>
        <el-table-column v-if="projectCode" label="适用项目" min-width="140">
          <template #default="{ row }">
            {{ formatScope(row.projectMode, row.projectNames?.length ? row.projectNames : row.projectCodes) }}
          </template>
        </el-table-column>
        <el-table-column label="路由模式" min-width="120">
          <template #default="{ row }">
            {{ getDictLabel('supply_chain_routing_mode', row.routeMode) || '-' }}
          </template>
        </el-table-column>
        <el-table-column label="稳定" width="80" align="center">
          <template #default="{ row }">
            <span v-if="row.routeMode === 'AUTO'" class="rank-dot">{{
              strategyRank(row, 'STABLE')
            }}</span>
            <span v-else>-</span>
          </template>
        </el-table-column>
        <el-table-column label="价格" width="80" align="center">
          <template #default="{ row }">
            <span v-if="row.routeMode === 'AUTO'" class="rank-dot">{{
              strategyRank(row, 'PRICE')
            }}</span>
            <span v-else>-</span>
          </template>
        </el-table-column>
        <el-table-column label="综合" width="80" align="center">
          <template #default="{ row }">
            <span v-if="row.routeMode === 'AUTO'" class="rank-dot">{{
              strategyRank(row, 'COMPOSITE')
            }}</span>
            <span v-else>-</span>
          </template>
        </el-table-column>
      </el-table>
      </el-table>
    </div>
    <Pagination v-if="!loadFailed && total > queryParams.pageSize" v-model:page="queryParams.pageNo" v-model:limit="queryParams.pageSize" :total="total" @pagination="getList" />
    <RuleProductsDialog ref="productsDialogRef" />
  </div>
</template>

<script lang="ts" setup>
  import { RoutingApi, type RouteRuleVO, type RouteStrategy } from '@/api/routing'
  import { getDictLabel } from '@/utils/dict'
  import RuleProductsDialog from '@/views/supplier/routing/rule/RuleProductsDialog.vue'

  defineOptions({ name: 'DistributionRoutingConfig' })

  const props = defineProps<{
    buyerCode?: string
    projectCode?: string
    buyerCode?: string
    projectCode?: string
  }>()

  const loading = ref(false)
  const loadFailed = ref(false)
  const list = ref<RouteRuleVO[]>([])
  const total = ref(0)
  const productsDialogRef = ref<InstanceType<typeof RuleProductsDialog>>()
  const queryParams = reactive({
    pageNo: 1,
    pageSize: 10
  })

  const formatScope = (mode?: string, names?: string[]) => {
    if (mode !== 'SPECIFIED') return '全部'
    return names?.length ? names.join('、') : '全部'
  }

  // 按编码定位名称，避免多分销商规则在当前分销商详情中展开其他主体。
  // 见后端 docs/superpowers/specs/2026-11-09-routing-sku-configuration-detailed-design.md §9。
  const formatDistributorScope = (row: RouteRuleVO) => {
    if (row.distributorMode !== 'SPECIFIED' || !props.buyerCode) {
      return formatScope(row.distributorMode, row.distributorNames)
    }
    const index = (row.distributorCodes || []).indexOf(props.buyerCode)
    return index >= 0 ? row.distributorNames?.[index] || props.buyerCode : '-'
  }

  const strategyRank = (row: RouteRuleVO, strategy: RouteStrategy) => {
    const index = (row.priorities || []).findIndex((item) => item.strategy === strategy)
    return index >= 0 ? index + 1 : '-'
  }

  let requestId = 0
  const getList = async () => {
    const { buyerCode, projectCode } = props
    if (!buyerCode && !projectCode) return
    const currentRequest = ++requestId
    loading.value = true
    try {
      const data = await RoutingApi.getPage({
        pageNo: queryParams.pageNo,
        pageSize: queryParams.pageSize,
        distributorCodes: buyerCode ? [buyerCode] : undefined,
        projectCodes: projectCode ? [projectCode] : undefined,
        status: 'ENABLED'
      })
      if (currentRequest !== requestId) return
      list.value = (data.list || []).filter((item) => item.status === 'ENABLED')
      total.value = data.total || 0
    } catch {
      if (currentRequest !== requestId) return
      list.value = []
      total.value = 0
    } finally {
      if (currentRequest === requestId) loading.value = false
    }
  }

  watch(
    () => [props.buyerCode, props.projectCode] as const,
    () => {
      ++requestId
      list.value = []
      total.value = 0
      loading.value = false
      queryParams.pageNo = 1
      getList()
    },
    { immediate: true }
  )
</script>

<style scoped>
  .routing-config {
    padding: 4px 0 12px;
  }

  .routing-config__title {
    margin-bottom: 12px;
    color: var(--el-text-color-primary);
    font-size: 15px;
    font-weight: 600;
  }

  .routing-config__table {
    overflow: hidden;
    border: 1px solid var(--el-border-color-lighter);
    border-radius: 10px;
  }

  .routing-config__table :deep(.el-table) {
    --el-table-header-bg-color: #f5f7fa;
    --el-table-header-text-color: var(--el-text-color-regular);
    --el-table-border-color: var(--el-border-color-extra-light);
  }

  .routing-config__table :deep(.el-table th.el-table__cell) {
    font-weight: 500;
  }

  .routing-config__table :deep(.el-table td.el-table__cell),
  .routing-config__table :deep(.el-table th.el-table__cell) {
    border-right: none;
  }

  .rank-dot {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 24px;
    height: 24px;
    border-radius: 50%;
    background: #8bc34a;
    color: #fff;
    font-size: 12px;
    font-weight: 600;
    line-height: 1;
  }
</style>
