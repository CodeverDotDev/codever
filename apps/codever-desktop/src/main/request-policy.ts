import { APP_ORIGIN } from './app-protocol';

/**
 * Only the app's own files, and images contained in a note, may be loaded.
 * data: and blob: images are part of the page itself and need no network.
 */
export function isAllowedRequest(url: string, resourceType: string): boolean {
  if (url.startsWith(`${APP_ORIGIN}/`)) {
    return true;
  }
  return resourceType === 'image' && /^(data|blob):/.test(url);
}

/**
 * Links the system may open in its default browser or mail app. Others are
 * refused: file: could start a program, and smb: could connect to a server.
 */
export function isExternalLink(url: string): boolean {
  try {
    return ['http:', 'https:', 'mailto:'].includes(new URL(url).protocol);
  } catch {
    return false;
  }
}
