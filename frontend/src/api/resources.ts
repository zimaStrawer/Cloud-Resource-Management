import { http } from './http'
import type { NodeDiagnostics, PowerAction, ResourcePage, ResourceQuery, TrendRange } from './types'


export async function getResources(query: ResourceQuery, signal: AbortSignal) {
  // 页码、筛选条件放进查询串。C++ 返回机箱分页和全局汇总。
  const response = await http.get<ResourcePage>('/chassis', { params: query, signal })
  return response.data
}

export function resourceStreamUrl(query: ResourceQuery) {
  return http.getUri({ url: '/chassis/stream', params: { ...query, scope:'inventory' } })
}

export async function changePower(ids: string[], action: PowerAction) {
  // 批量操作传板卡 ID。机箱勾选已在页面转换为该机箱内的板卡 ID。
  await http.post('/nodes/power', { ids, action })
}

export async function getNodeDiagnostics(id: string, range: TrendRange, signal: AbortSignal) {
  // 节点 ID 进入路径，图表选择的时间范围进入查询串。
  const response = await http.get<NodeDiagnostics>(`/nodes/${encodeURIComponent(id)}/diagnostics`, {
    params: { range }, signal,
  })
  return response.data
}
