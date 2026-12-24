<script setup lang="ts">
import { Button as TButton, Divider as TDivider } from 'tdesign-vue-next'
import { ChevronLeftIcon } from 'tdesign-icons-vue-next'

defineProps<{ parentLabel: string; title: string; identifier?: string }>()
const emit = defineEmits<{ back: [] }>()
</script>

<template>
  <header class="detail-head">
    <div class="detail-title-line">
      <div class="detail-name">
        <t-button class="back-button" type="button" theme="default" variant="text"
          :aria-label="'返回' + parentLabel" @click="emit('back')">
          <template #icon><ChevronLeftIcon size="20px" aria-hidden="true" /></template>
          {{ parentLabel }}
        </t-button>
        <t-divider layout="vertical" aria-hidden="true" />
        <h1 :title="title">{{ title }}</h1>
      </div>
      <span v-if="identifier" class="detail-identifier" :title="identifier">{{ identifier }}</span>
      <slot name="status" />
    </div>
    <div v-if="$slots.actions" class="detail-head-actions"><slot name="actions" /></div>
  </header>
</template>

<style scoped>
.detail-head {
  display:flex; align-items:center; flex-wrap:wrap; gap:8px 20px;
  padding:8px 32px 7px; border-bottom:1px solid var(--td-component-stroke);
}
.detail-title-line, .detail-name { display:flex; align-items:center; min-width:0; }
.detail-title-line { flex:1 1 420px; gap:4px 8px; }
.back-button {
  flex:none; height:44px; margin-left:-4px; padding:0 8px 0 4px; border:0;
}
.detail-name .back-button :deep(.t-button__text) { margin-left:4px; }
.detail-title-line .t-divider { flex:none; margin:0 12px 0 6px; height:16px; }
h1 { min-width:0; margin:0; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
.detail-title-line .detail-identifier {
  display:block; min-width:0; max-width:45%; color:var(--td-text-color-secondary);
  font-size:16px; line-height:22px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;
}
.detail-head-actions { display:flex; align-items:center; flex-wrap:wrap; gap:8px; }
@media (max-width:760px) {
  .detail-head { padding:8px 16px 12px; }
  .detail-title-line { flex-basis:100%; flex-wrap:wrap; }
  h1 { white-space:normal; overflow-wrap:anywhere; }
  .detail-title-line .detail-identifier {
    max-width:100%; font-size:14px; white-space:normal; overflow-wrap:anywhere;
  }
}
@media (max-width:390px) {
  .back-button { margin-left:-2px; padding-inline:2px; }
  .detail-name .back-button :deep(.t-button__text) { margin-left:2px; }
  .detail-title-line .t-divider { margin:0 8px 0 4px; }
  h1 { font-size:16px; }
}
</style>
