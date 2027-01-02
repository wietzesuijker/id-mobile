const ENTITY: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'", nbsp: ' ' };

/**
 * Only the tags iNaturalist lets through, and only with attributes written as such. So "a<b and c>d" stays a sum.
 * No part can match in two ways or run past the next "<", because a hostile comment would then take seconds.
 */
const VALUE = `=(?:"[^"<]*"|'[^'<]*'|[^\\s"'<>]+)`;
const TAG = new RegExp(
  '<(/?)(a|img|br|p|b|i|u|em|strong|small|s|del|ins|sub|sup|ul|ol|li|h[1-6]|blockquote|div|span|pre|code|cite|abbr|hr|table|thead|tbody|tr|td|th|iframe)'
  + `((?:\\s+[\\w-]+${VALUE}(?:\\s+[\\w-]+(?:${VALUE})?)*)?\\s*/?|\\s+[\\w:-]+\\s*=\\s*["'][^<>]*)>`, 'gi');
const BLOCK = /^(?:p|ul|ol|li|h[1-6]|blockquote|div|table|tr)$/;
const ATTRIBUTE = /([\w:-]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|(\S+)))?/g;

const bare = (url: string) => url.replace(/\/$/, '');
const link = (words: string, url: string) => (words.trim() === '' || bare(words) === bare(url) ? url : `${words} (${url})`);

/** iNaturalist's notes and comments hold HTML and Markdown links. This is how they read without either. */
export function plain(raw: string, picture = '(picture)'): string {
  const text = raw.replace(/\[([^[\]]+)\]\((https?:[^\s)[]+)\)/g, (_, words: string, url: string) => link(words, url));
  let out = '';
  let read = 0;
  /** The open link and the open raised text, with where their words begin. */
  let anchor: { at: number; url: string } | null = null;
  let raised: number | null = null;
  const newLine = () => {
    let end = out.length;
    while (out[end - 1] === ' ' || out[end - 1] === '\t') end--;
    out = out.slice(0, end);
    if (anchor) anchor.at = Math.min(anchor.at, end);
    if (raised !== null) raised = Math.min(raised, end);
    if (out !== '' && !out.endsWith('\n')) out += '\n';
  };
  for (const tag of text.matchAll(TAG)) {
    out += text.slice(read, tag.index);
    read = tag.index + tag[0].length;
    const closes = tag[1] === '/';
    const name = tag[2]!.toLowerCase();
    if (name === 'a' && closes && anchor) {
      out = out.slice(0, anchor.at) + link(out.slice(anchor.at), anchor.url);
      anchor = null;
    } else if (name === 'a' && !closes) {
      const href = [...(tag[3] ?? '').matchAll(ATTRIBUTE)].find((a) => a[1]!.toLowerCase() === 'href');
      const url = href?.[2] ?? href?.[3] ?? href?.[4];
      anchor = url ? { at: out.length, url } : null;
    } else if (name === 'sup') {
      if (closes && raised !== null && /^[-−+]?\d+(?:\.\d+)?$/.test(out.slice(raised))) out = `${out.slice(0, raised)}^${out.slice(raised)}`;
      raised = closes ? null : out.length;
    } else if (name === 'del' || name === 's') out += '~~';
    else if (name === 'img') out += picture;
    else if (name === 'br') out += '\n';
    else if (closes && (name === 'td' || name === 'th')) out += ' ';
    else if (BLOCK.test(name)) {
      newLine();
      if (name === 'li' && !closes) out += '• ';
    }
  }
  return (out + text.slice(read)).replace(/&(amp|lt|gt|quot|#39|nbsp);/g, (whole, name: string) => ENTITY[name] ?? whole).trim();
}
