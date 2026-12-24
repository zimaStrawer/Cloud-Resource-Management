<script setup lang="ts">
import {
  Alert as TAlert, Button as TButton, Drawer as TDrawer, Link as TLink, Loading as TLoading,
  Tag as TTag, MessagePlugin,
} from 'tdesign-vue-next'
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { isAxiosError } from 'axios'
import { CopyIcon, FullscreenExitIcon } from 'tdesign-icons-vue-next'
import { getNodeDiagnostics } from '../api/resources'
import { canPower } from '../api/types'
import type { Board, NodeDiagnostics, PowerAction, TrendRange } from '../api/types'
import NodeCharts from './NodeCharts.vue'

const props = defineProps<{ nodeId:string; revision:number; board?:Board; observedAt?:number|null; inlineNode?:string; interrupted:boolean }>()
const target = computed(()=>props.nodeId || props.inlineNode)
const emit = defineEmits<{ close: []; power: [id: string, action: PowerAction] }>()
const full = ref(false)
const range = ref<TrendRange>('1h')
const actions: PowerAction[] = ['上电', '下电', '复位']
const retry = ref(0)
const data = ref<NodeDiagnostics>()
const error = ref('')
const busy = ref(false)
const closeButton = ref<HTMLButtonElement>()
const stale = ref(false)
const disconnected = computed(()=>stale.value || props.interrupted || (target.value==='local' && !props.observedAt))
watch(() => props.nodeId, async id => {
  full.value = false
  if (id) { await nextTick(); closeButton.value?.focus({preventScroll:true}) }
}, {immediate:true})
watch(target, () => { range.value = '1h'; data.value = undefined; error.value = ''; stale.value = false })

// 列表收到新采样后再取一次历史。后台更新保留旧图和焦点，只有切换时段才显示加载层。
let pending: AbortController | undefined
async function load(background=false) {
  const id = target.value
  if (background && (pending || !id)) return
  pending?.abort()
  if (!id) return
  const request = new AbortController()
  pending = request
  busy.value = !background
  if (!background) error.value = ''
  try {
    const result = await getNodeDiagnostics(id,range.value,request.signal)
    if (request.signal.aborted) return
    data.value = result
    error.value = ''
    stale.value = false
  } catch (e) {
    if (request.signal.aborted) return
    if (background && data.value) stale.value = true
    else error.value = isAxiosError(e) && e.response?.status===404 ? '清单中找不到该节点' : '节点详情加载失败'
  } finally {
    if (pending===request) { pending=undefined; busy.value=false }
  }
}
watch([target,range,()=>props.revision,retry],()=>load(),{immediate:true})
watch([()=>props.observedAt,()=>props.board?.status], ([at,status])=>{
  if (error.value || stale.value || (at && data.value?.observedAt!==at) || (status && status!==data.value?.board.status)) void load(true)
})
onBeforeUnmount(()=>pending?.abort())
async function copyIdentifier() {
  if (!data.value) return
  try {
    await navigator.clipboard.writeText(data.value.identifier)
    void MessagePlugin.success('已复制节点标识')
  } catch { void MessagePlugin.error('复制失败，请选中标识后复制') }
}
</script>

<template>
  <div v-if="!nodeId && inlineNode" class="inline-telemetry diagnostics">
    <t-alert v-if="error" theme="warning" message="未能获取采样记录"><template #operation><t-link @click="retry++">重试</t-link></template></t-alert>
    <NodeCharts v-else-if="data" v-model="range" :data="data" :busy="busy" :stale="disconnected" />
    <t-loading v-else text="正在读取采样记录" />
  </div>
  <t-drawer v-else class="node-drawer" :class="{ 'inventory-drawer':nodeId!=='local' }" :visible="!!nodeId" :size="full ? '100%' : 'var(--node-drawer-width, 100%)'"
    :show-overlay="false" :prevent-scroll-through="false" :close-btn="false" :footer="false"
    role="dialog" aria-label="节点详情" @close="emit('close')">
    <template #header>
      <div class="detail-controls">
        <button ref="closeButton" aria-label="收起节点详情" title="收起节点详情" @click="emit('close')"><img src="../assets/diagnostics/page-last.svg" alt="" /></button>
        <button :aria-label="full ? '还原宽度' : '展开至全宽'" :title="full ? '还原宽度' : '展开至全宽'" @click="full = !full">
          <FullscreenExitIcon v-if="full" size="20px" /><img v-else src="../assets/diagnostics/fullscreen.svg" alt="" />
        </button>
      </div>
      <template v-if="data">
        <h2 v-if="data.source==='host'">后端主机 / {{ data.board.name }}</h2>
        <h2 v-else>槽位{{ String(data.board.slot).padStart(2,'0') }} / {{ data.board.name }}</h2>
        <div class="detail-identifier"><span :title="data.identifier">{{ data.identifier }}</span><button aria-label="复制节点标识" title="复制节点标识" @click="copyIdentifier"><CopyIcon size="16px" /></button></div>
        <span v-if="data.source==='host'" class="detail-state"><i :class="{inactive: disconnected || !data.activated}" />{{ disconnected || !data.activated ? '采集中断' : '实时采集 · 每 3 秒' }}</span>
        <span v-else class="detail-state">
          <i :class="{ inactive:disconnected || !data.activated }" />
          {{ disconnected ? '连接中断' : data.activated ? '已激活' : '未激活' }}
        </span>
        <div v-if="data.canSimulate" class="detail-actions">
          <t-button v-for="op in actions" :key="op" :disabled="busy || !canPower(data.board.status, op)" variant="outline"
            :theme="op === '复位' ? 'primary' : 'default'" @click="emit('power', nodeId, op)">
            <template v-if="op === '复位'" #icon><img src="../assets/diagnostics/replay.svg" alt="" /></template>{{ op }}
          </t-button>
        </div>
      </template>
      <h2 v-else>节点详情</h2>
    </template>
    <div v-if="error" class="detail-feedback"><t-alert theme="error" :message="error"><template #operation><t-link @click="retry++">重试</t-link></template></t-alert></div>
    <div v-else-if="!data" class="detail-feedback"><t-loading text="正在加载节点详情" /></div>
    <div v-else class="diagnostics">
      <section class="static-info">
        <h3>静态信息</h3>
        <dl>
          <div><dt>IP地址</dt><dd>{{ data.board.ip }}</dd></div>
          <div><dt>处理器</dt><dd>{{ data.processor || '—' }}</dd></div>
          <div><dt>节点类型</dt><dd><t-tag theme="success" variant="light">{{ data.board.kind }}</t-tag></dd></div>
          <div><dt>操作系统</dt><dd>{{ data.os || '—' }}</dd></div>
          <template v-if="data.source==='host'">
            <div><dt>逻辑核心</dt><dd>{{ data.cores ?? '—' }}</dd></div>
            <div><dt>数据源</dt><dd>本机系统接口</dd></div>
          </template>
          <template v-else>
            <div><dt>加速器</dt><dd>{{ data.accelerator || '—' }}</dd></div>
            <div><dt>更新人</dt><dd>{{ data.updatedBy || '—' }}</dd></div>
          </template>
          <div class="hardware-summary"><dt>硬件摘要</dt><dd>{{ data.hardware || '—' }}</dd></div>
        </dl>
      </section>
      <NodeCharts v-model="range" :data="data" :busy="busy" :stale="disconnected" />
    </div>
  </t-drawer>
</template>

<style>
.node-drawer.t-drawer { top: 48px; height: calc(100dvh - 48px); }
@media (min-width: 1024px) {
  .node-drawer { --node-drawer-width: max(744px, calc(100vw - var(--sidebar-width) - 239px)); }
  .node-drawer.inventory-drawer { --node-drawer-width: max(744px, calc(100vw - var(--sidebar-width) - 259px)); }
}
.node-drawer .t-drawer__content-wrapper { container-type: inline-size; box-shadow: -2px 0 6px #18233212; color: var(--td-text-color-primary); }
.node-drawer .t-drawer__header { min-height: 58px; padding: 10px 12px; gap: 8px; flex-wrap: wrap; }
.node-drawer .t-drawer__body { padding: 0 12px 24px; }
.node-drawer h2, .diagnostics h3 { margin: 0; font-weight: 600; }
.node-drawer h2 { font-size: 20px; line-height: 28px; }
.diagnostics h3 { font-size: 16px; line-height: 28px; }
.detail-controls, .detail-identifier, .detail-state, .detail-actions, .section-head, .chart-legend, .chart-legend span, .sensor-grid header { display: flex; align-items: center; }
.detail-controls { padding-right: 16px; margin-right: 8px; border-right: 1px solid var(--td-component-stroke); gap: 8px; }
.detail-controls button, .detail-identifier button { display: grid; place-items: center; position: relative; background: transparent; padding: 0; border: 0; color: var(--td-text-color-placeholder); }
.detail-controls button::after, .detail-identifier button::after { position: absolute; content: ''; inset: -6px -4px; }
.detail-controls button:hover, .detail-identifier button:hover { color: var(--td-brand-color); background: var(--surface-subtle); }
.detail-identifier { min-width: 0; gap: 8px; font-weight: 400; font-size: 16px; color: var(--td-text-color-placeholder); }
.detail-identifier span { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.detail-state { gap: 8px; margin-left: 8px; font: var(--td-font-body-medium); white-space: nowrap; }
.detail-state i { width: 8px; height: 8px; border-radius: 50%; background: url('../assets/diagnostics/online.svg') center no-repeat; }
.detail-state i.inactive { background: var(--td-text-color-disabled); }
.detail-actions { margin-left: auto; gap: 8px; }
.detail-actions img { margin-right: 8px; }
.detail-actions .t-is-disabled img { filter: grayscale(1); opacity: .55; }
.detail-feedback { padding: 24px 32px; }
.diagnostics > section { padding-inline: 32px; }
.static-info { padding-block: 16px; min-height: 194px; margin-bottom: 12px; }
@container (min-width: 980px) {
  .inventory-drawer .static-info dl { grid-template-columns: 40% 39.5% 20.5%; }
}
.static-info dl { margin: 20px 0 0; display: grid; grid-template-columns: 37% 36.5% 26.5%; row-gap: 14px; }
.static-info dl > div { display: flex; align-items: flex-start; min-height: 32px; line-height: 22px; }
.static-info dt { width: clamp(76px, 11.75cqw, 116px); flex-shrink: 0; color: var(--td-text-color-placeholder); }
.static-info dd { margin: 0; overflow-wrap: anywhere; }
.static-info dl > div:nth-child(3n) dt { width: clamp(72px,10.2cqw,101px); }
.static-info .hardware-summary { grid-column: 1 / -1; min-height: 22px; }
.diagnostics .t-tag { height: 32px; padding-inline: 12px; border: 0; font: var(--td-font-body-medium); }
.trend-section, .health-section { border-top: 1px solid var(--td-component-stroke); padding-block: 15px 16px; }
.trend-section { min-height: 310px; margin-bottom: 12px; }
.section-head { gap: 16px; flex-wrap: wrap; }
.section-head h3 { flex: 1; }
.chart-legend { gap: 28px; margin-right: 32px; font-size: 12px; color: #4e5969; }
.chart-legend span { gap: 8px; }
.trend-section .t-radio-group { --td-bg-color-component: #f7f7f7; --td-comp-paddingLR-l: 11px; }
.trend-section .t-radio-group .t-radio-button.t-is-checked:not(.t-is-disabled) { color: var(--td-brand-color); }
.trend-area { display: block; margin-top: 20px; }
.no-trend { height: 228px; display: grid; place-content: center; justify-items: center; gap: 8px; color: var(--td-text-color-secondary); }
.health-section .detail-state { color: var(--td-text-color-secondary); gap: 5px; }
.inline-telemetry { flex:none; margin:20px 0; container-type:inline-size; }
.inline-telemetry > section { padding-inline:0; }
.inline-telemetry .trend-section { border-top:0; padding-top:0; min-height:0; }
.inline-telemetry .trend-area { margin-top:12px; }
.inline-telemetry .trend-area .telemetry { height:190px; }
.sensor-grid { display: grid; grid-template-columns: repeat(3, minmax(0,1fr)); gap: 16px; margin-top: 12px; }
.sensor-grid article { container: sensor-card / inline-size; padding: 15px 16px 14px 20px; background: #f4f6f8; border-radius: 3px; min-width: 0; min-height: 234px; }
.sensor-grid header { gap: 8px; flex-wrap: wrap; margin-right: -3px; justify-content: space-between; }
.sensor-grid time { color: var(--td-text-color-secondary); margin-left: auto; }
.health-section .sensor-count { color: var(--td-brand-color-hover); }
.sensor-value { margin: 0 0 18px; font-variant-numeric: tabular-nums; }
.sensor-value strong { font-size: 28px; line-height: 40px; font-weight: 700; }
.sensor-empty { padding-block: 32px; color: var(--td-text-color-secondary); text-align: center; }
@container sensor-card (max-width: 280px) {
  .sensor-grid header { gap: 4px; }
  .sensor-grid header time { font: var(--td-font-body-small); }
  .sensor-grid header .t-tag { height: 24px; padding-inline: 6px; font: var(--td-font-body-small); }
}
@container sensor-card (max-width: 238px) {
  .sensor-grid time span { display: none; }
}
@container (max-width: 920px) {
  .sensor-grid article { padding-inline: 12px; }
  .detail-identifier { max-width: 26cqw; }
  .diagnostics > section { padding-inline: 22px; }
  .static-info dl > div:nth-child(3n) dt { width: 72px; }
  .detail-actions .t-button { padding-inline: 10px; }
}
@container (max-width: 740px) {
  .static-info dl { grid-template-columns: repeat(2,minmax(0,1fr)); }
  .sensor-grid { grid-template-columns: repeat(auto-fit,minmax(min(100%,240px),1fr)); }
  .chart-legend { margin-right: 0; gap: 12px; }
  .detail-identifier { max-width: 155px; }
}
@container (max-width: 550px) {
  .node-drawer .t-drawer__header { gap: 6px; }
  .node-drawer h2 { font-size: 18px; }
  .detail-actions { flex-wrap: wrap; }
  .detail-actions .t-button { padding-inline: 8px; }
  .static-info dl { grid-template-columns: 1fr; gap: 6px; }
  .section-head { gap: 8px; }
  .section-head .t-radio-group { margin-left: auto; }
  .detail-identifier { max-width: 130px; }
  .diagnostics > section { padding-inline: 10px; }
}
</style>
