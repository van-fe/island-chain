# 版本更新

记录各版本最终保留的新增能力、修复和行为变化；同一版本内合并更新，不按任务重复追加。当前版本：**0.1.0**。

## 0.1.0 — 2026-10-22

### IslandChain 命名

- 项目品牌统一为 IslandChain；根项目、框架库、文档与示例工作区统一使用 `@island-chain/*`，同步内部依赖、源码导入、构建 external、TypeScript 路径、CLI 模板、测试、架构检查和 Bun 锁文件。
- README、中英文文档、DevTools、示例与构建诊断采用 IslandChain 名称；GitHub 仓库统一为 `van-fe/island-chain`，中英文 README、文档链接、Pages 子路径、后续包 metadata 和 Trusted Publisher 说明同步使用新址。保留既有 `micro-frame` CLI 与运行时协议/API。
- 双语 README 与发布文档同步发布基线 204/507/429 项单元/Browser Mode/E2E 验收、Runtime 体积及真实 npm 发布进度，历史 Safari、基准与 soak 证据明确标注日期和未重跑边界。
- 发布暂存包采用新的 public scope，内部依赖固定为 `0.1.0`；发布说明列出 `@island-chain` 组织权限和本机/CI 授权要求，旧 scope 不再通过发布校验。版本保持 `0.1.0`。

### React 与 Offer 技术栈

- React 主入口覆盖 18/19，新增 `@island-chain/adapter-react/legacy` 为 React 17 提供独立的 render/hydrate/unmount 入口与声明；React 18 Hydration 的致命渲染错误会拒绝生命周期，立即更新保留已复用节点和交互状态，中止与卸载释放根监听。
- 新增 `@island-chain/umi-plugin`，通过 Umi 4 原生编译/运行时钩子接入既有渲染器、路由与 DVA，提供 HTML 生命周期发现、业务 props 订阅、base/history 配置及独立运行构建，继续使用同一 Runtime 状态机、iframe Realm 和 ShadowRoot。
- 增加对齐 Offer 实际依赖的 React 17/Umi 4/Ant Design 4/antd-mobile 5 生产示例与 React 18 示例，覆盖 React Quill、虚拟列表、自定义滚动条及 Portal/动画；内部组件通过显式本地安装目录验收，不复制私有实现或连接业务后端。
- React 17/18/19 严格消费者声明、48 项公共专项、3 项真实内部组件和既有 React/Vue SSR 有独立验收；完整工作区与构建器回归范围见下节。
- 中英文接入文档列明旧入口迁移、验证范围与实际浏览器边界；这些适配能力尚未发布到 npm，完整 Offer 业务、SSO/API、Chrome 87、物理 iOS 和本轮真实 Safari 仍需单独验收。

### 构建器多版本与初始样式

- Vite 消费者覆盖 5–8：按实际 peer 选择 Rollup/Rolldown 配置接口，保留自定义输入、library 模式与入口导出；修正相对 `root`、`./entry` 和宿主部署子路径的解析。根项目构建基线仍固定为 Vite 8.2.2。
- Webpack 覆盖 4.47.0 与 5 的早期、基线及当前版本，适配 `emit`/`processAssets`、初始与异步 chunk 图、资源字节与声明差异；经典全局库通过 HTML Entry 接入，支持原生模块库的版本走 ESM Entry。Webpack 5.0.0 未实现原生生命周期导出时返回明确的类型化构建错误，不生成成功 manifest；该版本保留 classic 路径。
- Umi 覆盖 4.0.50、4.3.0、4.7.25、4.7.29 的真实工具链，兼容 Joi/Zod、旧 CJS 插件加载器与新 ESM exports；解析器跟随消费应用自身的 Umi/preset，不固定开发版本。早期 Umi CLI 使用独立 Node 18 子进程；早期 Webpack 的 OpenSSL 兼容标志只在相应构建子进程需要时启用，不改变主项目 Node 或全局设置。
- schema v2 manifest 新增可选的有序初始 CSS 与 SRI 信息；ESM 入口在执行前等待本次安装的样式，失败、中止和卸载均沿用同一 Runtime 清理。已加载 SSR 样式和图片不被重复等待，懒加载 CSS 保持由构建器控制；资源预取覆盖样式并按 URL 去重，缺失 hash 不会覆盖已有 SRI。脚本/样式请求属性与 HTML 占位锚点共用底层实现，生成的 Surface CSS 使用等价紧凑表示。
- 增加独立消费目录、锁定真实 peer 的 17 版本/37 应用变体矩阵，覆盖 111 项 Chromium/Firefox/WebKit 应用验收，以及 13 个实际 Vite/Webpack 版本的严格 TypeScript 消费。声明消费沿用 Bundler 解析与 `skipLibCheck`，明确排除固定 DOM/Node 标准库声明冲突；业务消费者的插件与 Compiler 参数继续严格检查。CI 保留现有门禁并增加多版本验证和版本/产物/类型/浏览器证据。
- 本地冻结安装、架构/类型检查、完整构建、275 项单测、522 项三引擎 Browser Mode、429 项完整 E2E、111 项多版本 E2E、51 项 React/Offer（含真实私有组件）专项、6 项生产 SSR/CSP、6 项 Angular Vite/Webpack 集成和 49,994 B Runtime 体积门禁通过。原生 CSS SRI 保留 Firefox 同 URL 已缓存样式的浏览器边界，不宣称框架额外计算内容 hash；Umi 3、所有历史小版本组合、完整 Offer 业务与本轮真实 Safari/物理设备不在本矩阵承诺内。适配扩展尚未发布到 npm。

### Runtime 体积

- CSS 地址重写采用专用词法扫描器，只记录 URL/image-set 候选与函数边界，保留转义、注释、大小写及未闭合内容的原有解析语义；原 `postcss-value-parser` 保留为测试 oracle，96,000 次确定性随机输出/异常对比及固定边界语料通过。
- SemVer 仅引入验证、Range 和最大兼容版本选择；校验与选择复用已编译范围。构建时以完整上游源码 SHA-256 固定，只移除未对外暴露且解析/选择闭包不可达的私有类方法；依赖变化、缺失或重复方法均停止构建，并以完整上游实现差分验证严格/宽松、预发布、build metadata、组合区间和诊断。
- Runtime 预算继续为 50,000 B gzip。检查生成实际可消费的完整生产 ESM、源码映射和 SHA-256 manifest，保留全部 13 个公开导出，核对完整模块图、拒绝未打包依赖并累计全部 JS 分块；库包仍外部化工作区依赖，原生与兼容 API 共用同一个 Core。
- 修正 Vite ESM 库输出保留空白造成的口径差异，旧库格式指标仍单独记录。`7aa531e` 的旧指标为 60,386 B，同等完整生产压缩基线为 54,122 B；当前生产 Runtime 为 **49,994 B**，同口径减少 4,128 B，正式体积门禁通过。Core 为 9,145 B、bootstrap 为 304 B，可选 document-write 为 53,243 B，未进入默认 Runtime。

### 发布流程

- 根项目、框架库、文档与示例工作区统一为 `0.1.0`，内部 workspace 依赖在 npm 暂存产物中固定为同批版本。
- npm Action 分离无发布凭据的检查/打包与 `npm` environment 中的实际发布；GitHub Release 发布后按依赖顺序发布 public `@island-chain/*` 包，手动运行默认 dry-run，未填写 tag 时可验证所选分支的当前版本。
- npm 发布检查与根 `verify` 均在类型检查前构建产物；`verify` 将原有全工作区构建提前且不增加重复构建，确保全新 CI checkout 中 SemVer 生产产物差分测试及 Angular 示例可解析 JS 与声明，不依赖本地遗留 `dist`，全部既有门禁保留；双语 README 与测试文档同步手动执行顺序。
- 实际发布必须指定与根版本匹配的已有 tag；保留整批完整性检查、相同版本重试保护，以及 Node 24 的 OIDC / `NPM_TOKEN` 发布支持。体积检查失败也上传诊断报告，不跳过现有发布门禁。
- 正式 tarball manifest 绑定源码 commit 与干净状态，发布前及每个写入前重新核对，防止未提交或过期产物发布；诊断 dry-run 明确不代表正式就绪。发布后以无登录凭据的公共 registry 查询逐包核对版本、latest/next 和 tarball SHA-512 完整性，仅整批成功才原子写入验收回执。
- `0.1.0` 的 30 个包已全部发布。2026-10-26 从原始干净源码 `8b64057` 和不变的 tarball 补发 Runtime、server-registry、SSR、Vite/Webpack 插件，已发布且内容一致的 25 包自动跳过；匿名公共 registry 确认 30/30 个版本、latest 和 SHA-512 一致，保存完整验收回执。六个按框架 peer dependency 隔离的消费者无凭据安装全部 30 包，核对实际版本、锁文件完整性、ESM 入口和声明；5 个补发包的 Node 导入通过。重试的 17 项发布脚本测试与 30 包离线 dry-run 通过，未重打包或重跑浏览器验收；仓库与 README 更名独立于冻结发布批。
- 验证：41 个工作区的冻结安装、架构/类型检查与完整构建（含 38 对中英文文档和示例）通过；204 项单元测试、17 项发布脚本测试、三引擎 Browser Mode 507 项及应用 E2E 429 项通过。新增真实生产产物测试直接核对实际文件 SHA-256、全部 API、iframe 全局/原型隔离、Shadow DOM 样式、update 和 destroy；四框架新 tarball 模板的独立安装、类型/构建及 24 项三引擎验收通过，移动模拟 4 项、生产 SSR/Hydration/CSP 12 项与 Angular Vite/Webpack 集成 6 项通过。
- 浏览器验收先安装网络拦截并阻止 Service Worker，再用本地假接收端验证 fetch、XHR、Beacon、iframe 和 Worker 零额外交付。真实 Safari、生产离线缓存及长时基准不在本次体积发布验证范围内；离线缓存集成要求注册 Service Worker，与本地必须阻止的约束冲突，未放松保护运行。
- Linux CI 通过 Xvfb 为无头 Firefox 提供图形环境，并在 Firefox 测试配置中启用 WebGL。弹窗测试等待 Vue 3 清理进入样式，在 Vue 2 弹窗首次显示时记录位置，再持续采样至少 450 毫秒和 11 帧，检查动画过程中是否跳动及最终是否对齐视口。
- 远端 E2E 上次通过 426/429。其余 3 项在本地 Ubuntu 复现后通过定向复测，macOS 三引擎定向验证通过 9/9。远端全量结果待复核。此前文档工作流在安装浏览器依赖时取消，保留已通过 15 项三浏览器验收的在线部署。

## 0.0.1 — 2026-09-09

### 初始能力

- 建立 Bun workspace、Vite 构建及 TypeScript 严格类型工程，提供统一 Runtime Core、原生 API 和兼容入口。
- 每个微应用使用独立 iframe Realm 执行 JavaScript，并在专属 ShadowRoot 渲染 DOM/CSS；支持 HTML 与 ESM 入口、生命周期、取消与超时、预加载、保活及资源销毁。
- 提供 React、Vue 3、Vue 2、Angular 和 Vanilla 适配及示例，补充组件浮层、事件、动画、焦点、原生对象与资源解析等跨文档语义。
- 提供可选跨域强隔离、SSR/流式 Hydration、离线缓存、服务端应用注册与共享依赖，以及 CLI、迁移工具、部署诊断和 DevTools。

### 兼容性补足

- 补齐动态脚本与样式的插入、资源基址、HTML import map 和 Document 查询；部分 document.write 生命周期行为由独立可选包提供。
- 补齐字体、rem、根样式与浮层坐标隔离，以及原生 Custom Elements 延迟升级和跨文档样式表归属。
- 修复宿主视口 resize 未转发导致的组件浮层错位，以及 WebKit 保活后重建同源样式时未重新激活的问题。
- 统一应用 document.baseURI 与入口资源基址；Worker 的相对路径解析使用资源基址，源站判断使用实际执行源站。
- 加固并发挂载/卸载、加载失败恢复、事件及应用资源清理；HTML 入口发现跳过第三方库循环 default 和异常 getter，并按真实生命周期对象去重。建立上游问题去重台账与真实浏览器回归证据。
- Visual Bridge 为宿主 `matchMedia`、`ResizeObserver` 与 `IntersectionObserver` 建立逐应用资源所有权；显式移除、once/AbortSignal、重复断开、销毁后调用和多实例隔离保持原生语义，应用销毁会阻止宿主继续持有或回调已失效 Realm。
- Runtime、Document Bridge 与 Visual Bridge 的销毁链在任一步失败时仍会尝试全部后续清理、清空应用引用并聚合保留错误；重复 dispose/destroy 安全，加载取消和 fallback 恢复不会遗留 Surface、Realm 或宿主观察器。
- HTML Entry 在同一 Runtime 内复用有界、限时且不含 DOM/Realm 的解析结果；重复挂载不再重复抓取和解析 HTML，仍在每个独立 iframe Realm 原生执行脚本。缓存按入口版本、基址、凭据、完整性与 manifest 等语义隔离，失败可重试，并可按 Runtime 禁用或调节容量。
- HTML 解析缓存现在同时遵守响应新鲜度：`no-store`、`no-cache` 或无明确新鲜度的响应不写入，有效 `max-age`/`Expires` 受 Runtime TTL 上限约束，保证同 URL 部署更新不会被旧解析结果覆盖。
- HTML Entry 子树准备在 Custom Elements 升级与 DOM 跟踪之间复用同一次后代枚举，并避免对已分别准备的 host/head/body 重叠扫描；动态样式、同步 CSSOM、字体/rem、SVG、嵌套 ShadowRoot 和弹层语义保持不变。
- React 适配器对 root 创建期间写入宿主 ownerDocument 的委托监听建立生命周期所有权，正常卸载和 root 创建失败都会释放；Document Bridge 同样兜底清除应用注册在 Realm Document 与应用 ShadowRoot 的监听，避免回调 Realm 线性保留已分离 iframe Document。
- SVG 样式使用对应原生访问器；保持 WebKit 重建应用的样式激活语义，保留未变选择器的 CSSOM 序列化并缓存框架生成样式，空样式探针不再触发同步全量样式扫描；动态 innerHTML/innerText 样式与 CSSOM-only 样式移除仍同步生效。

- 全屏但不接收鼠标事件的装饰层不会抬高整个应用并遮挡宿主导航；具有可交互后代的浮层继续保留全局堆叠能力。

### 工程流程

- 文档站提供完整中英双语页面：保留中文根路径，英文使用 `/en/`，导航、搜索、页脚和同篇语言切换均按语言配置；共享演示组件按文档语言初始化宿主与四个微应用。
- 文档中的项目名称统一为 Micro Framework，同步中英文 README、站点标题与导航、迁移/架构/参考文档及项目版权署名。
- 本地 Git 从当前源码重新初始化为 main 分支，以单个初始提交建立新历史；使用本仓库作者配置，避免继承全局工作邮箱。
- 项目采用 MIT 许可证，根项目及工作区包统一声明 `license: "MIT"`；中英文 README 提供许可链接，公开 npm 与内部 tarball 均包含完整 LICENSE。
- 根 README 默认提供英文说明，新增 `README.zh-CN.md` 中文版并提供双向语言切换及在线/仓库内文档链接；两版同步可选写入用法、最新验证证据与体积限制。
- `document.write` 流式兼容及 `parse5` 拆入独立 `@micro-framework/document-write` 包，默认 Runtime 不依赖该包；宿主须显式传入安装器。未启用时实际调用 write/writeln/open/close 会被阻止并输出去重的安装指引，宿主与独立 Document 保留原生行为。文档明确默认行为、启用步骤、调用检测范围及原有兼容边界。
- npm 命名空间统一为 `@micro-framework`，同步工作区依赖、源码导入、构建 external、CLI 模板、架构检查和文档。
- 公开仓库通过 GitHub Actions 构建并部署文档到 `https://van-fe.github.io/micro-framework/`，默认分支每次推送自动更新。完整站点同时构建宿主及 Vanilla、React、Vue 3、Vue 2 演示到 `/playground/`，文档默认直接嵌入；生产 HTML/ESM、样式、共享模块和 Realm 启动资源均使用部署子路径。内嵌页采用原生响应式 iframe 视口，支持内部滚动和四框架弹层；保留独立演示地址覆盖。
- 增加 GitHub Release/手动 npm 发布工作流：版本一致性、产物哈希与依赖顺序检查，public 暂存打包、dry-run、OIDC 或 token 认证、稳定版/预发布 dist-tag，以及相同产物的重试去重；保留现有体积门禁，尚未执行远端发布。

- 每次产生文件变更的任务完成前，更新本文件的当前版本净变化，并以 `type(scope): message` 格式进行本地 Git 提交。
- 根项目及工作区版本统一为 `0.0.1`，建立当前项目的 Git 基线。
- 模板消费者验收读取根项目版本，并拒绝与当前版本不一致的旧打包产物。
- 启动可跨对话持续执行的框架优化目标；已冻结三浏览器 HTML Entry 首次/重复挂载与保活性能基线、现有 Realm 销毁门槛和后续组件内存采样条件。基准浏览器仅允许本地测试源，并在打开应用前以假接收端验证 fetch、XHR、Beacon、iframe、Worker 和 Service Worker 均不会产生 Sentry 外发。
- 增加 React + Ant Design、Vue 3 + Element Plus、Vue 2 + Element UI、Vanilla 的本地 production HTML Entry 回归矩阵；三次独立的预热 10 + 测量 100 内存会话均保持 Document/宿主监听稳定、应用资源归零，堆增长约 0.20～0.23 MiB，且覆盖弹层、快速切换和异常卸载。
- Browser Mode、E2E、移动端、生产、模板与集成测试统一在首次应用导航前启用 Sentry 零外发保护：禁用 Service Worker，通过本地假接收端验证 fetch、XHR、Beacon、iframe 和 Worker 全被阻止，并保存本地审计证据。
- 重写 qiankun 迁移与方案对比文档：把迁移理由从 API/能力清单收敛为真实 Realm、固定 Shadow DOM、资源所有权和统一 Runtime 治理的决策条件，并公开本轮 HTML Entry、样式扫描、真实组件内存的优化前后证据及不应迁移的边界。

### 验证范围与已知限制

- 双语文档 38 对页面构建通过；三浏览器独立/中英文内嵌演示、桌面与移动语言切换及本地分语言搜索 15/15 通过，宿主和测试类型检查通过；线上搜索验收等待 VitePress 完成异步页面加载与 hydration 后再交互，避免把 SSR 正文可见误判为控件已就绪。
- Pages 完整站点构建及三浏览器独立/内嵌演示初始 6/6 通过，覆盖四框架真实弹层、市场/语言切换、隔离和销毁；最终产物的 HTML/JS/CSS 不含开发服务器地址。冻结安装、全项目类型检查、架构检查、192 项单测与工作流 actionlint 通过。
- `@micro-framework/*` 命名与可选写入验证：41 个包、冻结安装、架构/类型检查和全量构建通过；单测 192/192、三引擎 Browser Mode 507/507、发布脚本测试 7/7 通过。E2E 全量 423 项通过，旧默认写入断言调整后另外 3 项三引擎定向复核通过；默认不加载可选包与显式启用的四框架写入均有覆盖。两个发布工作流已有 actionlint 证据，文档子路径构建及 30 个 tarball 的依赖核验/离线 dry-run 通过；GitHub Pages 文档部署已成功，npm 发布仍受体积门禁阻止。
- 其他矩阵保留既有验收证据：移动端 4/4，安全可执行的 production hydration/SSR/CSP 12/12，模板浏览器 24/24，Angular Vite/Webpack 集成 6/6。最终 benchmark 43 通过、2 按设计跳过，45 个 Context 均验证五类外发被阻止且 Service Worker 为 0。production offline-cache 用例需注册 Service Worker，与本地必须阻止 Service Worker 的约束冲突，因此未无保护执行；真实 Safari 和长时 soak 未执行。
- 上游台账累计 140 条；报告数量不代表独立缺陷数，部分覆盖的原始条件差异见 [上游台账](tests/upstream-issues/README.md)。
- 挂起 CSS 的原生传输取消与跨引擎恢复、部分原工程/历史版本及真实设备条件仍未完全验证。
- 默认 Runtime gzip 从 112016 字节降至 60383 字节，减少约 46%；可选 document-write 包单独为 53243 字节。默认依赖树和打包模块图禁止引入可选包/parse5，但默认 Runtime 仍超过既定 50000 字节预算，发布门禁尚未全部通过。
