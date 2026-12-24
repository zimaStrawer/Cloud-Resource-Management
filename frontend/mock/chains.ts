import { randomUUID } from 'node:crypto'
import type { Connect, Plugin } from 'vite'
import type { Chain, ChainDetailInput, ChainInput, ChainNode } from '../src/api/chains'

const names=[
  ['电机振动异常诊断链路','面向产线电机的振动数据采集、清洗、特征提取与异常识别流程。'],
  ['装配线质量检测链路','对装配图像进行增强、缺陷检测与质量结果上报。'],
  ['设备健康评估链路','融合设备运行状态与特征数据，形成设备健康评估结果。'],
  ['空压机能耗分析链路','汇总空压机能耗数据，完成校准、指标计算与分析结果上报。'],
  ['泵站故障诊断链路','对泵站振动数据进行滤波、故障识别与诊断结果上报。'],
  ['产线工况监控链路','接入产线设备数据并完成格式转换、工况关联与结果上报。'],
] as const
const flow:ChainNode[]=[
  {label:'任务配置解析',kind:'capture',input:'input_1',output:'output_1'},
  {label:'振动数据采集',kind:'capture',input:'input_1',output:'output_1'},
  {label:'任务配置执行',kind:'clean',input:'input_1',output:'output_1'},
  {label:'聚合清洗配置',kind:'extract',input:'input_1',output:'output_1'},
  {label:'特征提取',kind:'extract',input:'input_1',output:'output_1'},
  {label:'结果上报',kind:'output',input:'input_1',output:'output_1'},
]
const detailFlow:ChainNode[]=[
  {label:'任务配置解析',kind:'capture',input:'input_1',output:'output_1'},
  {label:'集群资源采集',kind:'capture',input:'input_1',output:'output_1'},
  {label:'任务配置解析1',kind:'clean',input:'input_1',output:'output_1'},
  {label:'扩缩容执行',kind:'extract',input:'input_1',output:'output_1'},
]
function seed():Chain[] {
  return Array.from({length:48},(_,i)=>({
    id:'chain-'+(i+1),name:names[i%6][0],identifier:i===0?'zzz-111':`pipeline-${String(i+1).padStart(3,'0')}`,
    description:i===0?names[0][1]+names[0][1]:names[i%6][1],scene:['故障诊断','质量检测','状态评估','能耗分析','故障诊断','工况监控'][i%6],
    object:['电机','装配线','设备','空压机','泵站','产线'][i%6],capability:['振动分析','图像分析','特征融合','能耗分析','振动分析','实时监控'][i%6],
    tags:['故障诊断','振动分析','实时处理'],owner:i===0?'陈昱':'',updated:'2026-08-17',public:i<35,trashed:false,
    versions:i<30?3:2,nodes:(i===0?detailFlow:flow).map(node=>({...node})),
    createdAt:i===0?'2026-05-16 14:32':'2026-06-01 10:00',updatedAt:i===0?'2026-08-10 09:45':'2026-08-17 09:45',updatedBy:i===0?'陈昱':'ZimaStraw',autoRebuild:0,
  }))
}
export function chainsMock():Plugin {
  const items=seed()
  const handle:Connect.NextHandleFunction=async(req,res,next)=>{
    const path=new URL(req.url||'/', 'http://localhost').pathname
    const match=/^\/api\/chains(?:\/([^/]+)(?:\/(action))?)?$/.exec(path)
    if(!match)return next()
    res.setHeader('Content-Type','application/json; charset=utf-8')
    res.setHeader('Cache-Control','no-store')
    const [,id,resource]=match
    try {
      if(!id && req.method==='GET')return res.end(JSON.stringify({items,newThisMonth:8}))
      const item=items.find(row=>row.id===id)
      if(id && !item){res.statusCode=404;throw Error('找不到该链路')}
      if(item && !resource && req.method==='GET')return res.end(JSON.stringify(item))
      let text=''
      for await(const chunk of req)text+=chunk
      const body=JSON.parse(text||'{}') as Partial<ChainInput & ChainDetailInput>&{action?:string;nodes?:ChainNode[]}
      if(!id && req.method==='POST') {
        if(!body.name?.trim()||!body.identifier?.trim()||!body.scene?.trim()||!body.object?.trim()||!body.capability?.trim())throw Error('请填写链路名称、标识和分类')
        if(!/^[a-zA-Z0-9][a-zA-Z0-9._-]*$/.test(body.identifier)||items.some(row=>row.identifier===body.identifier))throw Error('链路标识无效或已存在')
        const created:Chain={id:randomUUID(),name:body.name.trim(),identifier:body.identifier,
          description:(body.description||'').trim(),scene:body.scene,object:body.object,capability:body.capability,
          tags:[body.scene,body.capability,'实时处理'],owner:'ZimaStraw',updated:new Date().toISOString().slice(0,10),
          public:false,trashed:false,versions:1,nodes:flow.map(node=>({...node}))}
        items.unshift(created)
        return res.end(JSON.stringify(created))
      }
      if(item && !resource && req.method==='PATCH') {
        if(Array.isArray(body.nodes)){
          if(!body.nodes.length||!body.nodes.every(node=>node && typeof node.label==='string' && node.label.trim() && typeof node.input==='string' && typeof node.output==='string' && ['capture','clean','extract','output'].includes(node.kind)))throw Error('节点信息不完整')
          item.nodes=body.nodes.map(node=>({...node,label:node.label.trim()}))
          item.updatedAt=new Date().toISOString().slice(0,16).replace('T',' ');item.updated=item.updatedAt.slice(0,10);item.updatedBy='ZimaStraw'
          return res.end(JSON.stringify(item))
        }
        if(!body.name?.trim() || typeof body.description!=='string' || typeof body.public!=='boolean' || !Array.isArray(body.tags) || !body.tags.every(tag=>typeof tag==='string') || typeof body.autoRebuild!=='number')throw Error('基本信息不完整')
        item.name=body.name.trim();item.description=body.description.trim();item.public=body.public
        item.tags=body.tags.map(tag=>tag.trim()).filter(Boolean);item.autoRebuild=body.autoRebuild
        item.updatedAt=new Date().toISOString().slice(0,16).replace('T',' ');item.updated=item.updatedAt.slice(0,10);item.updatedBy='ZimaStraw'
        return res.end(JSON.stringify(item))
      }
      if(item && resource==='action' && req.method==='POST') {
        if(body.action==='trash' && !item.trashed)item.trashed=true
        else if(body.action==='restore' && item.trashed)item.trashed=false
        else if(body.action==='deploy' && !item.trashed){/* 留存仓库数据；部署流程由后续链路部署页承接。 */}
        else throw Error('当前链路无法执行此操作')
        return res.end(JSON.stringify({ok:true}))
      }
      res.statusCode=405;throw Error('不支持的请求')
    } catch(e){if(res.statusCode===200)res.statusCode=400;res.end(JSON.stringify({message:e instanceof Error?e.message:'请求失败'}))}
  }
  return {name:'chains-mock',configureServer(server){server.middlewares.use(handle)},configurePreviewServer(server){server.middlewares.use(handle)}}
}
