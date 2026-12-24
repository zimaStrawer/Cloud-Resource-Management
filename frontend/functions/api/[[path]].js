// 只向显式绑定的后端转发 API。未绑定时不能让 SPA 回退返回 200 和 index.html。
export async function onRequest({ request, env }) {
  if (env.CLOUD_API) {
    try {
      return await env.CLOUD_API.fetch(request)
    } catch {
      // 不把上游地址或内部异常返回给浏览器。
    }
  }
  return Response.json({ message: '后端服务暂不可用，请稍后重试' }, {
    status: 503,
    headers: { 'Cache-Control': 'no-store' },
  })
}
