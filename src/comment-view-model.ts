import type { CommentModel, CommentThread } from '@llingshu/loommark-core/pure';

export type CommentTreeNodeKind = 'diagnostics' | 'diagnostic' | 'thread' | 'message';

export interface CommentTreeNode {
  id: string;
  kind: CommentTreeNodeKind;
  label: string;
  description?: string;
  threadId?: string;
  messageId?: string;
  status?: string;
  orphan?: boolean;
  fullText?: string;
  children: CommentTreeNode[];
}

export function commentTreeContextValue(node: CommentTreeNode): string {
  return node.kind === 'thread' && node.orphan ? 'orphanThread' : node.kind;
}

export function commentTreeTooltip(node: CommentTreeNode): string {
  return [node.label, node.description, node.fullText].filter(Boolean).join('\n\n');
}

function oneLine(value: string | undefined, limit = 100): string | undefined {
  const text = value?.replace(/\s+/g, ' ').trim();
  if (!text) return undefined;
  return text.length > limit ? `${text.slice(0, limit - 1)}…` : text;
}

function sourcePosition(thread: CommentThread): number {
  return thread.anchors[0]?.from ?? thread.legacy?.from ?? thread.record?.from ?? Number.MAX_SAFE_INTEGER;
}

function threadNode(thread: CommentThread): CommentTreeNode {
  const state = thread.status === 'resolved' ? 'Resolved' : 'Open';
  const quote = oneLine(thread.quote) ?? oneLine(thread.messages.find((message) => message.legacy)?.body);
  const node: CommentTreeNode = {
    id: `thread:${thread.id}`,
    kind: 'thread',
    label: `${thread.displayNumber}. ${quote ?? `Comment ${thread.id}`}`,
    description: [state, thread.orphan ? 'Unanchored' : undefined, quote].filter(Boolean).join(' · '),
    threadId: thread.id,
    status: thread.status,
    orphan: thread.orphan,
    children: [],
  };

  const messageNodes = thread.messages.map((message, index): CommentTreeNode => ({
    id: `message:${thread.id}:${message.id}:${index}`,
    kind: 'message',
    label: `${oneLine(message.author) ?? (message.legacy ? 'Legacy comment' : 'Comment')}: ${oneLine(message.body, 90) ?? '(empty)'}`,
    description: message.at,
    threadId: thread.id,
    messageId: message.id,
    fullText: message.body,
    children: [],
  }));
  const firstByMessageId = new Map<string, CommentTreeNode>();
  for (const messageNode of messageNodes) {
    if (messageNode.messageId && !firstByMessageId.has(messageNode.messageId)) {
      firstByMessageId.set(messageNode.messageId, messageNode);
    }
  }
  const sourceByNode = new Map<CommentTreeNode, CommentTreeNode>();
  const topLevel: CommentTreeNode[] = [];

  for (let index = 0; index < thread.messages.length; index++) {
    const message = thread.messages[index];
    const messageNode = messageNodes[index];
    const parent = message.replyTo ? firstByMessageId.get(message.replyTo) : undefined;
    let cycle = false;
    const visited = new Set<CommentTreeNode>();
    for (let current = parent; current && !visited.has(current); current = sourceByNode.get(current)) {
      if (current === messageNode) {
        cycle = true;
        break;
      }
      visited.add(current);
    }

    if (parent && parent !== messageNode && !cycle) {
      parent.children.push(messageNode);
      sourceByNode.set(messageNode, parent);
    } else {
      if (message.replyTo) {
        messageNode.orphan = true;
        messageNode.description = `Reply target not found (${message.replyTo})${message.at ? ` · ${message.at}` : ''}`;
      }
      topLevel.push(messageNode);
    }
  }
  node.children = topLevel;
  return node;
}

export function buildCommentParentMap(roots: CommentTreeNode[]): Map<string, CommentTreeNode> {
  const parents = new Map<string, CommentTreeNode>();
  const visit = (parent: CommentTreeNode): void => {
    for (const child of parent.children) {
      parents.set(child.id, parent);
      visit(child);
    }
  };
  for (const root of roots) visit(root);
  return parents;
}

export function buildCommentTree(model: CommentModel): CommentTreeNode[] {
  const tree: CommentTreeNode[] = [];
  if (model.diagnostics.length) {
    tree.push({
      id: 'diagnostics',
      kind: 'diagnostics',
      label: `Comment syntax problems (${model.diagnostics.length})`,
      children: model.diagnostics.map((diagnostic, index) => ({
        id: `diagnostic:${index}`,
        kind: 'diagnostic',
        label: diagnostic,
        children: [],
      })),
    });
  }
  tree.push(...model.threads
    .slice()
    .sort((left, right) => left.displayNumber - right.displayNumber || sourcePosition(left) - sourcePosition(right))
    .map(threadNode));
  return tree;
}
