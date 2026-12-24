<script setup lang="ts">
import { sampleMode } from '../api/http'
import {
  Alert as TAlert, Button as TButton, Dialog as TDialog,
  Dropdown as TDropdown, DropdownItem as TDropdownItem, DropdownMenu as TDropdownMenu,
  Form as TForm, FormItem as TFormItem, Input as TInput, Link as TLink,
  Pagination as TPagination, Popup as TPopup, Select as TSelect, Table as TTable, Tag as TTag,
  Textarea as TTextarea, Tooltip as TTooltip, MessagePlugin, type PrimaryTableCol,
} from 'tdesign-vue-next'
import { computed, onActivated, onDeactivated, reactive, ref, watch } from 'vue'
import { AddIcon, AdjustmentIcon, ChevronDownIcon, SearchIcon, Setting1Icon } from 'tdesign-icons-vue-next'
import { isAxiosError } from 'axios'
import { currentUser } from '../api/auth'
import { useRouter } from 'vue-router'
import CatalogTree from '../components/CatalogTree.vue'
import { compactFilters, singleFilter } from '../components/tableFilters'
import { useListScroll } from '../composables/useListScroll'
import { getCatalog, changeComponent, saveComponent } from '../api/catalog'
import { sources, systems, architectures, states, type Catalog, type CatalogAsset, type ComponentInput, type AssetAction } from '../api/catalogTypes'
import linux from '../assets/linux.svg'
import windows from '../assets/windows.svg'

const catalog = ref<Catalog>({categories:[],items:[]})
const router = useRouter()
const loading = ref(false), error = ref('')
const scope = ref('all'), category = ref(''), keyword = ref('')
const source = ref(''), system = ref(''), state = ref(''), arch = ref('')
const current = ref(1), pageSize = ref(10)
const filterOpen = ref(false), columnsOpen = ref(false)
const labels = { all:'组件总数', enabled:'已启用', mine:'我维护的', draft:'草稿版本', trash:'回收站' }
const summary = computed(() => {
  const live = catalog.value.items.filter(row=>!row.trashed)
  return { all: live, enabled: live.filter(row=>row.status==='已启用'), mine: live.filter(row=>row.owner===currentUser.value?.displayName), draft:live.filter(row=>row.draft), trash:catalog.value.items.filter(row=>row.trashed) }
})
type Scope = keyof typeof labels
// 分类计数跟随工具栏条件，但不受当前选中的分类限制。
const matchingRows = computed(() => {
  const term = keyword.value.trim().toLowerCase()
  return summary.value[scope.value as Scope].filter(row=>
    (!source.value || row.source===source.value) && (!system.value || row.os===system.value) &&
    (!state.value || row.status===state.value) && (!arch.value || row.arch===arch.value) &&
    (!term || [row.name,row.identifier,row.description].some(text=>text.toLowerCase().includes(term))))
})
const counts = computed(() => {
  const result:Record<string,number>={}
  for (const item of matchingRows.value) result[item.category]=(result[item.category]||0)+1
  return result
})
const filtered = computed(() => {
  if (!category.value) return matchingRows.value
  const group = catalog.value.categories.find(item=>item.label===category.value)
  return matchingRows.value.filter(row=>row.category===category.value || group?.children.includes(row.category))
})
const pageRows = computed(() => filtered.value.slice((current.value-1)*pageSize.value,current.value*pageSize.value))
const filters = [scope,category,keyword,source,system,state,arch,pageSize]
const listRoot = useListScroll('.catalog-table .t-table__content', [...filters,current], '.tree-scroll')
watch(filters,()=>{current.value=1},{flush:'sync'})
watch(()=>filtered.value.length,total=>{current.value=Math.min(current.value,Math.max(1,Math.ceil(total/pageSize.value)))})
function options(items: readonly string[], all?: string) {
  const result=items.map(value=>({label:value,value}))
  return all ? [{label:all,value:''},...result] : result
}
function resetFilters() { source.value='';system.value='';state.value='';arch.value='';keyword.value='';category.value='' }
function setScope(key: Scope) { resetFilters(); scope.value=key; current.value=1 }
function searchGlobal(term:string) { keyword.value=term }
defineExpose({searchGlobal,keyword})

const columns: PrimaryTableCol[] = [
  {colKey:'name',title:'组件名称',width:222,filter:singleFilter('组件来源',sources,'全部来源')},
  {colKey:'os',title:'操作系统',width:171,filter:singleFilter('操作系统',systems)},
  {colKey:'status',title:'状态',width:106,filter:singleFilter('状态',states)},
  {colKey:'version',title:'激活版本',width:146,ellipsis:true}, {colKey:'config',title:'配置摘要',width:166,ellipsis:true},
  {colKey:'arch',title:'运行架构',width:128,filter:singleFilter('运行架构',architectures)},
  {colKey:'updated',title:'更新时间',width:179}, {colKey:'owner',title:'负责人',width:120}, {colKey:'description',title:'组件说明',width:170,ellipsis:true},
  {colKey:'ops',title:'操作',width:156,fixed:'right'},
]
// 来源标记位于名称列。表头和筛选弹层共用条件，表格外不重复展示已选值。
const tableFilters = computed<Record<string,string>>(() => ({name:source.value,os:system.value,status:state.value,arch:arch.value}))
function tableFilter(values:Record<string,unknown>) {
  source.value=String(values.name||'')
  system.value=String(values.os||'')
  state.value=String(values.status||'')
  arch.value=String(values.arch||'')
}
const columnKeys = columns.map(col=>String(col.colKey))
const visible = ref([...columnKeys])
// 始终保留名称、操作和正在筛选的列，避免隐藏唯一的条件标记。
const columnController = computed(() => ({
  hideTriggerButton:true,
  fields:columnKeys.filter(key=>key!=='name' && key!=='ops' && !tableFilters.value[key]),
  dialogProps:{header:'列设置'},
}))
watch(tableFilters, values => {
  for(const [key,value] of Object.entries(values)) {
    if(value && !visible.value.includes(key)) visible.value = [...visible.value, key]
  }
})
const tag = { 项目自研:'自', 平台内置:'内', 第三方:'三' }
const tagClass = { 项目自研:'self', 平台内置:'builtin', 第三方:'third' }
const stateClass = { 已启用:'enabled', 待激活:'pending', 已停用:'stopped', 草稿:'draft' }

let request: AbortController | undefined
async function load() {
  request?.abort()
  const active=new AbortController()
  request=active;loading.value=true;error.value=''
  try { const result=await getCatalog(active.signal);if(!active.signal.aborted) catalog.value=result }
  catch { if(!active.signal.aborted) error.value='组件列表加载失败' }
  finally { if(!active.signal.aborted) loading.value=false }
}
onActivated(load)
onDeactivated(()=>request?.abort())
function openDetail(row: CatalogAsset) { void router.push({name:'component-detail',params:{id:row.id}}) }
const editing = ref(false), editId = ref(''), saving = ref(false), formError = ref('')
const form=reactive<ComponentInput>({name:'',identifier:'',description:'',category:'',os:systems[0],arch:architectures[0]})
function edit(row?:CatalogAsset) {
  editId.value=row?.id||'';formError.value=''
  Object.assign(form,{name:row?.name||'',identifier:row?.identifier||'',description:row?.description||'',category:row?.category||catalog.value.categories[0]?.children[0]||'',os:row?.os||systems[0],arch:row?.arch||architectures[0]})
  editing.value=true
}
function message(e:unknown) { return isAxiosError(e) ? String(e.response?.data?.message || '请求失败，请重试') : '请求失败，请重试' }
async function save() {
  if(saving.value) return
  if(!form.name.trim() || !/^[a-zA-Z0-9][a-zA-Z0-9._-]*$/.test(form.identifier)) { formError.value='请填写组件名称，标识可使用字母、数字、点、下划线或连字符';return }
  saving.value=true
  try {
    await saveComponent({...form},editId.value||undefined);editing.value=false
    if(!editId.value) { setScope('draft');resetFilters();current.value=1 }
    await load();void MessagePlugin.success(editId.value?'已保存修改':'已创建草稿组件')
  } catch(e){ formError.value=message(e) } finally { saving.value=false }
}
const pending=ref<{row:CatalogAsset;action:AssetAction}>()
const actionLabels={enable:'启用',disable:'停用',trash:'移入回收站',restore:'恢复'}
async function execute() {
  if(!pending.value||saving.value) return
  saving.value=true
  try { const {row,action}=pending.value;await changeComponent(row.id,action);pending.value=undefined;await load();void MessagePlugin.success('操作成功') }
  catch(e){void MessagePlugin.error(message(e))} finally{saving.value=false}
}
</script>
<template>
  <section ref="listRoot" class="catalog-page">
    <div class="catalog-head"><h1>组件列表</h1><div class="create-split" role="group" aria-label="新建组件与选项">
      <t-button theme="primary" :disabled="sampleMode" @click="router.push({name:'component-create'})"><template #icon><AddIcon /></template>新建组件</t-button>
      <t-dropdown trigger="click" :options="[{content:'查看草稿组件',value:'draft'}]" @click="setScope('draft')">
        <t-button theme="primary" shape="square" aria-label="新建选项" aria-haspopup="menu"><ChevronDownIcon /></t-button>
      </t-dropdown>
    </div></div>
    <section class="summary catalog-summary" aria-label="组件范围"><button v-for="(label,key) in labels" :key="key" :aria-pressed="scope===key" @click="setScope(key)">
      <span class="stat"><strong>{{ summary[key].length }}</strong><span>个</span></span><span>{{ label }}</span></button></section>
    <div class="toolbar catalog-toolbar">
      <t-input v-model="keyword" class="catalog-query" placeholder="请输入组件名称/标识/说明" clearable><template #suffix-icon><SearchIcon /></template></t-input>
      <t-popup v-model:visible="filterOpen" trigger="click" placement="bottom-left"><t-button variant="outline"><template #icon><AdjustmentIcon /></template>筛选</t-button>
        <template #content><div class="filters">
          <label>组件来源<t-select v-model="source" :options="options(sources,'全部来源')" aria-label="来源" /></label>
          <label>操作系统<t-select v-model="system" :options="options(systems,'全部操作系统')" aria-label="操作系统" /></label>
          <label>状态<t-select v-model="state" :options="options(states,'全部状态')" aria-label="状态" /></label>
          <label>运行架构<t-select v-model="arch" :options="options(architectures,'全部架构')" aria-label="运行架构" /></label>
          <t-link theme="primary" @click="resetFilters();filterOpen=false">清空筛选</t-link>
        </div></template>
      </t-popup>
      <t-button class="column-settings" variant="outline" @click="columnsOpen=true"><template #icon><Setting1Icon /></template>列设置</t-button>
    </div>
    <t-alert v-if="error" theme="error" :message="error"><template #operation><t-link @click="load">重试</t-link></template></t-alert>
    <div class="catalog-body">
      <CatalogTree v-model="category" :categories="catalog.categories" :counts="counts" :total="matchingRows.length" />
      <div class="catalog-results">
        <div class="catalog-table"><t-table row-key="id" :data="pageRows" :columns="columns" :loading="loading" table-layout="fixed" height="100%" empty="暂无匹配的组件"
          v-bind="compactFilters" :filter-value="tableFilters" @filter-change="tableFilter"
          :column-controller="columnController" v-model:column-controller-visible="columnsOpen" v-model:display-columns="visible">
          <template #name="{row}"><div class="asset-identity"><t-tooltip :content="row.source"><span class="source-tag" :class="tagClass[row.source as keyof typeof tag]">{{ tag[row.source as keyof typeof tag] }}</span></t-tooltip>
            <div><button class="asset-name" :title="row.name" @click="openDetail(row)">{{ row.name }}</button><small :title="row.identifier">{{ row.identifier }}</small></div></div></template>
          <template #os="{row}"><div class="os-cell" :title="row.os"><img :src="row.os.startsWith('Windows') ? windows : linux" width="16" height="16" alt="" /><span>{{ row.os }}</span></div></template>
          <template #status="{row}"><span class="asset-state"><i :class="stateClass[row.status as keyof typeof stateClass]" />{{ row.status }}</span></template>
          <template #version="{row}"><span :class="{'no-version':!row.version}">{{ row.version||'暂无激活版本' }}</span></template>
          <template #arch="{row}"><t-tag variant="light">{{ row.arch }}</t-tag></template>
          <template #ops="{row}"><div class="table-actions">
            <t-button variant="text" theme="primary" size="small" @click="openDetail(row)">详情</t-button>
            <t-button v-if="row.trashed" variant="text" theme="primary" size="small" :disabled="sampleMode || row.source==='平台内置'" @click="pending={row,action:'restore'}">恢复</t-button>
            <template v-else>
              <t-button variant="text" theme="primary" size="small" :disabled="sampleMode || row.source==='平台内置'" @click="edit(row)">编辑</t-button>
              <t-dropdown trigger="click" placement="bottom-right" :disabled="sampleMode || row.source==='平台内置'">
                <t-button variant="text" theme="primary" size="small" aria-haspopup="menu" :disabled="sampleMode || row.source==='平台内置'">更多</t-button>
                <template #dropdown><t-dropdown-menu><t-dropdown-item v-if="['已启用','已停用'].includes(row.status)" @click="pending={row,action:row.status==='已启用'?'disable':'enable'}">{{ row.status==='已启用'?'停用':'启用' }}</t-dropdown-item><t-dropdown-item @click="pending={row,action:'trash'}">移入回收站</t-dropdown-item></t-dropdown-menu></template>
              </t-dropdown>
            </template></div></template>
        </t-table></div>
        <t-pagination v-model:current="current" v-model:page-size="pageSize" :total="filtered.length" :page-size-options="[10,20,50]" show-jumper show-page-number />
      </div>
    </div>
    <t-dialog v-model:visible="editing" :header="editId?'编辑组件':'新建组件'" :confirm-btn="{content:editId?'保存':'创建草稿',loading:saving}" @confirm="save">
      <t-form class="asset-form" label-align="left" :label-width="90">
        <t-form-item label="组件名称" required-mark><t-input v-model="form.name" /></t-form-item><t-form-item label="系统标识" required-mark><t-input v-model="form.identifier" /></t-form-item>
        <t-form-item label="能力分类"><t-select v-model="form.category" :options="options(catalog.categories.flatMap(group=>group.children))" filterable /></t-form-item>
        <t-form-item label="操作系统"><t-select v-model="form.os" :options="options(systems)" /></t-form-item><t-form-item label="运行架构"><t-select v-model="form.arch" :options="options(architectures)" /></t-form-item>
        <t-form-item label="组件说明"><t-textarea v-model="form.description" /></t-form-item><t-alert v-if="formError" theme="error" :message="formError" />
      </t-form>
    </t-dialog>
    <t-dialog :visible="!!pending" :header="pending && actionLabels[pending.action]" :confirm-btn="{content:'确认',loading:saving}" @close="!saving && (pending=undefined)" @confirm="execute">确认对「{{ pending?.row.name }}」（{{ pending?.row.identifier }}）执行{{ pending && actionLabels[pending.action] }}？</t-dialog>
  </section>
</template>

<style scoped>
.catalog-page { display:flex; flex-direction:column; height:100%; min-height:0; }
.catalog-head { display:flex; align-items:center; justify-content:space-between; margin-bottom:24px; }
.catalog-head h1 { margin:0; font-size:20px; line-height:28px; }
.create-split { display:inline-flex; }
.create-split .t-button:first-child { border-top-right-radius:0; border-bottom-right-radius:0; }
.create-split .t-button:last-child { border-top-left-radius:0; border-bottom-left-radius:0; }
.create-split .t-button:last-child::before { content:''; position:absolute; left:0; width:1px; height:50%; background:#ffffff65; }
.catalog-summary { overflow-x:auto; }
.catalog-summary button { display:grid; gap:4px; text-align:left; padding:0; border:0; background:transparent; color:inherit; line-height:22px; white-space:nowrap; }
.catalog-summary button:first-child { min-width:64px; }
.catalog-summary button[aria-pressed="true"],.catalog-summary button:hover { color:var(--td-brand-color); }
.catalog-toolbar { flex:none; }
.catalog-toolbar .catalog-query { width:320px; }
.catalog-toolbar .column-settings { margin-left:auto; }
.catalog-body { display:flex; gap:8px; flex:1; min-height:0; }
.catalog-results { min-width:0; display:flex; flex-direction:column; flex:1; }
.catalog-table { min-height:0; flex:1; border:1px solid var(--td-component-stroke); border-radius:3px; overflow:hidden; }
.catalog-table :deep(.t-table) { height:100%; }
.catalog-table :deep(.t-table__content) { scrollbar-width:thin; }
.catalog-table :deep(th),.catalog-table :deep(td) { padding:0 19px; white-space:nowrap; }
.catalog-table :deep(th) { height:47px; background:#f5f7f9; color:var(--td-text-color-secondary); font-weight:400; border-right:1px solid var(--td-component-stroke); }
.catalog-table :deep(td) { height:60px; }
.asset-identity,.os-cell,.asset-state { display:flex; align-items:center; }
.asset-identity { gap:12px; }
.asset-identity > div { min-width:0; }
.asset-name,.asset-identity small,.os-cell span { display:block; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
.asset-name { padding:0; border:0; background:transparent; color:inherit; font-weight:600; max-width:100%; }
.asset-name:hover { color:var(--td-brand-color); }
.asset-identity small { color:var(--td-text-color-secondary); font-size:12px; line-height:20px; }
.source-tag { flex:none; width:24px; height:24px; border-radius:3px; display:grid; place-items:center; font-size:12px; }
.source-tag.self { color:#00828b; background:#e4f4f4; }
.source-tag.builtin { color:#7455be; background:#f0ebfa; }
.source-tag.third { color:#a67925; background:#f6f1e5; }
.os-cell,.asset-state { gap:8px; }
.os-cell img { flex:none; }
.asset-state i { width:8px; height:8px; border-radius:50%; }
.enabled { background:var(--td-success-color); }.pending { background:#ff9944; }.stopped { background:var(--td-error-color); }.draft { background:#c4c4c4; }
.no-version {color:var(--td-text-color-secondary);}
.catalog-table .t-tag { border:none; padding:0 12px; height:30px; }
.catalog-results :deep(.t-pagination) { min-height:56px; flex:none; padding:8px 8px 4px 19px; }
.catalog-details { display:grid; grid-template-columns:84px 1fr; gap:16px; margin:0; }.catalog-details dt { color:var(--td-text-color-secondary); }.catalog-details dd { margin:0; overflow-wrap:anywhere; }
@media(max-width:1120px) { .catalog-results :deep(.t-pagination) { overflow:auto; } }
@media(max-width:760px) { .catalog-body { flex-direction:column; }.catalog-body :deep(.catalog-tree) { width:100%; max-height:172px; }.catalog-page { min-height:900px; }.catalog-summary { display:grid; } }
@media(max-width:760px){
  .catalog-body :deep(.catalog-tree.closed) { width:100%; }
  .catalog-results { min-height:320px; }
  .catalog-toolbar .catalog-query { width:100%; }
  .catalog-toolbar .column-settings { margin-left:0; }
  .catalog-head h1 { white-space:nowrap; }
  .catalog-summary { gap:22px; }
  .catalog-table :deep(.t-table__cell--fixed-right) { position:static; }
}
</style>
