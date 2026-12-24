<script setup lang="ts">
import { sampleMode } from '../api/http'
import {
  Alert as TAlert, Button as TButton, Dialog as TDialog, Empty as TEmpty, Form as TForm,
  FormItem as TFormItem, Input as TInput, InputNumber as TInputNumber, Link as TLink,
  Loading as TLoading, Radio as TRadio, RadioGroup as TRadioGroup, Select as TSelect, TabPanel as TTabPanel,
  Table as TTable, Tabs as TTabs, Tag as TTag, Textarea as TTextarea, MessagePlugin,
} from 'tdesign-vue-next'
import { computed, onBeforeUnmount, reactive, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { Delete1Icon, Edit2Icon, EllipsisIcon, SystemSumIcon, UserSettingFilledIcon } from 'tdesign-icons-vue-next'
import { isAxiosError } from 'axios'
import DetailHeader from '../components/DetailHeader.vue'
import { layoutNodes, nodeKinds } from '../components/chainLayout'
import { changeChain, getChainDetail, updateChainDetail, updateChainTopology, type Chain, type ChainDetailInput, type ChainNode } from '../api/chains'

const route=useRoute(),router=useRouter()
const id=computed(()=>String(route.params.id))
const detail=ref<Chain>(),loading=ref(false),error=ref(''),tab=ref('topology')
const selectedNode=ref<number>(),editOpen=ref(false),topologyOpen=ref(false),deleteOpen=ref(false),deployOpen=ref(false),saving=ref(false),formError=ref('')
const basic=reactive<ChainDetailInput>({name:'',description:'',public:false,tags:[],autoRebuild:0})
const tagsText=ref('')
const topologyNodes=ref<ChainNode[]>([])
let request:AbortController|undefined
const visibleNodes = computed(() => layoutNodes(detail.value?.nodes || []))
const canvasHeight = computed(() => Math.max(490, 122 + Math.ceil(visibleNodes.value.length / 3) * 164))
const activeNode=computed(()=>selectedNode.value===undefined?undefined:detail.value?.nodes[selectedNode.value])
function message(e:unknown){return isAxiosError(e)?String(e.response?.data?.message||'请求失败，请重试'):'请求失败，请重试'}
async function load(){
  request?.abort();const active=new AbortController();request=active;loading.value=true;error.value=''
  try{const result=await getChainDetail(id.value,active.signal);if(!active.signal.aborted){detail.value=result;selectedNode.value=undefined}}
  catch(e){if(!active.signal.aborted){detail.value=undefined;error.value=message(e)}}
  finally{if(!active.signal.aborted)loading.value=false}
}
watch(id,()=>{tab.value='topology';void load()},{immediate:true})
onBeforeUnmount(()=>request?.abort())
function goBack(){
  const previous=router.options.history.state.back
  if(typeof previous==='string' && previous.split('?')[0]==='/chains')router.back()
  else void router.replace({name:'chains'})
}
function editBasic(){
  if(!detail.value)return
  Object.assign(basic,{name:detail.value.name,description:detail.value.description,public:detail.value.public,tags:[...detail.value.tags],autoRebuild:detail.value.autoRebuild||0})
  tagsText.value=detail.value.tags.join('、')
  formError.value='';editOpen.value=true
}
async function saveBasic(){
  if(!detail.value||saving.value)return
  if(!basic.name.trim()){formError.value='请填写链路名称';return}
  saving.value=true;formError.value=''
  try{detail.value=await updateChainDetail(id.value,{...basic,tags:tagsText.value.split(/[、,，]/).map(tag=>tag.trim()).filter(Boolean)});editOpen.value=false;void MessagePlugin.success('基本信息已保存')}
  catch(e){formError.value=message(e)}finally{saving.value=false}
}
function editTopology(){if(!detail.value)return;topologyNodes.value=detail.value.nodes.map(node=>({...node}));formError.value='';topologyOpen.value=true}
async function saveTopology(){
  if(!detail.value||saving.value)return
  if(!topologyNodes.value.length){formError.value='请至少添加一个节点';return}
  const index=topologyNodes.value.findIndex(node=>!node.label.trim()||!node.input.trim()||!node.output.trim())
  if(index!==-1){
    formError.value=`请补全第 ${index+1} 个节点的名称、输入端口和输出端口`
    return
  }
  saving.value=true;formError.value=''
  try{detail.value=await updateChainTopology(id.value,topologyNodes.value);topologyOpen.value=false;selectedNode.value=undefined;void MessagePlugin.success('拓扑节点已保存')}
  catch(e){formError.value=message(e)}finally{saving.value=false}
}
async function removeChain(){
  if(!detail.value||saving.value)return
  saving.value=true
  try{await changeChain(id.value,'trash');deleteOpen.value=false;void MessagePlugin.success('链路已移入回收站');goBack()}
  catch(e){void MessagePlugin.error(message(e))}finally{saving.value=false}
}

</script>

<template>
  <section class="chain-detail-page" aria-label="链路详情">
    <t-loading :loading="loading && !detail" size="small" class="detail-loader">
      <DetailHeader v-if="detail || error" parent-label="链路仓库" :title="detail?.name ?? '链路详情'"
        :identifier="detail && 'ID：' + detail.identifier" @back="goBack">
        <template v-if="detail" #actions>
          <t-button theme="primary" :disabled="sampleMode || detail.trashed" @click="deployOpen=true"><template #icon><SystemSumIcon /></template>立即部署</t-button>
          <t-button variant="outline" :disabled="sampleMode || detail.trashed" @click="deleteOpen=true"><template #icon><Delete1Icon /></template>删除链路</t-button>
        </template>
      </DetailHeader>
      <t-alert v-if="error" theme="error" :message="error" class="detail-error"><template #operation><t-link @click="load">重试</t-link></template></t-alert>
      <template v-if="detail">
        <div class="detail-content">
          <section class="basic-info" aria-labelledby="basic-title">
            <div class="section-heading"><h2 id="basic-title">基本信息</h2><t-button variant="text" shape="square" size="small" aria-label="编辑基本信息" :disabled="sampleMode || detail.trashed" @click="editBasic"><Edit2Icon size="16px" /></t-button></div>
            <div class="basic-grid">
              <dl><div><dt>公开范围</dt><dd>{{ detail.public?'公开':'私有' }}</dd></div><div><dt>自动重构</dt><dd>{{ detail.autoRebuild||0 }}</dd></div></dl>
              <dl><div><dt>创建时间</dt><dd>{{ detail.createdAt||'—' }}</dd></div><div><dt>更新时间</dt><dd>{{ detail.updatedAt||detail.updated }}</dd></div></dl>
              <dl><div><dt>创建人</dt><dd class="person"><UserSettingFilledIcon size="16px" />{{ detail.owner||'—' }}</dd></div><div><dt>更新人</dt><dd class="person"><UserSettingFilledIcon size="16px" />{{ detail.updatedBy||detail.owner||'—' }}</dd></div></dl>
            </div>
            <dl class="basic-tags"><dt>链路标签</dt><dd><t-tag v-for="tag in new Set(detail.tags)" :key="tag" size="small" variant="light">{{ tag }}</t-tag><span v-if="!detail.tags.length">—</span></dd></dl>
            <dl class="basic-description"><dt>链路说明</dt><dd>{{ detail.description||'—' }}</dd></dl>
          </section>
          <t-tabs v-model:value="tab" class="detail-tabs">
            <t-tab-panel value="topology" label="拓扑结构" />
            <t-tab-panel value="affinity" label="亲和性策略" />
            <t-tab-panel value="deployment" label="部署策略" />
            <t-tab-panel value="history" label="变更记录" />
          </t-tabs>
          <section v-if="tab==='topology'" class="topology-layout" aria-label="拓扑结构">
            <div class="topology-scroll">
              <div class="topology-canvas" :style="{minHeight:canvasHeight+'px'}">
                <span class="topology-order">{{ visibleNodes.length ? '按节点顺序预览' : '暂无节点，点击编辑添加' }}</span>
                <t-button class="topology-edit" size="small" variant="text" :disabled="sampleMode || detail.trashed" @click="editTopology"><template #icon><Edit2Icon /></template>编辑</t-button>
                <svg class="connections" width="994" :height="canvasHeight" aria-hidden="true">
                  <g v-for="node in visibleNodes" :key="node.index">
                    <path v-if="node.path" :d="node.path" fill="none" stroke="var(--td-brand-color)" stroke-width="1.5"/>
                  </g>
                </svg>
                <article v-for="node in visibleNodes" :key="node.index" class="topology-node" :class="[{selected:selectedNode===node.index},'kind-'+node.kind]" :style="{left:node.x+'px',top:node.y+'px',height:'100px'}">
                  <button type="button" class="node-select" :aria-label="`查看${node.label}的组件信息`" :aria-pressed="selectedNode===node.index" @click="selectedNode=node.index">
                    <span class="node-head"><span class="kind-icon">{{ nodeKinds[node.kind] }}</span><span class="node-name" :title="node.label">{{ node.label }}</span><EllipsisIcon size="16px" /></span>
                    <span class="node-ports">
                      <span class="port-column"><small>输入</small><span :title="node.input">{{ node.input }}</span></span>
                      <span class="port-column"><small>输出</small><span :title="node.output">{{ node.output }}</span></span>
                    </span>
                  </button>
                </article>
              </div>
            </div>
            <aside class="node-info" aria-label="组件信息"><h2>组件信息</h2><dl v-if="activeNode"><dt>组件名称</dt><dd>{{ activeNode.label }}</dd><dt>输入端口</dt><dd>{{ activeNode.input }}</dd><dt>输出端口</dt><dd>{{ activeNode.output }}</dd></dl><p v-else>选择节点查看端口信息</p></aside>
          </section>
          <section v-else-if="tab==='history'" class="other-tab">
            <t-table row-key="id" :data="detail.events || []" :columns="[{colKey:'action',title:'操作内容'},{colKey:'operator',title:'操作人'},{colKey:'at',title:'操作时间'}]" empty="暂无变更记录" />
          </section>
          <section v-else class="other-tab"><t-empty :description="tab==='affinity'?'暂无亲和性策略':tab==='deployment'?'暂无部署策略':'暂无变更记录'" /></section>
        </div>
      </template>
    </t-loading>
    <t-dialog v-model:visible="editOpen" header="编辑基本信息" :confirm-btn="{content:'保存',loading:saving}" @confirm="saveBasic">
      <t-form label-align="left" :label-width="90"><t-form-item label="链路名称" required-mark><t-input v-model="basic.name" /></t-form-item><t-form-item label="公开范围"><t-radio-group v-model="basic.public"><t-radio :value="true">公开</t-radio><t-radio :value="false">私有</t-radio></t-radio-group></t-form-item><t-form-item label="自动重构"><t-input-number v-model="basic.autoRebuild" :min="0" /></t-form-item><t-form-item label="链路标签"><t-input v-model="tagsText" placeholder="以顿号分隔" /></t-form-item><t-form-item label="链路说明"><t-textarea v-model="basic.description" /></t-form-item><t-alert v-if="formError" theme="error" :message="formError" /></t-form>
    </t-dialog>
    <t-dialog v-model:visible="topologyOpen" header="编辑拓扑节点" width="min(760px,94vw)" :confirm-btn="{content:'保存',loading:saving}" @confirm="saveTopology">
      <div class="topology-form"><div v-for="(node,index) in topologyNodes" :key="index" class="topology-form-row"><t-select v-model="node.kind" :aria-label="'节点 '+(index+1)+' 类型'" :options="[{label:'采集',value:'capture'},{label:'清洗',value:'clean'},{label:'提取',value:'extract'},{label:'输出',value:'output'}]" /><t-input v-model="node.label" placeholder="节点名称" /><t-input v-model="node.input" placeholder="输入端口" /><t-input v-model="node.output" placeholder="输出端口" /><t-button variant="text" shape="square" aria-label="移除节点" :disabled="topologyNodes.length===1" @click="topologyNodes.splice(index,1)"><Delete1Icon /></t-button></div><t-button variant="text" theme="primary" @click="topologyNodes.push({label:'',kind:'clean',input:'input_1',output:'output_1'})">添加节点</t-button><t-alert v-if="formError" theme="error" :message="formError" /></div>
    </t-dialog>
    <t-dialog v-model:visible="deleteOpen" header="删除链路" :confirm-btn="{content:'确认删除',theme:'danger',loading:saving}" @confirm="removeChain">确认将「{{ detail?.name }}」移入回收站？</t-dialog>
    <t-dialog v-model:visible="deployOpen" header="部署链路" :confirm-btn="null">「{{ detail?.name }}」尚未接入部署平台，当前仅支持编辑和保存链路。</t-dialog>
  </section>
</template>

<style scoped>
.chain-detail-page{margin:-24px calc(-1 * var(--page-side)) -12px;flex:1;min-height:0;overflow:auto;background:#fff;scrollbar-width:thin}
.detail-loader{min-height:100%;display:block}.detail-error{margin:24px 32px}
.section-heading,.person{display:flex;align-items:center}
.detail-content{padding:24px 31px 36px 32px}.basic-info{min-height:211px;padding:0 20px}.section-heading{height:28px;gap:4px}.section-heading h2,.node-info h2{margin:0;font-size:16px;line-height:28px;font-weight:600}.section-heading .t-button{color:var(--td-text-color-secondary)}
.basic-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));column-gap:30px;margin-top:24px}.basic-grid dl{display:grid;gap:24px;margin:0;min-width:0}.basic-grid dl>div,.basic-tags,.basic-description{display:grid;grid-template-columns:56px minmax(0,1fr);align-items:center;gap:60px;margin:0;min-width:0;line-height:22px}.basic-grid dl:last-child>div{grid-template-columns:42px minmax(0,1fr);gap:60px}
dt{color:var(--td-text-color-secondary)}dd{margin:0;min-width:0}.person{gap:8px;white-space:nowrap}.basic-tags{margin-top:24px}.basic-tags dd{display:flex;gap:8px}.basic-tags :deep(.t-tag){border:0;background:#f2f3f5;color:#8e8c99;font-size:13px;height:24px;padding:0 6px}.basic-description{margin-top:24px;align-items:start}.basic-description dd{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.detail-tabs{margin-top:20px}.detail-tabs :deep(.t-tabs__header),.detail-tabs :deep(.t-tabs__nav),.detail-tabs :deep(.t-tabs__nav-wrap),.detail-tabs :deep(.t-tabs__nav-item){height:44px}.detail-tabs :deep(.t-tabs__content){display:none}.detail-tabs :deep(.t-tabs__nav-item){min-width:0;padding:0 16px}
.topology-layout{display:flex;margin-top:24px;min-height:556px}.topology-scroll{flex:1;min-width:0;overflow:auto}.topology-canvas{position:relative;width:994px;min-height:556px;background-image:radial-gradient(#c1c5ca .8px,transparent 1px);background-size:22px 20px;background-position:0 0}
.topology-edit{position:absolute;top:21px;right:32px;z-index:1;color:#1d2129}.topology-node{position:absolute;width:240px;border:1px solid #f2f3f5;border-radius:4px;background:white;box-shadow:0 0 4px #0002}.topology-node.selected{border-color:var(--td-brand-color);box-shadow:0 0 0 1px var(--td-brand-color),0 0 4px #0002}
.node-select{width:100%;height:100%;padding:10px 11px;border:0;background:none;text-align:left;color:inherit;display:flex;flex-direction:column;gap:10px}.node-head{display:flex;align-items:center;gap:4px;height:24px;min-width:0}.node-head>.t-icon{margin-left:auto;color:#606266;flex:none}.node-name{white-space:nowrap;overflow:hidden;text-overflow:ellipsis;line-height:22px}.kind-icon{width:24px;height:24px;flex:none;border-radius:3px;background:#eee8ff;color:#795dac;display:grid;place-items:center;font-size:12px}.kind-clean .kind-icon{background:#e6f4f5;color:#0e6f76}.kind-extract .kind-icon{background:#f7f1e3;color:#7a5a16}.kind-output .kind-icon{background:#ebf3ff;color:#0052d9}
.node-ports{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:4px;width:100%;min-width:0}.port-column{display:flex;flex-direction:column;gap:4px;min-width:0}.port-column small{color:var(--td-text-color-secondary);font-size:12px;line-height:16px}.port-column>span{height:22px;line-height:22px;padding:0 4px;background:#f2f3f5;overflow:hidden;white-space:nowrap;font-size:12px}.port-column em{font-style:normal;color:var(--td-text-color-secondary);margin-right:2px}
.node-info{flex:none;width:333px;min-height:556px;background:#f7f7f9;padding:18px 32px;border-radius:3px}.node-info dl{display:grid;grid-template-columns:80px 1fr;gap:16px 8px;margin:24px 0}.node-info dt{color:var(--td-text-color-secondary)}.other-tab{min-height:556px;padding:48px;border:1px solid #eee}
.topology-form { display:grid; grid-template-columns:minmax(0,1fr); gap:12px; }
.topology-form > .t-button { justify-self:start; }
.topology-form-row { display:grid; grid-template-columns:100px minmax(0,1.4fr) repeat(2,minmax(0,1fr)) var(--td-comp-size-m); align-items:center; gap:8px; }
.topology-form-row :deep(.t-select__wrap) { width:100%; min-width:0; }
@media(max-width:1100px){.basic-grid{column-gap:16px}.topology-layout{overflow:auto}.node-info{width:280px}}
@media(max-width:760px){.detail-content{padding:20px 16px}.basic-info{height:auto;padding:0}.basic-grid{grid-template-columns:1fr;gap:16px}.basic-grid dl{gap:16px}.basic-tags,.basic-description{margin-top:16px}.topology-layout{flex-direction:column}.node-info{width:100%;min-height:160px}}
.basic-tags dd { flex-wrap:wrap; }
.basic-description dd { white-space:normal; overflow-wrap:anywhere; }
.node-info dd { overflow-wrap:anywhere; }
.node-info p, .topology-order { color:var(--td-text-color-secondary); }
.connections { position:absolute; inset:0; pointer-events:none; }
.topology-order { position:absolute; top:24px; left:32px; }
.node-head { width:100%; }
.port-column > span { text-overflow:ellipsis; }
@media(max-width:760px) {
  .topology-form-row { grid-template-columns:repeat(2,minmax(0,1fr)) var(--td-comp-size-m); }
  .topology-form-row > .t-button { grid-column:3; grid-row:1 / 3; }
  .topology-edit { right:auto; left:180px; }
  .other-tab { padding:12px; }
}
</style>
