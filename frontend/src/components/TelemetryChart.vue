<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, useId, watch } from 'vue'
import type { ChartSeries } from '../api/types'

const props = withDefaults(defineProps<{
  label: string; times: number[]; series: ChartSeries[]; colors: string[]
  emptyText?: string; bucketMs?: number; unit: string; domain: [number, number]; compact?: boolean; smooth?: boolean; limit?: number; band?: [number, number]
}>(), { compact: false })
const uid = useId()
const cursor = ref<number | null>(null)
const plot = ref<HTMLElement>()
const plotWidth = ref(0)
const observer = new ResizeObserver(([entry]) => { plotWidth.value = entry.contentRect.width })
onMounted(() => { if (plot.value) observer.observe(plot.value) })
onBeforeUnmount(() => observer.disconnect())
// 增量更新时保留正在查阅的采样点，不把原位置的提示错配给新样本。
watch(() => props.times, (times, old) => {
  if (cursor.value === null) return
  // 末端显示当前读数，推送更新后仍跟随最新点。历史点按时间戳定位。
  if (cursor.value === old.length-1 && times.length) {
    cursor.value = times.length-1
    return
  }
  const index = times.indexOf(old[cursor.value])
  cursor.value = index < 0 ? null : index
})
const timeFormat = new Intl.DateTimeFormat('zh-CN', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Asia/Shanghai' })
const sampleFormat = new Intl.DateTimeFormat('zh-CN', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false, timeZone: 'Asia/Shanghai' })
const dayFormat = new Intl.DateTimeFormat('zh-CN', { month: '2-digit', day: '2-digit', timeZone: 'Asia/Shanghai' })
const span = computed(() => (props.times.at(-1) ?? 0) - props.times[0])
const shortInterval = computed(() => (props.bucketMs ?? 3000) < 60000)
const sampleTime = computed(() => {
  if (cursor.value === null || !props.times.length) return ''
  const time = props.times[cursor.value]
  const sameDay = dayFormat.format(props.times[0]) === dayFormat.format(props.times.at(-1))
  const precise = shortInterval.value || time % 60000 !== 0
  return (sameDay ? '' : dayFormat.format(time) + ' ') + (precise ? sampleFormat : timeFormat).format(time)
})
const ticks = computed(() => Array.from({ length: props.compact ? 5 : 6 }, (_, i) => {
  const ratio = i / (props.compact ? 4 : 5)
  return { top: ratio * 100, value: Number((props.domain[1] - ratio * (props.domain[1] - props.domain[0])).toFixed(3)) }
}))
const timeTicks = computed(() => {
  if (!props.times.length) return []
  // 以首末实测时间决定横轴。采样中断时按真实时长留出空白。
  const seconds = span.value < 1200000
  const space = props.compact ? (seconds ? 92 : 64) : (seconds ? 100 : 76)
  const count = Math.min(props.times.length, 1 + Math.min(props.compact ? 4 : 10, Math.max(1, Math.floor(plotWidth.value / space))))
  return Array.from({ length: count }, (_, i) => {
    const ratio = count===1 ? 0.5 : i/(count-1)
    return { left:ratio*100, label:(seconds ? sampleFormat : timeFormat).format(props.times[0] + span.value*ratio) }
  })
})
function y(value: number) { return 100 - 100 * (value - props.domain[0]) / (props.domain[1] - props.domain[0]) }
function x(index: number) { return span.value ? 100 * (props.times[index] - props.times[0]) / span.value : 50 }
const gap = computed(()=> (props.bucketMs ?? 3000)*2.2)
const segments = computed(()=>{
  const groups: number[][] = []
  props.times.forEach((time,i)=>{
    if (i===0 || time-props.times[i-1]>gap.value) groups.push([])
    groups[groups.length-1].push(i)
  })
  return groups
})
// 相邻斜率异号时取水平切线，避免在峰谷之间画出超出观测范围的读数。
function smoothLine(indices: number[], values: number[]) {
  const points = indices.map(i => ({ x: x(i), y: y(values[i]) }))
  const slopes = points.slice(1).map((p,i) => (p.y - points[i].y) / (p.x - points[i].x))
  const tangents = points.map((_,i) => {
    const left = slopes[i-1] ?? slopes[i]
    const right = slopes[i] ?? left
    return left * right > 0 ? 2 * left * right / (left + right) : 0
  })
  let path = 'M' + points[0].x + ',' + points[0].y
  for (let i = 1; i < points.length; i++) {
    const a = points[i-1], b = points[i], dx = (b.x - a.x) / 3
    path += ` C${a.x + dx},${a.y + dx * tangents[i-1]} ${b.x - dx},${b.y - dx * tangents[i]} ${b.x},${b.y}`
  }
  return path
}
// 不跨断采区间连线。单个样本单独画点，不绘制不存在的面积。
const paths = computed(() => props.series.map(item => {
  let line = '', fill = ''
  const dots: number[] = []
  for (const indices of segments.value) {
    const start = indices[0], end = indices[indices.length-1]
    if (start===end) { dots.push(start); continue }
    const part = props.smooth && indices.length > 2
      ? smoothLine(indices, item.values)
      : 'M' + indices.map(i => x(i) + ',' + y(item.values[i])).join(' L')
    line += part
    fill += part+' L'+x(end)+',100 L'+x(start)+',100 Z'
  }
  return {line,fill,dots}
}))
function point(event: PointerEvent) {
  if (!props.times.length) return
  const box = (event.currentTarget as HTMLElement).getBoundingClientRect()
  // 整分后首帧和前一个历史点可能相距不到一个像素，右边缘始终能选中最新值。
  if (box.right - event.clientX <= 3) {
    cursor.value = props.times.length - 1
    return
  }
  const ratio = Math.max(0, Math.min(1, (event.clientX - box.left) / box.width))
  const time = props.times[0] + ratio * span.value
  const closest = props.times.reduce((best,t,i)=>Math.abs(t-time)<Math.abs(props.times[best]-time) ? i : best,0)
  cursor.value = Math.abs(props.times[closest]-time) <= gap.value ? closest : null
}
function step(direction: number) {
  if (!props.times.length) return
  cursor.value = Math.max(0, Math.min(props.times.length - 1, (cursor.value ?? 0) + direction))
}
function dismissTip(event: KeyboardEvent) {
  if (cursor.value === null) return
  event.stopPropagation()
  cursor.value = null
}
</script>

<template>
  <div class="telemetry" :class="{ compact, 'short-labels': compact && ticks.every(tick=>String(tick.value).length<=4) }">
    <div ref="plot" class="plot" :class="{ empty: !times.length }" :tabindex="times.length ? 0 : undefined"
      role="group" :aria-label="times.length ? label + '，使用左右方向键查看采样值' : label"
      @pointerdown="point" @pointermove="point" @pointerleave="event => { if (event.pointerType !== 'touch') cursor = null }"
      @focus="step(0)" @blur="cursor = null" @keydown.esc="dismissTip"
      @keydown.left.prevent="step(-1)" @keydown.right.prevent="step(1)">
      <div v-for="tick in ticks" :key="tick.value" class="y-tick" :style="{ top: tick.top + '%' }">
        <span>{{ tick.value }}{{ unit === '%' && tick.value ? '%' : '' }}</span>
      </div>
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
        <defs>
          <linearGradient v-for="(color,i) in colors" :id="uid + '-fill-' + i" :key="color" x1="0" y1="0" x2="0" y2="1" gradientUnits="objectBoundingBox">
            <stop offset="0%" :stop-color="color" stop-opacity=".13" /><stop offset="100%" :stop-color="color" stop-opacity="0" />
          </linearGradient>
          <linearGradient :id="uid + '-stroke'" gradientUnits="userSpaceOnUse" x1="0" x2="100" y1="0" y2="0"><stop stop-color="#00ceff" /><stop offset="100%" stop-color="#794aff" /></linearGradient>
        </defs>
        <rect v-if="band" x="0" width="100" :y="y(band[1])" :height="y(band[0]) - y(band[1])" fill="#dcf1ff" />
        <line v-if="limit !== undefined" x1="0" x2="100" :y1="y(limit)" :y2="y(limit)" stroke="#e37318" stroke-dasharray="2 2" vector-effect="non-scaling-stroke" />
        <g v-for="(path,i) in paths" :key="series[i].label">
          <path :d="path.fill" :fill="'url(#' + uid + '-fill-' + i + ')'" />
          <path :d="path.line" stroke-linejoin="round" fill="none" :stroke="compact && colors[i] !== '#00b7a1' ? 'url(#' + uid + '-stroke)' : colors[i]" stroke-width="1.8" vector-effect="non-scaling-stroke" />
        </g>
      </svg>
      <template v-for="(path,i) in paths" :key="series[i].label">
        <i v-for="j in path.dots" :key="j" class="dot" :style="{left:x(j)+'%',top:y(series[i].values[j])+'%',background:colors[i]}" />
      </template>
      <div v-for="(tick,i) in timeTicks" :key="i" class="x-tick" :class="{ first: tick.left===0, last: tick.left===100 }" :style="{ left: tick.left + '%' }"><span>{{ tick.label }}</span></div>
      <span v-if="!times.length" class="empty-label">{{ emptyText }}</span>
      <template v-if="cursor !== null">
        <i class="crosshair" :style="{ left: x(cursor) + '%' }" />
        <i v-for="(item,i) in series" :key="item.label" class="dot" :style="{ left: x(cursor)+'%', top: y(item.values[cursor])+'%', background: colors[i] }" />
        <div role="status" class="chart-tip" :class="{ reverse: x(cursor) > 50 }" :style="{ '--position': x(cursor) + '%' }">
          <strong>{{ sampleTime }}</strong>
          <div v-for="(item,i) in series" :key="item.label"><i :style="{background: colors[i]}" />{{ item.label }}<b>{{ item.values[cursor] }}{{ unit }}</b></div>
        </div>
      </template>
    </div>
  </div>
</template>

<style scoped>
.telemetry { height: 226px; padding: 2px 0 28px 47px; font-size: 12px; color: #8692a5; }
.telemetry.compact { height: 112px; padding: 0 0 26px 53px; }
.telemetry.short-labels { padding-left: 40px; }
.plot { position: relative; height: 100%; border-bottom: 1px solid #a4afbf; cursor: crosshair; outline-offset: 3px; touch-action: pan-y pinch-zoom; }
.plot.empty { cursor: default; display: grid; place-items: center; }
.empty-label { font: var(--td-font-body-medium); color: var(--td-text-color-placeholder); }
.plot svg { position: absolute; inset: 0; width: 100%; height: 100%; overflow: hidden; }
.y-tick { position: absolute; width: 100%; border-top: 1px dotted #e5e9f0; }
.compact .y-tick, .y-tick:has(+ svg) { border-color: transparent; }
.y-tick span { position: absolute; right: calc(100% + 14px); transform: translateY(-50%); line-height: 16px; white-space: nowrap; }
.compact .y-tick span { right: calc(100% + 8px); }
.x-tick { position: absolute; top: 100%; height: 4px; border-left: 1px solid #a4afbf; }
.x-tick span { position: absolute; top: 7px; transform: translateX(-50%); line-height: 18px; }
.x-tick.first span { transform: none; }
.x-tick.last span { transform: translateX(-100%); }
.crosshair { position: absolute; top: 0; bottom: 0; border-left: 1px solid #a0abbc; pointer-events: none; }
.dot { position: absolute; width: 8px; height: 8px; border: 1px solid white; border-radius: 50%; transform: translate(-50%,-50%); }
.chart-tip {
  --tip-width: min(180px, 100%);
  --gap: 24px;
  --offset: var(--gap);
  position: absolute; top: 13px; z-index: 1; width: var(--tip-width);
  left: clamp(0px, calc(var(--position) + var(--offset)), calc(100% - var(--tip-width)));
  padding: 8px; background: #f6f8fbad; backdrop-filter: blur(6px); border-radius: 6px;
  box-shadow: 0 4px 16px #182c460a; pointer-events: none; color: #4e5969;
}
.compact .chart-tip { --tip-width: min(152px, 100%); --gap: 8px; top: 0; }
.chart-tip.reverse { --offset: calc(0px - var(--tip-width) - var(--gap)); }
.chart-tip strong { display: block; padding-inline: 6px; line-height: 20px; color: #1d2129; }
.chart-tip div { display: flex; align-items: center; gap: 8px; background: white; border-radius: 4px; margin-top: 4px; padding: 5px 8px; line-height: 22px; }
.chart-tip i { width: 10px; height: 10px; border-radius: 50%; }
.chart-tip b { margin-left: auto; color: #1d2129; }
</style>
