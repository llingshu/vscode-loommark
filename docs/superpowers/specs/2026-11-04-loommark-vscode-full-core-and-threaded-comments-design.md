# LoomMark Core 完整接入与 VS Code 线程评论

## 意图

让 VS Code 插件实际使用 LoomMark Core 的编辑器、Markdown 与评论能力。重点是替换原来失败的单条侧边批注体验：用户在正文选区上建立线程，在行内看到高亮和编号，并通过 VS Code 线程视图查看、回复和管理讨论。文档源码继续作为唯一持久化来源，操作进入 VS Code 撤销栈。

## 当前状态

- 插件 0.5.9 在 Webview 使用 `createLoomMarkEditor`，但额外加载了手写 `annotationExtension()` 与 CSS；这套实现管理 `<<<...>>>` 侧边卡片，没有线程回复与状态。
- Core 已由 Core 开发者交付 `0.2.0`（`333d49c`），并验证打包产物。公开 API 为 `/pure` 的 `parseComments`、`createCommentThread`、`appendComment`、`editComment`、`deleteComment`、`deleteCommentThread`、`renumberComment`、`setCommentColor`、`setThreadStatus` 等；主入口提供 `createLoomMarkEditor({ comments })` 与 `createCommentController`。详情见 Core 的 `docs/threaded-comments.md`。
- Core 已承担线程解析/操作、评论装饰与旧 `<<<...>>>` 格式兼容。本任务不得在 VS Code 内复制这套解析和装饰逻辑，也不修改 Core 工作树。

## 目标

1. 将插件适配到 Core `0.2.0`，逐项启用可复用的编辑器和 WYSIWYG 扩展能力，保留 VS Code 的文件、图片、链接与 Wiki 资源处理。
2. 以 Core 评论控制器展示选区高亮、编号徽标和整块目标标记。
3. 在 VS Code Explorer 提供按线程/回复组织的 Comments Tree View；支持创建、打开定位、回复、编辑/删除消息、删除线程、解决/重开、改色和改号。
4. 旧 `<<<...>>>` 批注继续可见和可读；用户主动迁移前不改写旧数据。
5. 生成可本地测试的 VSIX；不发布插件，也不发布 Core npm 包。

## 非目标

- 不移植 TeamWiki 的 React UI、账号服务、本地存储、DOM selector 或面板样式。
- 不在 VS Code 插件内实现第二套评论 parser、serializer、锚点、编号或 CodeMirror 装饰。
- 不改变文件存储格式，不自动迁移已有批注。
- 不发布到 VS Code Marketplace、Open VSX 或 npm。

## 交互设计

- Webview 内 Core 控制器提供文本范围高亮、状态/颜色标记、数字徽标和块级评论标记。点击徽标由 `onOpen` 回调通知宿主。
- Explorer 的 `LoomMark Comments` Tree View 按线程列出引用片段、状态和回复；选择线程定位到编辑器锚点，展开后可选中具体消息。
- 选中文本后调用 `LoomMark: Add Comment`；Tree View/上下文菜单提供回复、编辑、删除、解决/重开、改色、改号和删除线程命令。
- Webview 用 CodeMirror 更新通知报告当前选区，用于宿主创建锚点。评论操作由宿主从 `/pure` 读取/修改源码，再用 `WorkspaceEdit` 更新 TextDocument；常规键入继续走既有 Webview 同步协议。
- 评论元数据在 WYSIWYG 编辑器中由 Core 控制器隐藏/装饰；底层文档源码仍保留完整 Markdown 元数据。

## Core 与宿主分工

**Core（已交付）：** `/pure` 为扩展宿主提供无 DOM 的数据模型与源码操作；主入口评论控制器为 Webview 提供线程装饰、锚点选择和回调。Core 同时读取新线程格式和既有旧批注。

**VS Code 插件（本任务）：** 接入 Core `0.2.0`；用宿主端 `/pure` 操作实现可撤销的命令和 Tree View，用 Webview 控制器呈现行内评论；启用 Core 的 `createShironeEditorExtensions({ mode: 'wysiwyg' })`。宿主继续负责打开文件、解析资源 URL、Wiki 文件、图片粘贴和链接。

## 考虑过的做法

1. **使用 Core 公共 API，VS Code 自己提供 Tree View（采用）**：共享评论语义和行内装饰由 Core 负责，原生 VS Code 命令/视图由插件负责；避免 TeamWiki 依赖，也避免重复实现。
2. **插件自行解析并渲染线程**：宿主控制度更高，但会复制 Core 已交付的代码并造成格式分叉，排除。
3. **保留旧侧边卡并给每条卡片补回复**：实现成本低，却保留了用户认为失败的主要交互，排除。

## 约束

- Core API 版本固定为 `0.2.0`，使用本地已打包产物验证；本轮不要求远程发布包。
- 新旧评论格式由 Core 负责解析、序列化和装饰；插件不得自动修复或丢弃诊断数据。
- 宿主写操作必须通过 VS Code 文档事务，可撤销且正确同步回 Webview。
- Tree View 更新来自活动文档源码，切换/关闭文档时不得串用其他 Webview 的评论状态。
- 关闭或重载 Webview 后，Core 控制器必须随编辑器销毁；扩展订阅也需按文档生命周期释放。

## 验收标准

1. 插件依赖与 bundle 使用 Core `0.2.0` API；可在 VS Code 扩展宿主和 Webview 两侧分别导入。
2. 当前选区可创建线程；回复、编辑/删除消息、解决/重开、改色、改号、删除线程均从 VS Code 操作，并且撤销有效。
3. Tree View 与行内高亮/编号跟随文档编辑、撤销/重做和 Webview 重载同步；点击树项或徽标能定位/打开对应线程。
4. 新线程格式与旧 `<<<...>>>` 文件均保持内容；不执行隐式迁移。Core 诊断可见并阻止有歧义的破坏性命令。
5. WYSIWYG Core 扩展启用后，现有 VS Code 资源、链接、图片和同步能力仍工作；插件明显呈现 Core 新能力，不以单纯升级版本/隐藏文本作为完成。
6. 本地 VSIX 基于验证过的确切源码构建，附带包内功能探测和测试结果；不进行远程发布。

## 已作出的实现选择

- 采用 Explorer Tree View，而不新增 React/Webview 面板；线程编辑使用 VS Code 原生输入框和命令。
- 扩展宿主用 `/pure` 执行源码操作，确保文档事务直接进入 VS Code 撤销栈；Webview controller 专注渲染、选择与打开回调。
- 旧侧卡 UI 不再作为主体验；旧格式兼容交给 Core 评论控制器。
