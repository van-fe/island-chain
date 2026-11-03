# Offer 技术栈与 Umi 4

当前 Offer 项目的技术栈包含 React 17、Umi 4、Webpack 5、DVA、Ant Design 4 和 antd-mobile 5。
`@island-chain/umi-plugin` 将 Umi 生成的渲染器、路由和模型接入正式 Runtime，应用代码在独立 iframe Realm 执行，页面和弹层由应用 ShadowRoot 承载。
Umi 4 其他小版本及其真实构建环境见 [构建器多版本兼容](./builder-compatibility)；本页保留 Offer 当前业务栈与组件验收范围。

本页新增的 Umi 插件及 React 17/18 适配属于当前 workspace 源码改动，尚未发布到 npm。
此前发布的 `0.1.0` 包仍保留原有 React peer 范围；重新安装该注册表版本不会获得本页能力。
目前通过本地 workspace 构建或本次源码生成的本地包产物接入，后续正式发布另行进行。

## 对齐的版本

以下是本地 Offer 安装与兼容示例核对的版本；版本列本身不代表整个业务应用已通过验收。

| 能力 | 版本 |
| --- | --- |
| React / React DOM | 17.0.2 |
| Umi / Umi plugins | 4.7.25 |
| Ant Design | 4.23.5 |
| antd-mobile | 5.34.0 |
| DVA | 2.4.1 |
| history | 5.3.0 |
| React Router DOM | 6.30.3，启用 Umi 的 Router 5 兼容模式 |
| Less | 4.4.2 |
| React Quill | 2.0.0 |
| react-virtualized | 9.22.6 |
| react-custom-scrollbars | 4.2.1 |
| react-portal / react-transition-group | 4.2.2 / 4.4.5 |
| 可选本地内部组件 | `@hg-info/components` 1.3.2-offer.alpha.20 |

Offer 使用 Webpack 5.112.0；Umi 示例使用 Umi 自身的 Webpack 工具链。
React 18.3.1 另有原生适配器示例，覆盖主入口；React 19 保留现有示例。
React 17 的非 Umi 应用使用 [React legacy 适配器](../guide/framework-adapters#react-17)。

## Umi 构建配置

安装与应用版本一致的 React / React DOM，并将插件加入现有 Umi 配置：

```ts
import { defineConfig } from "umi";

export default defineConfig({
  plugins: ["@island-chain/umi-plugin", "@umijs/plugins/dist/dva"],
  islandChain: { globalName: "offerApp", standalone: false },
  dva: { immer: {} },
  reactRouter5Compat: true,
  mfsu: false,
  publicPath: "https://apps.example.com/offer/",
});
```

`globalName` 默认为 `islandChainApp`，用于 HTML Entry 的生命周期发现；名称须为不含点号的普通 JavaScript 标识符。
`standalone` 默认为 `false`，等待 Runtime 挂载。
独立运行产物将 `standalone` 设置为 `true`，由 Umi 正常启动。嵌入与独立运行分别构建，避免同一入口重复渲染。

`publicPath` 指向应用资源的真实部署路径，使 Webpack 懒加载脚本、CSS 和其他资源从应用站点加载。
迁移时保留已有 Less 主题、别名、DVA、model/request 插件和路由配置；不要将宿主资源地址误用为应用资源地址。

## 应用生命周期与业务 props

在 `src/app.ts` 中声明原生运行时钩子，按需实现 `bootstrap`、`mount`、`update`、`unmount` 和 `dispose`：

```ts
import type { UmiRuntimeHooks } from "@island-chain/umi-plugin/runtime";

export const islandChain: UmiRuntimeHooks = {
  async mount(props) {
    // 初始化业务集成；Umi 插件负责向 props.container 渲染。
  },
  async unmount() {
    // 释放应用自己创建的订阅或连接。
  },
};
```

Umi 生成入口提供 `getMicroAppProps()` 和 `useMicroAppProps()`。后者订阅 Runtime 的业务 props 更新，保留现有 DVA 与组件状态：

```tsx
import { useMicroAppProps } from "umi";

export default function Heading() {
  const props = useMicroAppProps();
  return <h1>{String(props?.title ?? "Standalone offer")}</h1>;
}
```

宿主使用正式 Runtime 的 HTML Entry：

```ts
import { createRuntime } from "@island-chain/runtime";

const runtime = createRuntime();
const handle = await runtime.mountApp({
  name: "offer",
  container: document.querySelector<HTMLElement>("#offer-slot")!,
  entry: {
    type: "html",
    url: "https://apps.example.com/offer/",
    globalName: "offerApp",
  },
  props: {
    title: "Offer administration",
    base: "/offer",
    history: { type: "memory", initialEntries: ["/offer/"] },
  },
});

await handle.update({ title: "Updated offer" });
```

`base` 是挂载时的路由前缀。可通过 `history` 选择 `browser`、`hash` 或 `memory`，并为内存路由传入 `initialEntries` 和 `initialIndex`。
上例显式设置内存路由的初始路径，独立于宿主 URL。
使用 `browser` 路由时，iframe 的同源初始化文档 URL 必须处于该 `base` 下；可通过 Runtime 的 `realmDocumentUrl` 指向同源服务提供的空 HTML 文档。
默认 Realm 初始化路径不位于 `/offer` 下，不能仅指定 `base: "/offer"` 而假定路由已匹配。
插件将 Umi 根定位到 `props.container`，等待渲染提交后完成挂载，并在卸载时调用对应 React 版本的卸载 API。
更新业务 props 使用 `handle.update()`；路由模式与挂载前缀应在挂载时确定。

## 现有 Offer 的迁移边界

原生插件替换已有 slave 集成。现有应用中的旧环境标记、运行时资源路径注入、固定根容器查询及生命周期配置需要迁移到新插件、挂载 props 或明确的构建配置。
同时启用两套渲染入口会造成自动启动或生命周期重复；仅改变宿主入口 URL 不能完成迁移。

当前 Offer 还依赖宿主导航、存储、全局状态、认证与业务 API。接入时需要逐项对接原有协议或 Runtime 能力，技术栈示例不包含这些业务系统的实现。
此兼容工作没有修改 Offer 业务仓库，也不表示原应用可不经改动直接运行。

## 验证入口与可选内部组件

公共兼容矩阵使用独立的本地生产构建，不连接业务后端：

```bash
bun run test:offer-stack
```

矩阵包含 React 17 legacy、React 18 原生适配器和 Umi 4 示例。
Umi 示例涵盖 DVA、带前缀的路由和懒加载、Ant Design 4 表单与浮层、antd-mobile 弹层、props 更新、重挂载及最终清理。
React Quill 探针通过实际 contenteditable 编辑验证内容同步；虚拟列表滚动到远处并选择记录，自定义滚动条验证原生滚动与动画帧位置回调，Portal 与过渡组件验证进入、退出及应用内 DOM 所有权。
测试显式使用无头模式，并在打开应用前校验 Sentry 拦截代理的本地假接收端及 Service Worker 阻断；运行前须已有明确的无头测试授权。

2026-11-03 使用最终 Runtime 产物重跑，公共矩阵 48 项与实际私有组件探针 3 项合计 **51/51** 通过；私有组件范围仍限于下述四个组件与 Ant Design Form 的集成。

2026-11-02 的源码验证记录：

| 验证 | 结果 |
| --- | --- |
| React 17/18 与 Umi/组件库公共矩阵 | Chromium、Firefox、WebKit 合计 48/48；默认另跳过 3 项可选私有组件用例 |
| 实际安装的内部组件探针 | 指定 Offer 根目录后，Chromium、Firefox、WebKit 合计 3/3 |
| 独立 React 类型消费者 | React 17、18、19 均通过，`skipLibCheck: false` |
| 纯单测 / 包级浏览器合同 / 原有应用 E2E | 228 / 507 / 429 项通过 |
| 原有 React 19 / Vue 3 生产 Hydration | 6/6 |

Umi 用例同时验证默认 Realm 下的内存路由、匹配初始路径的浏览器路由、懒加载 Less、表单、Tooltip、Modal、移动 Popup、props 状态、Document 监听释放及独立运行产物。

公共安装不依赖内部组件仓库。完成上述构建后，可显式指定已有 Offer 根目录，使用其实际安装的内部组件：

```bash
OFFER_ADMIN_ROOT=/absolute/path/to/hg-offer-admin bun run test:offer-stack:private
```

构建配置要求组件版本恰为 `1.3.2-offer.alpha.20`，并保持单一 React / React DOM 实例。
探针将真实的 `InputBigNumber`、`Select`、`Button` 和 `HgConfigProvider` 接入 Ant Design Form，验证金额格式化、编辑、下拉选择和提交值。
金额交互先等待聚焦后的原始值，再通过真实键盘全选、输入和 Tab 失焦；3/3 结果限于这四项内部组件与 Form 的集成，不代表私有组件包的全部导出已逐项验收。
未设置环境变量时，示例明确显示内部组件不可用；不会将替代组件当成内部组件验收。
仓库不复制私有组件源码、补丁、凭据或本机路径。

## 验收范围

兼容矩阵验证所列技术路径，不能替代完整 Offer 应用、SSO、真实 API、文件服务和业务权限验收。
当前三引擎自动化也不能证明 Chrome 87、物理 iOS 17 或本轮未运行的真实 macOS Safari 已通过；这些仍需独立验收。
