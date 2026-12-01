# Third-Party Notices

LoomMark includes or builds on the following open-source projects:

- [CodeMirror](https://github.com/codemirror) and [Lezer](https://github.com/lezer-parser), licensed
  under the MIT License.
- [LoomMark Core](https://github.com/llingshu/loommark-core) (MIT), bundled from `vendor/`. Its own
  notices, including those below, are appended to THIRD_PARTY_LICENSES.txt.
- [Shirone](https://github.com/LyraVoid/Shirone) by saicaca and matsuzaka-yuki, licensed under the
  MIT License. The editor's Shirone presentation copies or ports Shirone's component stylesheets,
  Material colour engine and component markup (through LoomMark Core).
- [Expressive Code](https://expressive-code.com/) by Tibor Schiemann and contributors, and
  [Starlight Codeblocks](https://github.com/ewels/starlight-codeblocks) by Phil Ewels, licensed under
  the MIT License, render code blocks; [Shiki](https://shiki.style/) highlights them.
- [Mermaid](https://mermaid.js.org/) and [KaTeX](https://katex.org/), licensed under the MIT License.
- [esbuild](https://github.com/evanw/esbuild), used to create release bundles and licensed under the
  MIT License.
- [Visual Studio Code Extension API typings](https://github.com/DefinitelyTyped/DefinitelyTyped),
  used for development under the MIT License.

Transitive dependency names, versions, source locations, and declared licenses are recorded in
`package-lock.json`. The release build derives [THIRD_PARTY_LICENSES.txt](THIRD_PARTY_LICENSES.txt)
from esbuild's bundle metadata so that the VSIX includes the declared license and available license
text for every package actually incorporated into the extension bundles.

Their copyright notices and license terms remain the property of their respective authors. This
notice is informational and does not replace those license texts.
