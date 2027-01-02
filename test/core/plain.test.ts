import { expect, test } from '@jest/globals';
import { plain } from '../../src/core/plain';

test.each([
  ['a link keeps its words and its address', 'See <a href="https://x.org/a?b=1&amp;c=2" rel="nofollow">this key</a>.', 'See this key (https://x.org/a?b=1&c=2).'],
  ['a link that shows its address says it once', '<a href="https://x.org">https://x.org</a>', 'https://x.org'],
  ['a Markdown link reads the same way', 'See [this key](https://x.org/a).', 'See this key (https://x.org/a).'],
  ['line breaks and blocks start new lines', '<p>One</p><p>Two<br>Three<br/>Four</p>', 'One\nTwo\nThree\nFour'],
  ['a list keeps its items apart', '<ul><li>wing</li><li>leg</li></ul>', '• wing\n• leg'],
  ['a link without quotes keeps its address', '<a href=https://x.org/k>key</a>', 'key (https://x.org/k)'],
  ['an address that differs by its last slash is said once', '<a href="https://x.org">https://x.org/</a>', 'https://x.org'],
  ['a block or a list starts a new line after text', 'Look at<p>the legs</p>Keys:<ul><li>a</li></ul>', 'Look at\nthe legs\nKeys:\n• a'],
  ['cells of a table stay apart', '<tr><td>a</td><td>b</td></tr>', 'a b'],
  ['a power stays a power', '10<sup>5</sup> m<sup>-2</sup>, the 1<sup>st</sup>', '10^5 m^-2, the 1st'],
  ['struck out words are marked', 'it is <del>not</del> this, <s>nor</s> that', 'it is ~~not~~ this, ~~nor~~ that'],
  ['a picture is named', 'Look: <img src="https://x.org/a.jpg">', 'Look: (picture)'],
  ['bold and italic letters lose only their tags', '<b>Apis</b> <em>mellifera</em>', 'Apis mellifera'],
  ['what only looks like a tag stays', 'wings <5 mm, a<b and c>d, &lt;b&gt;', 'wings <5 mm, a<b and c>d, <b>'],
  ['a sum with letters that are also tags stays', '0.01<p and n>30, (0.01 <p-value> 0.05), 3<li and 4>x', '0.01<p and n>30, (0.01 <p-value> 0.05), 3<li and 4>x'],
  ['a paragraph with attributes is still a paragraph', 'One<p align="left" dir=ltr>Two</p>', 'One\nTwo'],
  ['a power keeps its sign and its decimals', '10<sup>3.5</sup>, 10<sup>−2</sup>', '10^3.5, 10^−2'],
  ['bold words inside a link stay in it', '<a title="a key" href="https://x.org/k"><b>this</b> key</a>', 'this key (https://x.org/k)'],
  ['a slightly broken tag is still a tag', '<a href="https://x.org", target="_blank">key</a> <a href="https://y.org"">two</a> <img src="a.jpg"alt="b" width = "300">', 'key (https://x.org) two (https://y.org) (picture)'],
  ['a link keeps its address when its attributes touch', '<a rel="nofollow"href="https://x.org/k">key</a>', 'key (https://x.org/k)'],
  ['a link keeps its address when a title speaks of one', '<a title="a href=x" href="https://x.org/k">key</a>', 'key (https://x.org/k)'],
  ['a block inside a link or raised text cuts nothing', 'see     <a href="https://u.org"><p>key</p></a> m    <sup><p>1234</sup>', 'see\nkey\n (https://u.org) m\n1234'],
  ['indents between blocks leave no blank lines of their own', '<ul>\n  <li>\n    a\n  </li>\n</ul>', '• \n    a'],
  ['plain text stays as it was', 'Two lines\n\nand * a star', 'Two lines\n\nand * a star'],
])('%s', (_name, from, to) => expect(plain(from)).toBe(to));

test('a long comment made to be slow still reads at once', () => {
  const start = performance.now();
  for (const part of ['<a href="x', '<a href=x>', '<b x=', '[', '<p', '<del>', '<p>x', '<sup>1</sup>', '[a](https:b', '<a b="', '<a b = "x']) plain(part.repeat(Math.ceil(16_000 / part.length)));
  for (const part of ['href=', ' href=', ' x=y', ' x', ' ', "='", 'x', "x='", 'x ="']) {
    const many = part.repeat(Math.ceil(16_000 / part.length));
    plain(`<a ${many}`);
    plain(`<a y="${many.replaceAll('"', "'")}">`);
  }
  plain(`${' '.repeat(16_000)}x${'<p>'.repeat(5_000)}`);
  expect(performance.now() - start).toBeLessThan(3_000);
});
