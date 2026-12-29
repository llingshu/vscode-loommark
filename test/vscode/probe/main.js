// Records every TextDocument change of the document under test: version, reason, dirty state.
const vscode = require('vscode'),
  fs = require('fs');
exports.activate = (ctx) => {
  const out = process.env.LOOMMARK_PROBE_LOG;
  const log = (o) => fs.appendFileSync(out, JSON.stringify({ t: Date.now(), side: 'vscode', ...o }) + '\n');
  ctx.subscriptions.push(
    vscode.workspace.onDidChangeTextDocument((e) => {
      if (!e.document.uri.path.endsWith('/a.md')) return;
      log({
        ev: 'docChange',
        version: e.document.version,
        reason: { 1: 'Undo', 2: 'Redo' }[e.reason] || 'edit',
        changes: e.contentChanges.length,
        dirty: e.document.isDirty,
        text: e.document.getText().slice(-60),
      });
    }),
  );
  const wsUri = vscode.workspace.workspaceFolders[0].uri,
    doc = vscode.Uri.joinPath(wsUri, 'a.md');
  // The file `reopen` asks for a switch to another tab and back, which destroys the hidden Webview.
  setInterval(async () => {
    const flag = vscode.Uri.joinPath(wsUri, 'reopen').fsPath;
    if (!fs.existsSync(flag)) return;
    fs.unlinkSync(flag);
    const other = vscode.Uri.joinPath(wsUri, 'other.txt');
    fs.writeFileSync(other.fsPath, 'x');
    await vscode.commands.executeCommand('vscode.open', other, { preview: false });
    await new Promise((r) => setTimeout(r, 500));
    await vscode.commands.executeCommand('vscode.openWith', doc, 'loommark.editor');
    log({ ev: 'switched tabs and back' });
  }, 200);
  // The file `stall` blocks the whole extension host for three seconds, as a busy or remote one does.
  setInterval(() => {
    const flag = vscode.Uri.joinPath(wsUri, 'stall').fsPath;
    if (!fs.existsSync(flag)) return;
    fs.unlinkSync(flag);
    log({ ev: 'extension host stalls' });
    const until = Date.now() + 3000;
    while (Date.now() < until);
    log({ ev: 'extension host continues' });
  }, 50);
  log({ ev: 'probe-active' });
  setTimeout(
    () =>
      vscode.commands.executeCommand(
        'vscode.openWith',
        vscode.Uri.joinPath(vscode.workspace.workspaceFolders[0].uri, 'a.md'),
        'loommark.editor',
      ),
    1500,
  );
};
