# 构序云开发指南

[返回项目首页](README.md) · [部署指南](DEPLOYMENT.md)

以下说明适用于本地开发。在线演示的共享账号和离线样例见[部署指南](DEPLOYMENT.md#共享管理员与离线兜底)。

前端在 `frontend/`，使用 Vue 3、TypeScript、Vue Router、Axios 和 TDesign。后端在 `backend/`，使用 C++17、cpp-httplib、nlohmann/json、SQLite、OpenSSL 和 ICU。前端只请求同源 `/api`。C++ 服务只提供 HTTP API，静态页面由 Vite 或单独的 Web 服务器托管。

## 本地启动

需要 Node.js 20.19+ 或 22.12+、npm、支持 C++17 的编译器、Make、curl、shasum、SQLite、OpenSSL 3 和 ICU 开发库。首次编译下载两个固定版本的头文件并核对 SHA-256。macOS 需要 Xcode 命令行工具，另可通过 `brew install openssl@3 icu4c` 安装依赖。Debian / Ubuntu 可使用 `build-essential curl libdigest-sha-perl libsqlite3-dev libssl-dev libicu-dev`。

在工程根目录执行以下命令。依赖已经安装时可跳过 `npm ci`。

```sh
cd frontend
npm ci
npm run dev:all
```

打开 [登录页](http://127.0.0.1:5173/login)。本机默认用 `npm run dev:all` 启动，自动预填 `admin` / `admin123`，点击登录即可。退出后再次显示演示账号。这个口令只在当前联合开发进程有效，业务操作仍会写入本地数据库。请勿将开发服务转发到公网。

### 验证正式登录流程

使用 `CRM_LOCAL_DEMO=0 npm run dev:all` 或分别启动两个服务。正式模式沿用 SQLite 中的管理员账号 `admin`。第一次初始化正式账号且未指定密码时，终端会输出一次随机密码。已有开发库的 `backend/var/initial-password.txt` 仅对应原始管理员，重置后失效。

要重设管理员密码，请停止服务后从 `frontend/` 用以下命令启动一次。密码长度为 12 至 256 字节。后续仍用 `CRM_LOCAL_DEMO=0 npm run dev:all` 验证正式账号。

```sh
# macOS zsh
read -rs 'password?新的管理员密码 '
CRM_ADMIN_PASSWORD="$password" npm run dev:all
unset password
```

也可以分别在两个终端启动，便于单独重启后端。命令均从工程根目录执行。

| 服务 | 命令 | 默认地址 |
| --- | --- | --- |
| C++ API | `make -C backend run` | `http://127.0.0.1:8080` |
| Vite | `cd frontend && npm run dev -- --host 127.0.0.1` | `http://127.0.0.1:5173` |

## 运行配置

| 环境变量 | 含义 |
| --- | --- |
| `CRM_PORT` | C++ 监听端口，默认 8080，仅绑定回环地址。联合启动时代理自动跟随 |
| `CRM_API_TARGET` | 单独运行 Vite 开发或预览时的 API 地址，默认 `http://127.0.0.1:8080` |
| `CRM_DATA_DIR` | SQLite 和镜像目录，默认 `backend/var`。相对路径从后端工作目录计算 |
| `CRM_LOCAL_DEMO=0` | 在联合启动时关闭预填和演示认证。指定管理员密码、自定义数据目录或安全 Cookie 时也会自动关闭 |
| `CRM_SEED_EXAMPLES=1` | 本机预填账号的联合开发环境默认开启。空库初始化样例，启用节点模拟数据、实时推送和模拟电源操作。设为 0 后停止模拟，已保存的清单仍可查看。独立启动默认关闭 |
| `CRM_INVENTORY_FILE` | 首次登记真实机箱的 JSON 文件路径，仅对没有机箱的数据库生效。指定后关闭本机预填，不能与样例初始化同时使用 |
| `CRM_ADMIN_PASSWORD` | 可选，启动时设置或覆盖本地管理员密码 |
| `CRM_SECURE_COOKIE=1` | 使用 HTTPS 时开启 Secure Cookie |

会话在 C++ 进程内保存 8 小时。退出、过期或后端重启后需重新登录。密码摘要保存在 SQLite 中，浏览器勾选“记住账号”只记录用户名。前端开发服务和预览服务都将 `/api` 转发至后端。独立托管 `frontend/dist` 时，业务路径回退至 `index.html`，反向代理 `/api/` 时保留原始 Host、Cookie 和 Content-Length，并配置上传大小限制。

## 上线方案

当前在线演示使用 [Cloudflare Pages 和 Mac 上的 C++ 服务](DEPLOYMENT.md#cloudflare-pages)。如果自行部署到 Linux 服务器，可以[用 Nginx 托管前端并转发 API 请求](DEPLOYMENT.md#自管-linux-服务器方案)。

## 节点资源

[机箱列表](http://127.0.0.1:5173/)按机箱分页，默认每页 10 台。首次进入、筛选和翻页后均收起子表。点击机箱行展开槽位，点击节点名称打开详情，可通过左侧槽位列切换节点。直接打开带节点 ID 的链接（如 [CH-24-02](http://127.0.0.1:5173/?node=CH-24-02)）会定位到对应页。概览统计所有机箱内的节点，异常节点数包含离线节点。主机采样独立于清单。

### 无设备演示

本机执行 `npm run dev:all` 后，可打开 [CH-04-02 详情](http://127.0.0.1:5173/?node=CH-04-02)。默认样例共有 30 个机箱、126 个节点。无需安装采集端。

- C++ 根据服务器时间和节点 ID，每 3 秒计算一次模拟读数。CPU、内存、GPU、磁盘、板卡温度、电压和电流会随时间变化。机箱进风温度和风扇转速与节点负载联动。内存使用率达到 90% 时触发告警。
- 浏览器通过同源 `GET /api/chassis/stream` 订阅当前页的机箱数据，沿用登录会话和列表筛选条件。收到新采样后刷新已打开节点的详情。隐藏页面会暂停订阅，恢复可见后重新连接。推送失败时每 3 秒轮询，稍后自动重试推送。
- 近 15 分钟、1 小时、24 小时的历史由 C++ 使用同一函数按时间点生成，末尾包含当前读数。模拟曲线不会写入实测表。下电后节点离线，负载和曲线清空。上电或复位后从操作时刻开始新曲线，约 30 秒后恢复到正常负载。电源操作写入 SQLite，重启后保留。
- 接口以 `source: "example"` 标识示例数据。正式部署的真实设备接入流程和主机采样不受影响。

### 登记设备和接收上报

1. 为实际设备指定独立的 `CRM_DATA_DIR`，设置 `CRM_INVENTORY_FILE` 为登记文件的绝对路径。后端首次启动时整体校验并写入 SQLite。已有机箱时重启不会覆盖登记信息或历史。示例库不能直接用作真实设备库。
2. 文件使用以下结构。机箱 ID 和节点 ID 各自全局唯一，使用字母、数字、点、下划线或连字符，首位为字母或数字。`local` 为后端主机保留。节点槽位从 1 开始，同机箱内不可重复。节点可选填文本字段 `identifier`、`processor`、`os`、`accelerator`、`updatedBy`、`hardware`，分别用于详情中的标识、处理器、操作系统、加速器、更新人和硬件摘要。未指定标识时显示节点 ID。负载和在线状态只从上报取得。

```json
[
  {
    "id": "RACK-01", "model": "12 槽机箱", "slots": 12,
    "cores": 128, "memoryGB": 256, "gpus": 2,
    "nodes": [
      {"id":"edge-1","name":"ND-A01","ip":"192.0.2.1","slot":1,"kind":"通用计算型"},
      {"id":"edge-2","name":"ND-C02","ip":"192.0.2.2","slot":2,"kind":"异构加速型"}
    ]
  }
]
```

3. 由受信任的采集服务通过有效登录会话调用 `POST /api/nodes/:id/telemetry`。下方为请求格式示意。CPU、内存和磁盘使用率必填，GPU 使用率、温度（°C）、电压（V）和电流（A）可选。使用率按 0 到 100 传入。只提交真实读数，缺测字段省略。机箱进风和风扇尚未接入。

```json
{"cpu":31.2,"memory":52.4,"disk":61,"gpu":21,"temperature":48,"voltage":12.1,"current":2.4}
```

4. 以服务器接收时间为准。建议每 3 秒上报一次。内存使用率达到 90% 时标为异常，未上报或超过 60 秒未更新时显示离线并清空当前负载。按节点 ID 分开保存最近 24 小时的采样，详情趋势展示 CPU、内存和磁盘。列表每 3 秒刷新。需要设备侧采集程序或已有监控平台转发，服务不会自动发现网络设备。当前没有独立的采集端凭据，勿将管理员会话分发至各节点。

## 实时主机监测

打开[主机监控](http://127.0.0.1:5173/monitor)或[后端主机详情](http://127.0.0.1:5173/monitor?node=local)。页面里的 `localhost` 和 `127.0.0.1` 指服务所在主机。把后端部署到另一台机器后，看到的就是那台机器的系统指标。

- C++ 启动时读取两次 CPU 累计计数，之后每 3 秒采集一次。记录写入 SQLite 的 `host_samples` 表。浏览器关闭后只要服务还在运行，采集就会继续。每次写入清理超过 24 小时的样本。
- CPU 使用率取两次累计计数之差。macOS 使用 Mach 计数器，内存按匿名页扣除可清理页、加上锁定页和压缩器占用估算。Linux 从 `/proc/stat` 和 `/proc/meminfo` 读取，内存按总量减可用量计算。磁盘占用率按数据库所在文件系统的总容量与可用空间计算。容器中的这些值可能反映宿主机或挂载卷。
- 支持读取电池的主机展示电量、电压和电流。无电池时展示系统 1、5、15 分钟平均负载。缺测留空。电池读数不代表板卡温度或机箱供电。
- 前台页面约每 3 秒检查一次最新采样，后台标签页暂停请求，恢复可见时立即刷新。时间戳以北京时间显示。列表的 `observedAt` 来自采样时间，超过 12 秒没有新样本时标记采集中断。接口请求失败时保留上一批数据并提示。
- `GET /api/nodes/local/diagnostics?range=1h` 支持 `15m`、`1h`、`24h`。窗口限制最早时间，尚未积累的历史不会补齐。长时间窗按时间分段，保留各段最后一条实际采样。图表按采样时间排列，长时间中断分段显示。
- 主机和登记的设备只读，电源接口返回 403。只有示例机箱支持模拟操作。

## API 和数据范围

业务接口均要求有效会话。除镜像上传外，写请求使用 `application/json`，无参数时发送 `{}`。失败返回 HTTP 错误码和 `{"message":"…"}`。请求和响应字段见 [前端 API 定义](frontend/src/api/) 和 [集成测试](backend/tests/api.py)。

| 业务 | 接口 |
| --- | --- |
| 登录和退出 | `POST /api/auth/login`、`GET /api/auth/session`、`POST /api/auth/logout` |
| 节点 | `GET /api/chassis`、`GET /api/chassis?scope=host`、`GET /api/nodes/:id/diagnostics`、`POST /api/nodes/:id/telemetry`、`POST /api/nodes/power` |
| 设备与镜像 | `GET /api/devices`、`POST /api/component-images` |
| 组件 | `GET / POST /api/components`、`GET / PATCH /api/components/:id`、`POST /api/components/:id/action` |
| 组件版本 | `POST /api/components/:id/versions`、`PATCH /api/components/:id/versions/:versionId`、`POST /api/components/:id/versions/:versionId/activate` |
| 业务链路 | `GET / POST /api/chains`、`GET / PATCH /api/chains/:id`、`POST /api/chains/:id/action` |

- 正式环境空库默认不导入示例机箱、组件和链路。旧库中的节点样例保留，接口通过 `source` 标注来源。已有组件、链路和用户修改继续从 `cloud.sqlite3` 读取，统计随业务操作变化。设备型号和组件分类仍是 `backend/seed/` 下的参考目录。
- 回归测试使用临时目录，显式开启样例模式后可以测试 30 个机箱、126 个节点、组件和链路，以及仅影响测试库的模拟上电、下电和复位。测试同时验证推送、曲线时间窗、上下电和会话失效。
- 镜像包以 `application/octet-stream` 和 URL 编码的 `X-File-Name` 头上传，支持 tar、tar.gz、tgz，最大 512 MiB。文件按随机键写入 `images/`，服务只保存文件和引用，不解包、校验 OCI 内容或拉取远程镜像。未被组件引用的上传文件不会自动删除。
- 链路支持基本信息、节点顺序、端口、历史、回收和恢复。连线按节点顺序预览。没有外部调度器时，部署接口返回 501。亲和性与部署策略、组件在线诊断与日志仍为空态。
- 当前为单管理员本地开发环境。可见范围为业务字段。多用户权限控制、未开放的导航模块、远端采集程序和机箱控制器仍需独立接入。

## 验证

```sh
make -C backend test
cd frontend
npm run typecheck
npm run test:e2e
```

后端测试依赖 Python 3 标准库。浏览器测试需要本机安装 Chrome，使用 Playwright Core 自动启动临时 API、Vite 生产预览和无头浏览器。两套测试均使用临时数据目录和随机端口，不写开发库。浏览器测试包含生产构建、鉴权、节点详情与告警、失败重试、组件镜像与版本、链路增改与恢复，并检查 375、667、768、1024、1280、1440 像素六种宽度。
