import DOMPurify from 'dompurify';

/** Images that are part of the note itself. */
const EMBEDDED = /^(data|blob):/i;
const MEDIA = 'img, video, audio';
/** Attributes with which other elements load something, such as <source>. */
const LOADING = ['src', 'srcset', 'poster', 'background', 'data'];
/** SVG elements that load what their "href" says. In <a>, it is only a link. */
const SVG_LOADING = 'image, feImage, use';

function createLink(address: string): HTMLAnchorElement {
  const link = document.createElement('a');
  link.href = address;
  link.textContent = address;
  return link;
}

/** Returns the address on the web, or undefined for anything else. */
function webAddress(source: string): string | undefined {
  // "//host/image.png" uses the protocol of the page, which is app: here.
  const address = source.startsWith('//') ? `https:${source}` : source;
  return /^https?:\/\//i.test(address) ? address : undefined;
}

/**
 * Backgrounds and other rare ways to show an image. They only lose the address,
 * since a link has no place in most of them, for example inside a drawing.
 */
function removeRemoteSources(node: Element): void {
  const names = node.matches(SVG_LOADING)
    ? [...LOADING, 'href', 'xlink:href']
    : LOADING;
  for (const name of names) {
    const value = node.getAttribute(name)?.trim();
    // "#name" is a part of the same drawing.
    if (value && !EMBEDDED.test(value) && !value.startsWith('#')) {
      node.removeAttribute(name);
    }
  }
}

/** Formulas need "style", but no images in it. CSS can hide "url" with "\". */
function removeRemoteStyle(node: Element): void {
  if (/url\(|image-set\(|\\/i.test(node.getAttribute('style') ?? '')) {
    node.removeAttribute('style');
  }
}

function keepInsideApp(node: Node): void {
  // Text and comments are nodes as well.
  if (!(node instanceof Element)) {
    return;
  }
  if (node.matches('style')) {
    // Its rules would apply to the whole window. A note could hide the buttons of
    // the app, or make itself look like the screen that asks for a passphrase.
    // Formulas do not need it, they use "style" attributes.
    node.remove();
    return;
  }
  if (node.matches('a[href]')) {
    // DOMPurify removes "target". With it, a click asks for a new window, which
    // the main process turns into opening the browser. Without it, the page
    // would start to leave the app and have to be stopped.
    node.setAttribute('target', '_blank');
    node.setAttribute('rel', 'noopener noreferrer');
  }
  removeRemoteStyle(node);
  if (!node.matches(MEDIA)) {
    removeRemoteSources(node);
    return;
  }
  // Other addresses for the same image, for example for larger screens.
  node.removeAttribute('srcset');
  node.removeAttribute('poster');
  const source =
    node.getAttribute('src') ??
    node.querySelector('source')?.getAttribute('src') ??
    '';
  if (node.matches('img') && EMBEDDED.test(source.trim())) {
    return;
  }
  const address = webAddress(source.trim());
  const name = node.getAttribute('alt') || 'Image';
  const outerLink = node.closest('a');
  if (address && outerLink) {
    // HTML allows no link inside a link, so it goes behind the outer one.
    outerLink.after(' ', createLink(address));
    node.replaceWith(name);
  } else if (address) {
    node.replaceWith(createLink(address));
  } else {
    // A path next to the original file, which the app does not know.
    node.replaceWith(source ? `${name} (${source})` : name);
  }
}

/**
 * Changes how DOMPurify cleans notes.
 *
 * It removes <style>, and shows images from the web as links to their address.
 * Loading one would tell its server that the note was opened, and when.
 *
 * DOMPurify removes scripts from all Markdown before it reaches the page. A
 * "hook" is called for each element on the way. At this point the
 * image is not part of the page yet, so nothing tries to load it. Even without
 * this, the main process would block the request, but the user would only see
 * a broken image.
 */
export function keepNotesInsideApp(): void {
  DOMPurify.removeHook('afterSanitizeAttributes', keepInsideApp);
  DOMPurify.addHook('afterSanitizeAttributes', keepInsideApp);
}
