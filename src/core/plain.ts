const ENTITY: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'", nbsp: ' ' };

const link = (words: string, url: string) => (words.trim() === '' || words.replace(/\/$/, '') === url.replace(/\/$/, '') ? url : `${words} (${url})`);

/** iNaturalist's notes and comments hold HTML and Markdown links. This is how they read without either. */
export const plain = (text: string) => text
  // No part may run past the next "<" or "[", because a long text with many openings would take seconds.
  .replace(/<a\s[^<>]*?href=(?:"([^"<]+)"|'([^'<]+)'|([^\s"'<>]+))[^<>]*>([\s\S]*?)<\/a>/gi,
    (_, a: string | undefined, b: string | undefined, c: string, words: string) => link(words, a ?? b ?? c))
  .replace(/\[([^[\]]+)\]\((https?:[^\s)]+)\)/g, (_, words: string, url: string) => link(words, url))
  .replace(/<img\b[^<>]*>/gi, '(picture)')
  .replace(/<sup>(-?\d+)<\/sup>/gi, '^$1')
  .replace(/<\/?(?:del|s)>/gi, '~~')
  .replace(/<\/t[dh]>/gi, ' ')
  .replace(/<br\s*\/?>|\s*<\/(?:p|li|h[1-6]|blockquote|div|tr)>/gi, '\n')
  .replace(/<li\b[^<>]*>/gi, '<p>• ')
  .replace(/([^\n])<(?:p|ul|ol|h[1-6]|blockquote|div|table)\b[^<>]*>/gi, '$1\n')
  // Only tags iNaturalist lets through, and never a letter with a space or a sign after it, as in "a<b and c>d".
  .replace(/<\/?(?:a|p|b|i|u|em|strong|small|s|del|ins|sub|sup|ul|ol|h[1-6]|blockquote|div|span|pre|code|cite|abbr|hr|table|thead|tbody|tr|td|th|iframe)(?:\s+[\w-]+=[^<>]*)?\s*\/?>/gi, '')
  .replace(/&(amp|lt|gt|quot|#39|nbsp);/g, (whole, name: string) => ENTITY[name] ?? whole)
  .trim();
