// Only repository fixtures go into the Worker. No Mac data or uploads are cached.
import components from '../../backend/seed/components.json' with {type:'json'}
import categories from '../../backend/seed/categories.json' with {type:'json'}
import chains from '../../backend/seed/chains.json' with {type:'json'}
import devices from '../../backend/seed/devices.json' with {type:'json'}
import boxes from '../../backend/seed/chassis.json' with {type:'json'}
import profiles from '../../backend/seed/node-details.json' with {type:'json'}
import sensors from '../../backend/seed/sensors.json' with {type:'json'}

const host = {id:'LOCAL',source:'host',model:'主机未连接',slots:1,cores:0,memoryGB:0,gpus:null,
  nodes:[{id:'local',slot:1,name:'localhost',ip:'127.0.0.1',status:'离线',kind:'后端主机',source:'host',load:null}]}
const catalog = components.map(({versions,events,device,deviceIds,created,creator,visibility,updatedBy,...item})=>item)
const pipeline = chains.map(({events,...item})=>item)

function list(query) {
  const monitor = query.get('scope') === 'host'
  const all = monitor ? [host] : boxes
  const field = query.get('field') || 'ip'
  const keyword = (query.get('keyword') || '').trim().toLowerCase()
  const focus = query.get('focusNode')
  const filtered = all.filter(box=>box.nodes.some(node=>{
    if (query.get('alertsOnly')==='true' && node.status==='在线') return false
    for (const key of ['status','kind']) if (query.get(key) && query.get(key)!==node[key]) return false
    return (field==='chassis'?box.id:field==='node'?node.name:node.ip).toLowerCase().includes(keyword)
  }))
  const size = Math.min(100,Math.max(1,parseInt(query.get('pageSize')) || 10))
  const index = focus ? filtered.findIndex(box=>box.nodes.some(node=>node.id===focus)) : -1
  const page = index>=0 ? Math.floor(index/size)+1 : Math.max(1,parseInt(query.get('page')) || 1)
  const nodes = all.flatMap(box=>box.nodes)
  const online = nodes.filter(node=>node.status==='在线').length
  const sum = key=>all.reduce((total,box)=>total+box[key],0)
  return {items:filtered.slice((page-1)*size,page*size),total:filtered.length,page,
    source:monitor?'host':'example',canSimulate:false,kinds:[...new Set(nodes.map(n=>n.kind))],
    summary:{total:nodes.length,online,abnormal:nodes.length-online,cores:sum('cores'),
      memoryTB:Math.round(sum('memoryGB')*1000/1024)/1000,gpus:monitor?null:sum('gpus')}}
}

function diagnostics(id,range) {
  const box = id==='local' ? host : boxes.find(b=>b.nodes.some(n=>n.id===id))
  if (!box) return
  const {nodes,...chassis} = box
  const board = nodes.find(n=>n.id===id)
  const active = board.status!=='离线'
  const result = {...profiles[board.kind], ...profiles[id], board, chassis, identifier:id, activated:active,
    source:id==='local'?'host':'example',canSimulate:false,observedAt:null,times:[],series:[],sensors:[]}
  if (!active) return result
  // Display the fixed sample window. Never stamp samples with the current time.
  const minutes = range==='24h'?1440:range==='15m'?15:60
  const count = sensors[0].values.length
  const end = Date.UTC(2026,7,17,1,45)
  result.times = Array.from({length:count},(_,i)=>end-Math.round(minutes*60000*(count-1-i)/(count-1)))
  result.sensorGroup = '硬件健康样例'
  result.sensors = sensors.map(s=>({...s,times:result.times,current:false}))
  result.series = [['CPU','cpu'],['内存','memory'],['GPU','gpu']].map(([label,key])=>({
    label, values:Array(count).fill(board.load?.[key] ?? 0),
  }))
  return result
}

export function sample({pathname,searchParams}) {
  if (pathname==='/api/chassis') return list(searchParams)
  if (pathname==='/api/devices') return devices
  if (pathname==='/api/components') return {categories,items:catalog}
  if (pathname==='/api/chains') {
    const month = new Date().toISOString().slice(0,7)
    return {items:pipeline,month,newThisMonth:pipeline.filter(i=>!i.trashed && i.createdAt.startsWith(month)).length}
  }
  const [,group,id,tail] = pathname.match(/^\/api\/(components|chains|nodes)\/([\w-]+)(\/diagnostics)?$/) || []
  if (group==='nodes' && tail) return diagnostics(id,searchParams.get('range'))
  if (tail) return
  if (group==='chains') return chains.find(i=>i.id===id)
  if (group==='components') {
    const item = components.find(i=>i.id===id)
    if (item) return {...item,categoryPath:categories.find(c=>c.children.includes(item.category))?.label+' / '+item.category}
  }
}
