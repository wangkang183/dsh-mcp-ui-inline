# MCP-UI 内嵌预览（`@local/mcp-ui-inline`）

仓库：[wangkang183/dsh-mcp-ui-inline](https://github.com/wangkang183/dsh-mcp-ui-inline)

在 DSH 对话的工具卡片里直接内嵌渲染 MCP 工具返回的 **MCP-UI** 资源（旧式 `resource` content block）：

- `text/uri-list` → 沙箱 iframe 打开外链页面（如远程 MCP-UI 应用）
- `text/html` → 沙箱 iframe 的 `srcdoc` 渲染原始 HTML
- `application/vnd.mcp-ui.remote-dom+javascript` → 沙箱 iframe 内运行 Remote DOM 脚本，基础 `ui-stack` / `ui-text` / `ui-image` / `ui-button` / `ui-link` 组件可交互

## 工作原理

1. **Host 半**（`index.js`）在 `tools/change` 时扫描工具定义，对配置中列出的 MCP 工具给 `output.presentationMeta` 加上纯函数投影：从工具返回的完整 canonical MCP value 中提取 UI 资源，写入 `tool/result` 事件的 `meta.mcpUi`（持久化进会话日志，可回放）。
2. **Client 半**（`client.js`）向 Host 的 `/mcp-ui-inline/tools` 读取需要接管的工具名，为每个工具名在 `tool.call.toolview` 槽位注册一个视图；视图读取日志里的 `block.meta.mcpUi` 并渲染。
3. 不改模型可见的工具结果文本，不重新调用 MCP 服务，不向模型上下文加入任何额外内容。

## 数据交互（UI Action 桥）

页面的 iframe 可以按 MCP-UI 的 legacy postMessage 协议向宿主发消息，例如：

```js
window.parent.postMessage({
  type: 'tool',                 // tool | prompt | intent | link | notify
  messageId: 'req-1',           // 可选：带上后会收到 ui-message-received / ui-message-response
  payload: { toolName: 'get_tasks_status', params: {} },
}, '*');
```

宿主只接受来自对应 iframe `contentWindow` 的消息（外链 iframe 还会核对 `event.origin`），当前支持：

| 动作 | 行为 | 是否需要确认 |
|---|---|---|
| `notify` | 在卡片内显示一条 UI 通知状态，返回 `{ ok: true }` | 否 |
| `link` | 仅接受 http/https URL，在新标签页打开（`noopener noreferrer`） | 否 |
| `prompt` | 把 `payload.prompt` 发送到当前 DSH 对话 | **是**：卡片内出现请求框，点「允许」后执行 |
| `intent` | 把 `[MCP-UI intent] <intent>` 和可选参数发送到当前 DSH 对话，由模型理解处理 | **是** |
| `tool` | 在当前会话直接调用 MCP 工具，并把工具返回的文本/structuredContent 回填给 iframe | **是** |

`tool` 动作的限制：

- `payload.toolName` 可以是原始工具名（如 `get_tasks_status`），也可以写完整 wire 名（如 `mcp__ui-test__get_tasks_status`）；但最终只能调用**发起这个 UI 的同一个 MCP 服务**下的工具。
- 参数必须是 JSON 对象；执行前在卡片内确认条中显示完整工具名与参数预览。
- 直接调用走 Host 内部工具运行时（`tools.execute`），结果只回给 iframe，**不进入模型上下文、不写入会话转录**；如需让模型看到结果，请用 `prompt` 或 `intent`。
- 调用失败（工具拒绝、超时、会话已结束）会作为 `ui-message-response` 的 `payload.error` 返回给 iframe，并在卡片内显示错误。

协议细节：

- 带 `messageId` 的消息会先收到 `{ type: 'ui-message-received', messageId }`，处理完成后收到 `{ type: 'ui-message-response', messageId, payload: { response } }` 或 `{ payload: { error: { message } } }`。
- 每张卡片每分钟最多处理 30 个动作；同一时间只允许一个等待确认的 `tool`/`prompt`/`intent` 请求。
- `prompt` / `intent` 在当前回合仍在运行时可能进入对话队列，等当前回合结束后由模型处理。

## 配置

在 `cordis.patch.yml`（profile 层，或打包进 bundle 的 `cordis.patch.yml`）的插件行 `config` 里：

```yaml
- id: mcp-ui-inline
  name: '@local/mcp-ui-inline'
  config:
    externalOrigins:
      - https://remote-mcp-server-authless.idosalomon.workers.dev
    tools:
      - mcp__mcp-ui-example__show_task_status
      - mcp__mcp-ui-example__show_user_status
      - mcp__mcp-ui-example__show_remote_dom_react
      - mcp__mcp-ui-example__show_remote_dom_web_components
```

| 字段 | 默认 | 含义 |
|---|---|---|
| `tools` | `[]` | 要接管的 MCP 工具 wire 全名（`mcp__<server>__<tool>`）；只有这些工具会获得内嵌渲染，其余工具保持 DSH 自带卡片 |
| `auto` | `false` | 设为 `true` 时接管所有 `mcp__*` 工具（纯文本类 MCP 工具会使用本插件的简化文本卡片） |
| `externalOrigins` | `[]` | 允许在 iframe 内加载的外链 origin 白名单（完整 origin，如 `https://example.com`）。不在白名单中的 `text/uri-list` 资源不会内嵌，只保留「新标签打开」链接 |

内置的 `cordis.patch.yml` 已为 `mcp-ui-example` 演示服务的 4 个 UI 工具填好 `tools`，并把演示服务 origin 加入 `externalOrigins`。接入其他返回外链 UI 的 MCP 服务时，记得把它的 origin 加进 `externalOrigins`。

## 安装

从 GitHub 源码安装（无需构建）：

```sh
dsh plugin --profile desktop add github:wangkang183/dsh-mcp-ui-inline
```

或在 DSH 插件管理里安装本地目录：

```text
plugin_manager: install_bundle, target: <本目录绝对路径>
```

或 DSH 的 **Plugins → Add plugin** 选择本目录。

## 使用

安装并启用后，刷新 DSH 页面（或重新打开应用），然后在对话里调用配置中列出的 MCP 工具：

```
mcp__mcp-ui-example__show_task_status
```

工具卡片会显示 `MCP-UI · show_task_status · 内嵌预览`，下方是带边框的 iframe。可从右上角 **新标签打开** 单独打开页面；标题栏可 **收起/展开**；iframe 底部可拖拽调整高度。安装前已产生的旧调用记录没有 `meta.mcpUi`，会显示提示，需要重新调用该工具。

## 安全边界

- 所有远程内容都在 iframe `sandbox` 中运行，不注入 DSH 页面的 DOM。
- `text/uri-list` 只接受 `http://` / `https://`；含账号密码或与 DSH 同源的 URL 拒绝。
- 外链页面只有其 origin 在 `externalOrigins` 白名单里才允许内嵌（`allow-scripts allow-same-origin allow-forms allow-popups`）；其他外链只显示说明与用户主动点击的「新标签打开」链接，避免工具结果悄悄嵌入本地/私有服务。
- iframe 不授予 `allow-top-navigation`、`allow-popups-to-escape-sandbox` 等逃逸能力，弹窗仍受沙箱约束。
- 原始 HTML / Remote DOM 的 `srcdoc` 永远不加 `allow-same-origin`。
- 不自动打开弹窗、不自动发消息或调用工具；`ui-button` 的 `press` / `click` 只在沙箱内派发。
- UI 发来的 `prompt` / `intent` / `tool` 动作不会自动执行：必须由用户在卡片确认条中点击「允许」；`tool` 还限制在同一 MCP 服务并校验会话内可用。
- `notify` 只更新卡片内状态，不调用系统通知；`link` 走用户手势的隐藏锚点，由浏览器决定是否拦截。
- 演示服务的外链页面本身由第三方托管，其内容与网络请求不由本插件控制。

## 已知限制

- **仅支持旧式 MCP-UI 响应**（`content[].type === "resource"`）。新版 MCP Apps 的 `_meta.ui.resourceUri`（先声明 `ui://` 资源、再由宿主 `resources/read` 拉取）暂不支持——DSH 的 `dsh-mcp-client` 目前没有暴露宿主侧资源读取桥。
- Remote DOM 运行时是自带的轻量 DOM shim，只实现基础元素（`ui-stack`、`ui-text`、`ui-image`、`ui-button`、`ui-link`）；`framework=react` 与 `framework=webcomponents` 的脚本都按这套基础元素映射渲染（演示服务的两个脚本都能运行并切换按钮状态），不等同于官方 React/Remote DOM 渲染器，复杂组件、属性反射、事件冒泡、表单等不保证；脚本错误会显示在 iframe 内。
- iframe 的初始高度固定 420px（窄屏 320px），可拖拽调整或新标签打开；无法自动感知远端页面高度。
- 沙箱内页面不能使用 DSH 的主题 CSS 变量；Remote DOM 会读取宿主主题色作为文字/背景/边框色，原始 HTML 和外链页面使用自己的样式。
- Host 只装饰当前 root 中可见的 MCP 工具；`toolLoading: on-demand` 的工具在动态加载后同样通过 `tools/change` 被扫描到。单个资源文本超过 512 KiB 或单次结果合计超过 1 MiB 会被跳过（不写入日志元数据）。
- 旧记录（安装/升级前调用）没有 `meta.mcpUi`，无法补渲染。
- 未实现 MCP-UI 的 `ui-request-data` / `ui-lifecycle-iframe-ready` / `ui-size-change` 等扩展生命周期消息；`ui-button` 的本地 `press` / `click` 事件仍由 Remote DOM 运行时处理。
- `tool` 动作是直接 Host 调用，不经过模型或工具调用转录，因此不会出现在对话的工具卡片历史里；审计/回放依赖本插件之外的功能时请注意这一点。
