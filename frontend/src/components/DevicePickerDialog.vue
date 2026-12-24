<script setup lang="ts">
import {
  Button as TButton, Dialog as TDialog, Input as TInput, Pagination as TPagination,
  Table as TTable, type PrimaryTableCol,
} from 'tdesign-vue-next'
import { computed, ref, watch } from 'vue'
import { SearchIcon } from 'tdesign-icons-vue-next'
import type { DeviceAsset } from '../api/catalogTypes'
import { compactFilters, singleFilter } from './tableFilters'

const props = defineProps<{visible:boolean;devices:DeviceAsset[];selected:string[]}>()
const emit = defineEmits<{(event:'update:visible',value:boolean):void;(event:'confirm',keys:string[]):void}>()
const keyword=ref(''),page=ref(1),filters=ref<Record<string,unknown>>({}),staged=ref<string[]>([])
const filtered=computed(()=>props.devices.filter(device=>{
  const term=keyword.value.trim().toLowerCase()
  return (!term || `${device.model} ${device.manufacturer} ${device.type}`.toLowerCase().includes(term)) &&
    ['manufacturer','type','protocol'].every(key=>!filters.value[key] || device[key as 'manufacturer'|'type'|'protocol']===filters.value[key])
}))
const pageRows=computed(()=>filtered.value.slice((page.value-1)*5,page.value*5))
function deviceFilter(key:'manufacturer'|'type'|'protocol', label:string) {
  return singleFilter(label, [...new Set(props.devices.map(device=>device[key]))])
}
const columns=computed<PrimaryTableCol[]>(()=>[
  {colKey:'row-select',type:'multiple',width:54},
  {colKey:'model',title:'设备型号',width:174},
  {colKey:'manufacturer',title:'厂商',width:175,filter:deviceFilter('manufacturer','厂商')},
  {colKey:'type',title:'设备类型',width:175,filter:deviceFilter('type','设备类型')},
  {colKey:'protocol',title:'通信协议',width:174,filter:deviceFilter('protocol','通信协议')},
  {colKey:'firmware',title:'固件范围',width:174},
])
watch(()=>props.visible,open=>{
  if(open){staged.value=[...props.selected];keyword.value='';filters.value={};page.value=1}
})
watch([keyword,filters],()=>{page.value=1})
watch(()=>filtered.value.length,total=>{page.value=Math.min(page.value,Math.max(1,Math.ceil(total/5)))})
function changeSelection(keys:Array<string|number>){staged.value=keys.map(String)}
function close(){emit('update:visible',false)}
function confirm(){emit('confirm',[...staged.value]);close()}
</script>

<template>
  <t-dialog :visible="visible" header="选择适配设备" width="min(989px, 96vw)" placement="center" dialog-class-name="device-dialog" :close-on-overlay-click="false" @close="close">
    <div class="device-picker">
      <div class="device-picker-toolbar"><t-input v-model="keyword" placeholder="搜索设备名称" clearable aria-label="搜索设备名称"><template #suffix-icon><SearchIcon size="16px" /></template></t-input>
        <span>已选 {{ staged.length }} 项</span></div>
      <div class="device-picker-table"><t-table row-key="id" v-bind="compactFilters" :data="pageRows" :columns="columns" :selected-row-keys="staged" v-model:filter-value="filters" reserve-selected-row-on-paginate
        table-layout="fixed" empty="暂无匹配的设备" @select-change="changeSelection" /></div>
      <t-pagination v-model:current="page" :page-size="5" :total="filtered.length" :page-size-options="[]" :folded-max-page-btn="5" :max-page-btn="5" show-jumper :show-page-size="false" />
    </div>
    <template #footer><t-button variant="outline" @click="close">取消</t-button><t-button theme="primary" @click="confirm">确认选择</t-button></template>
  </t-dialog>
</template>

<style scoped>
.device-picker{padding:24px 32px;min-width:0}.device-picker-toolbar{display:flex;align-items:center;justify-content:space-between;height:32px;margin-bottom:12px}
.device-picker-toolbar .t-input__wrap{width:240px}.device-picker-toolbar span{color:var(--td-text-color-placeholder)}
.device-picker-table{height:348px;overflow:hidden;border:1px solid var(--td-component-stroke);border-radius:3px}
.device-picker-table :deep(.t-table){width:100%}.device-picker-table :deep(.t-table th){height:47px;background:#f5f7f9;color:var(--td-text-color-placeholder);font-weight:400}
.device-picker-table :deep(.t-table td){height:60px}.device-picker-table :deep(.t-table th),.device-picker-table :deep(.t-table td){padding:0 20px;border-right:1px solid var(--td-component-stroke);white-space:nowrap}
.device-picker-table :deep(.t-table th:first-child),.device-picker-table :deep(.t-table td:first-child){padding:0 18px}.device-picker-table :deep(.t-table th:last-child),.device-picker-table :deep(.t-table td:last-child){border-right:0}
.device-picker :deep(.t-pagination){height:52px;overflow:auto;padding:10px 0 0;justify-content:flex-end}.device-picker :deep(.t-pagination__total){margin-right:auto;color:var(--td-text-color-secondary)}
:global(.device-dialog.t-dialog){padding:0}
:global(.device-dialog.t-dialog .t-dialog__header){height:56px;padding:0 32px;border-bottom:1px solid var(--td-component-stroke);margin:0}
:global(.device-dialog.t-dialog .t-dialog__body){padding:0;max-height:calc(100dvh - 160px);overflow:auto}
:global(.device-dialog.t-dialog .t-dialog__footer){height:56px;padding:11px 32px;border-top:1px solid var(--td-component-stroke);margin:0}
@media(max-width:1000px){.device-picker-table{overflow-x:auto}.device-picker-table :deep(.t-table){min-width:925px}}
@media(max-width:700px){.device-picker{padding:12px}.device-picker-toolbar .t-input__wrap{width:60%}}
</style>
