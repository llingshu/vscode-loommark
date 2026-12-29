import * as vscode from 'vscode';
import * as path from 'node:path';
import {
  extensionForMimeType,
  markdownHeadings,
  matchCopyDestination,
  nestHeadings,
  nextAvailableFileName,
  type HeadingTreeNode,
} from '@llingshu/loommark-core/pure';
import type { BackgroundConfiguration, CardImageConfiguration, HistoryCommand, HostEditorConfiguration, HostToWebview, OutlineMode, EditorTheme, PresentationTheme, TableMode, TableStyle, OrderedListStyle, CardMode, PerformanceEvent } from './protocol';
import { CARD_MODE_ORDER, isWebviewMessage } from './protocol';
import { CommentTreeProvider } from './comment-view';
import { isCurrentDocumentRevision } from './comment-sync-state';
import { editorText, editTowards } from './document-text';

const viewType = 'loommark.editor';

const LOOMMARK_CARD_COLORS = ['#7c3aed', '#2563eb', '#168a72', '#b46a08', '#be3455', '#087f8c'];
// Core treats an empty palette as no fill. Keep the frame in the active M3 neutral tone.
const SHIRONE_CARD_BACKGROUNDS: string[] = [];
const SHIRONE_CARD_BORDERS = ['var(--outline)'];

function configuredOrThemeDefault<T>(configuration: vscode.WorkspaceConfiguration, key: string, themeDefault: T): T {
  const inspected = configuration.inspect<T>(key);
  const hasExplicitValue = inspected && [
    inspected.globalValue,
    inspected.workspaceValue,
    inspected.workspaceFolderValue,
    inspected.globalLanguageValue,
    inspected.workspaceLanguageValue,
    inspected.workspaceFolderLanguageValue,
  ].some(value => value !== undefined);
  return hasExplicitValue ? configuration.get<T>(key, themeDefault) : themeDefault;
}

const wikiFileCache = new Map<string, vscode.Uri[]>();

type LifecycleEvent = {
  at: string;
  event: string;
  panelId: number;
  detail?: string;
};

export function activate(context: vscode.ExtensionContext): void {
  const commentTree = new CommentTreeProvider();
  const commentTreeView = vscode.window.createTreeView('loommark.comments', {
    treeDataProvider: commentTree,
    showCollapseAll: true,
  });
  commentTree.attachTreeView(commentTreeView);
  const provider = new LoomMarkProvider(context, commentTree);
  const discussionView = new DiscussionViewProvider(context, provider, commentTree);
  provider.setDiscussionView(discussionView);
  const outlineProvider = new MarkdownOutlineTree();
  const syncAssociation = () => syncDefaultEditorAssociation().catch((error: unknown) => {
    console.error('LoomMark could not update the default editor association.', error);
  });
  syncAssociation();
  const restoredEditorReconnect = setTimeout(() => {
    void provider.reconnectRestoredEditors().catch((error: unknown) => {
      console.error('LoomMark could not reconnect restored editors.', error);
      void vscode.window.showErrorMessage(`LoomMark could not reconnect restored Markdown editors: ${String(error)}`);
    });
  }, 350);
  context.subscriptions.push(
    vscode.window.registerCustomEditorProvider(viewType, provider, {
      supportsMultipleEditorsPerDocument: false,
    }),
    vscode.commands.registerCommand('loommark.openSource', async () => {
      const uri = activeLoomMarkDocumentUri() ?? provider.activeDocumentUri;
      if (uri) await vscode.commands.executeCommand('vscode.openWith', uri, 'default');
    }),
    vscode.commands.registerCommand('loommark.focusOutline', async () => {
      await vscode.commands.executeCommand('workbench.view.explorer');
      await vscode.commands.executeCommand('loommark.outline.focus');
    }),
    vscode.commands.registerCommand('loommark.copyDiagnostics', async () => {
      if (!provider.requestDiagnostics()) {
        await vscode.env.clipboard.writeText(JSON.stringify(provider.getDiagnosticsReport(), null, 2));
        void vscode.window.showWarningMessage('LoomMark has no connected editor. Host diagnostics were copied to the clipboard.');
      }
    }),
    vscode.commands.registerCommand('loommark.copyPerformanceDiagnostics', async () => {
      if (!provider.copyPerformanceDiagnostics()) {
        void vscode.window.showWarningMessage('LoomMark has no active editor performance data.');
      }
    }),
    vscode.commands.registerCommand('loommark.reconnectRestoredEditors', async () => {
      await provider.reconnectRestoredEditors();
    }),
    vscode.commands.registerCommand('loommark.toggleCardMode', async () => {
      const configuration = vscode.workspace.getConfiguration('loommark');
      const current = configuration.get<string>('cardMode', 'card');
      const index = CARD_MODE_ORDER.indexOf(current as CardMode);
      const next = CARD_MODE_ORDER[(index < 0 ? 0 : index + 1) % CARD_MODE_ORDER.length];
      await configuration.update('cardMode', next, vscode.ConfigurationTarget.Global);
      void vscode.window.setStatusBarMessage(`LoomMark: heading style — ${next}`, 2500);
    }),
    vscode.window.createTreeView('loommark.outline', {
      treeDataProvider: outlineProvider,
      showCollapseAll: true,
    }),
    commentTreeView,
    vscode.window.registerWebviewViewProvider('loommark.discussions', discussionView),
    discussionView,
    commentTree,
    ...commentTree.registerCommands(),
    vscode.commands.registerCommand('loommark.revealHeading', async (ordinal: number) => {
      await provider.revealHeading(ordinal);
    }),
    provider.onDidChangeActiveDocument((document) => outlineProvider.setDocument(document)),
    vscode.workspace.onDidChangeTextDocument((event) => outlineProvider.updateDocument(event.document)),
    vscode.workspace.onDidChangeConfiguration((event) => {
      if (event.affectsConfiguration('loommark.openByDefault')) syncAssociation();
    }),
    provider,
    outlineProvider,
    { dispose: () => clearTimeout(restoredEditorReconnect) },
  );
}

// `activePanel` is useful for sending messages to the editor, but is not a reliable source for
// commands after an extension-host restart: existing custom-editor tabs can be restored before
// they emit a new view-state event. The tab model is owned by VS Code and always identifies the
// tab the command was invoked from.
function activeLoomMarkDocumentUri(): vscode.Uri | undefined {
  const input = vscode.window.tabGroups.activeTabGroup.activeTab?.input;
  return input instanceof vscode.TabInputCustom && input.viewType === viewType
    ? input.uri
    : undefined;
}

async function syncDefaultEditorAssociation(): Promise<void> {
  const enabled = vscode.workspace.getConfiguration('loommark').get('openByDefault', true);
  const workbench = vscode.workspace.getConfiguration('workbench');
  const current = workbench.inspect<Record<string, string>>('editorAssociations')?.globalValue ?? {};
  const next = { ...current };
  let changed = false;

  for (const pattern of ['*.md', '*.markdown']) {
    if (enabled && next[pattern] !== viewType) {
      next[pattern] = viewType;
      changed = true;
    } else if (!enabled && next[pattern] === viewType) {
      delete next[pattern];
      changed = true;
    }
  }

  if (changed) {
    await workbench.update('editorAssociations', next, vscode.ConfigurationTarget.Global);
  }
}

function editorConfiguration(
  background: BackgroundConfiguration,
  cardImage: CardImageConfiguration,
): HostEditorConfiguration {
  const configuration = vscode.workspace.getConfiguration('loommark');
  const configuredTheme = configuration.get<string>('theme', 'shirone-m3');
  const presentationTheme: PresentationTheme = configuredTheme === 'loommark' ? 'loommark' : 'shirone-m3';
  const theme: EditorTheme = ['crepe', 'frame', 'nord'].includes(configuredTheme)
    ? configuredTheme as EditorTheme
    : 'vscode';
  const configuredOutline = configuration.get<string>('outline', 'both');
  const outline: OutlineMode = ['editor', 'explorer', 'off'].includes(configuredOutline)
    ? configuredOutline as OutlineMode
    : 'both';
  const table: TableMode = configuration.get<string>('table', 'rich') === 'source' ? 'source' : 'rich';
  const tableStyle: TableStyle = configuration.get<string>('tableStyle', 'grid') === 'ruled' ? 'ruled' : 'grid';
  const configuredOrderedListStyle = configuration.get<string>('orderedListStyle', 'decimal');
  const orderedListStyle: OrderedListStyle = configuredOrderedListStyle === 'decimal'
    ? 'decimal'
    : configuredOrderedListStyle === 'cycle'
      ? 'cycle'
      : 'source';
  const configuredCardMode = configuration.get<string>('cardMode', 'card');
  const cardMode: CardMode = CARD_MODE_ORDER.includes(configuredCardMode as CardMode)
    ? configuredCardMode as CardMode
    : 'card';
  return {
    syncDelay: configuration.get('syncDelay', 180),
    theme,
    presentationTheme,
    commentShowAuthor: configuration.get('comments.showAuthor', false),
    outline,
    table,
    tableStyle,
    orderedListStyle,
    keyboardEditing: configuration.get('keyboardEditing', true),
    listGuides: configuration.get('listGuides', true),
    cardMode,
    cardBackgroundColors: configuredOrThemeDefault(configuration, 'cardBackgroundColors',
      presentationTheme === 'shirone-m3' ? SHIRONE_CARD_BACKGROUNDS : LOOMMARK_CARD_COLORS),
    cardBorderColors: configuredOrThemeDefault(configuration, 'cardBorderColors',
      presentationTheme === 'shirone-m3' ? SHIRONE_CARD_BORDERS : LOOMMARK_CARD_COLORS),
    cardBackgroundStrength: clampSetting(configuredOrThemeDefault(configuration, 'cardBackgroundStrength',
      presentationTheme === 'shirone-m3' ? 0.03 : 0.06), 0, 0.3),
    cardBorderStrength: clampSetting(configuredOrThemeDefault(configuration, 'cardBorderStrength',
      presentationTheme === 'shirone-m3' ? 0.88 : 0.52), 0.15, 1),
    background,
    cardImage,
  };
}

const imageExtensionPattern = /\.(?:avif|bmp|gif|jpe?g|png|webp)$/i;

function clampSetting(value: number, minimum: number, maximum: number): number {
  return Math.min(Math.max(value, minimum), maximum);
}

type ConfiguredImageSource = { kind: 'remote'; url: string } | { kind: 'local'; uri: vscode.Uri };

// Deliberately narrower than a generic "scheme://" test: the already-supported `file://` prefix
// (stripped below and resolved as a local path) also matches that shape, and the Webview CSP only
// permits https:/data: to load in the first place, so recognizing any other scheme as "remote"
// would just produce a silently-broken image. A bare "C:" drive letter never has a second slash,
// so Windows paths (documented as a supported loommark.background.path/cardImage.path form) are
// never misread as remote either.
const remoteUrlPattern = /^https?:\/\//i;

function configuredImagePath(setting: 'background.path' | 'cardImage.path'): ConfiguredImageSource | undefined {
  const configuration = vscode.workspace.getConfiguration('loommark');
  const configured = configuration.get<string>(setting, '').trim()
    || (setting === 'cardImage.path' ? configuration.get<string>('background.path', '').trim() : '');
  if (!configured) return undefined;
  if (remoteUrlPattern.test(configured)) return { kind: 'remote', url: configured };
  return { kind: 'local', uri: vscode.Uri.file(configured.replace(/^file:(?:\/\/)?/i, '')) };
}

async function backgroundResourceRoots(): Promise<vscode.Uri[]> {
  const roots: vscode.Uri[] = [];
  for (const source of [configuredImagePath('background.path'), configuredImagePath('cardImage.path')]) {
    if (!source || source.kind === 'remote') continue;
    try {
      const stat = await vscode.workspace.fs.stat(source.uri);
      const root = stat.type & vscode.FileType.Directory ? source.uri : vscode.Uri.joinPath(source.uri, '..');
      if (!roots.some((entry) => entry.toString() === root.toString())) roots.push(root);
    } catch {
      // The resolver reports the actionable error after the Webview is initialized.
    }
  }
  return roots;
}

function stableIndex(seed: string, count: number): number {
  let hash = 2166136261;
  for (let index = 0; index < seed.length; index++) {
    hash ^= seed.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0) % count;
}

async function resolvedBackground(
  webview: vscode.Webview,
  document: vscode.TextDocument,
): Promise<BackgroundConfiguration> {
  const result = backgroundConfigurationDefaults();
  const enabled = result.enabled;
  const configuration = vscode.workspace.getConfiguration('loommark');
  const source = configuredImagePath('background.path');
  if (!enabled || !source) return result;
  if (source.kind === 'remote') {
    // A remote URL is always exactly one image; loommark.background.selection (which rotates
    // through a local directory's entries) has nothing to select between here.
    result.imageUri = source.url;
    result.status = 'loaded';
    result.detail = source.url;
    return result;
  }
  const localSource = source.uri;
  try {
    const stat = await vscode.workspace.fs.stat(localSource);
    let selected = localSource;
    if (stat.type & vscode.FileType.Directory) {
      const entries = (await vscode.workspace.fs.readDirectory(localSource))
        .filter(([name, type]) => type & vscode.FileType.File && imageExtensionPattern.test(name))
        .map(([name]) => name)
        .sort((left, right) => left.localeCompare(right));
      if (!entries.length) return { ...result, status: 'empty', detail: localSource.fsPath };
      const selection = configuration.get<string>('background.selection', 'daily');
      let index = 0;
      if (selection === 'onOpen') index = Math.floor(Math.random() * entries.length);
      else if (selection === 'daily') index = stableIndex(new Date().toISOString().slice(0, 10), entries.length);
      else if (selection === 'perDocument') index = stableIndex(document.uri.toString(), entries.length);
      selected = vscode.Uri.joinPath(localSource, entries[index]);
    } else if (!imageExtensionPattern.test(localSource.path)) {
      return { ...result, status: 'error', detail: `Unsupported image: ${localSource.fsPath}` };
    }
    result.imageUri = webview.asWebviewUri(selected).toString();
    result.status = 'loaded';
    result.detail = selected.fsPath;
  } catch (error: unknown) {
    console.warn('LoomMark could not load the configured background.', error);
    result.status = 'error';
    const detail = String(error);
    const blockedUncHost = detail.match(/UNC host '([^']+)' access is not allowed/i)?.[1];
    const allowedUncHosts = vscode.workspace
      .getConfiguration('security')
      .get<string[]>('allowedUNCHosts', []);
    result.detail = blockedUncHost
      ? `${detail} Add ${JSON.stringify(blockedUncHost)} to the VS Code Application setting security.allowedUNCHosts. Current extension host value: ${JSON.stringify(allowedUncHosts)}.`
      : detail;
  }
  return result;
}

async function resolvedCardImage(webview: vscode.Webview): Promise<CardImageConfiguration> {
  const result = cardImageConfigurationDefaults();
  const enabled = result.enabled;
  const source = configuredImagePath('cardImage.path');
  if (!enabled || !source) return result;
  if (source.kind === 'remote') {
    // A single-entry array: cardImageIndex (webview/main.ts) picks an index into imageUris per
    // heading, but with exactly one remote URL configured every heading section gets that image.
    result.imageUris = [source.url];
    result.status = 'loaded';
    result.detail = source.url;
    return result;
  }
  const localSource = source.uri;
  try {
    const stat = await vscode.workspace.fs.stat(localSource);
    let images: vscode.Uri[];
    if (stat.type & vscode.FileType.Directory) {
      images = (await vscode.workspace.fs.readDirectory(localSource))
        .filter(([name, type]) => type & vscode.FileType.File && imageExtensionPattern.test(name))
        .map(([name]) => vscode.Uri.joinPath(localSource, name))
        .sort((left, right) => left.path.localeCompare(right.path));
    } else {
      images = imageExtensionPattern.test(localSource.path) ? [localSource] : [];
    }
    if (!images.length) return { ...result, status: 'empty', detail: localSource.fsPath };
    result.imageUris = images.map((image) => webview.asWebviewUri(image).toString());
    result.status = 'loaded';
    result.detail = `${images.length} image${images.length === 1 ? '' : 's'} from ${localSource.fsPath}`;
  } catch (error: unknown) {
    console.warn('LoomMark could not load the configured Card images.', error);
    result.status = 'error';
    const detail = String(error);
    const blockedUncHost = detail.match(/UNC host '([^']+)' access is not allowed/i)?.[1];
    const allowedUncHosts = vscode.workspace
      .getConfiguration('security')
      .get<string[]>('allowedUNCHosts', []);
    result.detail = blockedUncHost
      ? `${detail} Add ${JSON.stringify(blockedUncHost)} to security.allowedUNCHosts. Current extension host value: ${JSON.stringify(allowedUncHosts)}.`
      : detail;
  }
  return result;
}

function backgroundConfigurationDefaults(): BackgroundConfiguration {
  const configuration = vscode.workspace.getConfiguration('loommark');
  const enabled = configuration.get('background.enabled', false);
  return {
    enabled,
    opacity: clampSetting(configuration.get('background.opacity', 0.72), 0, 1),
    blur: clampSetting(configuration.get('background.blur', 14), 0, 80),
    saturation: clampSetting(configuration.get('background.saturation', 0.7), 0, 2),
    overlay: clampSetting(configuration.get('background.overlay', 0.42), 0, 1),
    status: enabled ? 'missing' : 'disabled',
  };
}

function cardImageConfigurationDefaults(): CardImageConfiguration {
  const configuration = vscode.workspace.getConfiguration('loommark');
  const enabled = configuration.get('cardImage.enabled', false);
  return {
    enabled,
    imageUris: [],
    opacity: clampSetting(configuration.get('cardImage.opacity', 0.72), 0, 1),
    blur: clampSetting(configuration.get('cardImage.blur', 4), 0, 40),
    saturation: clampSetting(configuration.get('cardImage.saturation', 0.75), 0, 2),
    overlay: clampSetting(configuration.get('cardImage.overlay', 0.18), 0, 1),
    status: enabled ? 'missing' : 'disabled',
  };
}

class MarkdownOutlineTree implements vscode.TreeDataProvider<HeadingTreeNode>, vscode.Disposable {
  private readonly changeEmitter = new vscode.EventEmitter<HeadingTreeNode | undefined>();
  readonly onDidChangeTreeData = this.changeEmitter.event;
  private document: vscode.TextDocument | undefined;
  private roots: HeadingTreeNode[] = [];

  setDocument(document: vscode.TextDocument | undefined): void {
    this.document = document;
    this.refresh();
  }

  updateDocument(document: vscode.TextDocument): void {
    if (document.uri.toString() === this.document?.uri.toString()) {
      this.document = document;
      this.refresh();
    }
  }

  getTreeItem(node: HeadingTreeNode): vscode.TreeItem {
    const item = new vscode.TreeItem(
      node.label,
      node.children.length
        ? vscode.TreeItemCollapsibleState.Expanded
        : vscode.TreeItemCollapsibleState.None,
    );
    item.description = `H${node.level}`;
    item.tooltip = `${'#'.repeat(node.level)} ${node.label}\nLine ${node.line}`;
    item.iconPath = new vscode.ThemeIcon('symbol-key');
    item.command = {
      command: 'loommark.revealHeading',
      title: 'Reveal heading',
      arguments: [node.ordinal],
    };
    return item;
  }

  getChildren(node?: HeadingTreeNode): HeadingTreeNode[] {
    return node?.children ?? this.roots;
  }

  dispose(): void {
    this.changeEmitter.dispose();
  }

  private refresh(): void {
    this.roots = this.document ? nestHeadings(markdownHeadings(editorText(this.document))) : [];
    this.changeEmitter.fire(undefined);
  }
}

class LoomMarkProvider implements vscode.CustomTextEditorProvider, vscode.Disposable {
  private discussionView: DiscussionViewProvider | undefined;
  activeDocumentUri: vscode.Uri | undefined;
  private activePanel: vscode.WebviewPanel | undefined;
  private readonly panelsByDocument = new Map<string, vscode.WebviewPanel>();
  private readonly panelIds = new WeakMap<vscode.WebviewPanel, number>();
  private nextPanelId = 1;
  private readonly resolvedDocumentCounts = new Map<string, number>();
  private readonly lifecycleReports = new Map<string, LifecycleEvent[]>();
  private readonly hostPerformanceReports = new Map<string, PerformanceEvent[]>();
  private readonly webviewPerformanceReports = new Map<string, PerformanceEvent[]>();
  private readonly activeDocumentEmitter = new vscode.EventEmitter<vscode.TextDocument | undefined>();
  private reconnectingRestoredEditors: Promise<void> | undefined;
  readonly onDidChangeActiveDocument = this.activeDocumentEmitter.event;

  constructor(private readonly context: vscode.ExtensionContext, private readonly commentTree: CommentTreeProvider) {}

  setDiscussionView(view: DiscussionViewProvider): void { this.discussionView = view; }

  async resolveCustomTextEditor(
    document: vscode.TextDocument,
    panel: vscode.WebviewPanel,
  ): Promise<void> {
    const documentKey = document.uri.toString();
    const panelId = this.getPanelId(panel);
    const previousPanel = this.panelsByDocument.get(documentKey);
    if (previousPanel && previousPanel !== panel) {
      this.recordLifecycle(documentKey, 'panel-replaced', panelId, `previousPanel=${this.getPanelId(previousPanel)}`);
      previousPanel.dispose();
    }
    this.panelsByDocument.set(documentKey, panel);
    const perfStartedAt = Date.now();
    const perfLog = (phase: string, detail = ''): void => {
      this.recordPerformance(documentKey, {
        at: new Date().toISOString(),
        phase: `host:${phase}`,
        elapsedMs: Date.now() - perfStartedAt,
        ...(detail ? { detail } : {}),
      });
      console.info(`[LoomMark perf] ${phase} +${Date.now() - perfStartedAt}ms${detail ? ` ${detail}` : ''}`);
    };
    perfLog('resolve:start');
    this.recordLifecycle(documentKey, 'resolve-start', panelId, `previousPanel=${previousPanel ? this.getPanelId(previousPanel) : 'none'}`);
    this.resolvedDocumentCounts.set(documentKey, (this.resolvedDocumentCounts.get(documentKey) ?? 0) + 1);
    this.setActiveDocument(document, panel);
    const documentDirectory = vscode.Uri.joinPath(document.uri, '..');
    // Relative image and link paths may climb above the document's own directory (a
    // sibling assets folder, for example). Grant the containing workspace folder when
    // one exists so those resolve; a loose file outside any workspace keeps the
    // narrower default of only its own directory.
    const workspaceFolder = vscode.workspace.getWorkspaceFolder(document.uri);
    panel.webview.options = {
      enableScripts: true,
      localResourceRoots: [
        vscode.Uri.joinPath(this.context.extensionUri, 'dist'),
        workspaceFolder?.uri ?? documentDirectory,
      ],
    };
    panel.webview.html = this.html(panel.webview);
    perfLog('webview:html-set');
    this.recordLifecycle(documentKey, 'html-set', panelId);

    let documentRevision = document.version;
    let applyingClientEdit = false;
    let runningCommand = false;
    let foreignChange = false;
    let ready = false;
    let lastBackgroundWarning = '';
    let lastCardImageWarning = '';

    let panelDisposed = false;
    const post = (message: HostToWebview): Thenable<boolean> => {
      if (panelDisposed) return Promise.resolve(false);
      return panel.webview.postMessage(message);
    };
    const loadConfiguration = async (): Promise<HostEditorConfiguration> => {
      const background = await resolvedBackground(panel.webview, document);
      const cardImage = await resolvedCardImage(panel.webview);
      if (background.enabled && background.status !== 'loaded') {
        const warning = `${background.status}: ${background.detail ?? 'No usable image path configured.'}`;
        if (warning !== lastBackgroundWarning) {
          lastBackgroundWarning = warning;
          void vscode.window.showWarningMessage(`LoomMark background ${warning}`);
        }
      } else {
        lastBackgroundWarning = '';
      }
      if (cardImage.enabled && cardImage.status !== 'loaded') {
        const warning = `${cardImage.status}: ${cardImage.detail ?? 'No usable image path configured.'}`;
        if (warning !== lastCardImageWarning) {
          lastCardImageWarning = warning;
          void vscode.window.showWarningMessage(`LoomMark Card image ${warning}`);
        }
      } else {
        lastCardImageWarning = '';
      }
      return editorConfiguration(background, cardImage);
    };
    let enrichmentStarted = false;
    const enrichWebview = async (): Promise<void> => {
      if (enrichmentStarted) return;
      enrichmentStarted = true;
      perfLog('enrichment:start');
      try {
        const [wikiFiles, backgroundRoots, background, cardImage] = await Promise.all([
          findWikiFiles(document),
          backgroundResourceRoots(),
          resolvedBackground(panel.webview, document),
          resolvedCardImage(panel.webview),
        ]);
        if (panelDisposed) return;
        panel.webview.options = {
          ...panel.webview.options,
          localResourceRoots: [
            vscode.Uri.joinPath(this.context.extensionUri, 'dist'),
            workspaceFolder?.uri ?? documentDirectory,
            ...backgroundRoots,
          ],
        };
        await post({ type: 'configuration', ...editorConfiguration(background, cardImage) });
        await post({ type: 'wikiFilesChanged', wikiFiles });
        perfLog('enrichment:complete', `wikiFiles=${wikiFiles.length}`);
      } catch (error: unknown) {
        if (!panelDisposed) console.warn('LoomMark could not load deferred editor resources.', error);
      }
    };
    const initialize = async (): Promise<boolean> => {
      perfLog('init:send-start');
      this.recordLifecycle(documentKey, 'init-send-start', panelId);
      const delivered = await post({
        type: 'init',
        text: editorText(document),
        revision: documentRevision,
        resourceBase: ensureTrailingSlash(panel.webview.asWebviewUri(documentDirectory).toString()),
        wikiFiles: [],
        ...editorConfiguration(backgroundConfigurationDefaults(), cardImageConfigurationDefaults()),
      });
      perfLog('init:send-complete', `delivered=${delivered}`);
      this.recordLifecycle(documentKey, 'init-send-complete', panelId, `delivered=${delivered}`);
      if (delivered) void enrichWebview();
      return delivered;
    };
    let initialization: Promise<boolean> | undefined;
    const initializeWebview = async (force = false): Promise<boolean> => {
      // A restored, retained Webview may have been created by the previous extension host and
      // therefore never send `ready` to this new host. Send the authoritative snapshot from this
      // side as well; a genuinely new Webview still uses its normal ready message as the fallback.
      if (ready && !force) {
        this.recordLifecycle(documentKey, 'init-skipped', panelId, 'reason=already-initialized');
        return true;
      }
      if (!initialization) {
        initialization = initialize().finally(() => {
          initialization = undefined;
        });
      }
      const delivered = await initialization;
      ready ||= delivered;
      return delivered;
    };

    const messageSubscription = panel.webview.onDidReceiveMessage(async (raw: unknown) => {
      if (!isWebviewMessage(raw)) return;
      if (raw.type === 'ready') {
        this.recordLifecycle(documentKey, 'ready-received', panelId, `ready=${ready}`);
        await initializeWebview(ready);
        return;
      }
      if (raw.type === 'openLink') {
        const result = await openLink(raw.href, document, raw.wiki ?? false);
        await post({ type: 'linkOpenResult', href: raw.href, ...result });
        return;
      }
      if (raw.type === 'diagnostics') {
        let editorDiagnostics: unknown = raw.report;
        try {
          editorDiagnostics = JSON.parse(raw.report);
        } catch {
          // Preserve the raw Webview report when an older or broken Webview sends non-JSON text.
        }
        const report = {
          generatedAt: new Date().toISOString(),
          documentUri: documentKey,
          lifecycle: this.getLifecycleDiagnostics(),
          lifecycleEvents: this.lifecycleReports.get(documentKey) ?? [],
          performance: this.getPerformanceEvents(documentKey),
          editor: editorDiagnostics,
        };
        await vscode.env.clipboard.writeText(JSON.stringify(report, null, 2));
        void vscode.window.showInformationMessage('LoomMark diagnostics copied to the clipboard.');
        return;
      }
      if (raw.type === 'performance') {
        const previous = this.webviewPerformanceReports.get(documentKey) ?? [];
        // Each Webview event carries the complete snapshot. Messages can cross while the
        // extension host is processing them, so an older, shorter snapshot must not replace a
        // newer one.
        const instance = (events: readonly PerformanceEvent[]) => /instance=(\w+)/.exec(events[0]?.detail ?? '')?.[1];
        // A reopened editor is a new Webview instance with a shorter, fresh list; it replaces the
        // old one rather than being taken for an out-of-order snapshot of it.
        if (raw.events.length >= previous.length || instance(raw.events) !== instance(previous)) {
          this.webviewPerformanceReports.set(documentKey, raw.events.slice(-100));
        }
        return;
      }
      if (raw.type === 'commentOpen') {
        this.setActiveDocument(document, panel);
        await this.discussionView?.show({ threadId: raw.threadId });
        return;
      }
      if (raw.type === 'openDiscussionView') {
        await this.discussionView?.show();
        return;
      }
      if (raw.type === 'openOutlineView') {
        this.setActiveDocument(document, panel);
        await vscode.commands.executeCommand('loommark.focusOutline');
        return;
      }
      if (raw.type === 'openDiscussionComposer') {
        this.setActiveDocument(document, panel);
        await this.discussionView?.show({ compose: true });
        return;
      }
      if (raw.type === 'commentSelection') {
        this.commentTree.acceptSelection(panel, raw);
        return;
      }
      if (raw.type === 'pasteImage') {
        const result = await pasteImage(document, documentDirectory, raw.data, raw.mimeType);
        await post({ type: 'imagePasteResult', requestId: raw.requestId, ...result });
        return;
      }
      if (raw.type !== 'edit') return;

      if (!isCurrentDocumentRevision(raw.baseRevision, documentRevision)) {
        const detail = 'The Markdown changed in VS Code before this Webview edit was saved. Copy the visible recovery text before reconnecting.';
        await post({ type: 'syncError', clientRevision: raw.clientRevision, error: detail });
        void vscode.window.showWarningMessage(`LoomMark paused a stale edit to protect newer Markdown. ${detail}`);
        return;
      }

      foreignChange = false;
      applyingClientEdit = true;
      let applied = true;
      let applyError: string | undefined;
      try {
        for (const step of raw.steps ?? [{ text: raw.text }]) {
          // VS Code undoes in the active editor, so ask only while that is this one.
          if (step.command && panel.active) {
            runningCommand = true;
            try {
              await vscode.commands.executeCommand(step.command);
            } finally {
              runningCommand = false;
            }
            continue;
          }
          const edit = step.text === undefined ? undefined : editTowards(document, step.text);
          applied = !edit || await vscode.workspace.applyEdit(edit);
          if (!applied) break;
        }
      } catch (error: unknown) {
        applied = false;
        applyError = String(error);
      } finally {
        applyingClientEdit = false;
      }

      if (applied) {
        documentRevision = document.version;
        await post({
          type: 'ack',
          clientRevision: raw.clientRevision,
          documentRevision,
          text: editorText(document),
          foreign: foreignChange,
        });
      } else {
        const detail = applyError ?? 'VS Code rejected the document edit.';
        await post({ type: 'syncError', clientRevision: raw.clientRevision, error: detail });
        void vscode.window.showErrorMessage(`LoomMark could not write this Markdown edit: ${detail}`);
      }
    });

    const documentSubscription = vscode.workspace.onDidChangeTextDocument(async (event) => {
      if (event.document.uri.toString() !== document.uri.toString()) return;
      documentRevision = event.document.version;
      this.commentTree.updateDocument(event.document);
      if (runningCommand && event.contentChanges.length > 0 && event.reason === undefined) foreignChange = true;
      if (!ready || applyingClientEdit) return;
      await post({
        type: 'documentChanged',
        text: editorText(event.document),
        documentRevision,
        command: historyCommandOfChange(event.reason),
      });
    });

    const configurationSubscription = vscode.workspace.onDidChangeConfiguration(async (event) => {
      if (!ready || !event.affectsConfiguration('loommark')) return;
      const backgroundRoots = await backgroundResourceRoots();
      panel.webview.options = {
        ...panel.webview.options,
        localResourceRoots: [
          vscode.Uri.joinPath(this.context.extensionUri, 'dist'),
          workspaceFolder?.uri ?? documentDirectory,
          ...backgroundRoots,
        ],
      };
      await post({
        type: 'configuration',
        ...await loadConfiguration(),
      });
    });

    const refreshWikiFiles = async () => {
      if (!ready) return;
      await post({ type: 'wikiFilesChanged', wikiFiles: await findWikiFiles(document) });
    };
    const createFilesSubscription = vscode.workspace.onDidCreateFiles(() => {
      wikiFileCache.clear();
      void refreshWikiFiles();
    });
    const deleteFilesSubscription = vscode.workspace.onDidDeleteFiles(() => {
      wikiFileCache.clear();
      void refreshWikiFiles();
    });
    const renameFilesSubscription = vscode.workspace.onDidRenameFiles(() => {
      wikiFileCache.clear();
      void refreshWikiFiles();
    });

    panel.onDidChangeViewState((event) => {
      if (event.webviewPanel.active) this.setActiveDocument(document, panel);
    });
    panel.onDidDispose(() => {
      panelDisposed = true;
      this.recordLifecycle(documentKey, 'panel-disposed', panelId, `active=${this.activePanel === panel}`);
      messageSubscription.dispose();
      documentSubscription.dispose();
      configurationSubscription.dispose();
      createFilesSubscription.dispose();
      deleteFilesSubscription.dispose();
      renameFilesSubscription.dispose();
      if (this.activePanel === panel) {
        this.activeDocumentUri = undefined;
        this.activePanel = undefined;
        this.activeDocumentEmitter.fire(undefined);
      }
      this.commentTree.clearPanel(panel);
      if (this.panelsByDocument.get(documentKey) === panel) {
        this.panelsByDocument.delete(documentKey);
      }
      const remaining = (this.resolvedDocumentCounts.get(documentKey) ?? 1) - 1;
      if (remaining > 0) this.resolvedDocumentCounts.set(documentKey, remaining);
      else this.resolvedDocumentCounts.delete(documentKey);
    });
  }

  async reconnectRestoredEditors(): Promise<void> {
    if (this.reconnectingRestoredEditors) return this.reconnectingRestoredEditors;
    const reconnect = (async () => {
      const restored = vscode.window.tabGroups.all.flatMap((group) => group.tabs.flatMap((tab) => {
        const input = tab.input;
        if (!(input instanceof vscode.TabInputCustom) || input.viewType !== viewType) return [];
        if (this.resolvedDocumentCounts.has(input.uri.toString())) return [];
        return [{ tab, uri: input.uri, viewColumn: group.viewColumn, preview: tab.isPreview, active: tab.isActive }];
      }));

      // The extension host has no panel handle for these restored tabs, so it cannot receive their
      // Webview messages. `vscode.openWith` alone only focuses the still-open custom tab, so first
      // close that zombie tab and then open the URI with LoomMark to make VS Code construct a fresh
      // CustomTextEditorProvider panel.
      for (const tab of restored) {
        const options = {
          viewColumn: tab.viewColumn,
          preview: tab.preview,
          preserveFocus: !tab.active,
        };
        const closed = await vscode.window.tabGroups.close(tab.tab, true);
        if (!closed) throw new Error(`VS Code did not close restored LoomMark tab ${tab.uri.toString()}.`);
        await vscode.commands.executeCommand('vscode.openWith', tab.uri, viewType, options);
      }
    })().finally(() => {
      this.reconnectingRestoredEditors = undefined;
    });
    this.reconnectingRestoredEditors = reconnect;
    return reconnect;
  }

  revealHeading(ordinal: number): Thenable<boolean> | undefined {
    return this.activePanel?.webview.postMessage({ type: 'revealHeading', ordinal } satisfies HostToWebview);
  }

  requestDiagnostics(): boolean {
    if (!this.activePanel) return false;
    void this.activePanel.webview.postMessage({ type: 'requestDiagnostics' } satisfies HostToWebview);
    return true;
  }

  getLifecycleDiagnostics(): Record<string, unknown> {
    return {
      activeDocumentUri: this.activeDocumentUri?.toString(),
      hasActivePanel: Boolean(this.activePanel),
      resolvedDocumentCounts: Object.fromEntries(this.resolvedDocumentCounts),
      tabGroups: vscode.window.tabGroups.all.map((group) => ({
        viewColumn: group.viewColumn,
        active: group.activeTab?.label,
        tabs: group.tabs.map((tab) => {
          const input = tab.input;
          return input instanceof vscode.TabInputCustom
            ? {
              label: tab.label,
              active: tab.isActive,
              dirty: tab.isDirty,
              input: 'custom',
              viewType: input.viewType,
              uri: input.uri.toString(),
            }
            : { label: tab.label, active: tab.isActive, dirty: tab.isDirty, input: input?.constructor?.name ?? typeof input };
        }),
      })),
    };
  }

  getDiagnosticsReport(): Record<string, unknown> {
    const documentKey = this.activeDocumentUri?.toString();
    return {
      generatedAt: new Date().toISOString(),
      documentUri: documentKey,
      lifecycle: this.getLifecycleDiagnostics(),
      lifecycleEvents: documentKey ? this.lifecycleReports.get(documentKey) ?? [] : [],
      performance: documentKey ? this.getPerformanceEvents(documentKey) : [],
    };
  }

  private recordPerformance(documentKey: string, event: PerformanceEvent): void {
    const events = this.hostPerformanceReports.get(documentKey) ?? [];
    events.push(event);
    this.hostPerformanceReports.set(documentKey, events.slice(-100));
  }

  private getPanelId(panel: vscode.WebviewPanel): number {
    const existing = this.panelIds.get(panel);
    if (existing !== undefined) return existing;
    const panelId = this.nextPanelId++;
    this.panelIds.set(panel, panelId);
    return panelId;
  }

  private recordLifecycle(documentKey: string, event: string, panelId: number, detail = ''): void {
    const events = this.lifecycleReports.get(documentKey) ?? [];
    events.push({
      at: new Date().toISOString(),
      event,
      panelId,
      ...(detail ? { detail } : {}),
    });
    this.lifecycleReports.set(documentKey, events.slice(-100));
  }

  private getPerformanceEvents(documentKey: string): PerformanceEvent[] {
    return [
      ...(this.hostPerformanceReports.get(documentKey) ?? []),
      ...(this.webviewPerformanceReports.get(documentKey) ?? []),
    ].sort((left, right) => left.at.localeCompare(right.at));
  }

  copyPerformanceDiagnostics(): boolean {
    const documentKey = this.activeDocumentUri?.toString();
    if (!documentKey) return false;
    const report = {
      generatedAt: new Date().toISOString(),
      documentUri: documentKey,
      lifecycle: this.getLifecycleDiagnostics(),
      lifecycleEvents: this.lifecycleReports.get(documentKey) ?? [],
      performance: this.getPerformanceEvents(documentKey),
    };
    void vscode.env.clipboard.writeText(JSON.stringify(report, null, 2));
    void vscode.window.showInformationMessage('LoomMark performance diagnostics copied to the clipboard.');
    return true;
  }

  dispose(): void {
    this.activeDocumentEmitter.dispose();
  }

  private setActiveDocument(document: vscode.TextDocument, panel: vscode.WebviewPanel): void {
    this.activeDocumentUri = document.uri;
    this.activePanel = panel;
    this.commentTree.setActiveDocument(document, panel);
    this.activeDocumentEmitter.fire(document);
  }

  private html(webview: vscode.Webview): string {
    const script = webview.asWebviewUri(vscode.Uri.joinPath(this.context.extensionUri, 'dist', 'webview.js'));
    const stylesheet = webview.asWebviewUri(vscode.Uri.joinPath(this.context.extensionUri, 'dist', 'webview.css'));
    const nonce = getNonce();
    return `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src ${webview.cspSource} https: data:; media-src ${webview.cspSource} https: data:; style-src ${webview.cspSource} 'unsafe-inline'; font-src ${webview.cspSource} data:; script-src 'nonce-${nonce}' blob: 'wasm-unsafe-eval' 'unsafe-eval'; worker-src blob:; frame-src https:; child-src https:; connect-src https:;">
  <link rel="stylesheet" href="${stylesheet}">
  <title>LoomMark</title>
</head>
<body>
  <div id="loommark-root"></div>
  <script nonce="${nonce}" src="${script}"></script>
</body>
</html>`;
  }
}

class DiscussionViewProvider implements vscode.WebviewViewProvider, vscode.Disposable {
  private view: vscode.WebviewView | undefined;
  private document: vscode.TextDocument | undefined;
  private ready = false;
  private writing = false;
  private viewMessages: vscode.Disposable | undefined;
  private pendingAction: { threadId?: string; compose?: boolean } | undefined;
  private readonly subscriptions: vscode.Disposable[];

  constructor(
    private readonly context: vscode.ExtensionContext,
    private readonly editorProvider: LoomMarkProvider,
    private readonly comments: CommentTreeProvider,
  ) {
    this.subscriptions = [
      editorProvider.onDidChangeActiveDocument(document => { this.document = document; void this.refresh(); }),
      vscode.workspace.onDidChangeTextDocument(event => {
        if (event.document.uri.toString() !== this.document?.uri.toString() || !this.ready || this.writing) return;
        void this.view?.webview.postMessage({ type: 'documentChanged', text: editorText(event.document), documentRevision: event.document.version } satisfies HostToWebview);
      }),
      vscode.workspace.onDidChangeConfiguration(event => {
        if (event.affectsConfiguration('loommark') && this.document) void this.refresh();
      }),
    ];
    this.document = comments.getActiveEditor()?.document;
  }

  resolveWebviewView(view: vscode.WebviewView): void {
    this.viewMessages?.dispose();
    this.view = view;
    view.webview.options = { enableScripts: true, localResourceRoots: [vscode.Uri.joinPath(this.context.extensionUri, 'dist')] };
    view.webview.html = this.html(view.webview);
    this.viewMessages = view.webview.onDidReceiveMessage(raw => { void this.receive(raw); });
    view.onDidDispose(() => { if (this.view === view) { this.view = undefined; this.ready = false; this.viewMessages?.dispose(); this.viewMessages = undefined; } });
  }

  async show(action: { threadId?: string; compose?: boolean } = {}): Promise<void> {
    this.pendingAction = action;
    await vscode.commands.executeCommand('workbench.view.explorer');
    await vscode.commands.executeCommand('loommark.discussions.focus');
    if (this.ready) await this.flushAction();
  }

  private async flushAction(): Promise<void> {
    if (!this.ready || !this.view || !this.pendingAction) return;
    const action = this.pendingAction;
    this.pendingAction = undefined;
    if (action.threadId) await this.view.webview.postMessage({ type: 'selectComment', threadId: action.threadId } satisfies HostToWebview);
    if (action.compose) await this.view.webview.postMessage({ type: 'composeComment' } satisfies HostToWebview);
  }

  private async refresh(): Promise<void> {
    if (!this.ready || !this.view) return;
    const document = this.document;
    if (!document) { await this.view.webview.postMessage({ type: 'sidebarEmpty' } satisfies HostToWebview); return; }
    const directory = vscode.Uri.joinPath(document.uri, '..');
    const workspaceFolder = vscode.workspace.getWorkspaceFolder(document.uri);
    this.view.webview.options = {
      ...this.view.webview.options,
      localResourceRoots: [vscode.Uri.joinPath(this.context.extensionUri, 'dist'), workspaceFolder?.uri ?? directory],
    };
    await this.view.webview.postMessage({
      type: 'init', text: editorText(document), revision: document.version, documentKey: document.uri.toString(),
      resourceBase: ensureTrailingSlash(this.view.webview.asWebviewUri(directory).toString()),
      wikiFiles: [], ...editorConfiguration(backgroundConfigurationDefaults(), cardImageConfigurationDefaults()),
    } satisfies HostToWebview);
  }

  private async receive(raw: unknown): Promise<void> {
    if (!isWebviewMessage(raw) || !this.view) return;
    if (raw.type === 'ready') { this.ready = true; await this.refresh(); await this.flushAction(); return; }
    const document = this.document;
    if (!document) return;
    if (raw.type === 'sidebarSelectionRequest') {
      try {
        const active = this.comments.getActiveEditor();
        if (!active || active.document.uri.toString() !== document.uri.toString()) throw new Error('No active LoomMark editor.');
        const selection = await this.comments.requestSelection(active.panel);
        if (this.document !== document) return;
        await this.view.webview.postMessage({ type: 'sidebarSelection', from: selection.from, to: selection.to, source: selection.source, requestId: raw.requestId } satisfies HostToWebview);
      } catch (error) {
        await this.view.webview.postMessage({ type: 'sidebarSelection', requestId: raw.requestId, from: 0, to: 0, source: '', error: String(error) } satisfies HostToWebview);
      }
      return;
    }
    if (raw.type === 'openLink') {
      const result = await openLink(raw.href, document, raw.wiki ?? false);
      await this.view.webview.postMessage({ type: 'linkOpenResult', href: raw.href, ...result } satisfies HostToWebview);
      return;
    }
    if (raw.type !== 'edit') return;
    const active = this.comments.getActiveEditor();
    if (!active || active.document.uri.toString() !== document.uri.toString()) return;
    if (raw.baseRevision !== document.version) {
      await this.view.webview.postMessage({ type: 'syncError', clientRevision: raw.clientRevision, error: 'The document has changed; reopen the discussion and try again.' } satisfies HostToWebview);
      return;
    }
    try {
      const selection = await this.comments.requestSelection(active.panel);
      if (selection.source !== editorText(document) || raw.baseRevision !== document.version || this.document !== document) {
        throw new Error('The document has changed; reopen the discussion and try again.');
      }
    } catch (error) {
      await this.view.webview.postMessage({ type: 'syncError', clientRevision: raw.clientRevision, error: String(error) } satisfies HostToWebview);
      return;
    }
    const edit = editTowards(document, raw.text);
    if (edit) {
      this.writing = true;
      try {
        if (!await vscode.workspace.applyEdit(edit)) throw new Error('VS Code rejected the comment edit.');
      } catch (error) {
        await this.view.webview.postMessage({ type: 'syncError', clientRevision: raw.clientRevision, error: String(error) } satisfies HostToWebview);
        return;
      } finally { this.writing = false; }
    }
    await this.view.webview.postMessage({ type: 'ack', clientRevision: raw.clientRevision, documentRevision: document.version, text: editorText(document) } satisfies HostToWebview);
  }

  private html(webview: vscode.Webview): string {
    const script = webview.asWebviewUri(vscode.Uri.joinPath(this.context.extensionUri, 'dist', 'webview.js'));
    const stylesheet = webview.asWebviewUri(vscode.Uri.joinPath(this.context.extensionUri, 'dist', 'webview.css'));
    const nonce = getNonce();
    return `<!doctype html><html lang="zh-CN"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src ${webview.cspSource} https: data:; style-src ${webview.cspSource} 'unsafe-inline'; font-src ${webview.cspSource} data:; script-src 'nonce-${nonce}' blob: 'wasm-unsafe-eval' 'unsafe-eval'; worker-src blob:;"><link rel="stylesheet" href="${stylesheet}"></head><body class="loommark-comments-view"><div id="loommark-root"></div><script nonce="${nonce}" src="${script}"></script></body></html>`;
  }

  dispose(): void { this.viewMessages?.dispose(); for (const subscription of this.subscriptions) subscription.dispose(); }
}

function historyCommandOfChange(reason: vscode.TextDocumentChangeReason | undefined): HistoryCommand | undefined {
  if (reason === vscode.TextDocumentChangeReason.Undo) return 'undo';
  return reason === vscode.TextDocumentChangeReason.Redo ? 'redo' : undefined;
}

type LinkOpenResult = {
  status: 'opened' | 'error';
  resolvedUri?: string;
  error?: string;
};

async function openLink(
  href: string,
  document: vscode.TextDocument,
  wiki: boolean,
): Promise<LinkOpenResult> {
  const explicitScheme = href.match(/^([a-z][a-z\d+.-]*):/i)?.[1].toLowerCase();
  if (explicitScheme) {
    let external: vscode.Uri;
    try {
      external = vscode.Uri.parse(href, true);
    } catch (error: unknown) {
      return { status: 'error', error: String(error) };
    }
    if (explicitScheme === 'http' || explicitScheme === 'https' || explicitScheme === 'mailto') {
      await vscode.env.openExternal(external);
      return { status: 'opened', resolvedUri: external.toString(true) };
    }
    return {
      status: 'error',
      resolvedUri: external.toString(true),
      error: `Unsupported URI scheme: ${explicitScheme}`,
    };
  }

  let targetPath = href.split('#')[0];
  if (wiki && !path.extname(targetPath)) targetPath += '.md';
  const uri = vscode.Uri.joinPath(document.uri, '..', targetPath);
  try {
    await vscode.workspace.fs.stat(uri);
    await vscode.commands.executeCommand('vscode.open', uri, { preview: false });
    return { status: 'opened', resolvedUri: uri.toString(true) };
  } catch (error: unknown) {
    const detail = String(error);
    void vscode.window.showWarningMessage(
      `LoomMark could not open ${href} (${uri.toString(true)}): ${detail}`,
    );
    return { status: 'error', resolvedUri: uri.toString(true), error: detail };
  }
}

type PasteImageResult = { relativePath: string } | { error: string };

// Reuses VS Code's own markdown.copyFiles.destination setting rather than inventing a
// loommark-specific one, so pasting an image behaves the same whether the document happens to be
// open in LoomMark or the built-in text editor, and existing settings.json configuration just
// works.
async function pasteImage(
  document: vscode.TextDocument,
  documentDirectory: vscode.Uri,
  data: string,
  mimeType: string,
): Promise<PasteImageResult> {
  let bytes: Uint8Array;
  try {
    bytes = Buffer.from(data, 'base64');
  } catch (error: unknown) {
    return { error: `Could not decode pasted image data: ${String(error)}` };
  }

  const destinations = vscode.workspace
    .getConfiguration('markdown')
    .get<Record<string, string>>('copyFiles.destination', {});
  const relativeDocumentPath = vscode.workspace.asRelativePath(document.uri, false);
  const destinationTemplate = matchCopyDestination(destinations, relativeDocumentPath);
  const destinationDirectory = destinationTemplate
    ? vscode.Uri.joinPath(documentDirectory, destinationTemplate)
    : documentDirectory;

  try {
    await vscode.workspace.fs.createDirectory(destinationDirectory);
    const fileName = await nextAvailableFileName(
      async (candidate) => {
        try {
          await vscode.workspace.fs.stat(vscode.Uri.joinPath(destinationDirectory, candidate));
          return true;
        } catch {
          return false;
        }
      },
      'image',
      extensionForMimeType(mimeType),
    );
    const fileUri = vscode.Uri.joinPath(destinationDirectory, fileName);
    await vscode.workspace.fs.writeFile(fileUri, bytes);
    const relativePath = path.posix.relative(
      documentDirectory.path,
      fileUri.path,
    );
    return { relativePath };
  } catch (error: unknown) {
    const detail = String(error);
    void vscode.window.showWarningMessage(`LoomMark could not save the pasted image: ${detail}`);
    return { error: detail };
  }
}

function getNonce(): string {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
  return Array.from({ length: 32 }, () => alphabet[Math.floor(Math.random() * alphabet.length)]).join('');
}

function ensureTrailingSlash(uri: string): string {
  return uri.endsWith('/') ? uri : `${uri}/`;
}

const LINK_TARGET_EXCLUDE = '**/{.git,node_modules,.vscode-test}/**';
const MARKDOWN_TARGET_LIMIT = 20000;
const OTHER_TARGET_LIMIT = 3000;
const LOOSE_FILE_DEPTH = 4;

/** Files a link in this document can point to. Markdown notes are collected on their own so a
 *  large workspace's scripts and assets cannot crowd them out of a shared file limit. A document
 *  opened without a workspace folder links within its own directory tree. */
async function collectLinkTargets(
  document: vscode.TextDocument,
  workspaceFolder: vscode.WorkspaceFolder | undefined,
): Promise<vscode.Uri[]> {
  if (workspaceFolder) {
    const [markdown, other] = await Promise.all([
      vscode.workspace.findFiles(new vscode.RelativePattern(workspaceFolder, '**/*.{md,markdown}'), LINK_TARGET_EXCLUDE, MARKDOWN_TARGET_LIMIT),
      vscode.workspace.findFiles(new vscode.RelativePattern(workspaceFolder, '**/*'), LINK_TARGET_EXCLUDE, OTHER_TARGET_LIMIT),
    ]);
    const seen = new Set(markdown.map((uri) => uri.toString()));
    return [...markdown, ...other.filter((uri) => !seen.has(uri.toString()))];
  }
  if (document.uri.scheme !== 'file') return [];
  const found: vscode.Uri[] = [];
  const walk = async (directory: vscode.Uri, depth: number): Promise<void> => {
    if (found.length >= OTHER_TARGET_LIMIT) return;
    let entries: [string, vscode.FileType][];
    try {
      entries = await vscode.workspace.fs.readDirectory(directory);
    } catch {
      return;
    }
    for (const [name, type] of entries) {
      if (found.length >= OTHER_TARGET_LIMIT) return;
      if (name === '.git' || name === 'node_modules' || name === '.vscode-test') continue;
      const child = vscode.Uri.joinPath(directory, name);
      if (type & vscode.FileType.Directory) {
        if (depth < LOOSE_FILE_DEPTH) await walk(child, depth + 1);
      } else if (type & vscode.FileType.File) {
        found.push(child);
      }
    }
  };
  await walk(vscode.Uri.joinPath(document.uri, '..'), 0);
  return found;
}

async function findWikiFiles(document: vscode.TextDocument): Promise<string[]> {
  const startedAt = Date.now();
  const workspaceFolder = vscode.workspace.getWorkspaceFolder(document.uri);
  const cacheKey = workspaceFolder?.uri.toString() ?? path.posix.dirname(document.uri.toString());
  let files = wikiFileCache.get(cacheKey);
  const cacheHit = Boolean(files);
  if (!files) {
    files = await collectLinkTargets(document, workspaceFolder);
    wikiFileCache.set(cacheKey, files);
  }
  const directory = path.posix.dirname(document.uri.path);
  const result = files
    .filter((uri) => uri.toString() !== document.uri.toString())
    .map((uri) => {
      const relative = path.posix.relative(directory, uri.path);
      // Only Markdown files follow the Obsidian-style extensionless convention; every
      // other file (a script, a config, an image) keeps its extension, since that is
      // what tells a reader what kind of file the link points to.
      return /\.(?:md|markdown)$/i.test(relative) ? relative.replace(/\.(?:md|markdown)$/i, '') : relative;
    })
    .sort((left, right) => left.localeCompare(right));
  console.info(`[LoomMark perf] wiki-index ${cacheHit ? 'cache-hit' : 'scan'} +${Date.now() - startedAt}ms files=${files.length} results=${result.length}`);
  return result;
}

export function deactivate(): void {}
