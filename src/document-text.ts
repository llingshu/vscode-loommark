import * as vscode from 'vscode';
import { lineColumnAt, normalizeLineEndings, singleSplice } from '@llingshu/loommark-core/pure';

// The webview editor holds the Markdown with \n line endings, whatever the file uses. Everything
// exchanged with it (text, offsets, comparisons) is in that form; a file with \r\n line endings
// would otherwise never compare equal, and every edit would rewrite most of the document and
// send the caret to its start.

/** The document's text as the webview editor holds it. */
export function editorText(document: vscode.TextDocument): string {
  return normalizeLineEndings(document.getText());
}

/** The edit that turns the document into `next` (editor text), or undefined when they are equal.
 *  Positions are given by line and column, which do not depend on the file's line endings; VS Code
 *  writes inserted line breaks in the document's own style. */
export function editTowards(document: vscode.TextDocument, next: string): vscode.WorkspaceEdit | undefined {
  const current = editorText(document);
  const splice = singleSplice(current, normalizeLineEndings(next));
  if (!splice) return undefined;
  const at = (offset: number): vscode.Position => {
    const { line, column } = lineColumnAt(current, offset);
    return new vscode.Position(line, column);
  };
  const edit = new vscode.WorkspaceEdit();
  edit.replace(document.uri, new vscode.Range(at(splice.from), at(splice.to)), splice.insert);
  return edit;
}
