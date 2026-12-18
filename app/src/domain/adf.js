/*
 * Jira stores descriptions as Atlassian Document Format (ADF). The model and the
 * statement want plain text.
 */
const BLOCKS = new Set(['paragraph', 'heading', 'listItem', 'codeBlock', 'blockquote', 'tableRow', 'rule']);

export const adfToText = (node) => {
  if (!node) return '';
  if (typeof node === 'string') return node;
  if (node.type === 'text') return node.text || '';
  if (node.type === 'hardBreak') return '\n';
  if (node.type === 'mention') return node.attrs?.text || '';
  if (node.type === 'inlineCard' || node.type === 'blockCard') return node.attrs?.url || '';
  const inner = (node.content || []).map(adfToText).join('');
  return BLOCKS.has(node.type) ? `${inner}\n` : inner;
};

/** Plain text, blank lines collapsed, trimmed. */
export const plain = (adf) => adfToText(adf).replace(/\n{3,}/g, '\n\n').trim();
