<script setup lang="ts">
import { sampleMode } from '../api/http'
import {
  Alert as TAlert, Button as TButton, Dialog as TDialog, Empty as TEmpty, Form as TForm,
  FormItem as TFormItem, Input as TInput, InputNumber as TInputNumber, Link as TLink,
  Loading as TLoading, Radio as TRadio, RadioGroup as TRadioGroup, Select as TSelect, Switch as TSwitch, TabPanel as TTabPanel,
  Table as TTable, Tabs as TTabs, Tag as TTag, Textarea as TTextarea, MessagePlugin,
} from 'tdesign-vue-next'
import { computed, onBeforeUnmount, reactive, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { AddIcon, CopyIcon, Delete1Icon, Edit2Icon, LinkIcon, StopCircleStrokeIcon, UserSettingFilledIcon } from 'tdesign-icons-vue-next'
import { isAxiosError } from 'axios'
import DetailHeader from '../components/DetailHeader.vue'
import { activateComponentVersion, changeComponent, createComponentVersion, getComponentDetail, saveComponent, updateComponentVersion } from '../api/catalog'
import { architectures, systems, type ComponentDetail, type ComponentInput, type ComponentVersion, type DataPort, type VersionInput } from '../api/catalogTypes'

const route=useRoute(), router=useRouter()
const id=computed(()=>String(route.params.id))
const detail=ref<ComponentDetail>()
const loading=ref(false),error=ref(''),selectedVersion=ref(''),tab=ref('configuration')
const currentVersion=computed(()=>detail.value?.versions.find(version=>version.id===selectedVersion.value))
// 方向键只切换正在查看的配置，不会调用激活版本接口。
function moveVersion(event: KeyboardEvent, step: number) {
  const current = (event.target as HTMLElement).closest('.version-row')
  if (!current) return
  const next = step > 0 ? current.nextElementSibling : current.previousElementSibling
  if (next instanceof HTMLElement && next.classList.contains('version-row')) {
    next.click()
    next.focus()
  }
}
const categoryPath=computed(()=>detail.value?.categoryPath || '—')
const editable=computed(()=>!sampleMode.value && !!detail.value && !detail.value.trashed && detail.value.source!=='平台内置')
let request: AbortController | undefined

// 路由中的组件 ID 进入 GET /api/components/:id，返回的版本和操作记录驱动当前页。
async function load(preferredVersion?:string) {
  request?.abort()
  const active=new AbortController()
  request=active;loading.value=true;error.value=''
  try {
    const result=await getComponentDetail(id.value,active.signal)
    if(active.signal.aborted)return
    detail.value=result
    selectedVersion.value=result.versions.some(version=>version.id===(preferredVersion||selectedVersion.value))
      ? preferredVersion||selectedVersion.value : result.versions.find(version=>version.name===result.version)?.id||result.versions[0]?.id||''
  } catch(e) { if(!active.signal.aborted){detail.value=undefined;error.value=message(e)} }
  finally {if(!active.signal.aborted)loading.value=false}
}
watch(id,()=>{selectedVersion.value='';tab.value='configuration';void load()},{immediate:true})
onBeforeUnmount(()=>request?.abort())
function message(e:unknown) {return isAxiosError(e) ? String(e.response?.data?.message || '请求失败，请重试') : '请求失败，请重试'}
function goBack() {
  // 由列表进入时返回上一页；直接访问或刷新详情链接时落到组件列表。
  const previous=router.options.history.state.back
  if(typeof previous==='string' && previous.split('?')[0]==='/components' && previous!==route.fullPath) router.back()
  else void router.replace({name:'catalog'})
}

const basicOpen=ref(false),saving=ref(false),formError=ref('')
const basic=reactive<ComponentInput>({name:'',identifier:'',description:'',category:'',os:systems[0],arch:architectures[0]})
function editBasic() {
  if(!detail.value)return
  const {name,identifier,description,category,os,arch}=detail.value
  Object.assign(basic,{name,identifier,description,category,os,arch})
  formError.value='';basicOpen.value=true
}
async function saveBasic() {
  if(!detail.value||saving.value)return
  saving.value=true;formError.value=''
  try {await saveComponent({...basic},id.value);basicOpen.value=false;await load(selectedVersion.value);void MessagePlugin.success('基本信息已保存')}
  catch(e){formError.value=message(e)} finally{saving.value=false}
}

function blankVersion():VersionInput {
  return {name:'',description:'',image:'',cpuRequest:6,cpuLimit:12,memoryRequest:12,memoryLimit:24,
    accelerator:false,acceleratorType:'GPU',acceleratorMode:'整卡独占',acceleratorCount:1,inputs:[],outputs:[]}
}
const versionForm=reactive<VersionInput>(blankVersion())
const versionOpen=ref(false),editingVersion=ref('')
function editVersion(version?:ComponentVersion) {
  Object.assign(versionForm,version ? {name:version.name,description:version.description,image:version.image,
    cpuRequest:version.cpuRequest,cpuLimit:version.cpuLimit,memoryRequest:version.memoryRequest,memoryLimit:version.memoryLimit,
    accelerator:version.accelerator,acceleratorType:version.acceleratorType||'GPU',
    acceleratorMode:version.acceleratorMode||'整卡独占',acceleratorCount:version.acceleratorCount||1,inputs:version.inputs.map(port=>({...port})),outputs:version.outputs.map(port=>({...port}))} : blankVersion())
  editingVersion.value=version?.id||'';formError.value='';versionOpen.value=true
}
function addPort(kind:'inputs'|'outputs') {versionForm[kind].push({name:'',format:'Float32Array',description:''})}
function removePort(kind:'inputs'|'outputs',index:number) {versionForm[kind].splice(index,1)}
async function saveVersion() {
  if(!detail.value||saving.value)return
  if (!versionForm.inputs.length || !versionForm.outputs.length) {
    formError.value='请至少配置一个输入端口和一个输出端口'
    return
  }
  saving.value=true;formError.value=''
  // 版本表单通过 POST/PATCH 提交；接口返回版本 ID，用于保存后保持当前选中项。
  try {
    const payload={...versionForm,inputs:versionForm.inputs.map(port=>({...port})),outputs:versionForm.outputs.map(port=>({...port}))}
    const version=editingVersion.value ? await updateComponentVersion(id.value,editingVersion.value,payload) : await createComponentVersion(id.value,payload)
    versionOpen.value=false;await load(version.id);void MessagePlugin.success(editingVersion.value?'版本已保存':'版本已创建')
  } catch(e){formError.value=message(e)} finally{saving.value=false}
}

const pending=ref<{type:'disable'|'trash'|'activate';versionId?:string}>()
const pendingTitle=computed(()=>pending.value?.type==='disable'?'停用组件':pending.value?.type==='trash'?'删除组件':'激活版本')
async function confirmAction() {
  if(!pending.value||saving.value)return
  saving.value=true
  try {
    if(pending.value.type==='activate' && pending.value.versionId) await activateComponentVersion(id.value,pending.value.versionId)
    else if(pending.value.type!=='activate') await changeComponent(id.value,pending.value.type)
    const removed=pending.value.type==='trash'
    pending.value=undefined
    if(removed) goBack()
    else await load(selectedVersion.value)
    void MessagePlugin.success(removed?'组件已移至回收站':'操作成功')
  } catch(e){void MessagePlugin.error(message(e))} finally{saving.value=false}
}
async function copyImage(image:string) {
  try {await navigator.clipboard.writeText(image);void MessagePlugin.success('镜像地址已复制')}
  catch {void MessagePlugin.error('复制失败，请手动选择镜像地址')}
}
function options(values:readonly string[]) {return values.map(value=>({label:value,value}))}
function portRows(ports:DataPort[]) {return ports}
</script>

<template>
  <section class="component-detail-page" aria-label="组件详情">
    <t-loading :loading="loading && !detail" size="small" class="detail-loader">
      <DetailHeader v-if="detail || error" parent-label="组件列表" :title="detail?.name ?? '组件详情'"
        :identifier="detail?.identifier" @back="goBack">
        <template v-if="detail" #status>
          <span class="detail-status"><i :class="{'inactive':detail.status!=='已启用'}" />{{ detail.status==='已启用'?'已激活':detail.status }}</span>
        </template>
        <template v-if="detail" #actions>
          <t-button variant="outline" :disabled="!editable || detail.status!=='已启用'" @click="pending={type:'disable'}"><template #icon><StopCircleStrokeIcon /></template>停用组件</t-button>
          <t-button variant="outline" :disabled="!editable" @click="pending={type:'trash'}"><template #icon><Delete1Icon /></template>删除组件</t-button>
        </template>
      </DetailHeader>
      <t-alert v-if="error" theme="error" :message="error" class="detail-error"><template #operation><t-link @click="load()">重试</t-link></template></t-alert>
      <template v-if="detail">
        <div class="detail-content">
          <section class="basic-info" aria-labelledby="basic-title">
            <div class="section-heading"><h2 id="basic-title">基本信息</h2><t-button v-if="editable" variant="text" shape="square" size="small" aria-label="编辑基本信息" @click="editBasic"><Edit2Icon size="16px" /></t-button></div>
            <div class="basic-grid">
              <dl><div><dt>可见范围</dt><dd>{{ detail.visibility }}</dd></div><div><dt>组件分类</dt><dd>{{ categoryPath }}</dd></div></dl>
              <dl><div><dt>适配设备</dt><dd>{{ detail.device }}</dd></div><div><dt>运行架构</dt><dd><t-tag variant="light">{{ detail.arch }}</t-tag></dd></div></dl>
              <dl><div><dt>创建时间</dt><dd>{{ detail.created }}</dd></div><div><dt>更新时间</dt><dd>{{ detail.updated }}</dd></div></dl>
              <dl><div><dt>创建人</dt><dd class="person"><UserSettingFilledIcon /> {{ detail.creator }}</dd></div><div><dt>更新人</dt><dd class="person"><UserSettingFilledIcon /> {{ detail.updatedBy }}</dd></div></dl>
            </div>
            <dl class="basic-description"><dt>组件说明</dt><dd>{{ detail.description||'—' }}</dd></dl>
          </section>
          <t-tabs v-model:value="tab" class="detail-tabs">
            <t-tab-panel value="configuration" label="配置详情" />
            <t-tab-panel value="events" label="操作记录" />
            <t-tab-panel value="diagnostics" label="在线诊断" />
            <t-tab-panel value="logs" label="日志" />
          </t-tabs>
          <section v-if="tab==='configuration'" class="version-layout" aria-label="版本配置">
            <aside class="version-list" aria-label="版本记录">
              <div class="version-list-heading"><h2>版本记录</h2><t-button v-if="editable" variant="text" theme="primary" size="small" @click="editVersion()"><template #icon><AddIcon /></template>新建版本</t-button></div>
              <div class="version-scroll" @keydown.up.prevent="moveVersion($event,-1)" @keydown.down.prevent="moveVersion($event,1)">
                <t-radio-group v-if="detail.versions.length" v-model="selectedVersion" direction="vertical" name="component-version" class="version-choices" aria-label="查看版本">
                  <t-radio v-for="version in detail.versions" :key="version.id" :value="version.id" class="version-row" :class="{chosen:selectedVersion===version.id}">
                    <span class="version-row-body">
                      <span class="version-row-main"><strong :title="version.name">{{ version.name }}</strong><t-tag v-if="version.name===detail.version" size="small" theme="success" variant="light">当前激活</t-tag></span>
                      <span class="version-meta"><span class="person"><UserSettingFilledIcon />{{ version.creator }}</span><time>{{ version.created }}</time></span>
                    </span>
                  </t-radio>
                </t-radio-group>
                <t-empty v-else :description="editable ? '暂无版本，点击新建版本' : '暂无版本'" />
              </div>
            </aside>
            <article v-if="currentVersion" class="version-detail" aria-label="版本配置详情">
              <div class="version-detail-heading"><h2 :title="currentVersion.name">{{ currentVersion.name }}</h2><div class="version-actions"><span class="person"><UserSettingFilledIcon />{{ currentVersion.creator }}</span><time>{{ currentVersion.created }}</time><t-button v-if="currentVersion.name!==detail.version && editable" variant="text" theme="primary" size="small" @click="pending={type:'activate',versionId:currentVersion.id}"><template #icon><LinkIcon /></template>激活</t-button></div></div>
              <div class="version-detail-body">
                <section class="version-field"><div class="field-heading">版本说明<t-button v-if="editable" variant="text" shape="square" size="small" aria-label="编辑版本说明" @click="editVersion(currentVersion)"><Edit2Icon size="16px" /></t-button></div><p>{{ currentVersion.description||'—' }}</p></section>
                <section class="version-field"><div class="field-heading">镜像来源<t-button v-if="editable" variant="text" shape="square" size="small" aria-label="编辑镜像来源" @click="editVersion(currentVersion)"><Edit2Icon size="16px" /></t-button></div><div class="image-source"><span :title="currentVersion.image">{{ currentVersion.image||'—' }}</span><t-button v-if="currentVersion.image" variant="text" shape="square" size="small" aria-label="复制镜像地址" @click="copyImage(currentVersion.image)"><CopyIcon size="16px" /></t-button></div></section>
                <section class="version-field"><div class="field-heading">资源配额<t-button v-if="editable" variant="text" shape="square" size="small" aria-label="编辑资源配额" @click="editVersion(currentVersion)"><Edit2Icon size="16px" /></t-button></div><dl class="quota-grid"><div><dt>CPU request</dt><dd>{{ currentVersion.cpuRequest }} 核</dd></div><div><dt>内存 request</dt><dd>{{ currentVersion.memoryRequest }} GiB</dd></div><div><dt>加速资源</dt><dd>{{ currentVersion.accelerator ? (currentVersion.acceleratorType || 'GPU') + ' × ' + (currentVersion.acceleratorCount || 1) : '未启用' }}</dd></div><div><dt>CPU limit</dt><dd>{{ currentVersion.cpuLimit }} 核</dd></div><div><dt>内存 limit</dt><dd>{{ currentVersion.memoryLimit }} GiB</dd></div></dl></section>
                <section class="version-field"><div class="field-heading">数据端口<t-button v-if="editable" variant="text" shape="square" size="small" aria-label="编辑数据端口" @click="editVersion(currentVersion)"><Edit2Icon size="16px" /></t-button></div><div class="port-grid"><div v-for="kind in (['inputs','outputs'] as const)" :key="kind" class="port-card"><table><thead><tr><th>{{ kind==='inputs'?'输入端口名称':'输出端口名称' }}</th><th>数据格式</th><th>端口描述</th></tr></thead><tbody><tr v-for="(port,index) in portRows(currentVersion[kind])" :key="index"><td :title="port.name">{{ port.name }}</td><td>{{ port.format }}</td><td :title="port.description">{{ port.description }}</td></tr><tr v-if="!currentVersion[kind].length"><td colspan="3">暂无端口</td></tr></tbody></table></div></div></section>
              </div>
            </article><div v-else class="version-empty"><t-empty description="请选择或创建版本" /></div>
          </section>
          <section v-else-if="tab==='events'" class="detail-other"><t-table row-key="id" :data="detail.events" :columns="[{colKey:'action',title:'操作内容'},{colKey:'operator',title:'操作人'},{colKey:'at',title:'操作时间'}]" empty="暂无操作记录" /></section>
          <section v-else class="detail-other"><t-empty :description="tab==='diagnostics'?'暂无在线诊断数据':'暂无日志数据'" /></section>
        </div>
      </template>
    </t-loading>
    <t-dialog v-model:visible="basicOpen" header="编辑基本信息" :confirm-btn="{content:'保存',loading:saving}" @confirm="saveBasic">
      <t-form label-align="left" :label-width="90"><t-form-item label="组件名称"><t-input v-model="basic.name" /></t-form-item><t-form-item label="系统标识"><t-input v-model="basic.identifier" /></t-form-item><t-form-item label="组件分类"><t-input v-model="basic.category" /></t-form-item><t-form-item label="操作系统"><t-select v-model="basic.os" :options="options(systems)" /></t-form-item><t-form-item label="运行架构"><t-select v-model="basic.arch" :options="options(architectures)" /></t-form-item><t-form-item label="组件说明"><t-textarea v-model="basic.description" /></t-form-item><t-alert v-if="formError" theme="error" :message="formError" /></t-form>
    </t-dialog>
    <t-dialog v-model:visible="versionOpen" :header="editingVersion?'编辑版本':'新建版本'" width="min(720px,94vw)" :confirm-btn="{content:'保存',loading:saving}" @confirm="saveVersion">
      <div class="version-form"><t-form label-align="top"><t-form-item label="版本号" required-mark><t-input v-model="versionForm.name" placeholder="例如 v1.3.0-dev" /></t-form-item><t-form-item label="版本说明"><t-textarea v-model="versionForm.description" /></t-form-item><t-form-item label="镜像来源" required-mark><t-input v-model="versionForm.image" /></t-form-item>
        <div class="quota-form"><t-form-item label="CPU request（核）"><t-input-number v-model="versionForm.cpuRequest" :min="0.1" /></t-form-item><t-form-item label="CPU limit（核）"><t-input-number v-model="versionForm.cpuLimit" :min="0.1" /></t-form-item><t-form-item label="内存 request（GiB）"><t-input-number v-model="versionForm.memoryRequest" :min="0.1" /></t-form-item><t-form-item label="内存 limit（GiB）"><t-input-number v-model="versionForm.memoryLimit" :min="0.1" /></t-form-item></div><t-form-item label="加速资源"><t-switch v-model="versionForm.accelerator" /></t-form-item>
        <div v-if="versionForm.accelerator" class="quota-form">
          <t-form-item label="加速卡类型"><t-select v-model="versionForm.acceleratorType" :options="options(['GPU','NPU'])" /></t-form-item>
          <t-form-item label="加速模式"><t-select v-model="versionForm.acceleratorMode" :options="options(['整卡独占','共享切分'])" /></t-form-item>
          <t-form-item label="卡数"><t-input-number v-model="versionForm.acceleratorCount" :min="1" :decimal-places="0" /></t-form-item>
        </div>
      </t-form><div v-for="kind in (['inputs','outputs'] as const)" :key="kind" class="port-form"><div><strong>{{ kind==='inputs'?'输入端口':'输出端口' }}</strong><t-button size="small" variant="text" theme="primary" @click="addPort(kind)"><template #icon><AddIcon /></template>添加端口</t-button></div><div v-for="(port,index) in versionForm[kind]" :key="index" class="port-form-row"><t-input v-model="port.name" placeholder="端口名称" /><t-input v-model="port.format" placeholder="数据格式" /><t-input v-model="port.description" placeholder="端口描述" /><t-button variant="text" shape="square" aria-label="移除端口" @click="removePort(kind,index)"><Delete1Icon /></t-button></div></div><t-alert v-if="formError" theme="error" :message="formError" /></div>
    </t-dialog>
    <t-dialog :visible="!!pending" :header="pendingTitle" :confirm-btn="{content:'确认',loading:saving}" @close="!saving && (pending=undefined)" @confirm="confirmAction">
      <template v-if="pending?.type==='trash'">确认将「{{ detail?.name }}」移入回收站？</template>
      <template v-else-if="pending?.type==='disable'">确认停用「{{ detail?.name }}」？停用后组件将不可使用。</template>
      <template v-else>确认激活「{{ detail?.name }}」的 {{ currentVersion?.name }} 版本？</template>
    </t-dialog>
  </section>
</template>

<style scoped>
.component-detail-page { margin:-24px calc(-1 * var(--page-side)) -12px; flex:1; min-height:0; overflow:auto; background:#fff; scrollbar-width:thin; }
.detail-loader { min-height:100%; display:block; }
.detail-error { margin:24px 32px; }
.detail-status,.section-heading,.person,.version-detail-heading,.version-actions,.field-heading,.image-source { display:flex; align-items:center; }
.detail-status { flex:none; gap:8px; margin-left:8px; white-space:nowrap; }
.detail-status i { width:8px; height:8px; border-radius:50%; background:var(--td-success-color); }
.detail-status i.inactive { background:var(--td-text-color-secondary); }
.detail-content { padding:24px 31px 36px 32px; }
.basic-info { min-height:165px; padding:0 20px; }
.section-heading {height:28px; gap:4px;}
.section-heading h2,.version-list-heading h2,.version-detail-heading h2 {margin:0; font-size:16px; line-height:28px; font-weight:600;}
.section-heading .t-button,.field-heading .t-button {color:var(--td-text-color-secondary);}
.basic-grid {display:grid; grid-template-columns:repeat(3,minmax(0,1fr)) minmax(160px,.75fr); column-gap:30px; margin-top:24px;}
.basic-grid dl {display:grid;gap:24px;margin:0;min-width:0;}
.basic-grid dl > div,.basic-description {display:grid;grid-template-columns:56px minmax(0,1fr);align-items:center;gap:60px;margin:0;min-width:0;line-height:22px;}
.basic-grid dl:last-child > div {grid-template-columns:42px minmax(0,1fr);gap:45px;}
dt,.field-heading {color:var(--td-text-color-secondary);}
dd {margin:0;min-width:0;}
.person {gap:8px;white-space:nowrap;}
.person .t-icon {font-size:16px;flex:none;}
.basic-grid .t-tag {border:0;height:30px;padding:0 12px;}
.basic-description { margin-top:24px; align-items:start; }
.detail-tabs {margin-top:20px;}
.detail-tabs :deep(.t-tabs__content) {display:none;}
.detail-tabs :deep(.t-tabs__nav-item) {min-width:0;padding:0 16px;}
.version-layout {display:flex; margin-top:24px; border:1px solid var(--td-component-stroke); min-height:568px;}
.version-list {flex:none;width:324px;border-right:1px solid var(--td-component-stroke);min-width:0;}
.version-list-heading,.version-detail-heading {display:flex;justify-content:space-between;align-items:center;min-height:48px;background:#f5f7f9;border-bottom:1px solid var(--td-component-stroke);padding:0 20px;gap:12px;}
.version-list-heading .t-button {padding:0 4px;}
.version-scroll {padding:0 0 20px;max-height:calc(100dvh - 427px);min-height:520px;overflow:auto;scrollbar-width:thin;}
.version-choices.t-radio-group {display:flex;width:100%;gap:0;}
.version-choices .version-row {display:flex;width:100%;height:80px;padding:12px 16px;margin:0;text-align:left;background:#fff;position:relative;align-items:flex-start;}
.version-row::before {content:'';position:absolute;left:23px;top:0;bottom:0;border-left:1px solid var(--td-component-stroke);}
.version-row:first-child::before {top:24px;}
.version-row:last-child::before {bottom:55px;}
.version-row.chosen,.version-row:hover {background:#f0f7ff;}
.version-choices .version-row:focus-visible {outline-offset:-2px;}
.version-row :deep(.t-radio__input) {margin-top:5px;flex:none;background:var(--td-bg-color-container);}
.version-row :deep(.t-radio__label) {min-width:0;flex:1;}
.version-row-body {min-width:0;flex:1;display:flex;flex-direction:column;justify-content:center;gap:10px;}
.version-row-main,.version-meta {display:flex;align-items:center;gap:8px;min-width:0;}
.version-row-main strong {font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;flex:1;font-size:12px;}
.version-row.chosen strong {color:var(--td-brand-color);}
.version-row-main .t-tag {flex:none;}
.version-meta {justify-content:space-between;font-size:12px;}
.version-meta time,.version-actions time {color:var(--td-text-color-secondary);white-space:nowrap;}
.version-detail {flex:1;min-width:0;}
.version-detail-heading h2 {min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}
.version-actions {flex:none;gap:8px;font-size:12px;}
.version-detail-body {padding:16px 20px 20px;display:grid;gap:24px;}
.version-field {min-width:0;}
.field-heading {height:22px;gap:4px;margin-bottom:8px;}
.version-field p {margin:0;line-height:22px;overflow-wrap:anywhere;}
.image-source {gap:4px;min-width:0;}
.image-source span {min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}
.image-source .t-button {flex:none;}
.quota-grid {display:grid;grid-template-columns:repeat(3,minmax(0,1fr));row-gap:24px;padding:20px 28px;margin:0;background:#f7f7f9;border-radius:3px;}
.quota-grid > div {display:grid;grid-template-columns:minmax(85px,115px) 1fr;gap:0;min-width:0;}
.port-grid {display:grid;grid-template-columns:1fr 1fr;gap:13px;}
.port-card {min-width:0;padding:20px 28px;background:#f7f7f9;border-radius:3px;overflow:auto;}
.port-card table {width:100%;border-collapse:collapse;text-align:left;table-layout:fixed;white-space:nowrap;}
.port-card th,.port-card td {padding:0 8px 8px 0;overflow:hidden;text-overflow:ellipsis;font-weight:400;}
.port-card th {color:var(--td-text-color-secondary);padding-bottom:16px;}
.port-card th:first-child {font-weight:600;color:var(--td-text-color-primary);width:32%;}
.port-card th:nth-child(2){width:31%;}
.version-empty,.detail-other {padding:24px;min-height:360px;flex:1;}
.detail-other {margin-top:24px;border:1px solid var(--td-component-stroke);}
.quota-form {display:grid;grid-template-columns:repeat(auto-fit,minmax(min(240px,100%),1fr));gap:0 16px;}
.quota-form :deep(.t-input-number) {width:100%;min-width:0;}
.port-form {padding:12px 0;border-top:1px solid var(--td-component-stroke);}
.port-form > div:first-child {display:flex;align-items:center;justify-content:space-between;margin-bottom:8px;}
.port-form-row {display:grid;grid-template-columns:repeat(2,minmax(0,1fr)) minmax(0,1.25fr) var(--td-comp-size-m);gap:8px;margin:8px 0;}
@media(max-width:1260px) {.basic-grid {grid-template-columns:repeat(2,minmax(0,1fr));row-gap:24px;}.basic-info {min-height:0;}.version-list {width:270px;}.port-grid {grid-template-columns:1fr;}}
@media(max-width:680px) {.detail-content {padding:20px 16px;}.basic-info {padding:0;}.basic-grid {grid-template-columns:1fr;}.basic-grid dl > div {gap:25px;}.version-layout {flex-direction:column;}.version-list {width:100%;border-right:0;border-bottom:1px solid var(--td-component-stroke);}.version-scroll {max-height:240px;min-height:0;}.version-actions time {display:none;}.quota-grid {grid-template-columns:1fr 1fr;}.port-form-row {grid-template-columns:repeat(2,minmax(0,1fr)) var(--td-comp-size-m);align-items:center;}.port-form-row > :nth-child(3){grid-column:1 / 3}.port-form-row > .t-button{grid-column:3;grid-row:1 / 3;}}
.basic-grid dd, .basic-description dd, .quota-grid dd { overflow-wrap:anywhere; }
.version-detail-body { grid-template-columns:minmax(0,1fr); }
@media(max-width:1160px) {
  .quota-grid { grid-template-columns:1fr 1fr; padding:16px; gap:14px; }
  .quota-grid > div { grid-template-columns:1fr; gap:4px; }
}
@media(max-width:760px) {
  .detail-status { margin-left:0; }
  .version-detail-heading { flex-wrap:wrap; padding:10px; }
  .version-detail-body, .port-card { padding:12px; }
}
</style>
