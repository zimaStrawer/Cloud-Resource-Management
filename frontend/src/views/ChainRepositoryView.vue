<script setup lang="ts">
import { sampleMode } from '../api/http'
import {
  Alert as TAlert, Button as TButton, Dialog as TDialog, Dropdown as TDropdown,
  DropdownItem as TDropdownItem, DropdownMenu as TDropdownMenu, Empty as TEmpty, Form as TForm,
  FormItem as TFormItem, Input as TInput, Link as TLink, Loading as TLoading,
  Pagination as TPagination, RadioButton as TRadioButton, RadioGroup as TRadioGroup,
  Select as TSelect, Table as TTable, Tag as TTag, Textarea as TTextarea, MessagePlugin,
  type PrimaryTableCol,
} from 'tdesign-vue-next'
import { computed, onActivated, onDeactivated, reactive, ref, watch } from 'vue'
import { AddIcon, BulletpointIcon, FrameIcon, HttpsIcon, SearchIcon } from 'tdesign-icons-vue-next'
import { isAxiosError } from 'axios'
import { useRouter } from 'vue-router'
import ChainPreview from '../components/ChainPreview.vue'
import { compactFilters, singleFilter } from '../components/tableFilters'
import { useListScroll } from '../composables/useListScroll'
import { changeChain, createChain, getChains, type Chain, type ChainCatalog, type ChainInput } from '../api/chains'

type Scope='all'|'new'|'public'|'trash'
const catalog=ref<ChainCatalog>({items:[],newThisMonth:0,month:''})
const router=useRouter()
function openDetail(item:Chain){void router.push({name:'chain-detail',params:{id:item.id}})}
const loading=ref(false),error=ref(''),scope=ref<Scope>('all')
const scene=ref(''),object=ref(''),capability=ref(''),keyword=ref(''),sort=ref('recent'),layout=ref<'cards'|'table'>('cards')
const current=ref(1),pageSize=6
let request:AbortController|undefined
const live=computed(()=>catalog.value.items.filter(item=>!item.trashed))
const stats=computed(()=>({all:live.value.length,nodes:live.value.reduce((sum,item)=>sum+item.nodes.length,0),
  versions:live.value.reduce((sum,item)=>sum+item.versions,0),new:catalog.value.newThisMonth,
  public:live.value.filter(item=>item.public).length,trash:catalog.value.items.length-live.value.length}))
const choices = computed(() => {
  if (scope.value==='trash') return catalog.value.items.filter(item=>item.trashed)
  if (scope.value==='public') return live.value.filter(item=>item.public)
  if (scope.value==='new') return live.value.filter(item=>item.createdAt.startsWith(catalog.value.month+'-'))
  return live.value
})
function fieldChoices(key:'scene'|'object'|'capability', label:string) {
  return computed(() => {
    const values = [...new Set(choices.value.map(item=>item[key]))]
    return {
      options: [{label,value:''}, ...values.map(value=>({label:value,value}))],
      column: {colKey:key, title:label, minWidth:128, filter:singleFilter(label,values)},
    }
  })
}
const scenes = fieldChoices('scene','业务场景')
const objects = fieldChoices('object','数据对象')
const capabilities = fieldChoices('capability','处理能力')
const filtered=computed(()=>{
  const term=keyword.value.trim().toLowerCase()
  const rows=choices.value.filter(item=>{
    return (!scene.value||item.scene===scene.value)&&(!object.value||item.object===object.value)&&
      (!capability.value||item.capability===capability.value)&&
      (!term||[item.name,item.identifier,item.description,...item.tags,...item.nodes.map(node=>node.label)].some(text=>text.toLowerCase().includes(term)))
  })
  return rows.sort((a,b)=>sort.value==='name'?a.name.localeCompare(b.name,'zh-CN'):
    sort.value==='oldest'?a.updatedAt.localeCompare(b.updatedAt):
      b.updatedAt.localeCompare(a.updatedAt))
})
const pageRows=computed(()=>filtered.value.slice((current.value-1)*pageSize,current.value*pageSize))
function setScope(value:Scope){ scope.value=value; resetFilters(); current.value=1 }
function resetFilters(){ scene.value=''; object.value=''; capability.value=''; keyword.value='' }
const filters=[scope,scene,object,capability,keyword,sort]
const listRoot=useListScroll('.chain-card-scroll, .chain-table', [...filters,current])
watch(filters,()=>{current.value=1})
watch(()=>filtered.value.length,count=>{current.value=Math.min(current.value,Math.max(1,Math.ceil(count/pageSize)))})
function searchGlobal(term:string){keyword.value=term}
defineExpose({searchGlobal,keyword})
function message(e:unknown){return isAxiosError(e)?String(e.response?.data?.message||'请求失败，请重试'):'请求失败，请重试'}
// 页面加载时经 GET /api/chains 取得链路、节点和版本数，筛选与视图切换使用同一份响应。
async function load(){
  request?.abort()
  const active=new AbortController();request=active;loading.value=true;error.value=''
  try{const result=await getChains(active.signal);if(!active.signal.aborted)catalog.value=result}
  catch(e){if(!active.signal.aborted)error.value=message(e)}
  finally{if(!active.signal.aborted)loading.value=false}
}
onActivated(load)
onDeactivated(()=>request?.abort())

const createOpen=ref(false),saving=ref(false),formError=ref('')
const form=reactive<ChainInput>({name:'',identifier:'',description:'',scene:'故障诊断',object:'电机',capability:'振动分析'})
function openCreate(){Object.assign(form,{name:'',identifier:'',description:'',scene:'故障诊断',object:'电机',capability:'振动分析'});formError.value='';createOpen.value=true}
async function save(){
  if(saving.value)return
  if(!form.name.trim()){formError.value='请填写链路名称';return}
  if(!/^[a-zA-Z0-9][a-zA-Z0-9._-]*$/.test(form.identifier.trim())){formError.value='链路标识须以字母或数字开头，仅支持字母、数字、点、下划线和中划线';return}
  if(!form.scene.trim()||!form.object.trim()||!form.capability.trim()){formError.value='请填写业务场景、数据对象和处理能力';return}
  saving.value=true;formError.value=''
  // 新建表单字段由 POST /api/chains 生成仓库条目；成功后重新取数并显示新条目。
  try{await createChain({...form});createOpen.value=false;scope.value='all';resetFilters();sort.value='recent';current.value=1;await load();void MessagePlugin.success('链路已创建')}
  catch(e){formError.value=message(e)}finally{saving.value=false}
}
const pending=ref<{item:Chain;action:'trash'|'restore'}>()
async function confirmAction(){
  if(!pending.value||saving.value)return
  saving.value=true
    try{await changeChain(pending.value.item.id,pending.value.action);pending.value=undefined;await load();void MessagePlugin.success('操作成功')}
  catch(e){void MessagePlugin.error(message(e))}finally{saving.value=false}
}
const deployTarget=ref<Chain>()
function deploy(item:Chain){deployTarget.value=item}
// 卡片工具栏与表格漏斗使用同一份条件，切换视图不丢失已选项。
const tableFilters=computed(()=>({scene:scene.value,object:object.value,capability:capability.value}))
function filterChains(values: Record<string,unknown>) {
  scene.value=String(values.scene||'')
  object.value=String(values.object||'')
  capability.value=String(values.capability||'')
}
const columns=computed<PrimaryTableCol[]>(()=>[
  {colKey:'name',title:'链路名称',minWidth:230}, {colKey:'identifier',title:'标识',minWidth:150},
  scenes.value.column, objects.value.column, capabilities.value.column,
  {colKey:'nodes',title:'组件节点',width:105},
  {colKey:'updated',title:'更新时间',width:150},{colKey:'operation',title:'操作',width:186,fixed:'right'},
])
</script>
<template>
  <section ref="listRoot" class="chain-repository">
    <div class="chain-heading"><h1>链路仓库</h1><t-button :disabled="sampleMode" theme="primary" @click="openCreate"><template #icon><AddIcon /></template>新建链路</t-button></div>
    <section class="summary chain-summary" aria-label="链路统计">
      <button type="button" class="stat-item" :class="{'picked':scope==='all'}" :aria-pressed="scope==='all'" @click="setScope('all')"><span class="stat"><strong>{{ stats.all }}</strong><span>个</span></span><span>链路总数</span></button>
      <div class="stat-item"><span class="stat"><strong>{{ stats.nodes }}</strong><span>个</span></span><span>编排组件节点</span></div>
      <div class="stat-item"><span class="stat"><strong>{{ stats.versions }}</strong><span>个</span></span><span>累计版本</span></div>
      <button type="button" class="stat-item" :class="{'picked':scope==='new'}" :aria-pressed="scope==='new'" @click="setScope('new')"><span class="stat"><strong>{{ stats.new }}</strong><span>个</span></span><span>本月新增</span></button>
      <button type="button" class="stat-item" :class="{'picked':scope==='public'}" :aria-pressed="scope==='public'" @click="setScope('public')"><span class="stat"><strong>{{ stats.public }}</strong><span>个</span></span><span>公开链路</span></button>
      <button type="button" class="stat-item" :class="{'picked':scope==='trash'}" :aria-pressed="scope==='trash'" @click="setScope('trash')"><span class="stat"><strong>{{ stats.trash }}</strong><span>个</span></span><span>回收站</span></button>
    </section>
    <div class="chain-toolbar">
      <template v-if="layout==='cards'">
        <t-select v-model="scene" :options="scenes.options" placeholder="业务场景" aria-label="业务场景" />
        <t-select v-model="object" :options="objects.options" placeholder="数据对象" aria-label="数据对象" />
        <t-select v-model="capability" :options="capabilities.options" placeholder="处理能力" aria-label="处理能力" />
        <span class="toolbar-rule" />
      </template>
      <t-input v-model="keyword" class="chain-search" placeholder="搜索链路名称/标识/组件" clearable><template #suffix-icon><SearchIcon /></template></t-input>
      <div class="chain-view-controls"><t-select v-model="sort" :options="[{label:'最近更新',value:'recent'},{label:'最早更新',value:'oldest'},{label:'名称排序',value:'name'}]" aria-label="排序方式" variant="borderless" /><t-radio-group v-model="layout" theme="button" variant="outline" class="layout-switch"><t-radio-button value="cards"><FrameIcon />卡片</t-radio-button><t-radio-button value="table"><BulletpointIcon />表格</t-radio-button></t-radio-group></div>
    </div>
    <t-alert v-if="error" theme="error" :message="error"><template #operation><t-link @click="load">重试</t-link></template></t-alert>
    <div class="chain-results" :class="{'table-mode':layout==='table'}">
      <t-loading v-if="loading && !catalog.items.length && layout==='cards'" text="正在加载链路" />
      <div v-else-if="layout==='cards'" class="chain-card-scroll"><div class="chain-cards">
        <article v-for="item in pageRows" :key="item.id" class="chain-card" :aria-label="item.name" @click="openDetail(item)">
          <div class="chain-art"><ChainPreview :nodes="item.nodes" /></div>
          <div class="chain-card-title">
            <button type="button" :title="item.name">{{ item.name }}</button>
            <HttpsIcon v-if="!item.public" class="public-mark" size="14px" title="私有链路" />
            <small :title="item.identifier">{{ item.identifier }}</small>
          </div>
          <p class="chain-desc" :title="item.description">{{ item.description }}</p>
          <div class="chain-card-foot">
            <div class="chain-tags"><t-tag v-for="tag in new Set(item.tags)" :key="tag" variant="light">{{ tag }}</t-tag></div>
            <span :title="(item.owner?item.owner+' · ':'')+item.updated+' 更新'">{{ item.updated }} 更新</span>
          </div>
          <div class="chain-card-actions" @click.stop>
            <t-button :disabled="sampleMode" v-if="item.trashed" theme="primary" @click="pending={item,action:'restore'}">恢复链路</t-button>
            <template v-else>
              <t-button :disabled="sampleMode" class="chain-deploy" theme="primary" @click="deploy(item)">
                <template #icon><img src="../assets/chains/system-sum.svg" alt="" /></template>立即部署
              </t-button>
              <t-button class="chain-inspect" theme="primary" variant="outline" @click="openDetail(item)">
                <template #icon><img src="../assets/chains/browse.svg" alt="" /></template>查看详情
              </t-button>
              <t-dropdown :disabled="sampleMode" trigger="click" placement="bottom-right">
                <t-button :disabled="sampleMode" theme="primary" variant="text" shape="square" aria-label="更多操作">
                  <img src="../assets/chains/ellipsis.svg" alt="" />
                </t-button>
                <template #dropdown><t-dropdown-menu>
                  <t-dropdown-item @click="pending={item,action:'trash'}">移入回收站</t-dropdown-item>
                </t-dropdown-menu></template>
              </t-dropdown>
            </template>
          </div>
        </article>
      </div><t-empty v-if="!pageRows.length && !loading" description="暂无匹配的链路" /></div>
      <div v-else class="chain-table">
        <t-table row-key="id" v-bind="compactFilters" :filter-value="tableFilters" @filter-change="filterChains" :data="pageRows" :columns="columns" :loading="loading" table-layout="fixed" empty="暂无匹配的链路">
          <template #name="{row}"><t-link theme="primary" @click="openDetail(row)">{{ row.name }}</t-link></template>
          <template #nodes="{row}">{{ row.nodes.length }}</template>
          <template #operation="{row}">
            <div class="table-actions">
              <t-button variant="text" theme="primary" size="small" @click="openDetail(row)">详情</t-button>
              <t-button :disabled="sampleMode" v-if="row.trashed" variant="text" theme="primary" size="small" @click="pending={item:row,action:'restore'}">恢复</t-button>
              <template v-else>
                <t-button :disabled="sampleMode" variant="text" theme="primary" size="small" @click="deploy(row)">部署</t-button>
                <t-button :disabled="sampleMode" variant="text" theme="primary" size="small" @click="pending={item:row,action:'trash'}">删除</t-button>
              </template>
            </div>
          </template>
        </t-table>
      </div>
    </div>
    <footer class="chain-pagination"><span>共 {{ filtered.length }} 项数据</span><t-pagination v-model:current="current" :total="filtered.length" :page-size="pageSize" :show-page-size="false" :total-content="false" show-jumper show-page-number /></footer>
    <t-dialog v-model:visible="createOpen" header="新建链路" :confirm-btn="{content:'创建',loading:saving}" @confirm="save"><t-form label-align="left" :label-width="90"><t-form-item label="链路名称" required-mark><t-input v-model="form.name" /></t-form-item><t-form-item label="链路标识" required-mark><t-input v-model="form.identifier" placeholder="字母、数字、点、下划线或连字符" /></t-form-item><t-form-item label="业务场景" required-mark><t-input v-model="form.scene" /></t-form-item><t-form-item label="数据对象" required-mark><t-input v-model="form.object" /></t-form-item><t-form-item label="处理能力" required-mark><t-input v-model="form.capability" /></t-form-item><t-form-item label="链路说明"><t-textarea v-model="form.description" /></t-form-item><t-alert v-if="formError" theme="error" :message="formError" /></t-form></t-dialog>
    <t-dialog :visible="!!pending" :header="pending?.action==='trash'?'移入回收站':'恢复链路'" :confirm-btn="{content:'确认',loading:saving}" @close="!saving && (pending=undefined)" @confirm="confirmAction">
      确认{{ pending?.action==='trash'?'移入回收站':'恢复' }}「{{ pending?.item.name }}」（{{ pending?.item.identifier }}）？
    </t-dialog>
    <t-dialog :visible="!!deployTarget" header="部署链路" :confirm-btn="null" @close="deployTarget=undefined"><p>「{{ deployTarget?.name }}」尚未接入部署平台，当前仅支持编辑和保存链路。</p></t-dialog>
  </section>
</template>
<style scoped>
.chain-repository {height:100%;min-height:0;display:flex;flex-direction:column;}
.chain-heading {flex:none;display:flex;align-items:center;justify-content:space-between;margin-bottom:24px;}
.chain-heading h1 {font-size:20px;line-height:28px;margin:0;}
.chain-summary {min-height:108px;flex:none;justify-content:space-between;gap:12px;padding:23px 30px;margin-bottom:20px;overflow-x:auto;}
.chain-summary .stat-item {flex:none;min-width:64px;display:grid;gap:4px;align-content:center;line-height:22px;white-space:nowrap;background:transparent;border:0;padding:0;color:inherit;text-align:left;}
.chain-summary button:hover,.chain-summary button.picked {color:var(--td-brand-color);}
.chain-toolbar {display:flex;align-items:center;gap:12px;min-height:32px;flex-wrap:wrap;flex:none;margin-bottom:12px;}
.chain-toolbar :deep(.t-select__wrap) {width:116px;flex:none;}
.chain-toolbar :deep(.t-select__wrap:nth-child(3)) {width:116px;}
.toolbar-rule {width:1px;height:24px;background:var(--td-component-stroke);flex:none;}
.chain-search {width:240px;flex:none;}
.chain-view-controls {margin-left:auto;display:flex;align-items:center;gap:16px;}
.chain-view-controls :deep(.t-select__wrap) {width:116px;}
.chain-view-controls :deep(.layout-switch) {white-space:nowrap;}
.chain-view-controls :deep(.t-radio-button__label) {display:flex;align-items:center;gap:4px;}
.chain-results {min-height:0;flex:1;overflow:hidden;}
.chain-card-scroll {height:100%;overflow-y:auto;scrollbar-width:thin;}
.chain-cards {display:grid;grid-template-columns:repeat(auto-fill,minmax(min(340px,100%),1fr));gap:12px;}
.chain-card {height:318px;min-width:0;padding:15px;border:1px solid #e5e6eb;border-radius:4px;background:white;cursor:pointer;}
.chain-card:is(:hover,:focus-within) {border-color:var(--td-brand-color-hover);}
.chain-art {height:190px;position:relative;}
/* 两种页脚占同一行。直接切换 display，避免按钮的过渡延迟隐藏。 */
.chain-card-foot,.chain-card-actions {display:flex;align-items:center;height:32px;min-width:0;}
.chain-card-actions {gap:8px;}
@media (hover:hover) {
  .chain-card:not(:hover,:focus-within) .chain-card-actions,
  .chain-card:is(:hover,:focus-within) .chain-card-foot {display:none;}
}
.chain-card-actions :is(.chain-deploy,.chain-inspect) {flex:1 1 auto;min-width:0;gap:8px;}
.chain-card-actions .chain-deploy {border:0;}
.chain-card-actions .chain-inspect {color:var(--td-brand-color-hover);border-color:currentColor;}
.chain-card-actions .chain-inspect:hover {background:var(--td-brand-color-light);}
.chain-card-actions .t-button--shape-square {flex:none;}
.chain-card-actions img {display:block;}
.chain-card-title {display:flex;align-items:center;gap:10px;min-width:0;margin-top:8px;height:22px;}
.chain-card-title button {display:block;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;padding:0;border:0;background:transparent;color:#1d2129;font-size:16px;font-weight:600;}
.chain-card-title button:hover {color:var(--td-brand-color);}
.chain-card-title small {flex:none;margin-left:auto;max-width:40%;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;color:var(--td-text-color-secondary);font-size:12px;}
.public-mark {color:#8d8d8d;flex:none;}
.chain-desc {margin:4px 0 8px;line-height:22px;color:var(--td-text-color-secondary);white-space:nowrap;text-overflow:ellipsis;overflow:hidden;}
.chain-card-foot {justify-content:space-between;gap:10px;}
.chain-tags {display:flex;flex-wrap:wrap;gap:8px;min-width:0;max-height:24px;overflow:hidden;}
.chain-tags .t-tag {border:0;padding:0 6px;font-size:13px;flex:none;color:#8e8c99;background:#f6f6f6;}
.chain-card-foot > span {font-size:13px;color:var(--td-text-color-placeholder);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;flex:none;max-width:44%;}
.chain-table {height:100%;overflow:auto;border:1px solid var(--td-component-stroke);}
.chain-table :deep(.t-table th) {height:48px;background:#f5f7f9;}
.chain-table :deep(.t-table td) {height:60px;}
.chain-pagination {flex:none;min-height:44px;display:flex;align-items:center;justify-content:space-between;gap:12px;}
.chain-pagination > span {color:var(--td-text-color-secondary);white-space:nowrap;}
.chain-pagination :deep(.t-pagination) {padding:0;}
.chain-detail .chain-preview {margin-bottom:24px;}
.chain-detail dl {display:grid;grid-template-columns:96px 1fr;gap:16px;margin:0 0 28px;}
.chain-detail dt {color:var(--td-text-color-secondary);}
.chain-detail dd {margin:0;overflow-wrap:anywhere;}
@media(max-width:1160px){.chain-toolbar {flex-wrap:wrap;height:auto;}.chain-results {min-height:360px;}}
@media(max-width:800px){.chain-cards {grid-template-columns:1fr;}.chain-summary {justify-content:flex-start;}.chain-toolbar {gap:8px;}.chain-view-controls {margin-left:0;}.chain-pagination :deep(.t-pagination) {overflow:auto;}}
@media(max-width:760px){
  .chain-card { padding-inline:10px; }
  .chain-card-actions :is(.chain-deploy,.chain-inspect) { padding-inline:2px; }
  .chain-view-controls { flex-wrap:wrap; gap:8px; }
  .chain-pagination { overflow-x:auto; }
  .chain-toolbar .toolbar-rule { display:none; }
  .chain-summary { padding:12px 8px; }
  .chain-card-foot > span { max-width:48%; }
}
@media(hover:none){
  .chain-card { height:352px; }
  .chain-card-actions { margin-top:2px; }
}
</style>
