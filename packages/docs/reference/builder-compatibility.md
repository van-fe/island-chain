# 构建器多版本兼容

Vite、Webpack 和 Umi 的入口最终交给同一个 Runtime、iframe Realm 与 ShadowRoot。
构建插件处理各版本的编译接口、资源图和入口导出；它们不创建另一套运行时，也不把应用脚本改写后放到宿主执行。
项目自身继续使用固定的 Vite **8.2.2** 构建框架包；下表是消费者应用的兼容矩阵。

本批兼容扩展属于当前 workspace 源码，尚未发布到 npm。此前的 `0.1.0` 注册表产物不自动包含这些改动。

## 矩阵版本与入口

精确版本由 `tests/builder-versions/versions.json` 管理，共 17 个独立消费者：

| 构建器 | 矩阵版本 | 应用产物 |
| --- | --- | --- |
| Vite 5 | 5.0.0、5.4.21 | 自动入口、自定义入口、library ESM |
| Vite 6 | 6.0.0、6.4.5 | 同上 |
| Vite 7 | 7.0.0、7.3.7 | 同上 |
| Vite 8 | 8.0.0、8.2.2、8.3.5 | 同上；8.2.2 是项目构建基线 |
| Webpack 4 | 4.47.0 | classic HTML Entry |
| Webpack 5 早期 | 5.0.0 | classic HTML Entry；原生 module library 明确拒绝 |
| Webpack 5 | 5.110.3、5.112.2 | classic HTML Entry、原生 ESM Entry |
| Umi 4 早期 | 4.0.50 | Umi 生产 HTML；CLI 使用独立 Node 18 |
| Umi 4 中期 | 4.3.0 | 同上 |
| Umi 4 当前线 | 4.7.25、4.7.29 | Umi 生产 HTML；CLI 使用当前 Node 24 |

2026-11-03 的完整执行验证了这 17 个真实版本、37 个可运行应用变体，Chromium、Firefox、WebKit 合计 **111/111** 通过。
检查包括 props 更新且保留计数状态、初始 CSS、真实懒加载 CSS/图片、Realm/ShadowRoot 隔离、重挂载与销毁；Webpack 5.0.0 的原生输出拒绝另行记录，不混入成功应用数量。
旧构建器兼容不扩大框架的浏览器支持范围，也不改变构建器的官方维护周期。此矩阵不包含 Umi 3。

## Vite 5–8

`microApplication()` 根据实际 Vite 主版本选择构建配置接口：Vite 5–7 使用 `build.rollupOptions`，Vite 8 使用 `build.rolldownOptions`。
生命周期导出必须保留；插件保留开发者的 `strict` 或 `exports-only` 选择，明确拒绝会删除入口导出的 `preserveEntrySignatures: false`。

每个 Vite 版本分别构建三种应用，共 27 种配置：

| 配置 | 验证范围 |
| --- | --- |
| 自动入口 `auto` | 同时保留独立 HTML 与生命周期入口、默认产物路径、外部 sourcemap |
| 自定义入口 `custom` | 开发者指定多入口、`.mjs`、独立 chunk/asset 目录、inline sourcemap |
| library | 直接使用 `build.lib.entry`，无需 `index.html`，保留 ESM 导出与 hidden sourcemap |

应用构建检查最终字节的 SHA-384、静态/动态依赖、CSS 与图片资源。宿主构建同时检查原生 bootstrap、同源空 Realm 文档、部署子路径及开发服务器的带查询参数访问。
library 构建将 CSS 合并时，合并结果就是初始样式；仍然拆分的懒加载样式不会被当成初始样式。
配置示例见 [Vite 插件](./vite-plugin)。

## Webpack classic 与原生 ESM

`MicroHostWebpackPlugin` 为 Webpack 4/5 宿主输出相同的原生 Realm bootstrap 和空文档。
应用选择下面两种明确的输出协议。

### Classic HTML Entry

Webpack 4 和 Webpack 5 可保留浏览器全局库及 JSONP 懒加载：

```js
import { MicroApplicationWebpackPlugin } from "@island-chain/webpack-plugin";

export default {
  entry: { "micro-entry": "./src/lifecycle.js" },
  output: {
    library: "OrdersApplication",
    libraryTarget: "var",
    publicPath: "https://apps.example.com/orders/",
  },
  plugins: [new MicroApplicationWebpackPlugin({
    name: "orders",
    format: "classic",
    globalName: "OrdersApplication",
  })],
};
```

插件生成包含初始 CSS、初始脚本及 SRI 的 `index.html`。宿主通过 HTML Entry 与相同的 `globalName` 发现生命周期。
已有 HTML 插件负责页面时设置 `htmlFile: false`，避免重复生成；`entryName`、`htmlFile` 和 manifest 文件名均可显式配置。
全局库只存在于该应用 iframe，JSONP chunk 仍由实际 Webpack 产物加载。

### 原生 ESM Entry

默认 `format: "module"` 要求编译器实际输出可导入的生命周期。下面使用仍需实验开关的 Webpack 5 配置：

```js
import { MicroApplicationWebpackPlugin } from "@island-chain/webpack-plugin";

export default {
  entry: { "micro-entry": "./src/lifecycle.js" },
  experiments: { outputModule: true },
  output: { module: true, library: { type: "module" } },
  plugins: [new MicroApplicationWebpackPlugin({ name: "orders" })],
};
```

`experiments.outputModule` 由具体 Webpack 版本决定；较新的版本已从类型声明中移除该开关，可直接配置 `output.module` 与 `output.library.type`。插件按实际输出能力验证，不要求消费者声明已移除的选项。

Webpack 5.0.0 的早期 module library 路径尚未实现所需导出，仅设置实验开关不等于可用。
插件检查实际产物，无法得到 `mount`/`unmount` 或默认生命周期导出时以 `MICRO_WEBPACK_MODULE_EXPORTS_UNSUPPORTED` 拒绝，并且不发布一个假成功的 manifest。
该版本使用 classic 路径；矩阵将原生模式的明确拒绝单独记为能力边界，不计为一个成功的 ESM 应用。
5.110.3、5.112.2 分别构建 classic 与原生 ESM，并保留真实懒加载 CSS 和图片资源。

部分早期 Webpack 在新 Node/OpenSSL 下仍调用 MD4。矩阵仅在对应构建子进程遇到该上游错误后使用 `--openssl-legacy-provider`，并记录实际进程标志；不修改全局 `NODE_OPTIONS` 或运行时行为。
Angular 的具体 ESM 接入仍见 [Angular 与 Webpack](./angular-webpack)。

## Umi 4 的真实工具链差异

原生 Umi 插件支持的下界为 **4.0.50**。该版本已有可卸载的 root 与渲染提交回调，满足挂载等待和清理合同；更早版本不在本次承诺内。

| 差异 | 处理方式 |
| --- | --- |
| 早期 Joi 与后续 Zod | 使用各应用提供的真实 schema 命名空间验证相同配置 |
| 旧插件加载器忽略条件 exports | `main` 指向 CJS，现代 `exports.import` 保留 ESM |
| 多版本依赖提升 | 解析器从消费者自身 `umi → preset → bundler-utils` 解析，不固定到插件开发依赖 |
| 导出解析格式 | 兼容字符串导出列表与后续导出记录，并验证真实 renderer API |
| 旧构建链的 Node 依赖 | 仅 4.0.50、4.3.0 的 Umi CLI 子进程使用 Node 18.20.8 |

旧 Umi 上游依赖在 Node 24 中会调用已移除的 `process.binding('http_parser')`，发生在框架插件执行之前。
测试使用独立旧 Node 进程运行其 CLI，记录实际 CLI Node 与主 runner Node；不添加 `process.binding` polyfill，不降低项目 Node 基线。
本地可通过 `BUILDER_NODE18` 指定 Node 18 可执行文件；默认检测已有 fnm 的 18.20.8 路径。CI 先保存 Node 18 路径，再恢复 Node 24 运行主项目。

Umi 版本矩阵统一使用 React 17 的同一组件树，检查 props 更新、组件状态、内存路由、懒加载页面和 Less。
React 17/18/19 适配器另有独立验证；这不等于 Umi 各小版本与全部 React 主版本的所有组合都已逐项验收。
Offer 的业务技术栈和内部组件边界见 [Offer 技术栈与 Umi 4](./offer-stack)。

## 初始 CSS 与资源完整性

构建插件在 schema v2 manifest 的可选 `styles` 中记录初始 CSS 及 SHA-384，保持实际级联顺序。
Runtime 把这些 link 放入应用 ShadowRoot，并在入口模块执行前等待浏览器加载结果；资源错误、浏览器报告的 SRI 错误或取消会拒绝加载，随后按正常生命周期清理。
完整 `assets` 仍包含懒加载 CSS；资源预取不等于样式激活，懒加载样式继续由实际 bundler 的懒加载链路控制。
该机制适用于原生 ESM Entry，无需让应用手动插入补救 link；HTML Entry 保留原有 HTML 样式加载语义。
等待范围仅包含本次安装的样式表；已加载完成的 SSR 式样式表和图片不会令模块加载等待已经结束的资源事件，此场景已通过三引擎合同。

CSS 完整性依赖原生 `<link integrity>`，Runtime 不额外下载并独立计算一次内容 hash。
已观察到 Firefox 在同一 URL 的样式已成功缓存后，可能在后续 integrity 不同时复用原生缓存结果；这是保留的浏览器边界，框架不通过改写 URL 隐藏它。
负向 SRI 合同使用独立资源 URL 验证原生首次加载拒绝，不代表已缓存内容会得到框架的二次校验。

## 执行与证据

2026-11-03 最终源码门禁通过 **275 项单测、522 项三引擎 Browser Mode 合同、111 项构建器矩阵场景**；矩阵使用最终 Runtime 产物重跑通过。
同一最终产物的 **429/429 项既有应用 E2E** 全部通过，无失败或重试。
独立 React 17/18/19 消费者的严格声明检查也通过，使用 `skipLibCheck: false`。

同轮 **13/13** 个 Vite/Webpack 消费端类型检查通过，使用 TypeScript 6.0.3、`moduleResolution: "Bundler"`、`strict: true` 和项目基线的 `skipLibCheck: true`。
这些检查编译复制的公开声明、实际 peer 的插件配置赋值及真实 Webpack `Compiler → apply()` 参数；Webpack 4 使用 `@types/webpack` 4.41.40，Webpack 5 使用自身声明。
保留 `skipLibCheck` 的已知声明库基线是 TS 6 的 DOM `URLPattern` 与固定 `@types/node` 24.3.0 冲突，因此结果不表示所有依赖声明库内部均已完整复检。

```bash
# 构建全部独立消费者；不启动浏览器
bun run test:builders:prepare

# 构建后运行统一的三引擎无头兼容矩阵
bun run test:builders
```

显式选择旧 Node 或缩小范围：

```bash
BUILDER_NODE18=/absolute/path/to/node18 bun run test:builders
BUILDER_CASES=vite bun run test:builders
BUILDER_CASES=vite-8-baseline,umi bun run test:builders
```

Umi 使用共享宿主。首次只选部分非 Vite 行时，同时包含 `vite-8-baseline`，或先准备完整矩阵。
消费者复制框架的实际 dist 并连接锁定的真实 peer，避免工作区插件偷偷使用其开发版本。浏览器配置固定 `headless: true`，先验证 Sentry 网络保护，再打开应用；Service Worker 被阻止。

证据输出：

| 路径 | 内容 |
| --- | --- |
| `.artifacts/builder-versions/matrix.json` | 实际版本、隔离来源、应用入口及所用宿主 |
| `.artifacts/builder-versions/*/evidence.json` | 构建产物、完整性检查、真实编译器和 Node 版本、已知拒绝 |
| `.artifacts/builder-versions/browser-results.json` | 本次三引擎执行结果 |
| `test-results/builders/` | 失败 trace 与相关浏览器证据 |

构建检查不替代浏览器验收；本矩阵也不替代完整业务系统、SSO、真实后端或物理设备验收。
