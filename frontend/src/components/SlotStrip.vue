<script setup lang="ts">
import { Tooltip as TTooltip } from 'tdesign-vue-next'
import type { Chassis } from '../api/types'

const props = defineProps<{ box: Chassis }>()
const emit = defineEmits<{ locate: [id: string] }>()
function at(slot: number) { return props.box.nodes.find(node => node.slot === slot) }
function locate(slot: number) {
  const node = at(slot)
  if (node) emit('locate', node.id)
}
function label(slot: number) { return '槽位 ' + slot + ' · ' + (at(slot)?.status || '空槽') }
</script>
<template>
  <div class="slot-summary">
    <div class="slot-strip">
      <t-tooltip v-for="slot in box.slots" :key="slot" :content="label(slot)">
        <button :data-status="at(slot)?.status" :aria-label="label(slot)" :disabled="!at(slot)" @click="locate(slot)" />
      </t-tooltip>
    </div>
    <span>{{ box.nodes.length }}/{{ box.slots }}槽</span>
  </div>
</template>
