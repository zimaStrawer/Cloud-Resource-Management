<div align="center">

<p><img src="../docs/assets/readme/cover.png" alt="Gouxu Cloud console redesign showing nodes grouped by chassis" width="100%" /></p>

<p><a href="../README.md">简体中文</a> | <strong>English</strong></p>

<p><code>Vue 3</code>　<code>TypeScript</code>　<code>TDesign</code>　<code>C++17</code>　<code>SQLite</code></p>

<a href="https://gouxu-cloud.pages.dev/login"><img src="../docs/assets/readme/live-demo-en.svg" width="360" alt="Open the Gouxu Cloud demo at gouxu-cloud.pages.dev" /></a>

</div>

# Gouxu Cloud · Cloud Resource Management

Gouxu Cloud brings node monitoring, algorithm components and processing pipelines into one console. Use the chassis slot map to locate a node and inspect its load history, manage component versions, or edit a pipeline in the topology view.

**[Open the live demo](https://gouxu-cloud.pages.dev/login)** and click **登录** (Sign in). The credentials are already filled in. Everyone uses the same administrator account and database. Other visitors can see your changes. Please keep sensitive data and private files out of the demo.

## Where the data comes from

| View | Source and updates |
| --- | --- |
| Node monitoring | The demo has 30 chassis and 126 simulated nodes. Every three seconds, the C++ service uses the node ID and server time to calculate CPU usage, memory usage, temperature and other readings. The list and history charts use the same calculation. Power controls affect simulated nodes only. |
| Components and pipelines | The backend populates an empty demo database with [sample records](../backend/seed/). SQLite persists subsequent changes. Other visitors can refresh to see them. |
| Host monitoring | The service reads actual metrics from its host operating system. Only the site owner can view them. |
| Read-only mode | If Cloudflare loses its connection to the C++ service, the console displays fixed samples and pauses writes. It reloads shared data when the connection returns. |

## How the system works

The **Vue 3, TypeScript and TDesign** frontend uses Axios to call same-origin `/api` endpoints. The **C++17** backend serves HTTP requests with cpp-httplib and stores application data in SQLite. The node list receives updates via Server-Sent Events (SSE) and falls back to polling if the stream drops.

- **Local development** — Vite proxies `/api` to the local C++ service on port `8080` by default.
- **Live demo** — Cloudflare Pages serves the frontend. A Worker checks login sessions, and D1 holds session data only. A Node.js connector on the Mac maintains a WebSocket connection to Cloudflare and forwards application requests to the C++ service.
- **Self-hosting** — [Nginx](../DEPLOYMENT.md#自管-linux-服务器方案) can serve the frontend and proxy `/api/` to C++ on Linux. The live demo runs without Nginx.

## Run locally

Install the [build prerequisites](../DEVELOPMENT.md#本地启动), then run these commands from the repository root.

```sh
cd frontend
npm ci
npm run dev:all
```

[Open the local console](http://127.0.0.1:5173/login). The local instance has its own database, separate from the shared demo.

[Development guide](../DEVELOPMENT.md) · [API reference](../DEVELOPMENT.md#api-和数据范围) · [Deployment guide](../DEPLOYMENT.md) (in Chinese)
