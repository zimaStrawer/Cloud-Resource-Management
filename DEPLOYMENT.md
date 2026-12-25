# 构序云部署

## Cloudflare Pages

[构序云登录页](https://gouxu-cloud.pages.dev/login) 使用 Cloudflare Pages 的 `gouxu-cloud` 项目。前后端源码在同一个 GitHub 私有仓库。前端采用直接上传，推送 Git 提交不会自动更新线上版本。重新发布时，在已登录 Cloudflare 的终端从仓库根目录执行以下命令。

```sh
cd frontend
npm ci
npm run build
npx --yes wrangler@4.141.0 pages deploy dist --project-name gouxu-cloud --branch main --commit-hash "$(git rev-parse HEAD)"
```

在 `frontend/` 下发布以便 Wrangler 同时打包 `functions/`。静态文件使用 Vue 的路由回退。`/api/*` 交给 Pages Function 处理。它只转发到绑定名为 `CLOUD_API` 的服务。没有绑定或上游不可用时返回 HTTP 503 和 JSON，登录暂不可用。不要将开发环境口令或服务令牌写进前端。

## 共享管理员与离线兜底

[统一登录页](https://gouxu-cloud.pages.dev/login) 和旧的 `/login?admin=1` 链接都预填共享管理员。打开网站的任何人都可以登录，创建、修改、删除和恢复同一份业务库中的可编辑组件及链路，也可以操作模拟节点。保存后，其他人刷新即可看到结果。操作记录统一标记为「共享管理员」，无法区分具体访客。请勿在共享站点填写敏感信息、私有仓库凭据或上传机密文件。原只读账号已停用，旧页面刷新后需要重新点击登录。

共享账号配置 `frontend/src/api/shared-admin.json` 随网页公开。Worker 校验会话并向连接器标明共享身份，私有主机监控仍只对站主开放。点击「切换账号」或打开[手动登录页](https://gouxu-cloud.pages.dev/login?manual=1) 可使用个人 `admin` 账户。已登录时先退出。站主密码保存在 `~/Library/Application Support/GouxuCloud/admin-password.txt`，不要把这个目录提交到仓库。

共享登录与写操作分别按来源 IP 限流，每分钟各 60 次。共享上传受 100 MiB 单文件和 1 GiB 镜像目录总量限制。关闭公开写入时，将 `deploy/edge/wrangler.jsonc` 的 `SHARED_ADMIN_ENABLED` 设为 `"0"` 并重新发布 Worker，已有共享会话也将无法访问。更新共享账号配置时需先发布 Worker 再发布 Pages。

Pages 通过 `CLOUD_API` 调用私有 Worker。D1 只保存登录会话凭据的摘要与过期时间，Cookie 有效期为 8 小时。发布后执行 `node frontend/tests/public-demo.mjs` 验证共享登录、创建入口和主机隔离。测试不修改业务数据。

Mac 用户登录后，launchd 启动独立的 C++ 服务及连接器。C++ 监听 `127.0.0.1:18746`，SQLite、上报历史和上传镜像保存在上述目录的 `data/` 中。连接器通过加密 WebSocket 主动连到站点的 `/api/_mac`，由 Durable Object 维护连接。连接器只处理列出的业务请求，不能指定其他主机、端口或转发浏览器凭据。前端镜像上传在 Pages 入口限制为 100 MiB。

Mac 休眠、关机、退出登录或断网时，Cloudflare 上的登录仍可用。只读数据只取自仓库的 `backend/seed/`，不会包含在线演示的修改和上传文件。真实主机指标显示离线。管理员页面显示「只读样例」时每 12 秒检查连接，恢复后重新加载当前页面的数据。组件创建页恢复时仅刷新分类和设备选项，保留已填写的表单和已选择的文件。对话框打开期间会推迟切换。未确认的写入不会自动重发，请在恢复后核对结果。此机制依赖浏览器能访问 Cloudflare，不提供浏览器本身断网时的离线访问。

### 更新 Mac 与 Worker

在已配置的 Mac 上使用原 macOS 账号和原 Cloudflare 账号，从仓库根目录运行。需要 Node.js 22 及以上、Python 3.9 及以上和[开发指南](DEVELOPMENT.md#本地启动)中列出的后端依赖。安装脚本保留已有数据和凭据。只改网页时执行上面的 Pages 发布步骤即可。

```sh
python3 deploy/mac/install.py
npx --yes wrangler@4.141.0 d1 execute gouxu-cloud-sessions --remote --config deploy/edge/wrangler.jsonc --file deploy/edge/schema.sql
python3 deploy/mac/publish.py
```

首次迁移到其他 Cloudflare 账号时，需要先创建 D1 并更新绑定 ID，核对 Worker 的站点地址、Mac 连接器地址和 Pages 服务绑定。重新生成站点密码后要重新发布 Worker 以及清空 D1 的 `sessions` 表以注销已有会话。线上数据另行备份，替换 Mac 前先停旧连接器，以免多台机器争用同一连接。

以下命令查看状态、重启服务和重新建立连接。

```sh
launchctl print "gui/$(id -u)/com.gouxu.cloud.api"
launchctl print "gui/$(id -u)/com.gouxu.cloud.connector"
launchctl kickstart -k "gui/$(id -u)/com.gouxu.cloud.api"
launchctl kickstart -k "gui/$(id -u)/com.gouxu.cloud.connector"
```

维护窗口内运行 `node frontend/tests/cloud-failover.mjs --test-outage` 可短暂断开线上连接器，验证样例登录、拒绝写入、详情页显示和自动恢复。若测试进程被外部强制结束且连接器没有加载，可执行 `launchctl bootstrap "gui/$(id -u)" "$HOME/Library/LaunchAgents/com.gouxu.cloud.connector.plist"`。

接入后检查 `GET /api/auth/session` 未登录时返回 200 和 `{"user":null}`，未登录访问 `/api/chassis` 返回 401。再验证登录、机箱实时更新、详情页刷新与退出。单独的登录页 HTTP 200 只证明静态站可访问。

## 自管 Linux 服务器方案

前后端分别构建、发布和回滚。浏览器只访问一个域名，沿用当前的 `/api` 请求和登录 Cookie。

```text
浏览器 → https://cloud.example.com → Nginx
                                   ├─ /       → Vue 静态文件
                                   └─ /api/   → 127.0.0.1:8080 → C++ 服务
                                                                  ├─ SQLite
                                                                  └─ images/
```

## 怎么发布

| 部分 | 发布内容 | 运维方式 |
| --- | --- | --- |
| 前端 | 在 `frontend` 执行 `npm ci && npm run build`，发布 `dist/` 的内容 | Nginx 托管。保留上个版本的静态资源，切换版本目录即可回滚 |
| 后端 | 在目标 Linux 环境编译 `make -C backend`，发布 `build/cloud-api` 和 `seed/`，安装匹配的动态库 | 用 systemd 和独立非特权用户运行，工作目录设为包含 `seed/` 的目录。只监听回环地址 |
| 数据 | 在发布目录外设置 `CRM_DATA_DIR=/var/lib/gouxu-cloud` | 仅后端用户可读写。备份 SQLite 和 `images/`，并用独立目录定期验证恢复 |
| 入口 | 域名解析至云主机，Nginx 配置证书并续期 | 公网提供 HTTPS，可用 HTTP 跳转。限制管理端口来源，勿开放 5173 或 8080 |

前端改文案或样式可以单独发布。涉及接口变动时，先发布兼容旧页面的后端，再切换前端。当前会话保存在进程内，重启后端会要求重新登录。

## 上线前重点

1. **区分演示和正式账号。** 生产环境直接运行编译好的 C++ 程序，设置 `CRM_SECURE_COOKIE=1`。首次启动时从服务端安全配置注入独立的 `CRM_ADMIN_PASSWORD`，完成初始化后移除该变量。不要部署本地 `var/`、初始密码文件、开发脚本或任何演示口令配置。公开试用可以单独建演示环境，使用独立数据和受限账号。现有管理员可修改、删除、上传，不能直接用作公开体验账号。
2. **确认数据来源。** 保持 `CRM_SEED_EXAMPLES` 未设置。使用独立的生产数据目录，空库不导入示例机箱、组件和链路。节点资源默认读取数据库的机箱。使用 `CRM_INVENTORY_FILE` 首次[登记真实设备并配置上报](DEVELOPMENT.md#登记设备和接收上报)。`/monitor` 单独监测 C++ 所在主机。组件分类和设备型号仍需 `seed/categories.json` 和 `seed/devices.json`。历史保存在数据目录的 SQLite 中，按主机独立存放，迁移数据库时要避免混淆不同主机的历史。部署后连续查看两次主机详情，确认 `observedAt` 前进且时间范围内有真实记录。远端采集服务、真实电源控制和部署平台需另外接入。
3. **处理页面刷新和上传。** Nginx 的页面路由需回退到 `index.html`。后端核对写请求的 Origin 和 Host，应保留原始 Host 及 `/api/` 路径。镜像上传上限为 512 MiB，核对所有入口的请求体上限、临时磁盘空间及超时。前端当前上传超时为 120 秒，正式使用前应按实际带宽验证。
4. **验证发布。** 直接打开组件详情、登录并刷新、退出后检查未授权访问返回 401。用测试数据走通新增、上传、恢复，重启服务后确认记录和文件仍在。切换版本前备份数据，发生数据结构变更时单独制定恢复步骤。

若需单独部署演示站，可在独立的空数据目录上显式设置 `CRM_SEED_EXAMPLES=1`，使用正式登录流程。保留 `backend/seed/` 下的样例与硬件配置文件。演示机箱通过 `/api/chassis/stream` 推送，反向代理应允许 `text/event-stream` 流式传输。后端对该响应设置 `X-Accel-Buffering: no`。本机演示服务最多同时提供 4 个推送连接，额外页面会自动回退到轮询。

以下片段放入已配置域名和 TLS 证书的 Nginx `server` 块，按实际路径调整。发布前在目标机执行 `nginx -t`。

```nginx
root /srv/gouxu-cloud/frontend/current;
index index.html;

location /api/ {
    proxy_set_header Host $http_host;
    proxy_set_header X-Forwarded-Proto $scheme;
    proxy_pass http://127.0.0.1:8080;
    client_max_body_size 512m;
}

location / {
    try_files $uri $uri/ /index.html;
}
```

## 什么时候拆分

- 静态资源访问量明显增加时，优先让 CDN 缓存带内容哈希的静态资源，保持 API 和入口 HTML 的更新可控。
- 多人同时频繁写入、数据库排队明显，或需要多个后端实例时，再考虑 PostgreSQL、共享会话和对象存储。当前单连接 SQLite、进程内会话和本地文件都依赖同一台主机。
- 需要跨主机部署时，建议继续使用同域名网关，对外保留 `/api/`。后端目前只绑定回环地址，届时还需要修改监听配置，限制到私有网络或通过本机代理接入。

关于代理路径与请求体限制，可核对 [Nginx 代理文档](https://nginx.org/en/docs/http/ngx_http_proxy_module.html#proxy_pass) 及 [请求体大小设置](https://nginx.org/en/docs/http/ngx_http_core_module.html#client_max_body_size)。选型和账号隔离可参考 [SQLite 的适用场景](https://www.sqlite.org/whentouse.html)、[Vite 环境变量](https://vite.dev/guide/env-and-mode) 和 [OWASP 会话管理指南](https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html)。
