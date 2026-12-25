<div align="center">

<p><img src="./docs/assets/readme/cover.png" alt="构序云 · 云计算资源管理平台适配体验重构，右侧展示机箱与节点的分层列表" width="100%" /></p>

<p><strong>简体中文</strong> | <a href="./READMEs/README.en.md">English</a></p>

<p><code>Vue 3</code>　<code>TypeScript</code>　<code>TDesign</code>　<code>C++17</code>　<code>SQLite</code></p>

<a href="https://gouxu-cloud.pages.dev/login"><img src="./docs/assets/readme/live-demo-zh.svg" width="360" alt="在线体验构序云 · gouxu-cloud.pages.dev" /></a>

</div>

# 构序云 · 云计算资源管理平台

构序云把节点巡检、算法组件管理和业务链路编排放在同一个控制台里。从机箱槽位图可以直接定位异常节点并查看负载趋势。进入组件列表可以创建组件、管理版本，进入链路仓库可以查看拓扑并调整节点顺序。

**[在线体验](https://gouxu-cloud.pages.dev/login)** 已预填共享管理员账号，点击「登录」即可进入。所有人共用一份数据，保存的修改对其他人可见。请勿填写敏感信息或上传私有文件。

## 数据从哪里来

| 页面内容 | 数据来源与更新方式 |
| --- | --- |
| 节点监控 | 演示环境有 30 台机箱、126 个模拟节点。C++ 根据节点 ID 和服务器时间，每 3 秒计算一次 CPU、内存、温度等读数。列表和历史曲线使用同一套计算规则。上电、下电和复位仅影响模拟节点。 |
| 组件与链路 | 首次启动演示环境时，后端将[初始样例](./backend/seed/)写入空的 SQLite 数据库。此后新建、编辑和删除都会保存，其他人刷新后即可看到变化。 |
| 主机监控 | C++ 从所在主机的操作系统采集实际指标，仅站主可查看。 |
| 只读样例 | 当 Cloudflare 无法连接 C++ 服务时，页面切换到固定样例，暂停写入。连接恢复后，页面重新加载共享数据。 |

## 前后端如何协作

前端使用 **Vue 3、TypeScript 和 TDesign**，通过 Axios 请求同源的 `/api`。后端使用 **C++17 和 cpp-httplib** 提供 HTTP 接口，通过 SQLite 保存业务数据。节点列表通过服务器发送事件（SSE）接收实时推送，推送中断时自动改为轮询。

- **本地开发**　Vite 将 `/api` 转发到本机的 C++ 服务，默认端口为 `8080`。
- **在线演示**　Cloudflare Pages 托管前端，Worker 校验登录会话。Mac 上的 Node.js 连接器通过 WebSocket 与 Cloudflare 保持连接，将业务请求转给 C++ 服务。D1 只保存会话信息。
- **自建服务器**　可选用 [Nginx](./DEPLOYMENT.md#自管-linux-服务器方案) 托管前端静态文件，并将 `/api/` 反向代理到 C++ 服务。当前在线演示未使用 Nginx。

## 本地运行

按[开发指南](./DEVELOPMENT.md#本地启动)准备编译环境后，在仓库根目录运行以下命令。

```sh
cd frontend
npm ci
npm run dev:all
```

打开[本地登录页](http://127.0.0.1:5173/login)即可体验。本地和在线演示使用各自独立的数据库。

[开发与配置](./DEVELOPMENT.md) · [接口说明](./DEVELOPMENT.md#api-和数据范围) · [部署指南](./DEPLOYMENT.md)
