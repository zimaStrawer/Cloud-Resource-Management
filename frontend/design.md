# 构序云 · 云计算资源管理后台设计系统

> **开发基线**　颜色和字号规范已确认，用于逐页实现与视觉验收。
>
> 本文定义设计令牌、组件契约和视觉验收。业务权限、字段约束和状态流转由 product.md 定义，工程约束由 tech.md 定义。逐页实现时，页面画板用于核对界面，作品集对应页用于核对设计说明和交互取舍。

[产品交付组](https://www.figma.com/design/S2Svx82HzXFns9W7RWvqzl/?node-id=388-21820) · [全部后台设计](https://www.figma.com/design/S2Svx82HzXFns9W7RWvqzl/?node-id=0-1) · [作品集设计说明](https://www.figma.com/design/S2Svx82HzXFns9W7RWvqzl/?node-id=387-14206)

## 1. 设计理念

### 1.1 品牌与信息密度

构序云是面向研发、运维和部署人员的桌面管理后台。浅色工作区稳定承载高密度数据，蓝色用于主要交互与当前范围。先显示资源身份、状态和当前可执行动作，再逐层展开细节。品牌标识集中在顶栏，状态、图表系列和资源分类承担各自职责。

### 1.2 共用的页面结构

- 左侧集中业务导航。顶栏提供全局搜索、环境、通知和账户。页面在首屏给出标题、当前范围与页级操作。
- 列表或目录按「页头 → 概览 → 筛选／工具栏 → 列表或卡片 → 分页」组织，按需要使用概览、筛选和分页。
- 详情按「页头 → 基础信息 → 任务内容」组织。节点突出槽位和趋势，组件突出能力和版本，链路突出结构和拓扑。
- 查看详情、切换版本、定位节点时，尽量保留当前阅读位置。筛选、勾选、焦点和定位各自有可识别的反馈。

## 2. 基础规范

### 2.1 颜色归一

应用交互采用 TDesign 品牌蓝 `#0052D9`。悬浮、按下、焦点和禁用沿用对应的 TDesign 令牌。品牌图形使用原矢量资产的配色，监控图表保留各系列色，导航和表格层次保留浅冷灰。

Figma 的 [Token/color 色卡](https://www.figma.com/design/S2Svx82HzXFns9W7RWvqzl/?node-id=52-45729) 已包含 TDesign 的蓝、红、橙、绿以及文字透明度。部分 Brand 变体名与色块标签错一档，例如名为 Brand8 的变体内实际标注 Brand7，填色 #0052D9。迁移以颜色值和 TDesign 角色校对。项目用基础令牌存原始值，语义令牌描述用途，业务组件引用语义令牌，例如 text-primary、bg-container、border-divider。库自身通过 TDesign 变量取值。

| 语义令牌 | 工程映射 | 用途 |
| --- | --- | --- |
| brand-primary / brand-hover / brand-active | --td-brand-color / --td-brand-color-hover / --td-brand-color-active，分别为 #0052D9 / #366EF4 / #003CAB | 主操作、悬浮、按下 |
| brand-focus / brand-bg / brand-disabled | --td-brand-color-focus / --td-brand-color-light / --td-brand-color-disabled，分别为 #D9E1FF / #F2F3FF / #B5C7FF | 焦点辅助、选中浅底、品牌控件禁用。焦点使用可见轮廓 |
| text-primary / text-secondary | --td-text-color-primary / --td-text-color-secondary，即黑色 90% / 60% | 正文与主数据、可阅读的说明与元信息 |
| text-placeholder / text-disabled | --td-text-color-placeholder / --td-text-color-disabled，即黑色 40% / 26% | 占位和禁用，关键说明用 text-secondary |
| text-anti / text-link | --td-text-color-anti / --td-text-color-link，默认 #FFFFFF / #003CAB | 反白文字、标准内联链接。选中导航与页签沿用组件品牌色语义 |
| bg-container / bg-page | --td-bg-color-container / --td-bg-color-page，默认 #FFFFFF / #EEEEEE | 内容面与露出的外层工作区。白色内容面、连续浅冷灰区域沿画板布局 |
| bg-subtle / bg-row-nested | 项目语义色 #F6F8FA / #F9FBFC | 导航及低强调分组、树表子行浅底。普通控件灰沿 TDesign |
| border-divider / border-default | --td-component-stroke / --td-component-border，默认 #E8E8E8 / #DDDDDD | 分隔线、常规输入框和描边 |
| status-error / status-warning / status-success | --td-error-color / --td-warning-color / --td-success-color，分别为 #D54941 / #E37318 / #2BA471 | 状态点、控件反馈。浅底标签复用组件语义，浅底上的小字采用满足对比度的深档 |
| status-progress / status-inactive | brand-primary / text-secondary | 进行中使用蓝色及加载或进度标识，未生效使用中性色 |
| mask-active | --td-mask-active，默认黑色 60% | 模态遮罩 |

| Figma 中的实测差异 | 开发归一规则 |
| --- | --- |
| #0052D9 广泛用于选中与主操作。#2663D9、#2F74F2、#3168EC 分别见指标、当前版本和时间选中。品牌标识含 #005AF9。 | 指标联动、版本当前项与时间选中使用同一品牌语义。悬浮及按下按 TDesign 状态。标识和监控系列用各自配色。 |
| #000 80%、#1D2129 与黑色 90% 在正文、卡片标题和表单混用。#4E5969、#86909C、#8E8C99 见图例、轴标与标签。 | 文字按可读层级映射到主文、次文、占位、禁用。轴标和图例单独核验可读性。 |
| #F5F7F9 与 #F6F8FA 用于表头和导航邻近浅底。#E7E7E7、#DCDCDC、#E5E6EB 在分隔线、控件与卡片中并存。 | 等级相同的浅底合到 bg-subtle，子表浅底保留一个层级。线条按分隔或外边框两种职责归并。 |
| 分类标签使用青绿、紫、土黄。[节点详情](https://www.figma.com/design/S2Svx82HzXFns9W7RWvqzl/?node-id=268-18588)中 CPU #20CAFF、内存 #313CA9、磁盘 #249EFF。 | 负载曲线、图例和悬浮读数的系列色保持一致。拓扑方向基于端口位置、名称与连接方向表达，同色时仍能读懂。 |
| 指标带使用 #EDF7FF 的透明度渐变。链路图点阵检测到大量 #B3B3B3。 | 这些值属于指标带背景和画布纹理，保留到组件层。用实色替换渐变前须验证视觉变化。 |

### 2.2 字号归一

产品界面使用 **12、14、16、20、28px** 五档字号。列表、详情和新建页的主标题统一采用 `title-page`，即 20px／28px 行高／600 字重。Figma 中原为 24px 的列表页标题按这一规格实现。展示画板中的本地文字样式用于作品集。

| 语义令牌 | 字号／行高／字重 | 用途与 TDesign 映射 |
| --- | --- | --- |
| caption | 12 / 20 / 400 | 标签、备注、次级标识、字段帮助、图例与轴标 · --td-font-body-small |
| body / body-strong | 14 / 22 / 400 或 500–600 | 表单、列表、操作、导航、正文。一行中的资源名称和紧凑标题可用加强字重 · --td-font-body-medium 或 --td-font-title-small |
| title-section | 16 / 24 / 600 | 独立区块标题、对话框标题和业务卡标题 · --td-font-title-medium |
| title-page | 20 / 28 / 600 | 列表、详情和新建页主标题 · --td-font-title-extraLarge |
| metric-value | 28 / 36 / 700 | 概览指标数字。单位用 14 / 22，按基线对齐 · 字号和行高复用 headline-medium |

- 产品文字优先 TDesign 字体栈。中文优先 PingFang SC，回退 Microsoft YaHei 与可用系统无衬线字体。图中实测 Noto Sans SC 混排、Nunito Sans 轴标与 DINPro 指标。实现默认采用统一文字栈，指标用等宽数字特性。DINPro 仅在已有可用项目字体时使用。
- 原稿 13px 的链路标签、更新时间等辅助信息统一用 `caption`，即 12px／20px 行高／400 字重。监控图表悬浮提示中的百分比读数用 `body-strong`，即 14px／22px 行高／600 字重，图例仍用 `caption`。其他辅助文字按语义使用 `caption`，常规正文和操作使用 `body`。导入稿里的 10/11px 辅助文案归到 12px，侧栏 14.774/12.663px 归到 14/12px。
- 缩略拓扑为缩放预览，实测端口和标题约 5–6px。开发由常规规格的节点受控缩放，卡片给出可读摘要，完整拓扑恢复可读文字与可聚焦的交互。
- 正文、表格和控件文字保持固定字号。尺寸收缩由布局、截断、滚动和换行处理。字体验收同时检查字重、行高、基线和文本色。

### 2.3 间距、尺寸与图标

| 用途 | 规则 |
| --- | --- |
| 排版基准 | 常用 4px 倍数，2px 和 6px 用于图标与紧凑控件。在控件套用 TDesign 尺寸令牌，在布局层以 8/12/16/24/32px 组织层次。外部间距由父布局管理。 |
| 顶栏与侧栏 | 顶栏高 48px。左侧矢量标志 22 × 24px，与 66 × 20px 字标间隔 4px。侧栏按总览、核心资源和平台管理分组，展开宽 211px，收起宽 50px，当前页面决定选中项。 |
| 内容区 | 1440px 画板的列表与详情左右边距参考 32px，首屏标题区上边距参考 24px。常规表单主体参考 900px。 |
| 详情页返回 | 左箭头和上级页面名称共用一个 44px 高的文字按钮，竖线分隔当前资源标题。标题、标识、状态可选中复制。组件详情返回「组件列表」，链路详情返回「链路仓库」。从列表进入时保留筛选、分页和滚动位置。 |
| 业务按钮 | TDesign 默认中号，高 32px、字号 14px，适用于新建、筛选、卡片、表单和弹窗底部操作。常规按钮宽度随内容，分裂按钮的下拉部分使用 32px 方形按钮。链路仓库卡片悬浮或聚焦时，操作行替换标签和日期。“更多”宽 32px，按钮间距 8px，“立即部署”和“查看详情”分配剩余宽度，在 434px 宽的卡片中分别为 176px 和 178px。 |
| 表格操作 | 操作列用 TDesign 小号文字按钮，高 24px、字号 12px。节点资源的机箱和槽位操作依照节点稿采用 14px 字号，保留整行展开的点击范围。表头参考 48px，表格行参考 48 至 60px。 |
| 输入与登录 | 常规单行输入控件高 32px。登录页账号、密码和提交按钮使用 TDesign 大号，高 40px、字号 16px。 |
| 指标带 | 交付列表实测 108px 高、8px 圆角。外框可随指标组换行增高。 |
| 圆角 | 常规控件实测多见 3px。TDesign 基础圆角为 2/3/6/9/12px。各组件沿用自身档位，8px 指标带作为项目组件规格。 |
| 图标 | 操作图标通常 16px，表单页返回参考 20px。导航及全局工具按实例取 16/20/24px，优先使用 TDesign Icons。 |

### 2.4 浮层、动效与桌面适配

- 下拉、气泡、抽屉、弹窗沿用 TDesign 层级、动效、遮罩和焦点管理。关闭浮层后恢复触发点焦点。定位行时同时给出滚动与视觉标记。减少动态效果模式采用即时定位或短过渡。
- 以 1440 × 1024 为主要视觉还原基准，1280px 和 1024px 用于验证缩窄。后两项是验收宽度。表格横向滚动限制在表格容器内，分类树可收起，筛选栏可换行，卡片网格按容器宽度减列。
- 详情页、抽屉和弹窗保留图表主要宽度。详情内容可滚动，浮层正文过高时在自身区域滚动。长表单底部操作区预留空间，最后一组表单及错误提示均可完整看到。
- 系统图表、拓扑、导航和表单使用真实组件。品牌标识和展示性素材保持原比例。技术标识、版本号与镜像地址可复制完整内容。

## 3. 公共组件契约

**尺寸记法**　Fixed 表示稳定交互尺寸，Hug 表示由内容决定，Fill 表示填满父容器的可用空间。referenceSize 是用于还原校对的 Figma 实例尺寸。表中组件名为工程命名建议，Figma 节点链接为可追溯的设计锚点。

### 3.1 TDesign 基础组件

| 职责 | TDesign Web 基础 | 项目约定 |
| --- | --- | --- |
| 导航与切换 | Layout、Menu、Breadcrumb、Tabs | 顶栏与业务侧栏构成公共壳，Tabs 承载对象内部内容切换。 |
| 操作与选择 | Button、Link、Dropdown、Checkbox、RadioGroup、Switch | 页级主动作明确，次要动作可归入菜单。短互斥模式用分段单选，长描述选项用常规单选。 |
| 检索与录入 | Form、Input、InputNumber、Textarea、Select、Cascader、Tree、Upload | 控件高度、校验与帮助槽位统一。使用 Form 管理错误与必填标记。上传方式、设备库及条件字段分别拥有明确入口。 |
| 数据展示 | Table、Pagination、Tag、Badge、Progress、Tooltip | 表格复用身份、状态、指标与操作列。树表的子表字段可独立布局，保留列头、键盘可达和批量语义。 |
| 浮层与反馈 | Drawer、Dialog、Popup、Popconfirm、Alert、Message、Loading、Skeleton | 在列表中快查节点用抽屉，设备库选择用对话框。字段错误就地提示，页面级异常与提交结果使用可见反馈。按实际选定的框架和版本核对组件 API。 |

### 3.2 业务组件

| 组件及 Figma 锚点 | 尺寸行为 | 变体与槽位 |
| --- | --- | --- |
| AppShell　[后台壳](https://www.figma.com/design/S2Svx82HzXFns9W7RWvqzl/?node-id=268-16080) | 顶栏宽 Fill、高 Fixed 48px。侧栏当前展开／收起参考 211／50px。内容 Fill。 | 品牌、全局搜索、工具、环境、账户及导航。收起态图标保留名称和当前定位。 |
| MetricStrip　[组件概览](https://www.figma.com/design/S2Svx82HzXFns9W7RWvqzl/?node-id=268-14961) | Fill × Hug，referenceSize 1327 × 108px。指标可等分和换行。 | 数值、单位、指标名称、当前范围。可交互项有键盘焦点、选中反馈，并与筛选联动。回收入口按实际目标区分筛选与跳转。 |
| ListToolbar　[筛选与操作](https://www.figma.com/design/S2Svx82HzXFns9W7RWvqzl/?node-id=268-14988) | Fill × Hug，单行控件参考高 32px。 | 筛选、搜索、刷新、视图切换、列设置、批量动作。列筛选仅在表头用蓝色漏斗和圆点标记，展开下拉查看或清除条件，表头下不增加摘要行。批量勾选数量持续可见。 |
| NodeResourceTable　[机箱槽位和父子表](https://www.figma.com/design/S2Svx82HzXFns9W7RWvqzl/?node-id=268-16169) | Fill × Hug。槽位格 Fixed，槽位条 Hug。 | 机箱摘要、父子表头、节点身份、负载、告警与行操作。槽位含空槽、在线、在位离线、异常。按物理槽位顺序呈现，定位反馈与批量勾选独立。 |
| ResourceDetail　[详情骨架](https://www.figma.com/design/S2Svx82HzXFns9W7RWvqzl/?node-id=268-17959) | Fill × Hug，可在抽屉、独立页或经确认的对话框承载。 | 页头有名称、短标识、状态及操作。基础信息展示键值和说明。任务内容槽切换监控、版本或编排。 |
| NodeTelemetry　[右侧抽屉与趋势](https://www.figma.com/design/S2Svx82HzXFns9W7RWvqzl/?node-id=272-27779) | 在 1440px 宽的画板上展开侧栏后，保留 239px 列表区域，抽屉宽 990px。主图宽 Fill，硬件卡可换行。 | 时间范围、图例、趋势、数值和单位。提供实时、缺测、离线历史值、加载或失败的读法。离线且没有历史值时提示无数据。温度／电压／电流用 °C／V／A，利用率用百分比。 |
| ComponentIdentity　[组件表格项](https://www.figma.com/design/S2Svx82HzXFns9W7RWvqzl/?node-id=268-15081) | 表格列宽弹性，名称与标识双行高 Hug。 | 来源标记、组件名称、系统标识。来源可显示项目自研、平台内置、第三方，并提供完整可读名称。 |
| VersionInspector　[版本列表](https://www.figma.com/design/S2Svx82HzXFns9W7RWvqzl/?node-id=268-17642) | 版本栏参考 324px，配置面板 Fill，高 Hug。 | 版本号、维护人、时间、激活状态和切换。当前查看与当前激活分别显示。切换保持阅读位置，方向键由版本栏焦点管理。 |
| WorkflowAssetCard　[本地主组件](https://www.figma.com/design/S2Svx82HzXFns9W7RWvqzl/?node-id=72-9030) · [交付网格实例](https://www.figma.com/design/S2Svx82HzXFns9W7RWvqzl/?node-id=268-15849) | Fill × Hug。母件参考 656 × 206px，交付网格卡约 434 × 318px。 | 名称、版本或可见范围、描述、拓扑、标签和操作。悬浮附加动作在聚焦时同样可达，操作区预留稳定空间。 |
| WorkflowGraph　[链路详情画布](https://www.figma.com/design/S2Svx82HzXFns9W7RWvqzl/?node-id=268-18025) | 画布 Fill。节点最小宽度由端口名决定。详情信息栏可收起。 | 缩略预览和完整详情共用拓扑。节点、连线、输入、输出、类型、选中项有可读表达。卡片预览可不交互，编辑入口与详情行为由对应设计和产品规则决定。 |
| FormSection　[长表单](https://www.figma.com/design/S2Svx82HzXFns9W7RWvqzl/?node-id=268-14590) | Fill × Hug，创建组件正文参考 900px。标签与输入列对齐。 | 基本信息、版本信息、部署配置，包含区块提示、字段和条件内容。上传方式与加速资源参数在各自分组内切换。 |
| DevicePicker　[选设备弹窗](https://www.figma.com/design/S2Svx82HzXFns9W7RWvqzl/?node-id=196-41793) | 行内控件 Fill，Dialog 受视口约束，正文可滚动。 | 已知型号可检索直选，未知型号进入设备库筛选。现有值、临时选择、确定和取消有明确反馈。单选或多选按业务口径。 |
| PortEditor　[端口表单](https://www.figma.com/design/S2Svx82HzXFns9W7RWvqzl/?node-id=268-14574) | 输入和输出分组 Fill × Hug，字段对齐，新增行随内容增长。 | 端口名、数据类型、描述、添加、删除和校验。详情与创建表单使用同一方向名称，类型匹配规则以业务定义为准。 |
| FormActionBar　[创建页底部](https://www.figma.com/design/S2Svx82HzXFns9W7RWvqzl/?node-id=268-14582) | Fill，常规按钮 Fixed 32px。底栏预留末尾滚动空间。 | 取消、保存草稿、注册及提交中状态。提交错误定位到对应区块。 |

### 3.3 跨资源状态

界面保留具体业务文案，经共同的五类行动语义确定视觉。业务层分别记录槽位占用、节点连接、容量、组件版本激活、链路定义发布和运行实例健康。状态点配文案、Tooltip 或可访问名称。未知、未上报与取数失败用中性占位并给出原因。 [Figma P25 状态语义](https://www.figma.com/design/S2Svx82HzXFns9W7RWvqzl/?node-id=254-22391)

| 行动语义 | 视觉 | 例子 |
| --- | --- | --- |
| 阻断 | 红色状态点或标签 | 激活失败、部署失败、故障、影响当前任务的非计划离线 |
| 预警 | 橙色状态点或标签 | 容量紧张、待处置告警、仍可继续时的可选配置缺失 |
| 进行中 | 蓝色与进度或加载符号 | 激活中、部署中、复位中 |
| 可用 | 绿色状态点或标签 | 已激活且兼容、可部署、运行正常、节点在线且容量满足当前任务 |
| 未生效 | 中性状态点或标签 | 草稿、待激活、已停用、空槽、已下电 |

## 4. 页面目录与开发依据

### 4.1 交付组完整索引

以用户给出的交付组作为当前产品视觉基准。组内 11 张画板有七类基础页面或页面模式，其余为同页状态与浮层。在逐页开发时对照作品集交互说明。画板与作品集说明冲突时，带着具体字段、状态或动作请用户确认。

| 模块／界面 | 交付画板 | 作品集说明／开发核对点 |
| --- | --- | --- |
| 节点资源 · 机箱展开 | [268:16080](https://www.figma.com/design/S2Svx82HzXFns9W7RWvqzl/?node-id=268-16080) | [P06 父子表格](https://www.figma.com/design/S2Svx82HzXFns9W7RWvqzl/?node-id=254-22043) · [P07 告警定位](https://www.figma.com/design/S2Svx82HzXFns9W7RWvqzl/?node-id=254-22159)。展开、滚动定位和勾选独立，保留物理槽位顺序。 |
| 节点资源 · 机箱收起 | [268:16624](https://www.figma.com/design/S2Svx82HzXFns9W7RWvqzl/?node-id=268-16624) | [P08 槽位条](https://www.figma.com/design/S2Svx82HzXFns9W7RWvqzl/?node-id=254-22918) · [P09 定位策略](https://www.figma.com/design/S2Svx82HzXFns9W7RWvqzl/?node-id=254-22219)。首次进入、筛选和翻页均默认收起。点击机箱行可展开或收起，勾选不改变展开状态。 |
| 节点详情 · 侧栏收起、右侧抽屉 | [272:27779](https://www.figma.com/design/S2Svx82HzXFns9W7RWvqzl/?node-id=272-27779) | [P10 节点处置](https://www.figma.com/design/S2Svx82HzXFns9W7RWvqzl/?node-id=254-22267) · [P11 节点抽屉](https://www.figma.com/design/S2Svx82HzXFns9W7RWvqzl/?node-id=254-22887)。打开抽屉保留左侧机箱和槽位，当前节点高亮。抽屉正文依次为静态信息、资源负载趋势、硬件健康。 |
| 节点详情 · 侧栏展开、右侧抽屉 | [268:18588](https://www.figma.com/design/S2Svx82HzXFns9W7RWvqzl/?node-id=268-18588) | [P12 资源趋势布局](https://www.figma.com/design/S2Svx82HzXFns9W7RWvqzl/?node-id=254-21823)。侧栏与抽屉的占宽、滚动和趋势图用同一布局模式验证。 |
| 节点详情 · 弹窗对照 | [283:31195](https://www.figma.com/design/S2Svx82HzXFns9W7RWvqzl/?node-id=283-31195) | 交付组保留了居中弹窗方案。快查默认以 P11 的右侧抽屉为交互依据，弹窗的启用场景待产品规则指定。 |
| 算法组件 · 组件列表 | [268:14947](https://www.figma.com/design/S2Svx82HzXFns9W7RWvqzl/?node-id=268-14947) | [P13 能力目录](https://www.figma.com/design/S2Svx82HzXFns9W7RWvqzl/?node-id=254-22073) · [P14 概览筛选](https://www.figma.com/design/S2Svx82HzXFns9W7RWvqzl/?node-id=254-22468) · [P15 列字段](https://www.figma.com/design/S2Svx82HzXFns9W7RWvqzl/?node-id=263-24197)。分类树、指标范围、检索和版本摘要。 |
| 算法组件 · 多版本详情 | [268:17559](https://www.figma.com/design/S2Svx82HzXFns9W7RWvqzl/?node-id=268-17559) | [P16 版本化治理](https://www.figma.com/design/S2Svx82HzXFns9W7RWvqzl/?node-id=254-22241) · [P17 版本切换](https://www.figma.com/design/S2Svx82HzXFns9W7RWvqzl/?node-id=300-108)。当前查看版本、激活状态与右侧配置同步。 |
| 算法组件 · 新建组件 | [268:14574](https://www.figma.com/design/S2Svx82HzXFns9W7RWvqzl/?node-id=268-14574) | [P20 字段分组](https://www.figma.com/design/S2Svx82HzXFns9W7RWvqzl/?node-id=254-22816) · [P22 数据端口](https://www.figma.com/design/S2Svx82HzXFns9W7RWvqzl/?node-id=254-23955) · [P23 终稿](https://www.figma.com/design/S2Svx82HzXFns9W7RWvqzl/?node-id=254-22721)。三大区块、镜像来源、加速资源及输入／输出配置。 |
| 算法组件 · 适配设备选择态 | [196:41793](https://www.figma.com/design/S2Svx82HzXFns9W7RWvqzl/?node-id=196-41793) | [P21 适配设备](https://www.figma.com/design/S2Svx82HzXFns9W7RWvqzl/?node-id=254-22735)。并列核对已知型号直选和设备库检索两条路径。 |
| 业务链路 · 链路仓库 | [268:15784](https://www.figma.com/design/S2Svx82HzXFns9W7RWvqzl/?node-id=268-15784) | [P18 拓扑卡片与交互](https://www.figma.com/design/S2Svx82HzXFns9W7RWvqzl/?node-id=254-22863)。点击卡片进入详情，悬浮显示操作。开发同时提供聚焦入口。使用同一数据呈现卡片和详情拓扑，分别核对筛选、分页和动作入口。 |
| 业务链路 · 链路详情 | [268:17959](https://www.figma.com/design/S2Svx82HzXFns9W7RWvqzl/?node-id=268-17959) | [P26 详情信息层](https://www.figma.com/design/S2Svx82HzXFns9W7RWvqzl/?node-id=254-22554) · [P27 纵向结构](https://www.figma.com/design/S2Svx82HzXFns9W7RWvqzl/?node-id=254-22512) · [P28 三类详情](https://www.figma.com/design/S2Svx82HzXFns9W7RWvqzl/?node-id=254-22448)。编排、版本或监控内容从同一骨架展开。 |

### 4.2 交付组之外的源画板

后台设计方案页共识别并读取了 57 张具名产品界面画板，包括交付组 11 张和下表 46 张。后者包含同一界面的画板复制件、交互状态和早期探索。阶段不明的图留作交叉核对。链接用于追溯，逐页实现优先使用 4.1 的交付组。

| 模块 | 核对过的界面画板 |
| --- | --- |
| 节点资源、详情及监控探索 | [388:15425](https://www.figma.com/design/S2Svx82HzXFns9W7RWvqzl/?node-id=388-15425) · [388:15969](https://www.figma.com/design/S2Svx82HzXFns9W7RWvqzl/?node-id=388-15969) · [388:17315](https://www.figma.com/design/S2Svx82HzXFns9W7RWvqzl/?node-id=388-17315) · [388:17787](https://www.figma.com/design/S2Svx82HzXFns9W7RWvqzl/?node-id=388-17787) · [1:55046](https://www.figma.com/design/S2Svx82HzXFns9W7RWvqzl/?node-id=1-55046) · [118:19453](https://www.figma.com/design/S2Svx82HzXFns9W7RWvqzl/?node-id=118-19453) · [119:20546](https://www.figma.com/design/S2Svx82HzXFns9W7RWvqzl/?node-id=119-20546) · [121:29021](https://www.figma.com/design/S2Svx82HzXFns9W7RWvqzl/?node-id=121-29021) · [121:27546](https://www.figma.com/design/S2Svx82HzXFns9W7RWvqzl/?node-id=121-27546) · [121:23015](https://www.figma.com/design/S2Svx82HzXFns9W7RWvqzl/?node-id=121-23015) · [119:21229](https://www.figma.com/design/S2Svx82HzXFns9W7RWvqzl/?node-id=119-21229) · [117:18715](https://www.figma.com/design/S2Svx82HzXFns9W7RWvqzl/?node-id=117-18715) · [156:18016](https://www.figma.com/design/S2Svx82HzXFns9W7RWvqzl/?node-id=156-18016) · [158:19165](https://www.figma.com/design/S2Svx82HzXFns9W7RWvqzl/?node-id=158-19165) · [161:24425](https://www.figma.com/design/S2Svx82HzXFns9W7RWvqzl/?node-id=161-24425) |
| 组件列表与目录版本 | [388:14584](https://www.figma.com/design/S2Svx82HzXFns9W7RWvqzl/?node-id=388-14584) · [1:56287](https://www.figma.com/design/S2Svx82HzXFns9W7RWvqzl/?node-id=1-56287) · [61:8921](https://www.figma.com/design/S2Svx82HzXFns9W7RWvqzl/?node-id=61-8921) · [165:30974](https://www.figma.com/design/S2Svx82HzXFns9W7RWvqzl/?node-id=165-30974) · [165:29957](https://www.figma.com/design/S2Svx82HzXFns9W7RWvqzl/?node-id=165-29957) · [162:28916](https://www.figma.com/design/S2Svx82HzXFns9W7RWvqzl/?node-id=162-28916) · [148:18388](https://www.figma.com/design/S2Svx82HzXFns9W7RWvqzl/?node-id=148-18388) · [61:10393](https://www.figma.com/design/S2Svx82HzXFns9W7RWvqzl/?node-id=61-10393) |
| 组件详情、版本和配置 | [388:16911](https://www.figma.com/design/S2Svx82HzXFns9W7RWvqzl/?node-id=388-16911) · [1:55756](https://www.figma.com/design/S2Svx82HzXFns9W7RWvqzl/?node-id=1-55756) · [1:55958](https://www.figma.com/design/S2Svx82HzXFns9W7RWvqzl/?node-id=1-55958) · [64:13137](https://www.figma.com/design/S2Svx82HzXFns9W7RWvqzl/?node-id=64-13137) · [103:12029](https://www.figma.com/design/S2Svx82HzXFns9W7RWvqzl/?node-id=103-12029) · [221:14455](https://www.figma.com/design/S2Svx82HzXFns9W7RWvqzl/?node-id=221-14455) · [221:16448](https://www.figma.com/design/S2Svx82HzXFns9W7RWvqzl/?node-id=221-16448) · [221:15887](https://www.figma.com/design/S2Svx82HzXFns9W7RWvqzl/?node-id=221-15887) · [221:13598](https://www.figma.com/design/S2Svx82HzXFns9W7RWvqzl/?node-id=221-13598) · [221:18209](https://www.figma.com/design/S2Svx82HzXFns9W7RWvqzl/?node-id=221-18209) |
| 组件新建、录入与重构稿 | [388:14207](https://www.figma.com/design/S2Svx82HzXFns9W7RWvqzl/?node-id=388-14207) · [1:57296](https://www.figma.com/design/S2Svx82HzXFns9W7RWvqzl/?node-id=1-57296) · [22:10188](https://www.figma.com/design/S2Svx82HzXFns9W7RWvqzl/?node-id=22-10188) · [106:13785](https://www.figma.com/design/S2Svx82HzXFns9W7RWvqzl/?node-id=106-13785) · [113:14330](https://www.figma.com/design/S2Svx82HzXFns9W7RWvqzl/?node-id=113-14330) · [53:48035](https://www.figma.com/design/S2Svx82HzXFns9W7RWvqzl/?node-id=53-48035) · [221:14024](https://www.figma.com/design/S2Svx82HzXFns9W7RWvqzl/?node-id=221-14024) |
| 链路仓库、详情和创建探索 | [1:57605](https://www.figma.com/design/S2Svx82HzXFns9W7RWvqzl/?node-id=1-57605) · [1:58013](https://www.figma.com/design/S2Svx82HzXFns9W7RWvqzl/?node-id=1-58013) · [103:10632](https://www.figma.com/design/S2Svx82HzXFns9W7RWvqzl/?node-id=103-10632) · [103:11085](https://www.figma.com/design/S2Svx82HzXFns9W7RWvqzl/?node-id=103-11085) · [200:45896](https://www.figma.com/design/S2Svx82HzXFns9W7RWvqzl/?node-id=200-45896) |
| 资源监控总览探索 | [1:52934](https://www.figma.com/design/S2Svx82HzXFns9W7RWvqzl/?node-id=1-52934) |
| 独立局部样式 | [组件版本详情](https://www.figma.com/design/S2Svx82HzXFns9W7RWvqzl/?node-id=1-57071) · [版本详情浮层](https://www.figma.com/design/S2Svx82HzXFns9W7RWvqzl/?node-id=1-57113) · [对话框探索](https://www.figma.com/design/S2Svx82HzXFns9W7RWvqzl/?node-id=1-57575) · [链路资产卡主组件](https://www.figma.com/design/S2Svx82HzXFns9W7RWvqzl/?node-id=72-9030) · [交付组内局部组件](https://www.figma.com/design/S2Svx82HzXFns9W7RWvqzl/?node-id=272-29243) · [色卡](https://www.figma.com/design/S2Svx82HzXFns9W7RWvqzl/?node-id=52-45729) |
| 后台项目输出里的具名界面副本 | [132:10596](https://www.figma.com/design/S2Svx82HzXFns9W7RWvqzl/?node-id=132-10596) · [135:15236](https://www.figma.com/design/S2Svx82HzXFns9W7RWvqzl/?node-id=135-15236) · [135:16456](https://www.figma.com/design/S2Svx82HzXFns9W7RWvqzl/?node-id=135-16456) · [143:17522](https://www.figma.com/design/S2Svx82HzXFns9W7RWvqzl/?node-id=143-17522) · [156:15258](https://www.figma.com/design/S2Svx82HzXFns9W7RWvqzl/?node-id=156-15258) · [161:27289](https://www.figma.com/design/S2Svx82HzXFns9W7RWvqzl/?node-id=161-27289) · [194:34274](https://www.figma.com/design/S2Svx82HzXFns9W7RWvqzl/?node-id=194-34274) · [214:15830](https://www.figma.com/design/S2Svx82HzXFns9W7RWvqzl/?node-id=214-15830) |

### 4.3 文件页签与后续模块入口

| 页签 | 用途 |
| --- | --- |
| [后台设计方案](https://www.figma.com/design/S2Svx82HzXFns9W7RWvqzl/?node-id=0-1) | 产品交付画板、各版方案、公共组件、源色卡，以及浅色和深色模板对照。当前基线从浅色交付界面提取。 |
| [业务整理](https://www.figma.com/design/S2Svx82HzXFns9W7RWvqzl/?node-id=1-65167) | 现有系统截图和业务笔记。含链路创建、上传、导出、部署、告警、用户及角色相关业务参考。 |
| [后台项目输出](https://www.figma.com/design/S2Svx82HzXFns9W7RWvqzl/?node-id=1-65168) | 过程分析、产品画板副本和作品集版本。 |
| [导出](https://www.figma.com/design/S2Svx82HzXFns9W7RWvqzl/?node-id=254-20876) | 作品集 P01–P28 和演示素材。交互依据优先看对应说明页，页面视觉回到 4.1 的源画板。 |
| [B端临摹](https://www.figma.com/design/S2Svx82HzXFns9W7RWvqzl/?node-id=1-65169) | 外部中后台页面与组件参考。 |

资源总览、链路创建有探索画板。全局运行监控、告警规则、用户／角色、链路文件流转和管理入口可在导航、业务整理或参考中找到。上述模块的独立终稿覆盖情况需逐页确认。待开始对应模块时，先明确页面与实际可用动作，再复用已经整理的页面模式。

## 5. 还原与验收

1. **核对来源。** 先打开 4.1 对应画板与作品集说明。用真实组件实现视觉结构，记录组件偏离 TDesign 标准的原因与映射。画板节点的绝对坐标仅用于校对。
2. **核对设计令牌。** 颜色按用途、字号按槽位映射。Figma 源值、语义令牌与工程变更形成可追溯关系。同步维护设计规范和主题文件。图表或品牌素材的颜色保持在对应资产或组件范围内。
3. **核对布局。** 在 1440px 检查页头、侧栏、网格、表格和表单密度。在 1280px、1024px 检查筛选换行、表格滚动、长文本、浮层与固定操作区。
4. **核对状态。** 覆盖默认、悬浮、按下、键盘聚焦、选中、禁用、加载、校验失败、无数据和无结果。状态可用文字、轮廓、形状或图标辅助表达，尤其注意浅底标签、图例和占用率。
5. **核对三条典型路径。** 机箱告警定位到节点并返回列表。创建组件时选择设备、编辑端口，再检查版本详情。链路卡片进入详情后看到同一条拓扑。
6. **逐页确认不明确的交互。** 目前需重点核实节点抽屉标题中的节点状态、设备必填及归属对象、版本选中与激活口径，以及链路卡片部署入口的具体动作。作品集截图的示例数据以同一对象、同一版本和一致的统计口径校正。

## 资料

- [TDesign Web 主题配置](https://github.com/Tencent/tdesign-common/blob/develop/docs/web/theme.md)
- [TDesign Web 浅色令牌](https://github.com/Tencent/tdesign-common/blob/develop/style/web/theme/_light.less)
- [TDesign Web 字体令牌](https://github.com/Tencent/tdesign-common/blob/develop/style/web/theme/_font.less)
- [TDesign Web 尺寸令牌](https://github.com/Tencent/tdesign-common/blob/develop/style/web/theme/_size.less)
- [TDesign Web 圆角令牌](https://github.com/Tencent/tdesign-common/blob/develop/style/web/theme/_radius.less)

