<script setup lang="ts">
import { computed } from 'vue'
import type { ChainNode } from '../api/chains'
import { layoutNodes, nodeKinds } from './chainLayout'

const props = defineProps<{nodes: ChainNode[]}>()
const colors = { capture:'#eee8ff', clean:'#e6f4f5', extract:'#f7f1e3', output:'#ebf3ff' }
const preview = computed(() => layoutNodes(props.nodes.slice(0, 6)))
function shorten(text:string, limit:number) {
  return Array.from(text).length > limit ? Array.from(text).slice(0,limit).join('') + '…' : text
}
</script>
<template>
  <div class="chain-preview" aria-hidden="true">
    <svg v-if="preview.length" viewBox="0 0 994 460" role="presentation">
      <g v-for="node in preview" :key="node.index">
        <path v-if="node.path" :d="node.path" stroke="#0052d9" stroke-width="2" />
        <g :transform="`translate(${node.x} ${node.y})`">
          <rect width="240" height="100" rx="5" fill="white" stroke="#dfe4ec" />
          <rect x="12" y="10" width="25" height="25" rx="4" :fill="colors[node.kind]" />
          <text x="17" y="28" font-size="15" fill="#455976">{{ nodeKinds[node.kind] }}</text>
          <text x="45" y="29" font-size="18" fill="#30343a">{{ shorten(node.label,9) }}</text>
          <g v-for="(port,i) in [node.input,node.output]" :key="i" :transform="`translate(${12+i*112},0)`">
            <text y="56" font-size="14" fill="#686f7d">{{ i?'输出':'输入' }}</text>
            <rect y="63" width="104" height="24" rx="2" fill="#f2f3f5" />
            <text x="6" y="81" font-size="14" fill="#5d6268">{{ shorten(port, /[^ -~]/.test(port) ? 6 : 10) }}</text>
          </g>
        </g>
      </g>
    </svg>
    <span v-else>暂无节点</span>
    <small v-if="nodes.length > 6">另有 {{ nodes.length - 6 }} 个节点</small>
  </div>
</template>
<style scoped>
.chain-preview { height:190px;width:100%;background:#f6f8fa;display:grid;place-items:center;overflow:hidden;color:var(--td-text-color-secondary); }
.chain-preview svg {height:100%;width:100%;max-width:402px;}
small { position:absolute; bottom:6px; right:12px; }
</style>
