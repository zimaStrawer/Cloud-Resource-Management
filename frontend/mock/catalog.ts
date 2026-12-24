import type { Connect, Plugin } from 'vite'
import { randomUUID } from 'node:crypto'
import { createWriteStream, mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pipeline } from 'node:stream/promises'
import { architectures, systems, sources, type CatalogAsset, type ComponentInput, type Category, type ComponentDetail, type ComponentVersion, type VersionInput, type ComponentEvent, type ComponentRegistration, type DeviceAsset } from '../src/api/catalogTypes'

const groups: [string, number, [string, number][]][] = [
  ['数据采集',18,[['电流采集',10],['振动采集',8]]],
  ['数据处理',34,[['数据清洗',5],['格式转换',4],['时间对齐',4],['重采样',4],['去噪滤波',6],['归一化处理',2],['特征选择与降维',3],['特征提取',6]]],
  ['信号分析',16,[['频谱分析',9],['时域分析',7]]], ['融合与计算',12,[['多源融合',7],['统计计算',5]]],
  ['智能分析',20,[['异常检测',12],['趋势预测',8]]], ['模型推理',13,[['在线推理',8],['批量推理',5]]],
  ['数据输出',5,[['结果输出',5]]], ['通用工具',8,[['格式校验',8]]],
]
const categories: Category[] = groups.map(([label,,leaves]) => ({ label, children: leaves.map(([name])=>name) }))
const featuredDevices: Omit<DeviceAsset,'id'>[] = [
  {model:'S7-1500',manufacturer:'西门子',type:'PLC',protocol:'OPC UA',firmware:'V2.8–V3.1'},
  {model:'FX5U',manufacturer:'三菱',type:'PLC',protocol:'Modbus TCP',firmware:'V1.2+'},
  {model:'FX5U',manufacturer:'三菱',type:'PLC',protocol:'Modbus TCP',firmware:'V1.2+'},
  {model:'MV-CE200',manufacturer:'海康机器人',type:'工业相机',protocol:'GigE Vision',firmware:'V3.x'},
  {model:'IMx-8',manufacturer:'SKF',type:'振动设备',protocol:'MQTT',firmware:'V2.4+'},
]
const deviceCatalog: DeviceAsset[] = Array.from({length:201},(_,index)=>({id:`device-${index+1}`,...(featuredDevices[index] || {
  model:[`S7-${1200+index}` ,`FX${5+index}U`,`MV-CE${200+index}`,`IMx-${index}`][index%4],
  manufacturer:['西门子','三菱','海康机器人','SKF'][index%4],
  type:['PLC','PLC','工业相机','振动设备'][index%4],
  protocol:['OPC UA','Modbus TCP','GigE Vision','MQTT'][index%4],
  firmware:['V2.8–V3.1','V1.2+','V3.x','V2.4+'][index%4],
})}))
function seed(): CatalogAsset[] {
  const leaves = groups.flatMap(([, , children]) => children.flatMap(([name, count]) => Array<string>(count).fill(name)))
  const firstSystems = [0,1,2,2,3,3,3,3,3,3]
  const firstSources = [0,0,0,1,1,2,1,0,0,0]
  return Array.from({length: leaves.length + 3}, (_, i) => {
    const category = i === 0 ? '特征提取' : leaves[i] || '电流采集'
    const sample = i < 10
    const name = sample ? '电流数据采集' : category + '组件'
    const status = i === 9 || (i >= 120 && i < 126) ? '草稿' : i === 8 || (i >= 110 && i < 120) ? '已停用' : i === 3 || (i >= 101 && i < 110) ? '待激活' : '已启用'
    const version = status === '草稿' || status === '待激活' ? '' : i === 0 ? 'v1.3.0-dev+20260810.0945.01' : 'v1.2.0-dev'
    return { id: 'cmp-'+(i+1), name, identifier: i === 0 ? 'vibration-feature-extractor' : (sample ? 'current-collector-' : 'signal-processor-') + (i+1),
      category, source: i >= leaves.length ? '项目自研' : sources[sample ? firstSources[i] : i%3], os: systems[sample ? firstSystems[i] : i%4],
      arch: i < 10 || i%4 ? 'x86_64' : 'ARM64', status, version, draft: status === '草稿', trashed: i >= leaves.length,
      owner: i === 0 ? '陈昱' : i < 18 ? 'ZimaStraw' : ['陈昱','张三'][i%2], config: '4C/8GiB/GPU加速', updated: i === 0 ? '2026-08-10 09:45' : '2026-08-17 14:32',
      description: i === 0 ? '从设备振动时序数据中提取时域与频域特征，为异常检测和故障诊断提供输入' : name+'，用于'+category+'任务。' }
  })
}
export function catalogMock(): Plugin {
  const items = seed()
  const versions = new Map<string, ComponentVersion[]>()
  const events = new Map<string, ComponentEvent[]>()
  const metadata = new Map<string, {visibility:string;device:string;deviceIds:string[]}>()
  const imageDirectory = join(tmpdir(), `crm-component-images-${process.pid}`)
  const demoImage = 'registry.haier.net/cloud-platform/container-service/frontend-gateway/nginx:1.25.4-alpine3.19-build-20260820'
  const inputs = [{name:'vibration_raw',format:'Float32Array',description:'帮助用户理解端口用途'},{name:'vibration_raw',format:'Float32Array',description:'帮助用户理解端口用途'}]
  const outputs = [{name:'feature_vector',format:'Float32Array',description:'帮助用户理解端口用途'},{name:'quality_status',format:'Float32Array',description:'帮助用户理解端口用途'}]
  function componentVersions(item: CatalogAsset) {
    if (!versions.has(item.id)) versions.set(item.id, item.id === 'cmp-1'
      ? Array.from({length:6}, (_, index) => ({
          id:'version-'+index,
          name:index === 0 ? item.version : `v1.2.${8-index}-dev+20260812.164210.c91fd30`,
          created:'2026-08-10 09:45',creator:'陈昱',
          description:'这是一段版本说明文字这是一段版本说明文字这是一段版本说明文字这是一段版本说明文字',
          image:demoImage,cpuRequest:6,cpuLimit:12,memoryRequest:12,memoryLimit:24,accelerator:false,
          inputs:inputs.map(port=>({...port})),outputs:outputs.map(port=>({...port})),
        }))
      : item.version ? [{id:'version-0',name:item.version,created:item.updated,creator:item.owner,
          description:item.description,image:'',cpuRequest:4,cpuLimit:8,memoryRequest:8,memoryLimit:16,
          accelerator:false,inputs:[],outputs:[]}] : [])
    return versions.get(item.id)!
  }
  function record(item: CatalogAsset, action: string, at: string) {
    const history = events.get(item.id) || []
    history.unshift({id:randomUUID(),action,at,operator:'ZimaStraw'})
    events.set(item.id,history)
  }
  function componentDetail(item: CatalogAsset): ComponentDetail {
    return {...item,visibility:metadata.get(item.id)?.visibility || '平台公开',device:metadata.get(item.id)?.device || (item.id === 'cmp-1' ? '西门子 S7-1500 PLC' : '—'),deviceIds:metadata.get(item.id)?.deviceIds,
      created:item.id === 'cmp-1' ? '2026-05-16 14:32' : item.updated,
      creator:item.id === 'cmp-1' ? '陈昱' : item.owner,
      updatedBy:item.id === 'cmp-1' ? '陈昱' : item.owner,
      versions:componentVersions(item),events:events.get(item.id) || []}
  }
  function validateVersion(body: Partial<VersionInput>, item: CatalogAsset, excludeId?: string): VersionInput {
    if (!body.name?.trim() || componentVersions(item).some(version=>version.name === body.name && version.id !== excludeId)) throw Error('请填写不重复的版本号')
    if (!body.image?.trim()) throw Error('请填写镜像来源')
    for (const [request,limit] of [[body.cpuRequest,body.cpuLimit],[body.memoryRequest,body.memoryLimit]]) {
      if (typeof request !== 'number' || typeof limit !== 'number' || !Number.isFinite(request) || !Number.isFinite(limit) || request <= 0 || limit < request) throw Error('资源配额需大于 0，且 limit 不小于 request')
    }
    if (typeof body.description !== 'string' || typeof body.accelerator !== 'boolean' || !Array.isArray(body.inputs) || !Array.isArray(body.outputs)) throw Error('版本配置无效')
    for (const port of [...body.inputs,...body.outputs]) if (typeof port.name !== 'string' || !port.name.trim() || typeof port.format !== 'string' || !port.format.trim() || typeof port.description !== 'string') throw Error('端口配置无效')
    return {name:body.name.trim(),image:body.image.trim(),description:body.description.trim(),
      cpuRequest:body.cpuRequest!,cpuLimit:body.cpuLimit!,memoryRequest:body.memoryRequest!,memoryLimit:body.memoryLimit!,
      accelerator:body.accelerator,inputs:body.inputs,outputs:body.outputs}
  }
  function validate(input: Partial<ComponentInput>, id?: string): ComponentInput {
    const {name, identifier, category, arch, os, description} = input
    if (typeof name !== 'string' || !name.trim() || name.length>50 || !/^[\p{L}\p{N}_-]+$/u.test(name.trim()) || typeof identifier !== 'string' || !/^[a-zA-Z0-9][a-zA-Z0-9._-]*$/.test(identifier)) throw Error('请填写组件名称和有效标识')
    if (items.some(item=>item.id !== id && item.identifier === identifier)) throw Error('组件标识已存在')
    if (!category || !categories.some(group=>group.children.includes(category)) || !arch || !architectures.includes(arch) || !os || !systems.includes(os)) throw Error('组件配置无效')
    if (typeof description !== 'string') throw Error('组件说明无效')
    return {name:name.trim(),identifier,category,arch,os,description:description.trim()}
  }
  const handle: Connect.NextHandleFunction = async (req,res,next) => {
    const path = new URL(req.url || '/', 'http://localhost').pathname
    if (path === '/api/devices' && req.method === 'GET') {
      res.setHeader('Content-Type','application/json; charset=utf-8')
      return res.end(JSON.stringify(deviceCatalog))
    }
    if (path === '/api/component-images' && req.method === 'POST') {
      res.setHeader('Content-Type','application/json; charset=utf-8')
      try {
        const filename = decodeURIComponent(String(req.headers['x-file-name'] || ''))
        if (!/\.(tar|tar\.gz|tgz)$/i.test(filename) || Number(req.headers['content-length'] || 0) > 512 * 1024 * 1024) throw Error('仅支持不超过 0.5GB 的 tar / tar.gz / tgz 镜像包')
        mkdirSync(imageDirectory,{recursive:true})
        const key = randomUUID()
        await pipeline(req,createWriteStream(join(imageDirectory,key)))
        return res.end(JSON.stringify({image:`local://${key}/${encodeURIComponent(filename)}`}))
      } catch (error) { res.statusCode=400;return res.end(JSON.stringify({message:error instanceof Error?error.message:'上传失败'})) }
    }
    const match = /^\/api\/components(?:\/([^/]+)(?:\/(action|versions)(?:\/([^/]+)(?:\/(activate))?)?)?)?$/.exec(path)
    if (!match) return next()
    res.setHeader('Content-Type','application/json; charset=utf-8')
    res.setHeader('Cache-Control','no-store')
    const [,id,resource,versionId,versionAction] = match
    try {
      if (!id && req.method === 'GET') return res.end(JSON.stringify({categories,items}))
      const item = items.find(row=>row.id === id)
      if (id && !item) { res.statusCode=404; throw Error('找不到该组件') }
      if (item && !resource && req.method === 'GET') return res.end(JSON.stringify(componentDetail(item)))
      let text = ''
      for await (const chunk of req) text += chunk
      const body = JSON.parse(text || '{}')
      const updated = new Date().toLocaleString('sv-SE',{timeZone:'Asia/Shanghai'}).slice(0,16)
      if (!id && req.method === 'POST') {
        const registration = body as Partial<ComponentRegistration>
        const isPageRegistration = registration.component && registration.version && (registration.mode === 'draft' || registration.mode === 'register')
        const data = validate(isPageRegistration ? registration.component! : body)
        const id = randomUUID()
        const item: CatalogAsset = {...data,id,updated,owner:'ZimaStraw',source:'项目自研',draft:!isPageRegistration || registration.mode==='draft',trashed:false,
          status:registration.mode==='register' ? '待激活' : '草稿',config:'—',version:''}
        if (isPageRegistration) {
          const {version,component,mode} = registration as ComponentRegistration
          if (!['平台公开','仅本项目'].includes(component.visibility) || !component.device.trim() || !Array.isArray(component.deviceIds)
            || !component.deviceIds.length || component.deviceIds.some(key=>!deviceCatalog.some(device=>device.id===key))) throw Error('请选择可见范围和适配设备')
          if (mode === 'register') {
            validateVersion(version,item)
            if (!version.inputs.length || !version.outputs.length) throw Error('请至少配置一个输入端口和一个输出端口')
            if (version.accelerator && (!Number.isInteger(version.acceleratorCount) || version.acceleratorCount<1)) throw Error('请填写有效的加速卡数')
          }
          if (!architectures.includes(version.architecture) || !['local','registry','url'].includes(version.imageSource)) throw Error('部署配置无效')
          if (version.name.trim() || version.image.trim()) {
            versions.set(id,[{...version,id:randomUUID(),created:updated,creator:'ZimaStraw'}])
          }
          metadata.set(id,{visibility:component.visibility,device:component.device,deviceIds:component.deviceIds})
          item.config=version.cpuRequest && version.memoryRequest ? `${version.cpuRequest}C/${version.memoryRequest}GiB${version.accelerator ? '/'+version.acceleratorType+'加速' : ''}` : '—'
        }
        items.unshift(item)
        return res.end(JSON.stringify({id}))
      } else if (item && !resource && req.method === 'PATCH') {
        if (item.trashed || item.source === '平台内置') throw Error('当前组件不可编辑')
        Object.assign(item, validate(body,id), {updated})
        record(item,'编辑基本信息',updated)
      } else if (item && resource === 'versions' && !versionId && req.method === 'POST') {
        if (item.trashed || item.source === '平台内置') throw Error('当前组件不可新建版本')
        const input=validateVersion(body,item)
        const created: ComponentVersion={...input,id:randomUUID(),created:updated,creator:'ZimaStraw'}
        componentVersions(item).unshift(created)
        item.updated=updated;record(item,`新建版本 ${created.name}`,updated)
        return res.end(JSON.stringify(created))
      } else if (item && resource === 'versions' && versionId && !versionAction && req.method === 'PATCH') {
        const version=componentVersions(item).find(row=>row.id===versionId)
        if (!version || item.trashed || item.source === '平台内置') throw Error('当前版本不可编辑')
        const input=validateVersion(body,item,versionId)
        if (item.version === version.name) item.version=input.name
        Object.assign(version,input);item.updated=updated;record(item,`编辑版本 ${version.name}`,updated)
        return res.end(JSON.stringify(version))
      } else if (item && resource === 'versions' && versionId && versionAction === 'activate' && req.method === 'POST') {
        const version=componentVersions(item).find(row=>row.id===versionId)
        if (!version || item.trashed || item.source === '平台内置') throw Error('当前版本不可激活')
        validateVersion(version,item,versionId)
        item.version=version.name;item.status='已启用';item.updated=updated;record(item,`激活版本 ${version.name}`,updated)
      } else if (item && resource === 'action' && req.method === 'POST') {
        if (item.source === '平台内置') throw Error('内置组件由平台维护')
        if (body.action === 'restore' && item.trashed) item.trashed=false
        else if (body.action === 'trash' && !item.trashed) item.trashed=true
        else if (body.action === 'disable' && !item.trashed && item.status === '已启用') item.status='已停用'
        else if (body.action === 'enable' && !item.trashed && item.status === '已停用') item.status='已启用'
        else throw Error('当前状态无法执行此操作')
        item.updated=updated
        record(item,body.action === 'trash' ? '删除组件' : body.action === 'disable' ? '停用组件' : body.action === 'enable' ? '启用组件' : '恢复组件',updated)
      } else { res.statusCode=405; throw Error('不支持的请求') }
      res.end(JSON.stringify({ok:true}))
    } catch (error) {
      if (res.statusCode === 200) res.statusCode=400
      res.end(JSON.stringify({message:error instanceof Error ? error.message : '请求失败'}))
    }
  }
  return {name:'component-catalog-mock',configureServer(server){server.middlewares.use(handle)},configurePreviewServer(server){server.middlewares.use(handle)}}
}
