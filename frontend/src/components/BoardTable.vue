<script setup lang="ts">
import {
  Button as TButton, Checkbox as TCheckbox, Dropdown as TDropdown,
  DropdownItem as TDropdownItem, DropdownMenu as TDropdownMenu,
  Progress as TProgress, Table as TTable,
} from 'tdesign-vue-next'
import { computed, ref, watch } from 'vue'
import {
  ChevronDownIcon, ServerIcon
} from 'tdesign-icons-vue-next'
import { canPower } from '../api/types'
import { compactFilters, multipleFilter } from './tableFilters'
import type { Board, NodeStatus, PowerAction } from '../api/types'

const props = defineProps<{ nodes: Board[]; selected: string[]; located: string; canSimulate: boolean }>()
const emit = defineEmits<{ select: [id: string]; detail: [board: Board]; power: [id: string, action: PowerAction] }>()
function boardRowClass({ row }: { row: Board }) {
  return row.id === props.located ? 'located' : ''
}
const filters = ref<{ status?: string[]; kind?: string[] }>({})
const filteredNodes = computed(() => props.nodes.filter(node =>
  (!filters.value.status?.length || filters.value.status.includes(node.status)) &&
  (!filters.value.kind?.length || filters.value.kind.includes(node.kind))))
// 子表筛选隐藏目标时，清除冲突条件，让告警定位始终可见。
watch(() => props.located, id => {
  if (props.nodes.some(n => n.id === id) && !filteredNodes.value.some(n => n.id === id)) filters.value = {}
}, { immediate: true })
const columns = [
  { colKey: 'pick', title: '', width: 70, className: 'pick-cell' }, { colKey: 'name', title: '槽位节点', width: 'var(--identity-width, 180px)' },
  { colKey: 'status', title: '节点状态', width: 'var(--status-width, 129px)', filter: multipleFilter('节点状态',['在线', '离线', '异常']) },
  { colKey: 'kind', title: '节点类型', width: 'var(--kind-width, 182px)', filter: multipleFilter('节点类型',[...new Set(props.nodes.map(n=>n.kind))]) },
  { colKey: 'ip', title: 'IP地址', width: 'var(--ip-width, 192px)' }, { colKey: 'load', title: '资源负载' },
  { colKey: 'ops', title: '操作', width: 'var(--ops-width, 132px)', className: 'ops-cell' },
]
const live = computed(()=>props.nodes[0]?.source==='host')
const tableColumns = computed(()=>live.value ? columns.slice(1).map(column => {
  if (column.colKey==='name') return {...column,title:'节点名称'}
  if (column.colKey==='kind') return {...column,filter:undefined}
  return column
}) : props.canSimulate ? columns : [{...columns[0],width:28},...columns.slice(1)])
function metrics(row: Board) {
  return [{ key: 'cpu', label: 'CPU' }, { key: 'memory', label: '内存' },
    row.load && 'gpu' in row.load ? { key: 'gpu', label:'GPU' } : { key: 'disk', label: '磁盘' }]
}
const statusThemes: Record<NodeStatus, string> = { 在线: 'ok', 异常: 'fault', 离线: 'off' }
const actions: PowerAction[] = ['上电', '下电', '复位']
</script>
<template>
  <t-table class="boards" row-key="id" table-layout="fixed" v-bind="compactFilters" :data="filteredNodes" v-model:filter-value="filters" :columns="tableColumns"
    :row-class-name="boardRowClass">
    <template #pick="{ row }"><t-checkbox v-if="canSimulate" :checked="selected.includes(row.id)" :aria-label="'选择 ' + row.name" @change="emit('select', row.id)" /></template>
    <template #name="{ row }"><button type="button" :id="'node-' + row.id" class="board-name" aria-haspopup="dialog"
      :title="'查看 ' + row.name + ' 的节点详情'" @click="emit('detail', row)"><template v-if="!live">槽位{{ String(row.slot).padStart(2, '0') }} / </template>{{ row.name }}</button></template>
    <template #status="{ row }"><span class="status"><i :class="statusThemes[row.status as NodeStatus]" />{{ row.status }}</span></template>
    <template #kind="{ row }"><ServerIcon /> {{ row.kind }}</template>
    <template #load="{ row }">
      <div v-if="row.load" class="gauges">
        <span v-for="metric in metrics(row)" :key="metric.key">
          <t-progress :percentage="row.load[metric.key]" theme="circle" :size="28" :label="false"
            :stroke-width="1.5" :color="row.load[metric.key] >= 90 ? 'var(--td-error-color)' : 'var(--td-brand-color)'" />
          {{ metric.label }} {{ row.load[metric.key] }}%
        </span>
      </div>
      <span v-else class="no-load">暂无负载信息<template v-if="!live">，进入终端查看
        <span aria-disabled="true" title="终端服务暂未接入"><img src="../assets/diagnostics/terminal.svg" alt="终端服务暂未接入" /></span>
      </template></span>
    </template>
    <template #ops="{ row }">
      <div class="table-actions">
        <t-button variant="text" theme="primary" size="small" @click="emit('detail', row)">详情</t-button>
        <t-dropdown v-if="canSimulate" trigger="click" placement="bottom-right">
          <t-button variant="text" theme="primary" size="small" aria-haspopup="menu">管理 <ChevronDownIcon /></t-button>
          <template #dropdown><t-dropdown-menu>
            <t-dropdown-item v-for="action in actions" :key="action" :disabled="!canPower(row.status, action)" @click="emit('power', row.id, action)">{{ action }}</t-dropdown-item>
          </t-dropdown-menu></template>
        </t-dropdown>
      </div>
    </template>
  </t-table>
</template>
