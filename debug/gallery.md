# 样式演示

这一页收集 TeamWiki 支持的扩展样式，内容直接用 Markdown 写成，阅读和编辑时都按这些样式显示。语法说明见 [[Markdown 语法手册]]。

## 1. 基础容器

:::note[Read first]
Highlights information that users should take into account, even when skimming.
:::

:::panel
### 嵌套容器
:::panel
Nested containers retain their own slot boundaries.
:::
:::

:::details[Implementation note]
This collapsible admonition keeps its source range and semantic type.
:::

:::steps[Ship the extension]
1. **Define the syntax rule**

   Each extension claims source before Markdown fallback.
2. **Convert it into a versioned content node**

   Named slots preserve nested meaning.
3. **Render it with a presentation preset**

   Reader themes can change without changing identities.
:::

::: tabs#gallery
@tab:active Canonical source #source
This tab shows the canonical Markdown source.
@tab Alternate renderer #renderer
This tab can host an alternate renderer without flattening the content model.
:::

:::collapse accordion expand
- :+ Open panel

  A real interactive collapse panel is rendered here.
- More details

  Additional content remains Markdown and keeps its source range.
:::

:::field-group[API fields]
:::field{name=src required=true}
The source URL for the media component.
:::
:::field{name=preload default=metadata}
Optional loading behavior.
:::
:::

---

## 2. 提示框

:::note
Highlights information that users should take into account, even when skimming.
:::

:::tip
Optional information to help a user be more successful.
:::

:::important
Crucial information necessary for users to succeed.
:::

:::warning
Critical content demanding immediate user attention due to potential risks.
:::

:::caution[CAUTION]
Negative potential consequences of an action.
:::

:::note[MY CUSTOM TITLE]
This is a note with a custom title.
:::

> [!TIP]
> [The GitHub syntax](https://github.com/orgs/community/discussions/16925) is also supported.

## 3. 行内语法与图片

The content :spoiler[is hidden **ayyy**]! Hover :spoiler[the hidden detail].
==Marked content== can carry a visual emphasis, while ==a quiet marker=={.secondary} keeps its variant.
[+reference] adds a content annotation trigger.
[+reference]: This definition is kept in the source and shown on demand.
API is an abbreviation reference.
*[API]: Application programming interface

E = $mc^2$ and a block formula follows.
$$a^2 + b^2 = c^2$$

![Album example image w-50%](https://shirone.mysqil.com/images/albums/AcgExample/07.webp "Half-width image with a caption")

![Album example image w-75%](https://shirone.mysqil.com/images/albums/AcgExample/08.webp)

![Album example image](https://shirone.mysqil.com/images/albums/AcgExample/09.webp "Caption without a width token")

:::grid
![Minimal syntax result: first image](https://shirone.mysqil.com/_astro/landscape-1.DYNGlITy_ZMNe4P.webp)

![Minimal syntax result: second image](https://shirone.mysqil.com/_astro/landscape-2.C8jTurf1_aCBrU.webp)
:::

:::grid{columns=3 aspect=16/9 fit=cover}
![Parameter example: first landscape image](https://shirone.mysqil.com/_astro/landscape-1.DYNGlITy_ZMNe4P.webp "Landscape caption 1")

![Parameter example: second landscape image](https://shirone.mysqil.com/_astro/landscape-2.C8jTurf1_aCBrU.webp "Landscape caption 2")

![Parameter example: third landscape image](https://shirone.mysqil.com/_astro/landscape-3.r6gFk8gB_Z186q9b.webp "Landscape caption 3")
:::

:::grid{columns=3 aspect=1/1}
![This image has no title, so its alt text is the caption](https://shirone.mysqil.com/_astro/square-1.Df5_v7b8_1ivlBT.webp)

![Second square image with accessible alt text](https://shirone.mysqil.com/_astro/square-2.DEKWwL3t_2sYRz8.webp "This title is displayed as the caption")

![Accessible description of a 3:4 poster](https://shirone.mysqil.com/_astro/square-3.DW4p19km_22LXjO.webp "This is a longer caption for checking that every caption remains aligned to the bottom of its card when it wraps")
:::

:::grid{columns=3 aspect=16/9 fit=cover}
![First cover result](https://shirone.mysqil.com/_astro/default-portrait-1.D5AfS-Hs_Ilcys.webp "Cover: center crop")

![Second cover result](https://shirone.mysqil.com/_astro/default-portrait-2.Dp0-dXgO_Z1ob8n9.webp "Cover: fill the card")

![Third cover result](https://shirone.mysqil.com/_astro/default-portrait-3.BKwuMfhx_1hDcny.webp "Cover: a more consistent layout")
:::

:::grid{columns=3 aspect=16/9 fit=contain}
![First contain result](https://shirone.mysqil.com/_astro/default-portrait-1.D5AfS-Hs_Ilcys.webp "Contain: preserve the complete original")

![Second contain result](https://shirone.mysqil.com/_astro/default-portrait-2.Dp0-dXgO_Z1ob8n9.webp "Contain: empty space may appear")

![Third contain result](https://shirone.mysqil.com/_astro/default-portrait-3.BKwuMfhx_1hDcny.webp "Contain: suitable for edge details")
:::

:::grid{columns=1 aspect=16/9}
![Single-column test image](https://shirone.mysqil.com/_astro/feature-landscape-1.CQ43LQej_9N1o7.webp)
:::

:::grid{columns=6 aspect=1/1}
![Six-column test image one](https://shirone.mysqil.com/_astro/default-portrait-1.D5AfS-Hs_Ilcys.webp)

![Six-column test image two](https://shirone.mysqil.com/_astro/default-portrait-2.Dp0-dXgO_Z1ob8n9.webp)

![Six-column test image three](https://shirone.mysqil.com/_astro/default-portrait-3.BKwuMfhx_1hDcny.webp)

![Six-column test image four](https://shirone.mysqil.com/_astro/feature-landscape-1.CQ43LQej_9N1o7.webp)

![Six-column test image five](https://shirone.mysqil.com/_astro/feature-landscape-2.LEz5rAa0_ZcdQE7.webp)

![Six-column test image six](https://shirone.mysqil.com/_astro/feature-landscape-3.B0e2eik5_Z2k3A94.webp)
:::

## 4. 代码块（Expressive Code）

每个代码块可以设置三项，不写、写 `none` 或写了无效值都用默认值（默认：无标题栏、Shirone 主题、明暗跟随页面）：

- `frame`：`none` 只有代码区；`code` 顶部是标签栏（写了 `title` 显示标题，否则显示语言）；`terminal` 是 Windows 终端窗口；`macos` 是带三个圆点的窗口。
- `theme`：`shirone`（默认）或 `expressive-code`（以前写作 `starlight`，仍然认）。
- `color-scheme`：`auto` 跟随页面，或固定为 `light` / `dark`。

### 代码框 · 暗色与亮色

```ps title="PowerShell Profile.ps1" frame=code theme=expressive-code color-scheme=dark showLineNumbers=false
# PowerShell profile
function Watch-Tail { Get-Content -Tail 20 -Wait $args }
New-Alias tail Watch-Tail
```

```ps title="PowerShell Profile.ps1" frame=code theme=expressive-code color-scheme=light showLineNumbers=false
# PowerShell profile
function Watch-Tail { Get-Content -Tail 20 -Wait $args }
New-Alias tail Watch-Tail
```

### 终端框 · 暗色与亮色

```bash frame=terminal theme=expressive-code color-scheme=dark showLineNumbers=false
echo "This frame has no title"
```

```bash frame=terminal theme=expressive-code color-scheme=light showLineNumbers=false
echo "This frame has no title"
```

```js title="focus.js"
const port = 4173; // [!code focus]
const host = "127.0.0.1";
startServer({ host, port });
```

```js title="callout.js"
// [!callout /port/] Local development server port.
const port = 4173;
```

```js title="line-state.js"
const retries = -1; // [!code warning] Must be zero or greater.
```

```js title="footnote.js"
// [!ref] AbortController is supported by modern browsers.
const controller = new AbortController();
```

```js title="annotation.js"
const controller = new AbortController(); // [!annotate] The signal lets the caller cancel this request.
const response = await fetch(url, { signal: controller.signal });
```

```js title="linked-code.js"
const response = await fetch(url); // [!link /fetch/ https://developer.mozilla.org/en-US/docs/Web/API/Window/fetch] MDN reference
```

```js title="hidden-import.js"
import { createServer } from "node:http"; // [!code hide]
const server = createServer(handler);
server.listen(4173);
```

```sh title="configure.sh" placeholder="YOUR_TOKEN,WORKSPACE_ID"
export API_TOKEN=YOUR_TOKEN
teamwiki connect --workspace WORKSPACE_ID
```

```js title="run-me.js" runnable
console.log("Hello from an isolated worker");
```

```js title="expandable.js" expandable={4} brackets
function configureReader(options) {
  const theme = options.theme ?? "shirone";
  const features = ["focus", "annotations", "swatches"];
  const reader = createReader({ theme, features });
  reader.mount(document.querySelector("#reader"));
  return reader;
}
```

```yaml title="indentation.yml" whitespace
jobs:
  build:
    steps:
      - run: npm run build
```

### 窗口框与行标记

```ansi title="deploy.log" frame=macos showLineNumbers
ANSI colors:
- Regular: [31mRed[0m [32mGreen[0m [33mYellow[0m [34mBlue[0m [35mMagenta[0m [36mCyan[0m
- Bold:    [1;31mRed[0m [1;32mGreen[0m [1;33mYellow[0m [1;34mBlue[0m [1;35mMagenta[0m [1;36mCyan[0m
- Dimmed:  [2;31mRed[0m [2;32mGreen[0m [2;33mYellow[0m [2;34mBlue[0m [2;35mMagenta[0m [2;36mCyan[0m

256 colors (showing colors 160-177):
[38;5;160m160[0m [38;5;161m161[0m [38;5;162m162[0m [38;5;163m163[0m [38;5;164m164[0m [38;5;165m165[0m
[38;5;166m166[0m [38;5;167m167[0m [38;5;168m168[0m [38;5;169m169[0m [38;5;170m170[0m [38;5;171m171[0m
[38;5;172m172[0m [38;5;173m173[0m [38;5;174m174[0m [38;5;175m175[0m [38;5;176m176[0m [38;5;177m177[0m

Full RGB colors:
[38;2;34;139;34mForestGreen - RGB(34, 139, 34)[0m

Text formatting: [1mBold[0m [2mDimmed[0m [3mItalic[0m [4mUnderline[0m
```

```bash title="build.sh" frame=terminal showLineNumbers
$ npm run build
$ echo "done"
```

```bash frame=terminal
echo "This terminal frame has no title"
```

```powershell title="PowerShell" frame=terminal
Write-Output "This one has a title!"
```

```js {1, 3-4} del={2} ins={3-4} collapse={5-6}
// visible source
const oldValue = false;
const newValue = true;
console.log(newValue);
const hiddenOne = 1;
const hiddenTwo = 2;
```

```jsx {"1":5} del={"2":7-8} ins={"3":10-12}
// labeled-line-markers.jsx
<button
  role="button"
  {...props}
  value={value}
  className={buttonClassName}
  disabled={disabled}
  active={active}
>
  {children}
</button>
+   console.log('New and shiny code!')
}
```

```diff lang="js"
-const mode = "legacy";
+const mode = "expressive";
```

```js "return true;" ins="inserted" del="deleted"
function demo() {
  const inserted = true;
  const deleted = false;
  return true;
}
```

```js /ye[sp]/
console.log("yes");
console.log("no");
```

```js del={"Legacy validation path":2} ins={"New validation path runs here":3} showLineNumbers
function validate(input) {
  const legacy = checkOld(input);
  const modern = checkNew(input);
  return modern ?? legacy;
}
```

### 无标题栏、换行与行号

```js wrap preserveIndent=false showLineNumbers=false frame="none"
function longLine() { return "This line demonstrates per-block word wrapping in the renderer."; }
```

```js wrap title="wrap.js"
// Wrapping keeps long source readable inside a narrow article column.
const wrappedMessage = "This intentionally long line demonstrates Expressive Code word wrapping.";
```

```js wrap=false title="nowrap.js"
const intentionallyUnwrappedMessage = "This line keeps its original whitespace and can scroll horizontally when needed.";
```

```js showLineNumbers=false title="no-numbers.js"
// Line numbers can be disabled per block.
const compact = true;
```

```js showLineNumbers startLineNumber=5 frame="code" title="starting-at-five.js"
console.log("Greetings from line 5!");
console.log("I am on line 6.");
```

## 5. 文件树、代码树与嵌入卡片

```file-tree title="Workspace" icon=colored
src/
    components/
        Reader.tsx # reader entry
    app.tsx
package.json
```

```css title="theme.css"
.editor {
  color: #2f3a4a;
  background: oklch(96% 0.04 315);
  border-color: rebeccapurple;
}
```

:::code-tree{title="Inline code tree"}
```ts title="renderer.ts" showLineNumbers startLineNumber=12 frame="code" mark=12 ins=13 del=14
export const renderer = createRenderer({ theme });
export const runtime = attachEnhancements(renderer);
export const legacy = createLegacyRenderer();
```
```ts title="runtime.ts" frame="code" playground="typescript"
export const attachEnhancements = (renderer) => renderer;
```
:::

::github{repo="LyraVoid/Shirone"}

::github{repo="saicaca/fuwari"}
::youtube{id="dQw4w9WgXcQ" title="Embedded video"}
::bilibili{bvid="BV1xx411c7mD" title="Bilibili video"}

## 6. Mermaid 图表

### 流程图

~~~mermaid
flowchart TD
    accTitle: Article publishing workflow
    accDescr: An article moves through writing, validation, preview, and build before publication. Failed validation returns it for revision.
    Draft[Write Markdown] --> Check{Validation passed?}
    Check -->|No| Revise[Revise article]
    Revise --> Check
    Check -->|Yes| Preview[Preview locally]
    Preview --> Build[Build static page]
    Build --> Publish[Publish]
~~~

### 时序图

~~~mermaid
sequenceDiagram
    accTitle: Diagram rendering after in-site navigation
    accDescr: A reader starts navigation, Swup replaces the article content, and the Mermaid renderer enhances diagrams on the new page.
    actor Reader
    participant Browser
    participant Swup
    participant Content as Article region
    participant Renderer as Mermaid renderer
    Reader->>Browser: Open another article
    Browser->>Swup: Start in-site navigation
    Swup->>Content: Replace page content
    Swup-->>Renderer: Emit content:replace
    Renderer->>Content: Find Mermaid containers
    Renderer-->>Browser: Insert themed SVGs
~~~

### 实体关系图

~~~mermaid
erDiagram
    accTitle: Blog content relationships
    accDescr: Authors write posts, posts receive comments, and join records connect posts to multiple tags.
    AUTHOR ||--o{ POST : writes
    POST ||--o{ COMMENT : receives
    POST ||--o{ POST_TAG : classified_by
    TAG ||--o{ POST_TAG : groups
    AUTHOR {
        string id PK
        string display_name
    }
    POST {
        string slug PK
        string title
        datetime published_at
        string author_id FK
    }
    COMMENT {
        string id PK
        string post_slug FK
        string body
    }
    TAG {
        string id PK
        string label
    }
    POST_TAG {
        string post_slug FK
        string tag_id FK
    }
~~~

### 类图

~~~mermaid
classDiagram
    accTitle: Markdown rendering modules
    accDescr: The content pipeline uses a Mermaid plugin to create fallback markup, which the client renderer later enhances into an SVG.
    class ContentPipeline {
        +render(markdown)
        +collectMetadata()
    }
    class MermaidPlugin {
        +transform(codeFence)
        +createFallback()
    }
    class DiagramRenderer {
        +initialize()
        +renderAll()
        +refreshTheme()
    }
    class ThemeTokens {
        +primary
        +surface
        +outline
    }
    ContentPipeline --> MermaidPlugin : uses
    DiagramRenderer --> MermaidPlugin : enhances output
    DiagramRenderer --> ThemeTokens : reads
~~~

### 状态图

~~~mermaid
stateDiagram-v2
    accTitle: Article lifecycle
    accDescr: An article moves from draft to review and publication. It may return for revision or eventually be archived.
    [*] --> Draft
    Draft --> InReview : submit
    InReview --> Draft : request changes
    InReview --> Published : approve
    Published --> Draft : retract
    Published --> Archived : archive
    Archived --> [*]
~~~

### XY 图

~~~mermaid
xychart-beta
    accTitle: Six weeks of content performance
    accDescr: Bars show normalized weekly publishing volume, while the line shows normalized reading completion.
    title "Six weeks of content performance"
    x-axis "Week" [1, 2, 3, 4, 5, 6]
    y-axis "Relative score" 0 --> 100
    bar [36, 52, 44, 68, 76, 84]
    line [48, 55, 62, 61, 73, 81]
~~~

### 饼图

~~~mermaid
pie showData
    accTitle: Article topics by share
    accDescr: Engineering accounts for forty percent, design systems for twenty-five percent, and the remainder is split between guides and essays.
    title Article topics by share
    "Engineering" : 40
    "Design systems" : 25
    "Guides" : 20
    "Essays" : 15
~~~

### 甘特图

~~~mermaid
gantt
    accTitle: Theme release plan
    accDescr: The release plan moves from requirements and interaction design through component development, testing, and release.
    title Theme release plan
    dateFormat YYYY-MM-DD
    axisFormat %m/%d
    section Design
    Confirm requirements :done, brief, 2024-05-06, 2d
    Refine interactions :done, interaction, after brief, 3d
    section Implementation
    Develop components :active, components, after interaction, 6d
    Write examples :examples, after interaction, 4d
    section Validation
    Automated tests :tests, after components, 3d
    Release :milestone, release, after tests, 0d
~~~

### 思维导图

~~~mermaid
mindmap
  root((Shirone))
    Content experience
      Markdown
      Search
      Diagrams
    Interface system
      M3E tokens
      Responsive layout
      Color schemes
    Engineering quality
      Astro Check
      Playwright
      Accessibility
~~~

### 时间线

~~~mermaid
timeline
    title Mermaid support evolution
    Pipeline design : Detect Mermaid fences
                    : Preserve source fallback
    Client enhancement : Load the runtime on demand
                       : Apply theme tokens
    Reliability : Support Swup navigation
                : Verify responsive and accessible output
~~~

### 用户旅程

~~~mermaid
journey
    accTitle: A reader understanding a technical article
    accDescr: The reader discovers an article, combines prose with diagrams to understand it, and then explores related topics.
    title A reader understanding a technical article
    section Discover
      Browse the article list: 4: Reader
      Choose a topic: 5: Reader
    section Understand
      Read the article: 4: Reader
      Inspect a relationship diagram: 5: Reader
    section Continue
      Open a related article: 4: Reader
      Bookmark the page: 3: Reader
~~~

### Git 分支图

~~~mermaid
gitGraph
    accTitle: Mermaid feature branch history
    accDescr: A feature branch adds the renderer and tests before merging into the main branch for release.
    commit id: "base"
    branch mermaid
    checkout mermaid
    commit id: "add-renderer"
    commit id: "add-tests"
    checkout main
    merge mermaid id: "merge-mermaid"
    commit id: "release"
~~~

### 看板

~~~mermaid
kanban
  backlog[Backlog]
    docs[Write author documentation]
    examples[Expand example data]
  active[In progress]
    themes[Verify theme adaptation]
  complete[Complete]
    fallback[Source fallback]
    rendering[Client rendering]
~~~

### 桑基图

~~~mermaid
sankey-beta
Landing,Reading,720
Discovery,Reading,430
Reading,Explore,360
Reading,Topics,210
Reading,Outbound,140
~~~
