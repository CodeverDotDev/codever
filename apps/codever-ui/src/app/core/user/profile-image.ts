/** Shown when a user has not uploaded a profile picture. Served by Codever. */
export const DEFAULT_PROFILE_IMAGE = 'assets/img/default-profile-picture.svg';

/** Absolute share image for profiles without a picture (crawlers need absolute URLs). */
export const DEFAULT_PROFILE_SHARE_IMAGE =
  'https://www.codever.dev/assets/img/og-image/codever-og-image.jpeg';

export function profileImageOrDefault(imageUrl?: string | null): string {
  return imageUrl || DEFAULT_PROFILE_IMAGE;
}
