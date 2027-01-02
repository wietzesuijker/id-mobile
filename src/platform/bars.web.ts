const painted: HTMLMetaElement[] = [];

/** Browsers colour their own bars after the page: Safari by its background, others by this tag. Returns how to undo it. */
export function paintBars(colour: string) {
  const meta = document.createElement('meta');
  meta.name = 'theme-color';
  meta.content = colour;
  painted.push(meta);
  show();
  return () => {
    painted.splice(painted.indexOf(meta), 1);
    meta.remove();
    show();
  };
}

/** Without a colour of its own, a screen stands on the one in public/index.html. */
function show() {
  const top = painted.at(-1);
  // The first tag that applies counts.
  if (top) document.head.prepend(top);
  for (const root of [document.documentElement, document.body]) root.style.backgroundColor = top?.content ?? '';
}
