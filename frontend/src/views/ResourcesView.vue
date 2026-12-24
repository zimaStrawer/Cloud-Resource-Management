<script setup lang="ts">
import {
  Alert as TAlert, Button as TButton, Checkbox as TCheckbox, Dialog as TDialog,
  Input as TInput, Link as TLink, Pagination as TPagination, Popup as TPopup,
  Select as TSelect, Table as TTable, Tag as TTag, MessagePlugin,
} from 'tdesign-vue-next'
import { computed, h, nextTick, onBeforeUnmount, onMounted, reactive, ref, shallowRef } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { isAxiosError } from 'axios'
import {
  AdjustmentIcon, CaretDownSmallIcon, CaretRightSmallIcon, CaretUpSmallIcon, CelsiusIcon, ChevronRightIcon, DashboardIcon, RefreshIcon, ReplayIcon, SearchIcon
} from 'tdesign-icons-vue-next'
import { getResources, changePower, resourceStreamUrl } from '../api/resources'
import { currentUser } from '../api/auth'
import { canPower, boardKinds, type Board, type Chassis, type PowerAction, type ResourcePage, type ResourceQuery } from '../api/types'
import SlotStrip from '../components/SlotStrip.vue'
import BoardTable from '../components/BoardTable.vue'
import { compactFilters, singleFilter } from '../components/tableFilters'
import NodeDetailDrawer from '../components/NodeDetailDrawer.vue'

const query = reactive<ResourceQuery>({ page: 1, pageSize: 10, keyword: '', field: 'ip', status: '', kind: '', alertsOnly: false })
const page = shallowRef<ResourcePage>()
const route = useRoute(), router = useRouter()
const live = computed(() => route.name === 'monitor')
const stale = ref(false)
const sampleClock = new Intl.DateTimeFormat('zh-CN', { hour:'2-digit', minute:'2-digit', second:'2-digit', hour12:false, timeZone:'Asia/Shanghai' })
const sampleTime = computed(() => page.value?.observedAt ? sampleClock.format(page.value.observedAt) : '等待采样')
const realtimeMetrics = computed(() => {
  const stats = page.value?.summary
  return [
    {label:'已接入主机',value:stats?.total,unit:'台'}, {label:'在线主机',value:stats?.online,unit:'台'},
    {label:'CPU 使用率',value:stats?.load?.cpu,unit:'%'}, {label:'内存使用率',value:stats?.load?.memory,unit:'%'},
    {label:'磁盘占用率',value:stats?.load?.disk,unit:'%'}, {label:'数据卷可用',value:stats?.freeGB,unit:'GiB'},
  ]
})
const selected = ref<string[]>([])
const expanded = ref<string[]>([])
const located = ref('')
const keyword = ref('')
const loading = ref(false)
const error = ref('')
const filtersOpen = ref(false)
const detailId = computed(() => typeof route.query.node === 'string' ? route.query.node : '')
const currentBox = computed(() => page.value?.items.find(box=>box.nodes.some(node=>node.id===detailId.value)))
const currentBoard = computed(() => currentBox.value?.nodes.find(node=>node.id===detailId.value))
const detailRevision = ref(0)
let detailTrigger: HTMLElement | null = null
let restoreNode = detailId.value
const confirmOpen = ref(false)
const sending = ref(false)
const actionIds = ref<string[]>([])
const actionTargets = computed(() => {
  const nodes = new Map(page.value?.items.flatMap(box => box.nodes.map(node => [node.id, node] as const)))
  return actionIds.value.map(id => ({ id, board: nodes.get(id) }))
})
const skipped = ref(0)
const action = ref<PowerAction>('上电')
const kinds = computed(() => [{ label: '全部类型', value: '' }, ...(page.value?.kinds ?? boardKinds).map(kind => ({ label: kind, value: kind }))])
const statuses = ['在线', '离线', '异常'].map(value => ({ label: value, value }))
const fields = computed(()=>[{ label: 'IP地址', value: 'ip' }, { label: live.value ? '主机号' : '机箱号', value: 'chassis' }, { label: '节点名', value: 'node' }])
// 机箱行由 Table 统一展开。勾选与定位控件有独立语义，不触发行点击。
const columns = [
  { colKey: 'pick', stopPropagation:true, title: () => h(TCheckbox, {
    'aria-label': '选择本页全部节点',
    disabled: !visibleIds.value.length,
    checked: !!visibleIds.value.length && selected.value.length === visibleIds.value.length,
    indeterminate: selected.value.length > 0 && selected.value.length < visibleIds.value.length,
    onChange: () => select(visibleIds.value),
  }), width: 42, className: 'pick-cell' },
  { colKey: 'caret', title: '', width: 28, className: 'caret-cell' },
  { colKey: 'identity', title: '机箱号', width: 'var(--identity-width, 180px)' },
  { colKey: 'slots', title: '节点概况', stopPropagation:true, width: 'var(--slots-width, 139px)' },
  { colKey: 'health', title: '机箱健康', width: 'var(--health-width, 310px)' },
  { colKey: 'capacity', title: '容量概览', width: 'var(--capacity-width, 250px)' },
  { colKey: 'alerts', title: '待处置项', stopPropagation:true, filter:singleFilter('待处置项',['仅看待处置机箱'],'全部机箱') },
  { colKey: 'ops', title: '操作', width: 'var(--ops-width, 132px)', className: 'ops-cell' },
]
const metrics = [
  { key: 'total', unit: '个', label: '节点总数' }, { key: 'abnormal', unit: '个', label: '异常节点' },
  { key: 'online', unit: '个', label: '运行正常' }, { key: 'cores', unit: '核', label: '通用计算容量' },
  { key: 'memoryTB', unit: 'TB', label: '内存总容量' }, { key: 'gpus', unit: '张', label: '异构加速容量' },
] as const
const inventoryMetrics = computed(() => metrics.map(item => {
  const value = page.value?.summary[item.key]
  return { ...item, value: item.key==='memoryTB' && value!=null && value>=1 ? Number(value.toFixed(1)) : value }
}))
const tableColumns = computed(() => live.value ? columns.filter(col=>col.colKey!=='pick').map(col=>{
  const titles: Record<string,string> = { identity:'主机', slots:'节点概况', health:'采集状态', capacity:'主机容量' }
  return titles[col.colKey] ? {...col,title:titles[col.colKey]} : col
}) : page.value?.canSimulate ? columns : columns.slice(1))
const powerActions: PowerAction[] = ['上电', '下电', '复位']
const visibleIds = computed(() => page.value?.items.flatMap(box => box.nodes.map(node => node.id)) || [])
const eligible = computed(() => {
  const nodes = page.value?.items.flatMap(box => box.nodes).filter(node => selected.value.includes(node.id)) ?? []
  const ids = (op: PowerAction) => nodes.filter(node => canPower(node.status, op)).map(node => node.id)
  return { 上电: ids('上电'), 下电: ids('下电'), 复位: ids('复位') }
})
let active: AbortController | undefined

// 普通查询和推送使用相同的分页响应。刷新数据时保留仍在当前页的展开项和勾选项。
function applyPage(result: ResourcePage) {
  const lastPage = Math.max(1, Math.ceil(result.total / query.pageSize))
  if (query.page > lastPage) {
    query.page = lastPage
    void load()
    return false
  }
  page.value = result
  selected.value = selected.value.filter(id => visibleIds.value.includes(id))
  expanded.value = expanded.value.filter(id => result.items.some(box => box.id === id))
  return true
}

async function load(findNode = false, background = false) {
  if (background && (active || document.hidden || !page.value || error.value)) return
  // 每次读取当前查询条件。快速筛选时结束上一次请求，避免旧响应盖住新结果。
  active?.abort()
  const request = new AbortController()
  active = request
  if (!background) {
    stopStream()
    loading.value = true
    error.value = ''
  }
  try {
    const result = await getResources({ ...query, scope:live.value ? 'host' : 'inventory', focusNode:restoreNode || undefined }, request.signal)
    if (request.signal.aborted) return
    stale.value = false
    error.value = ''
    if (restoreNode) query.page = result.page
    // 只有主机监控默认显示读数。节点资源的展开状态由用户操作决定。
    if (live.value && !page.value && result.items[0]) expanded.value = [result.items[0].id]
    if (background && !live.value && JSON.stringify(result) === JSON.stringify(page.value)) return
    if (!applyPage(result)) return
    if (restoreNode) {
      const box = result.items.find(item => item.nodes.some(node => node.id === restoreNode))
      if (box) await locate(box,restoreNode)
      restoreNode = ''
    }
    // 接口返回完整机箱。精确命中只记录高亮目标，用户展开机箱后才显示子表。
    const term = query.keyword.trim().toLowerCase()
    const box = result.items[0]
    if (findNode && term && query.field !== 'chassis' && result.total === 1 && box) {
      const field = query.field === 'ip' ? 'ip' : 'name'
      const hits = box.nodes.filter(node => node[field].toLowerCase() === term &&
        (!query.status || node.status === query.status) && (!query.kind || node.kind === query.kind) &&
        (!query.alertsOnly || node.status !== '在线'))
      if (hits.length === 1) {
        if (live.value) await locate(box, hits[0]!.id)
        else located.value = hits[0]!.id
      }
    }
  } catch {
    if (!request.signal.aborted) {
      if (background && page.value) stale.value = true
      else error.value = '节点资源加载失败，请重试'
    }
  } finally {
    if (active === request) {
      active = undefined
      loading.value = false
      if (!error.value && !stale.value) startStream()
    }
  }
}
function resetView() {
  selected.value = []
  expanded.value = []
  located.value = ''
}
function search() {
  query.keyword = keyword.value.trim()
  query.page = 1
  resetView()
  void load(true)
}
function searchChassis(value: string) {
  query.field = live.value ? 'node' : 'chassis'
  keyword.value = value
  search()
}
defineExpose({ searchChassis, keyword: computed(() => query.field === (live.value ? 'node' : 'chassis') ? query.keyword : '') })
function paginate(info: { current: number; pageSize: number }) {
  query.page = info.pageSize === query.pageSize ? info.current : 1
  query.pageSize = info.pageSize
  resetView()
  document.querySelector('.table-viewport')?.scrollTo(0,0)
  void load()
}
function checkedCount(ids: string[]) { return ids.filter(id => selected.value.includes(id)).length }
function select(ids: string[]) {
  const remove = checkedCount(ids) === ids.length
  const set = new Set(selected.value)
  for (const id of ids) {
    if (remove) set.delete(id)
    else set.add(id)
  }
  selected.value = [...set]
}
function nodeIds(box: Chassis) { return box.nodes.map(node => node.id) }
const chassisFilters = computed(() => ({alerts: query.alertsOnly ? '仅看待处置机箱' : ''}))
function filterChassis(values: Record<string,unknown>) {
  query.alertsOnly = !!values.alerts
  search()
}
async function locate(box: Chassis, id: string) {
  // 告警只定位板卡，保留用户已有的勾选集合和原始槽位顺序。
  if (!expanded.value.includes(box.id)) expanded.value.push(box.id)
  if (located.value === id) {
    located.value = ''
    await nextTick()
  }
  located.value = id
  await nextTick()
  document.getElementById('node-' + id)?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
}
function issues(box: Chassis) { return box.nodes.filter(node => node.status !== '在线') }
function issueText(node: Board) {
  if (live.value) return '采集中断'
  const slot = '槽位' + String(node.slot).padStart(2,'0')
  if (node.status === '异常') return slot + '内存负载越阈'
  return slot + (node.source==='inventory' && !node.observedAt ? '未上报' : '节点离线')
}
function setDetail(id: string) {
  return router.replace({query: {...route.query, node: id || undefined}})
}
function inspect(board: Board | string) {
  // 详情入口只更新当前阅读的节点，列表的勾选、展开和滚动位置独立保留。
  detailTrigger = document.activeElement instanceof HTMLElement ? document.activeElement : null
  void setDetail(typeof board==='string' ? board : board.id)
}
async function closeDetail() {
  await setDetail('')
  await nextTick()
  if (detailTrigger?.isConnected) detailTrigger.focus({ preventScroll: true })
}
function ask(ids: string[], op: PowerAction, excluded = 0) {
  if (!ids.length || sending.value) return
  skipped.value = excluded
  actionIds.value = [...ids]
  action.value = op
  confirmOpen.value = true
}
async function submit() {
  if (sending.value) return
  sending.value = true
  try {
    await changePower(actionIds.value, action.value)
    confirmOpen.value = false
    if (actionIds.value.includes(detailId.value)) detailRevision.value++
    selected.value = selected.value.filter(id => !actionIds.value.includes(id))
    void MessagePlugin.success('已模拟' + action.value)
    await load()
  } catch (e) {
    void MessagePlugin.error(isAxiosError(e) && e.response?.data?.message || '操作失败，请重试')
    if (isAxiosError(e) && e.response?.status === 409) {
      confirmOpen.value = false
      await load()
    }
  }
  finally { sending.value = false }
}
// 演示机箱由后端按当前筛选和页码推送。连接不可用时继续用普通接口刷新。
let stream: EventSource | undefined
let lastFrame = 0, retryAfter = 0
let timer: number, subscribeTimer: number
function stopStream() {
  clearTimeout(subscribeTimer)
  stream?.close()
  stream = undefined
}
function startStream() {
  if (stream || document.hidden || !page.value?.canSimulate || !window.EventSource || Date.now()<retryAfter) return
  // 快速连续筛选时只订阅最终条件，避免为中间状态占用推送连接。
  clearTimeout(subscribeTimer)
  subscribeTimer = window.setTimeout(subscribe, 250)
}
function subscribe() {
  const source = new EventSource(resourceStreamUrl(query))
  stream = source
  lastFrame = Date.now()
  source.onmessage = event => {
    if (stream!==source || document.hidden || active) return
    const result: ResourcePage = JSON.parse(event.data)
    lastFrame = Date.now()
    stale.value = false
    if (result.observedAt && result.observedAt < (page.value?.observedAt ?? 0)) return
    applyPage(result)
  }
  source.onerror = () => {
    if (stream!==source) return
    stopStream()
    retryAfter = Date.now()+15000
    void load(false,true)
  }
}
function refreshLive() {
  if (stream && Date.now()-lastFrame < 6500) return
  stopStream()
  void load(false,true)
}
function visibilityChanged() {
  if (document.hidden) stopStream()
  else refreshLive()
}
onMounted(() => {
  void load()
  if (live.value && currentUser.value?.sharedAdmin) return
  timer = window.setInterval(refreshLive,3000)
  document.addEventListener('visibilitychange',visibilityChanged)
})
onBeforeUnmount(() => {
  clearInterval(timer)
  document.removeEventListener('visibilitychange',visibilityChanged)
  stopStream()
  active?.abort()
  active = undefined
})
</script>

<template>
  <h1 class="resource-title">{{ live ? '主机监控' : '节点资源' }}
    <span v-if="live && currentUser?.sharedAdmin" class="sample-clock">
      共享管理员不显示主机实测数据
      <t-link theme="primary" @click="router.push('/')">返回机箱列表</t-link>
    </span>
    <span v-else-if="live" class="sample-clock" :class="{ interrupted: stale || !page?.summary.online }">
      {{ stale ? '连接中断，保留上次读数' : page?.summary.online ? '后端主机实测 · 每 3 秒刷新' : '采集中断' }}
      <time :data-at="page?.observedAt">{{ sampleTime }}</time>
      <t-link theme="primary" @click="router.push('/')">返回机箱列表</t-link>
    </span>
    <span v-else-if="stale" class="sample-clock interrupted">连接中断，保留上次数据</span>
  </h1>
  <section v-if="live" class="summary live-summary" aria-label="资源概览">
    <div v-for="item in realtimeMetrics" :key="item.label"><div class="stat"><strong>{{ item.value ?? '—' }}</strong><span v-if="item.value != null">{{ item.unit }}</span></div><span>{{ item.label }}</span></div>
  </section>
  <section v-else class="summary" aria-label="资源概览">
    <div v-for="item in inventoryMetrics" :key="item.key"><div class="stat"><strong>{{ item.value ?? '—' }}</strong><span>{{ item.unit }}</span></div><span>{{ item.label }}</span></div>
  </section>
  <div class="toolbar" :class="{ 'inventory-toolbar': !live }">
    <t-select v-model="query.status" class="state-select" :options="[{label:'全部状态',value:''}, ...statuses]" placeholder="全部状态" @change="search" />
    <t-popup v-model:visible="filtersOpen" trigger="click" placement="bottom-left">
      <t-button class="filter-button" variant="outline" :theme="query.kind ? 'primary' : 'default'"><template #icon><AdjustmentIcon /></template>筛选</t-button>
      <template #content><div class="filters">
        <label>节点类型<t-select v-model="query.kind" :options="kinds" placeholder="全部类型" @change="search" /></label>
        <t-checkbox v-model="query.alertsOnly" @change="search">仅看待处置机箱</t-checkbox>
        <t-link @click="query.kind = ''; query.alertsOnly = false; search()">清空筛选</t-link>
      </div></template>
    </t-popup>
    <i class="divider"></i>
    <div class="search-group">
      <t-select v-model="query.field" :options="fields" @change="search" />
      <t-input v-model="keyword" placeholder="请输入内容" clearable @enter="search" @clear="search">
        <template #suffix-icon><t-button variant="text" size="small" shape="square" aria-label="搜索" @click="search"><SearchIcon /></t-button></template>
      </t-input>
    </div>
    <t-button shape="square" variant="outline" class="resource-refresh" aria-label="刷新资源" @click="load()"><RefreshIcon /></t-button>
    <div v-if="live" class="live-actions"><t-button theme="primary" variant="outline" @click="inspect('local')">查看主机详情</t-button></div>
    <div v-else-if="page?.canSimulate" class="batch"><span>已选 {{ selected.length }} 项</span>
      <t-button v-for="op in powerActions" :key="op" variant="outline" :theme="op === '复位' ? 'primary' : 'default'"
        :disabled="!!error || !eligible[op].length || loading || sending"
        @click="ask(eligible[op], op, selected.length - eligible[op].length)">
        <template v-if="op === '复位'" #icon><ReplayIcon /></template>{{ op }}
      </t-button>
    </div>
  </div>
  <t-alert v-if="error" theme="error" :message="error"><template #operation><t-link @click="load(true)">重试</t-link></template></t-alert>
  <div class="table-viewport" :data-at="page?.observedAt" :class="{'host-table':live}">
    <t-table class="chassis" row-key="id" table-layout="fixed" :data="error ? [] : page?.items || []" :columns="tableColumns" :loading="loading"
      v-bind="compactFilters" :filter-value="chassisFilters" @filter-change="filterChassis"
      v-model:expanded-row-keys="expanded" expand-on-row-click :expand-icon="false" :empty="live ? '暂无匹配的主机' : page && !page.summary.total && !page.total ? '尚未登记机箱' : '暂无匹配的机箱'">
      <template #pick="{ row }"><t-checkbox :aria-label="'选择机箱 ' + row.id" :disabled="!row.nodes.length" :checked="!!row.nodes.length && checkedCount(nodeIds(row)) === row.nodes.length"
        :indeterminate="checkedCount(nodeIds(row)) > 0 && checkedCount(nodeIds(row)) < row.nodes.length" @change="select(nodeIds(row))" /></template>
      <template #caret="{ row }">
        <button type="button" class="caret" :aria-label="'切换 ' + row.id" :aria-expanded="expanded.includes(row.id)">
          <component :is="expanded.includes(row.id) ? CaretDownSmallIcon : CaretRightSmallIcon" size="20px" /></button>
      </template>
      <template #identity="{ row }"><div class="identity"><b>{{ live ? '后端主机' : '机箱' + row.id }}</b><small>{{ live ? row.id : row.model }}</small>
      </div></template>
      <template #slots="{ row }"><span v-if="live">{{ row.nodes.length }} 个节点</span><SlotStrip v-else :box="row" @locate="id => locate(row, id)" /></template>
      <template #health="{ row }"><span v-if="live">{{ stale || !row.nodes[0].load ? '更新中断' : '系统采集 · ' + sampleTime }}</span>
        <span v-else-if="row.temperature == null && row.fan == null">未接入机箱传感器</span>
        <div v-else class="health"><span><CelsiusIcon /> 进风 {{ row.temperature }}°C<CaretUpSmallIcon v-if="row.temperatureWarning" class="temperature-warning" aria-label="进风温度偏高" /></span><span><DashboardIcon /> 风扇 {{ row.fan }} RPM</span></div></template>
      <template #capacity="{ row }"><template v-if="live">{{ row.cores }} 核 / {{ row.memoryGB }} GiB<span class="gpu-capacity">{{ row.diskGB }} GiB</span></template><template v-else>{{ row.cores }}核 / {{ row.memoryGB }}GB<span class="gpu-capacity">GPU×{{ row.gpus }}</span></template></template>
      <template #alerts="{ row }">
        <div class="issues">
          <t-tag v-if="!issues(row).length" variant="light">暂无待处置项</t-tag>
          <button v-for="node in issues(row).slice(0,2)" :key="node.id" @click="locate(row, node.id)">
            <t-tag :theme="node.status === '离线' ? 'warning' : 'danger'" variant="light">
              {{ issueText(node) }}<ChevronRightIcon />
            </t-tag>
          </button>
          <t-popup v-if="issues(row).length>2" trigger="click" placement="bottom-right">
            <t-link theme="primary">还有 {{ issues(row).length-2 }} 项</t-link>
            <template #content><div class="more-issues">
              <t-link v-for="node in issues(row).slice(2)" :key="node.id" @click="locate(row,node.id)">{{ issueText(node) }}</t-link>
            </div></template>
          </t-popup>
        </div>
      </template>
      <template #ops="{ row }"><div class="table-actions">
        <t-button variant="text" theme="primary" size="small" :aria-expanded="expanded.includes(row.id)">{{ expanded.includes(row.id) ? '收起节点' : '展开节点' }}</t-button>
      </div></template>
      <template #expandedRow="{ row }"><BoardTable :nodes="row.nodes" :selected="selected" :located="detailId || located" :can-simulate="!!page?.canSimulate"
        @select="id => select([id])" @detail="inspect" @power="(id, op) => ask([id], op)" /></template>
    </t-table>
  </div>
  <t-pagination v-if="!live" :current="query.page" :page-size="query.pageSize" :total="page?.total || 0" :page-size-options="[5,10,20,30]"
    show-jumper show-page-number :disabled="loading" @change="paginate" />
  <t-dialog :visible="confirmOpen" :header="'确认' + action" :confirm-btn="{ content: '确认' + action, loading: sending }" @close="!sending && (confirmOpen=false)" @confirm="submit">
    将对 {{ actionIds.length }} 个节点模拟{{ action }}，操作后会刷新节点状态。<span v-if="skipped">另有 {{ skipped }} 个节点状态不适用，将跳过。</span>
    <ul class="power-targets" aria-label="操作对象">
      <li v-for="{id,board} in actionTargets" :key="id">
        <strong>{{ id }}</strong>
        <template v-if="board"><span>{{ board.name }}</span><span>{{ board.ip }}</span><span>{{ board.status }}</span></template>
      </li>
    </ul>
  </t-dialog>
  <NodeDetailDrawer :node-id="detailId" :revision="detailRevision" :observed-at="live || (page?.canSimulate && !currentBoard) ? page?.observedAt : currentBoard?.observedAt"
    :board="currentBoard" :interrupted="stale || (live && !page?.summary.online)"
    :inline-node="live && !error ? page?.items[0]?.nodes[0]?.id : undefined"
    @close="closeDetail" @power="(id, op) => ask([id], op)" />
</template>
<style scoped>
.resource-title { display:flex; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:6px; }
.sample-clock { display:flex; flex-wrap:wrap; gap:4px 8px; align-items:center; font:var(--td-font-body-small); color:var(--td-text-color-secondary); }
.sample-clock::before { content:''; width:7px; height:7px; background:var(--td-success-color); border-radius:50%; }
.sample-clock.interrupted::before { background:var(--td-warning-color); }
.inventory-toolbar .filter-button { width:80px; }
.inventory-toolbar .filter-button :deep(.t-icon + .t-button__text) { margin-left:4px; }
.inventory-toolbar .resource-refresh { width:40px; }
.inventory-toolbar .state-select :deep(.t-input) { padding-left:15px; }
.inventory-toolbar .search-group :deep(.t-select .t-input) { padding-left:11px; }
.inventory-toolbar :deep(.t-select .t-input__suffix) { margin-left:2px; }
.inventory-toolbar .search-group :deep(.t-button:not(:hover)) { color:var(--td-text-color-placeholder); }
.inventory-toolbar .divider { margin-right:-1px; }
.inventory-toolbar .batch > span { color:var(--td-text-color-placeholder); }
@media (max-width:760px) {
  .inventory-toolbar .search-group { max-width:calc(100% - 48px); }
}
.sample-clock time { font-variant-numeric:tabular-nums; }
.more-issues { display:grid; gap:8px; max-height:240px; overflow:auto; padding:8px; }
.live-summary { justify-content:space-between; gap:16px; }
.live-actions { margin-left:auto; }
.host-table { flex:none; min-height:0; }
.host-table :deep(.boards .gauges) { font-variant-numeric:tabular-nums; gap:10px; }
@media(max-width:760px) {
  .live-summary { grid-template-columns:repeat(2,minmax(0,1fr)); }
  .live-summary .stat strong { font-size:20px; }
}
.power-targets { list-style:none; margin:12px 0 0; padding:0 12px; background:var(--surface-subtle); border-radius:4px; max-height:32vh; overflow:auto; }
.power-targets li { display:flex; flex-wrap:wrap; gap:4px 12px; padding:8px 0; align-items:center; overflow-wrap:anywhere; }
.power-targets li + li { border-top:1px solid var(--td-component-stroke); }
.power-targets strong { color:var(--td-text-color-primary); font-weight:500; }
.power-targets span:last-child { margin-left:auto; }
</style>
