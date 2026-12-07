import {
  DEFAULT_PROFILE_IMAGE,
  profileImageOrDefault,
} from './profile-image';

describe('profileImageOrDefault', () => {
  it('returns the uploaded picture when set', () => {
    const url =
      'https://s3.eu-central-1.amazonaws.com/bookmarks.dev/user-profile-images/x.png';
    expect(profileImageOrDefault(url)).toBe(url);
  });

  it('returns the local default when empty', () => {
    expect(profileImageOrDefault('')).toBe(DEFAULT_PROFILE_IMAGE);
  });

  it('returns the local default when undefined or null', () => {
    expect(profileImageOrDefault(undefined)).toBe(DEFAULT_PROFILE_IMAGE);
    expect(profileImageOrDefault(null)).toBe(DEFAULT_PROFILE_IMAGE);
  });
});
