# Shirone Theme（移植版）

这是 [LyraVoid/Shirone](https://github.com/LyraVoid/Shirone) 博客主题的 Markdown
渲染层移植，供 VS Code LoomMark Webview 使用。移植遵循一条铁律：

> **CSS 原样搬运，DOM 契约对齐，不手写配色。**
> 凡是视觉，都来自 Shirone 源码；本目录只补 Shirone 没有、而 LoomMark 需要的部分
> （`annotation.css`、外壳样式）。

## 三层结构

```text
语法解析（loommark-core SyntaxRegistry + shirone-extensions.js 规则）
        ↓  产出版本化内容节点（shirone.* schema）
内容模型（MarkdownDocumentParser → ContentDocument）
        ↓  HtmlRenderer + behaviors：每个节点类型输出 Shirone 的真实 DOM
主题表现（本目录 CSS + Expressive Code 双主题）
```

- 想加新语法：在 `../shirone-extensions.js` 注册 rule + node definition + behavior，
  behavior 输出的类名必须与 Shirone 原版组件一致（或在本目录补样式）。
- 想换主题：替换本目录（CSS 层），behavior 输出的 DOM 即是主题契约。

## 文件来源

| 文件 | 来源 |
| --- | --- |
| `tokens.css` | 移植 `src/styles/variables.styl`（M3 角色 token、形状/间距/字体/动效阶梯），dark 值挂在 `:root.dark` / `.dark` / `.shirone-theme-scope.dark` |
| `mc-engine.js` | 移植 `src/utils/mc-utils.ts`：`@material/material-color-utilities` HCT 动态配色引擎，运行时生成 `--mc-*` 实际色值（官方站默认 hue 315 / tonalSpot / spec 2025，与 shirone.mysqil.com 同源同值） |
| `markdown-base.css` | 移植 `markdown.css`（@apply 展开）+ `markdown-typography.css` + `generic.styl` |
| `disclosures / admonitions / marker / spoiler / steps / collapse-panels / option-groups / fields / trees / content-annotations / abbreviations / image-grids / image-presentations / github-card / math / audio-reader / youtube / bilibili / acfun / artplayer / mermaid` | **原样复制** 自 Shirone `src/styles/`（纯 CSS，无 Tailwind 依赖） |
| `markdown-extend.css` | 移植 `markdown-extend.styl`（GitHub 卡片，mask SVG 未改动） |
| `annotation.css` | LoomMark 特有块（`<<<` 注释、`:::panel`）的 M3 化补充 |

字体：`--m3e-font-sans` = Outfit + Yozai Medium（中文），`--m3e-font-mono-family` = JetBrains Mono
Variable（原站点由 fontsource 导入；Yozai 未随包分发，系统装有则生效）。
默认种子色 `--hue: 315`，动态色值由 `mc-engine.js` 按 tonalSpot / spec 2025 计算，
由 `wysiwyg.ts` 写入编辑器根节点。

## Expressive Code

`../shirone-extensions.js` 里的 EC 引擎与 Shirone `astro.config.mjs` 对齐：

- 双主题 `github-light` / `github-dark`；EC 0.44 把 `--ec-*` 主题变量定义在
  `code[data-ec-theme]` 上，且背景变量链挂在 `:root` —— 所以暗色必须同时：
  host/code 元素带 `data-ec-theme="dark|light"`（`wysiwyg.ts` 负责）；VS Code
  使用编辑器的 `shirone-theme-scope.dark` 作用域，避免给 `html.dark` 后影响
  明确选择浅色代码块的组件；
- `styleOverrides` 复刻 `integrationsConfig.ts`（M3 变量替换 EC 底色、textMarkers 色相）；
- 移植 `pluginLanguageBadge` 与 `pluginCustomCopyButton`（`.copy-btn` hover 显形，
  点击复制由 Webview 交互层处理）。

## 已知边界

1. loommark-core 的**编辑器侧** file-tree WYSIWYG 卡片遇到 `++`/`--` diff 行会中断
   渲染（reader 侧 `parseUnicodeFileTree` 正常）—— 示例源中暂不使用 diff 行，
   待编辑器扩展补齐同一套 entry 解析。
2. CodeMirror 重绘会替换组件 DOM；`interactions.js` 使用防抖的
   `MutationObserver` 恢复 Mermaid、代码块、GitHub 卡片和预览控件。
3. Mermaid 的 `themeVariables` 由当前 `--mc-*` 角色实时换算，SVG 缓存按主题
   指纹失效；无法从 CSS 读取的颜色回落到 5173 的近似色。
4. F5 Webview 的 CSP 允许 `https:` 的媒体、iframe 和 GitHub API 请求；没有
   Starlight 的 Astro/Node 构建期脚本，因此可运行代码块不属于这一层。
