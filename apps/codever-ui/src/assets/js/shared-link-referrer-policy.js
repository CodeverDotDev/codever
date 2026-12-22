// Shared URLs contain bearer tokens. Prevent browsers from sending those
// tokens to external sites through the Referer header before Angular loads.
// Loaded as a file, not inline, so the Content Security Policy can forbid
// inline scripts.
if (
  /^\/(?:public\/)?(?:bookmarks|notes|snippets)\/shared\/[^/]+(?:\/|$)/.test(
    window.location.pathname
  )
) {
  const referrerPolicy = document.createElement('meta');
  referrerPolicy.id = 'shared-resource-referrer-policy';
  referrerPolicy.name = 'referrer';
  referrerPolicy.content = 'no-referrer';
  document.head.appendChild(referrerPolicy);
}
