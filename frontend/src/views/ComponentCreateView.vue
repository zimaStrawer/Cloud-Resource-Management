<script setup lang="ts">
import { sampleMode } from '../api/http'
import {
  Alert as TAlert, Button as TButton, Cascader as TCascader, Dialog as TDialog, Form as TForm,
  FormItem as TFormItem, Input as TInput, InputNumber as TInputNumber, Link as TLink,
  Radio as TRadio, RadioButton as TRadioButton, RadioGroup as TRadioGroup, Select as TSelect,
  Switch as TSwitch, TabPanel as TTabPanel, Tabs as TTabs, Textarea as TTextarea,
  Upload as TUpload, MessagePlugin,
} from 'tdesign-vue-next'
import { computed, nextTick, onBeforeUnmount, reactive, ref, watch } from 'vue'
import { onBeforeRouteLeave, useRouter } from 'vue-router'
import { AddIcon, ChevronLeftIcon, Delete1Icon } from 'tdesign-icons-vue-next'
import { isAxiosError } from 'axios'
import { getCatalog, getDevices, registerComponent, uploadComponentImage } from '../api/catalog'
import { architectures, systems, type Category, type ComponentRegistration, type DataPort, type DeviceAsset, type ImageSource } from '../api/catalogTypes'
import DevicePickerDialog from '../components/DevicePickerDialog.vue'

const router = useRouter()
const imageLimitMiB = location.hostname.endsWith('.pages.dev') ? 100 : 512
const categories = ref<Category[]>([])
const devices = ref<DeviceAsset[]>([]), selectedDevices=ref<string[]>([])
const deviceDialog=ref(false),quickPopup=ref(false)
const loading = ref(false), saving = ref(false), error = ref(''), loadError = ref('')
const controller = new AbortController()
onBeforeUnmount(() => controller.abort())
const notice = ref(true), versionNotice = ref(true)
const imageSource = ref<ImageSource>('local'), localFile = ref<File>()
let lastUpload: {file:File; image:string} | undefined
async function imageReference() {
  const file = localFile.value
  if (imageSource.value !== 'local' || !file) return version.image.trim()
  if (lastUpload?.file === file) return lastUpload.image
  const image = await uploadComponentImage(file)
  lastUpload = { file, image }
  return image
}
const versionBase = ref('1.2.0'), channel = ref<'dev'|'stable'>('dev')
const categoryOptions = computed(() => categories.value.map(group => ({label:group.label,value:group.label,children:group.children.map(name=>({label:name,value:name}))})))
const deviceOptions = computed(()=>devices.value.map(device=>({label:`${device.manufacturer} ${device.model} ${device.type}`,value:device.id})))
const architectureOptions = [
  {value:'x86_64',label:'x86_64',hint:'通用计算 · 标准服务器'},
  {value:'ARM64',label:'AArch64',hint:'高能效 · 边缘平台'},
  {value:'RISC-V',label:'RISC-V',hint:'低功耗 · 嵌入式'},
] as const
const formatOptions = ['Float32Array','Float64Array','Int32Array','JSON','String','Boolean','Image','Tensor','Binary'].map(value=>({label:value,value}))
const component = reactive({name:'',identifier:'',description:'',category:'特征提取',os:systems[0] as typeof systems[number],arch:architectures[0] as typeof architectures[number],visibility:'平台公开' as '平台公开'|'仅本项目'})
const version = reactive({description:'',image:'',cpuRequest:undefined as number|undefined,cpuLimit:undefined as number|undefined,
  memoryRequest:undefined as number|undefined,memoryLimit:undefined as number|undefined,
  accelerator:true,acceleratorType:'GPU' as 'GPU'|'NPU',acceleratorMode:'整卡独占' as '整卡独占'|'共享切分',acceleratorCount:undefined as number|undefined,
  inputs:[{name:'',format:'',description:''}] as DataPort[],outputs:[{name:'',format:'',description:''}] as DataPort[]})
const addresses = reactive({ local:'', registry:'', url:'' })
// 只比较业务字段，不把加载选项、打开设备库、关闭提示视为修改。
const formState = computed(() => JSON.stringify([component,version,versionBase.value,channel.value,selectedDevices.value,addresses]))
const initialState = formState.value
const saved = ref(false)
const unsaved = computed(() => !saved.value && (!!localFile.value || formState.value !== initialState))
watch(formState, () => { error.value='' })
const leaveOpen = ref(false)
let resolveLeave: ((allow: boolean) => void) | undefined
function finishLeave(allow: boolean) {
  leaveOpen.value = false
  resolveLeave?.(allow)
  resolveLeave = undefined
}
onBeforeRouteLeave(to => {
  if (to.name === 'login' || !unsaved.value) return true
  if (saving.value || leaveOpen.value) return false
  leaveOpen.value = true
  return new Promise<boolean>(resolve => { resolveLeave = resolve })
})
function beforeUnload(event: BeforeUnloadEvent) {
  event.preventDefault()
  event.returnValue = true
}
watch(unsaved, dirty => {
  if (dirty) window.addEventListener('beforeunload',beforeUnload)
  else window.removeEventListener('beforeunload',beforeUnload)
})
onBeforeUnmount(() => {
  window.removeEventListener('beforeunload',beforeUnload)
  finishLeave(false)
})
watch(imageSource, (next, last) => {
  addresses[last] = version.image
  version.image = addresses[next]
  addresses[next] = ''
})
const versionName = computed(()=>`v${versionBase.value.trim().replace(/^v/i,'')}-${channel.value}`)
const generatedIdentifier = computed(() => {
  const ascii = component.name.trim().toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'')
  if (/^[a-zA-Z0-9_-]*$/.test(component.name.trim()) && ascii) return ascii
  return component.name.trim() ? 'component-'+Array.from(component.name.trim()).map(char=>char.codePointAt(0)!.toString(16)).join('-') : ''
})

async function loadCategories() {
  loading.value=true;loadError.value=''
  try {
    const options = () => Promise.all([getCatalog(controller.signal),getDevices(controller.signal)])
    const [catalog,deviceList] = await options().catch(e => {
      // 仅重试读取表单选项。提交和上传都必须由用户主动发起。
      if (controller.signal.aborted || !isAxiosError(e) || (e.response && e.response.status < 500)) throw e
      return options()
    })
    categories.value=catalog.categories;devices.value=deviceList
  } catch { if (!controller.signal.aborted) loadError.value='组件分类或设备库加载失败' }
  finally { loading.value=false }
}
defineExpose({reloadAfterReconnect:loadCategories})
void loadCategories()
function back() {
  const previous=router.options.history.state.back
  if (typeof previous==='string' && previous.split('?')[0]==='/components') router.back()
  else void router.replace({name:'catalog'})
}
function openDeviceLibrary(){quickPopup.value=false;deviceDialog.value=true}
function addPort(kind:'inputs'|'outputs') { version[kind].push({name:'',format:'',description:''}) }
function removePort(kind:'inputs'|'outputs', index:number) { version[kind].splice(index,1) }
function selectFile(files:File[]) { localFile.value=files[0];lastUpload=undefined;error.value='' }
function responseMessage(e:unknown) { return isAxiosError(e) ? String(e.response?.data?.message || '请求失败，请重试') : '请求失败，请重试' }
function validate(mode:'draft'|'register') {
  const issue = (label:string,message:string) => ({label,message})
  if (!component.name.trim()) return issue('组件名称','请填写组件名称')
  if (component.name.length>50 || !/^[\p{L}\p{N}_-]+$/u.test(component.name.trim())) return issue('组件名称','组件名称限 50 字，仅支持文字、数字、中划线和下划线')
  if (!component.category) return issue('组件分类','请选择组件分类')
  if (!selectedDevices.value.length) return issue('适配设备','请至少选择一台适配设备')
  if (!/^\d+\.\d+\.\d+$/.test(versionBase.value.trim())) return issue('版本号','版本号请填写主版本.次版本.修订号，例如 1.2.0')
  const file = localFile.value, address = version.image.trim()
  if (imageSource.value==='local') {
    if (file && (!file.size || file.size>imageLimitMiB*1024*1024 || !/\.(tar|tar\.gz|tgz)$/i.test(file.name))) return issue('镜像来源',`请上传有效的 tar / tar.gz / tgz 镜像包，大小不超过 ${imageLimitMiB} MiB`)
    if (!file && mode==='register') return issue('镜像来源','请上传镜像包')
  } else if (address || mode==='register') {
    if (imageSource.value==='url' && !/^https?:\/\/[^/\s]+(\/\S*)?$/.test(address)) return issue('镜像包 URL','请填写以 http:// 或 https:// 开头的镜像包地址')
    if (imageSource.value==='registry' && (!address || /\s|:\/\//.test(address))) return issue('镜像仓库地址','请填写不含协议和空格的仓库地址，例如 registry.example.com/team/image:tag')
  }
  if (mode==='draft') return
  for (const [name,request,limit] of [['CPU',version.cpuRequest,version.cpuLimit],['内存',version.memoryRequest,version.memoryLimit]] as const) {
    if (!Number.isFinite(request) || Number(request)<=0) return issue(name+' request',name+' 的 request 需大于 0')
    if (!Number.isFinite(limit) || Number(limit)<Number(request)) return issue(name+' limit',name+' 的 limit 不能小于 request')
  }
  if (version.accelerator && (!Number.isInteger(version.acceleratorCount)||Number(version.acceleratorCount)<1)) return issue('加速卡数','请填写大于 0 的整数卡数')
  for (const [direction,ports] of [['输入',version.inputs],['输出',version.outputs]] as const) {
    const names = new Set<string>()
    for (const [index,port] of ports.entries()) {
      const name = port.name.trim(), label = direction+'端口'+(index+1)
      if (!name && !port.format && !port.description.trim()) continue
      if (!name) return issue(label+'名称','请填写'+label+'的名称')
      if (names.has(name)) return issue(label+'名称',direction+'端口名称「'+name+'」重复')
      if (!port.format) return issue(label+'数据类型','请选择'+label+'的数据类型')
      names.add(name)
    }
    if (!names.size) return issue(ports.length ? direction+'端口1名称' : '添加'+direction+'端口','请至少配置一个'+direction+'端口')
  }
}
async function submit(mode:'draft'|'register') {
  // 注册按钮一次提交组件级信息与版本级配置；本地镜像先上传取得引用，保存草稿允许暂缺镜像与配额。
  if (sampleMode.value || saving.value || loading.value || loadError.value) return
  const issue=validate(mode)
  error.value=issue?.message ?? ''
  if (issue) {
    await nextTick()
    const field=document.querySelector<HTMLElement>(`.create-form [aria-label="${issue.label}"]`)
    field?.scrollIntoView({block:'center',inline:'nearest'})
    const control=field?.querySelector<HTMLElement>('input:not([type=file]),button') ?? field
    control?.focus({preventScroll:true})
    return
  }
  saving.value=true
  try {
    const image=await imageReference()
    const trimPorts=(ports:DataPort[])=>ports.filter(port=>port.name.trim() || port.format || port.description.trim()).map(port=>({...port,name:port.name.trim(),description:port.description.trim()}))
    const deviceNames=selectedDevices.value.map(key=>deviceOptions.value.find(option=>option.value===key)?.label).filter((name):name is string=>!!name)
    const payload:ComponentRegistration={
      mode,
      component:{...component,name:component.name.trim(),identifier:generatedIdentifier.value,description:component.description.trim(),device:deviceNames.join('、'),deviceIds:[...selectedDevices.value]},
      // 表单按设计稿以 MiB 输入；现有版本接口以 GiB 存储和展示。
      version:{...version,name:versionName.value,description:version.description.trim(),image,imageSource:imageSource.value,
        cpuRequest:Number(version.cpuRequest||0),cpuLimit:Number(version.cpuLimit||0),
        memoryRequest:Number(version.memoryRequest||0)/1024,memoryLimit:Number(version.memoryLimit||0)/1024,
        acceleratorCount:Number(version.acceleratorCount||0),
        architecture:component.arch,inputs:trimPorts(version.inputs),outputs:trimPorts(version.outputs)},
    }
    const result=await registerComponent(payload)
    saved.value=true
    void MessagePlugin.success(mode==='draft'?'已保存草稿':'组件已注册，版本待激活')
    void router.replace({name:'component-detail',params:{id:result.id}})
  } catch(e) { error.value=responseMessage(e) }
  finally { saving.value=false }
}
</script>

<template>
  <section class="create-page" aria-label="创建新组件">
    <header class="create-head"><div class="head-inner"><button class="back-title" @click="back" aria-label="返回组件列表"><ChevronLeftIcon size="20px" /><h1>创建新组件</h1></button></div></header>
    <div class="create-scroll"><div class="form-content" :inert="saving">
      <t-alert v-if="loadError" theme="error" :message="loadError"><template #operation><t-link @click="loadCategories">重试</t-link></template></t-alert>
      <t-alert v-if="notice" theme="info" close-btn @close="notice=false" class="intro-alert">
        <template #message><ol><li>组件由基础信息和版本配置组成。</li><li>基础信息用于组件检索和流程管理；镜像、运行资源及数据端口随版本独立保存。</li><li>同一组件编号可绑定和注册多个版本。</li></ol></template>
      </t-alert>
      <t-form label-align="left" :label-width="138" class="create-form">
        <section class="form-section" aria-labelledby="basic-title"><h2 id="basic-title">基本信息</h2>
          <t-form-item label="组件名称" required-mark>
            <div class="name-pair"><t-input v-model="component.name" maxlength="50" show-limit-number placeholder="包含大小写字母、中文、数字、中划线、下划线" aria-label="组件名称" />
              <span>:</span><t-input :value="generatedIdentifier" readonly placeholder="组件标识将自动生成" aria-label="自动生成的组件标识" /></div>
          </t-form-item>
          <t-form-item label="组件分类" required-mark><t-cascader v-model="component.category" :options="categoryOptions" :loading="loading" placeholder="请选择组件分类" aria-label="组件分类" /></t-form-item>
          <t-form-item label="适配设备" required-mark><t-select v-model="selectedDevices" v-model:popup-visible="quickPopup" :options="deviceOptions" multiple filterable clearable placeholder="请输入适配设备" aria-label="适配设备">
            <template #panelBottomContent><div class="device-library-action"><t-button theme="primary" variant="text" @click.stop="openDeviceLibrary">在设备库中筛选</t-button></div></template>
          </t-select></t-form-item>
          <t-form-item label="可见范围" required-mark><div><t-radio-group v-model="component.visibility" theme="button" variant="outline">
              <t-radio-button value="平台公开">平台公开</t-radio-button><t-radio-button value="仅本项目">仅本项目</t-radio-button></t-radio-group>
              <p class="field-hint">{{ component.visibility==='平台公开'?'平台内具备权限的用户均可检索和引用':'仅当前项目成员可检索和引用' }}</p></div></t-form-item>
          <t-form-item label="组件说明"><t-textarea v-model="component.description" maxlength="200" :autosize="{minRows:2,maxRows:4}" placeholder="请输入内容" aria-label="组件说明" /></t-form-item>
        </section>

        <section class="form-section" aria-labelledby="version-title"><h2 id="version-title">版本信息</h2>
          <t-alert v-if="versionNotice" theme="info" close-btn @close="versionNotice=false" class="version-alert" message="以下信息仅属于当前版本。新版本注册后不会自动替换当前激活版本，可在组件详情中完成验证与激活。" />
          <t-form-item label="版本号" required-mark><div class="version-field"><div class="version-choice"><t-input v-model="versionBase" aria-label="版本号" placeholder="1.2.0"><template #prefix>Version</template></t-input><span>–</span>
            <t-radio-group v-model="channel" theme="button" variant="outline"><t-radio-button value="dev">dev</t-radio-button><t-radio-button value="stable">stable</t-radio-button></t-radio-group></div>
            <p class="field-hint">版本号预览：{{ versionName }}</p></div></t-form-item>
          <t-form-item label="版本说明"><t-textarea v-model="version.description" maxlength="200" :autosize="{minRows:2,maxRows:4}" placeholder="请输入内容" aria-label="版本说明" /></t-form-item>
        </section>

        <section class="form-section" aria-labelledby="deploy-title"><h2 id="deploy-title">部署配置</h2>
          <t-form-item label="镜像来源" required-mark><div class="image-source" aria-label="镜像来源" tabindex="-1"><t-tabs v-model:value="imageSource" class="image-tabs"><t-tab-panel value="local" label="本地上传" /><t-tab-panel value="registry" label="镜像仓库" /><t-tab-panel value="url" label="URL 导入" /></t-tabs>
            <div v-if="imageSource==='local'" class="image-upload"><t-upload theme="custom" draggable :auto-upload="false" :max="1" accept=".tar,.tar.gz,.tgz" :size-limit="{size:0.5,unit:'GB'}" @select-change="selectFile">
              <div class="upload-content"><span><b>点击上传</b> / 拖拽到此区域上传镜像包</span><small>{{ localFile?.name || `支持 .tar / .tar.gz / .tgz，最大 ${imageLimitMiB} MiB` }}</small></div>
            </t-upload><t-link v-if="localFile" theme="primary" @click="selectFile([])">移除镜像包</t-link></div>
            <t-input v-else v-model="version.image" :placeholder="imageSource==='registry'?'请输入镜像仓库地址，例如 registry.example.com/team/image:tag':'请输入镜像包 URL'" :aria-label="imageSource==='registry'?'镜像仓库地址':'镜像包 URL'" />
            <p class="field-hint">请确保符合 OCI/Docker Image 格式 <t-link theme="primary" href="https://docs.docker.com/get-started/docker-concepts/the-basics/what-is-an-image/" target="_blank">查看镜像包规范</t-link></p>
          </div></t-form-item>
          <t-form-item label="运行架构" required-mark>
            <t-radio-group v-model="component.arch" class="architecture-options" name="architecture" aria-label="运行架构">
              <t-radio v-for="item in architectureOptions" :key="item.value" :value="item.value" class="architecture-choice">
                <strong>{{ item.label }}</strong><small>{{ item.hint }}</small>
              </t-radio>
            </t-radio-group>
          </t-form-item>
          <t-form-item label="资源配额" required-mark><div class="config-box"><div class="quota-row"><span>CPU</span><div class="quota-input"><b>request</b><t-input-number v-model="version.cpuRequest" :min="0" :decimal-places="1" placeholder="请输入" aria-label="CPU request" /></div><span>–</span><div class="quota-input"><b>limit</b><t-input-number v-model="version.cpuLimit" :min="0" :decimal-places="1" placeholder="请输入" aria-label="CPU limit" /></div><span>核</span></div>
              <div class="quota-row"><span>内存</span><div class="quota-input"><b>request</b><t-input-number v-model="version.memoryRequest" :min="0" :decimal-places="1" placeholder="请输入" aria-label="内存 request" /></div><span>–</span><div class="quota-input"><b>limit</b><t-input-number v-model="version.memoryLimit" :min="0" :decimal-places="1" placeholder="请输入" aria-label="内存 limit" /></div><span>MiB</span></div>
              <p class="quota-note">request用于资源预留与调度；limit用于限制容器实际的资源上限，避免与其他任务互相抢占。</p>
              <div class="config-line"><span>加速资源</span><t-switch v-model="version.accelerator" /></div>
              <template v-if="version.accelerator"><div class="config-line"><span>加速卡类型</span><t-radio-group v-model="version.acceleratorType" theme="button" variant="outline"><t-radio-button value="GPU">GPU</t-radio-button><t-radio-button value="NPU">NPU</t-radio-button></t-radio-group></div>
              <div class="config-line"><span>{{ version.acceleratorType }}</span><t-radio-group v-model="version.acceleratorMode"><t-radio value="整卡独占">整卡独占</t-radio><t-radio value="共享切分">共享切分</t-radio></t-radio-group></div>
              <div class="config-line"><span>卡数</span><t-input-number v-model="version.acceleratorCount" :min="0" :decimal-places="0" placeholder="请输入" aria-label="加速卡数" /><span>张</span></div></template>
            </div></t-form-item>
          <t-form-item label="数据端口" required-mark><div class="port-groups"><div v-for="kind in (['inputs','outputs'] as const)" :key="kind" class="port-box"><span class="port-kind">{{ kind==='inputs'?'输入':'输出' }}</span><div class="port-fields"><div v-for="(port,index) in version[kind]" :key="index" class="port-row"><t-input v-model="port.name" placeholder="请输入端口名称" :aria-label="`${kind==='inputs'?'输入':'输出'}端口${index+1}名称`" />
                    <t-select v-model="port.format" :options="formatOptions" filterable placeholder="请选择数据类型" :aria-label="`${kind==='inputs'?'输入':'输出'}端口${index+1}数据类型`" />
                    <t-input v-model="port.description" placeholder="请输入端口描述" :aria-label="`${kind==='inputs'?'输入':'输出'}端口${index+1}描述`" />
                    <t-button variant="text" shape="square" :aria-label="`移除${kind==='inputs'?'输入':'输出'}端口${index+1}`" @click="removePort(kind,index)"><Delete1Icon /></t-button></div>
                  <t-button theme="primary" variant="text" :aria-label="`添加${kind==='inputs'?'输入':'输出'}端口`" @click="addPort(kind)"><template #icon><AddIcon /></template>添加{{ kind==='inputs'?'输入':'输出' }}端口</t-button></div></div></div></t-form-item>
        </section>
      </t-form>

    </div></div>
    <DevicePickerDialog v-model:visible="deviceDialog" :devices="devices" :selected="selectedDevices" @confirm="selectedDevices=$event" />
    <t-dialog :visible="leaveOpen" header="放弃未保存的修改？" :confirm-btn="{content:'放弃修改',theme:'danger'}" cancel-btn="继续编辑"
      @confirm="finishLeave(true)" @close="finishLeave(false)">离开后会丢失已填写的组件和版本配置。可以继续编辑，或保存草稿后再离开。</t-dialog>
    <t-alert v-if="error" theme="error" :message="error" role="alert" />
    <footer class="create-footer"><div><t-button variant="outline" @click="back">取消</t-button><t-button variant="outline" :loading="saving" :disabled="sampleMode || loading || !!loadError" @click="submit('draft')">保存草稿</t-button><t-button theme="primary" :loading="saving" :disabled="sampleMode || loading || !!loadError" @click="submit('register')">注册组件</t-button></div></footer>
  </section>
</template>

<style scoped>
.create-page{margin:-24px calc(-1 * var(--page-side)) -12px;flex:1;min-height:0;display:flex;flex-direction:column;background:#fff}
.create-head{flex:none;height:60px;border-bottom:1px solid var(--td-component-stroke);display:flex;align-items:center}
.head-inner{width:min(900px,calc(100% - 48px));margin:auto}.back-title{border:0;padding:0;background:none;display:flex;align-items:center;gap:2px;color:inherit}
.back-title h1{font-size:20px;line-height:28px;margin:0}.back-title:hover{color:var(--td-brand-color)}
.create-scroll{flex:1;overflow-y:auto;scrollbar-width:thin}.form-content{width:min(900px,calc(100% - 48px));margin:16px auto 48px}
.intro-alert{min-height:96px;background:#f4f7ff}.intro-alert ol{margin:0;padding-left:16px;line-height:22px}
.create-form{margin-top:32px}.form-section+ .form-section{margin-top:48px}.form-section h2{display:flex;align-items:center;gap:8px;margin:0 0 24px;font-size:14px;line-height:22px;font-weight:600}
.form-section h2::before{content:'';display:block;width:2px;height:14px;background:var(--td-brand-color)}
.create-form :deep(.t-form__item){margin-bottom:20px}.create-form :deep(.t-form__label){color:var(--td-text-color-primary)}
.create-form :deep(.t-form__controls-content){width:100%;min-width:0}.create-form :deep(.t-textarea),.create-form :deep(.t-cascader),.create-form :deep(.t-select__wrap){width:100%}
.name-pair{display:flex;gap:12px;align-items:center;width:100%}.name-pair > :first-child{width:48%;flex:none}.name-pair > :last-child{flex:1;min-width:0}
.field-hint{margin:2px 0 0;color:var(--td-text-color-secondary);font-size:12px;line-height:20px}
.device-library-action{padding:6px 8px;border-top:1px solid var(--td-component-stroke)}.device-library-action .t-button{width:100%;justify-content:flex-start}
.version-alert{margin:0 0 24px;background:#f4f7ff}.version-field,.image-source{width:100%}.version-choice{display:flex;align-items:center;gap:12px}.version-choice .t-input__wrap{width:280px}.version-choice .t-radio-group{width:148px}
.image-tabs :deep(.t-tabs__header){height:48px}.image-tabs :deep(.t-tabs__content){display:none}.image-tabs :deep(.t-tabs__nav-item){min-width:0;padding:0 16px}
.image-upload{margin-top:16px}.image-upload :deep(.t-upload__dragger){height:144px;width:100%;padding:16px;border:1px dashed var(--td-component-border);border-radius:2px;cursor:pointer}.image-upload :deep(.t-upload__trigger){width:100%;height:100%}
.upload-content{height:100%;display:flex;align-items:center;justify-content:center;flex-direction:column;gap:4px;color:var(--td-text-color-secondary)}.upload-content b{color:var(--td-brand-color);font-weight:400}.upload-content small{font-size:12px;color:var(--td-text-color-secondary)}
.image-source > .t-input__wrap{margin-top:16px}.image-source > .field-hint{margin-top:4px}
.architecture-options.t-radio-group {display:grid; grid-template-columns:repeat(auto-fit,minmax(min(194px,100%),1fr)); gap:12px; width:min(624px,100%);}
.architecture-options .architecture-choice {display:flex;align-items:center;height:70px;padding:8px 10px;margin:0;border:1px solid var(--td-component-border);border-radius:3px;}
.architecture-choice strong {display:block;font-size:16px;line-height:24px;font-weight:400;}
.architecture-choice small {display:block;color:var(--td-text-color-secondary);font-size:14px;line-height:22px;}
.architecture-choice.t-is-checked {border-color:var(--td-brand-color);background:var(--td-brand-color-light);}
.architecture-choice:hover {border-color:var(--td-brand-color-hover);}
.config-box,.port-box{background:var(--surface-subtle);border-radius:3px;padding:20px 24px}.config-box{width:100%;min-height:350px}.quota-row{display:flex;align-items:center;gap:12px;margin:0 0 12px}.quota-row>span:first-child{width:34px}.quota-input{display:flex;align-items:center;height:32px}.quota-input b{font-weight:400;background:#eee;border:1px solid var(--td-component-border);padding:5px 8px;line-height:20px;height:32px}.quota-input :deep(.t-input-number){width:96px}.quota-input :deep(.t-input-number .t-input){border-radius:0 3px 3px 0}.quota-note{font-size:12px;line-height:20px;color:var(--td-text-color-secondary);margin:0 0 20px 46px}.config-line{display:flex;align-items:center;gap:12px;margin-top:20px}.config-line>span:first-child{width:86px;flex:none}.config-line .t-input-number{width:96px}
.port-groups{width:100%;display:grid;gap:12px}.port-box{display:grid;grid-template-columns:46px minmax(0,1fr);gap:0 0;min-height:140px}.port-kind{padding-top:5px}.port-fields{display:grid;gap:12px}.port-row{display:grid;grid-template-columns:repeat(3,minmax(0,1fr)) var(--td-comp-size-m);gap:8px;align-items:center;min-width:0}.port-fields>.t-button{justify-self:start;padding-left:0}.port-row :deep(.t-select__wrap){min-width:0}
.create-footer{flex:none;border-top:1px solid var(--td-component-stroke);height:62px;display:flex;align-items:center;justify-content:flex-end;padding:0 max(24px,calc((100% - 900px)/2))}.create-footer>div{display:flex;gap:12px}
@media(max-width:1050px){.create-form{margin-top:48px}}
@media(max-width:700px){.form-content,.head-inner{width:calc(100% - 32px)}.create-form{margin-top:32px}.create-form :deep(.t-form__item){display:block}.create-form :deep(.t-form__label){width:auto!important;text-align:left}.name-pair{flex-wrap:wrap}.name-pair > :first-child{width:100%}.name-pair>span{display:none}.name-pair > :last-child{flex-basis:100%}.quota-row{flex-wrap:wrap}.port-box{padding:16px;display:block}.port-kind{display:block;margin-bottom:12px}.port-row{grid-template-columns:repeat(2,minmax(0,1fr)) var(--td-comp-size-m)}.port-row>.t-input__wrap:nth-child(3){grid-column:1 / 3}.port-row>.t-button{grid-column:3;grid-row:1 / 3}.create-footer{padding:0 16px}.version-choice{flex-wrap:wrap}}
@media(max-width:820px) {
  .create-form :deep(.t-form__item) {display:flex; flex-direction:column; }
  .create-form :deep(.t-form__label) { width:auto!important; }
  .create-form :deep(.t-form__controls) { margin-left:0!important; width:100%; }
  .config-box { padding:12px; }
  .config-line,.quota-row,.version-choice { flex-wrap:wrap; }
  .quota-note { margin-left:0; }
  .create-footer { padding:0 8px; }
  .create-footer>div { gap:6px; }
  .create-footer .t-button { padding-inline:10px; }
  .version-choice .t-input__wrap {max-width:100%;}
  .image-tabs :deep(.t-tabs__nav-item) {padding:0 8px;}
}
</style>
