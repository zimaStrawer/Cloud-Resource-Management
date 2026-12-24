<script setup lang="ts">
import { computed } from 'vue'
import { Loading as TLoading, RadioGroup as TRadioGroup, Tag as TTag } from 'tdesign-vue-next'
import type { NodeDiagnostics, SensorReading, TrendRange } from '../api/types'
import cpuIcon from '../assets/diagnostics/cpu.svg'
import memoryIcon from '../assets/diagnostics/memory.svg'
import diskIcon from '../assets/diagnostics/disk.svg'
import TelemetryChart from './TelemetryChart.vue'

const props = defineProps<{data:NodeDiagnostics; busy:boolean; stale:boolean}>()
const range = defineModel<TrendRange>({required:true})
const ranges = [{ label:'近15分钟', value:'15m' },{ label:'近1小时', value:'1h' },{ label:'近24小时', value:'24h' }]
const legend = [
  { label:'CPU', icon:cpuIcon, color:'#20caff' },
  { label:'内存', icon:memoryIcon, color:'#313ca9' },
  { label:'磁盘', icon:diskIcon, color:'#249eff' },
]
const colors = legend.map(item => item.color)
const clock = new Intl.DateTimeFormat('zh-CN', {hour:'2-digit', minute:'2-digit', second:'2-digit', hour12:false, timeZone:'Asia/Shanghai'})
const updated = computed(() => props.data.observedAt ? clock.format(props.data.observedAt) : '')
const fresh = computed(()=>!props.stale && props.data.activated)
const host = computed(()=>props.data.source==='host')
const emptyTrend = computed(()=>props.data.source==='example' ? '暂无历史采样' :
  props.data.observedAt ? '所选时段暂无采样' : '尚未收到节点上报')
const sensorClock = new Intl.DateTimeFormat('zh-CN', {
  month:'2-digit', day:'2-digit', hour:'2-digit', minute:'2-digit', hour12:false, timeZone:'Asia/Shanghai',
})
function sensorTime(sensor:SensorReading) {
  const at = sensor.times.at(-1)
  return at ? sensorClock.format(at).replace('/', '-') : '—'
}
const emptySensors: SensorReading[] = [['板卡温度','°C'],['供电电压','V'],['工作电流','A']].map(([name,unit])=>({
  name, unit, times:[], values:[], current:false, domain:[0,1],
}))
const sensors = computed(()=>props.data.sensors.length || host.value ? props.data.sensors : emptySensors)
const online = computed(()=>fresh.value ? sensors.value.filter(sensor=>sensor.current).length : 0)
function sensorStatus(sensor:SensorReading) {
  const value = sensor.values.at(-1)
  if (value == null || !sensor.current) return '未采集'
  if (!fresh.value) return '历史'
  if (host.value) return '实测'
  if (sensor.limit != null) return value > sensor.limit ? '异常' : '正常'
  if (sensor.normalBand) return value < sensor.normalBand[0] || value > sensor.normalBand[1] ? '异常' : '正常'
  return '在线'
}
</script>

<template>
  <section class="trend-section" :data-at="data.observedAt">
    <div class="section-head">
      <h3>资源负载趋势</h3>
      <div class="chart-legend"><span v-for="item in legend" :key="item.label"><img :src="item.icon" alt="" />{{ item.label }}</span></div>
      <t-radio-group v-model="range" theme="button" variant="default-filled" :options="ranges" aria-label="趋势时间范围" />
    </div>
    <t-loading :loading="busy" class="trend-area">
      <TelemetryChart v-if="data.series.length || !host" label="资源负载趋势"
        :empty-text="emptyTrend" :smooth="!host" :times="data.times" :series="data.series" :colors="colors"
        :bucket-ms="data.bucketMs" unit="%" :domain="[0,100]" />
      <div v-else class="no-trend">{{ emptyTrend }}</div>
    </t-loading>
  </section>
  <section v-if="sensors.length" class="health-section">
    <div class="section-head">
      <h3>{{ host ? data.sensorGroup : '硬件健康' }}</h3>
      <span v-if="!host" class="detail-state"><i :class="{inactive:!online}"/>传感器在线 <span class="sensor-count">{{ online }}/{{ sensors.length }}</span></span>
      <span v-else-if="data.observedAt" class="detail-state" :data-at="data.observedAt"><i :class="{inactive:!fresh}"/>{{ fresh ? '采样于' : '更新中断，最后采样于' }} {{ updated }}</span>
    </div>
    <div class="sensor-grid">
      <article v-for="(sensor,i) in sensors" :key="sensor.name">
        <header>
          <span>{{ sensor.name }}</span>
          <time v-if="!host" :datetime="sensor.times.length ? new Date(sensor.times[sensor.times.length-1]).toISOString() : undefined"><span>更新于：</span>{{ sensorTime(sensor) }}</time>
          <t-tag :theme="!fresh || !sensor.current ? 'default' : sensorStatus(sensor)==='异常' ? 'danger' : 'success'" variant="light">{{ sensorStatus(sensor) }}</t-tag>
        </header>
        <div class="sensor-value"><strong>{{ sensor.current ? sensor.values.at(-1) : '—' }}</strong> {{ sensor.unit }}</div>
        <TelemetryChart v-if="sensor.values.length" compact :smooth="!host" :label="sensor.name" :series="[{label:sensor.name,values:sensor.values}]"
          :times="sensor.times" :domain="sensor.domain" :unit="sensor.unit" :bucket-ms="data.bucketMs"
          :colors="[i === 2 ? '#00b7a1' : '#2aaaff']" :limit="sensor.limit" :band="sensor.normalBand" />
        <div v-else class="sensor-empty">暂无读数</div>
      </article>
    </div>
  </section>
</template>
