/*
 * File names for the readable export. A title can contain anything, but a file
 * name cannot: "/" would lead to another folder, and "../" even out of the
 * export. The names also work on Windows, since an export may be copied there.
 */
import sodium from 'libsodium-wrappers-sumo';

// Leaves space for a number and the ending: most systems allow 255 bytes.
const MAX_BYTES = 200;
// Not allowed on macOS or Windows.
const FORBIDDEN = /[/\\:*?"<>|]/g;
// Control characters, half characters, and those that reverse the direction of
// text, which can make a name look like another one.
const INVISIBLE = /[\p{Cc}\p{Cs}\u200e\u200f\u202a-\u202e\u2066-\u2069]/gu;
// Names of devices on Windows, also with an ending such as "con.md".
const RESERVED = /^(con|prn|aux|nul|com\d|lpt\d)(\..*)?$/i;

/** In UTF-8, where a letter takes 1 to 4 bytes. */
const byteLength = (text: string): number => sodium.from_string(text).length;

/** Turns a title into a name without an ending. It can be used by others. */
export function toFileName(title: string): string {
  let name = '';
  // Goes through whole characters, so that none is cut in half.
  for (const character of title
    .normalize('NFC')
    .replace(/\s+/g, ' ')
    .replace(INVISIBLE, '')
    .replace(FORBIDDEN, '-')
    // A dot at the start would hide the file. Windows drops them at the end.
    .replace(/^[. ]+/, '')) {
    if (byteLength(name + character) > MAX_BYTES) {
      break;
    }
    name += character;
  }
  name = name.replace(/[. ]+$/, '');
  if (!name) {
    return 'Untitled note';
  }
  return RESERVED.test(name) ? `_${name}` : name;
}

/** Gives every file its own name: "Bank.md", "Bank (2).md", ... */
export class FileNames {
  private readonly used = new Set<string>();

  create(title: string, ending: string): string {
    const name = toFileName(title);
    for (let number = 1; ; number++) {
      const file = `${name}${number > 1 ? ` (${number})` : ''}${ending}`;
      // Most Macs treat "bank.md" and "Bank.md" as the same file.
      const key = file.toLowerCase();
      if (!this.used.has(key)) {
        this.used.add(key);
        return file;
      }
    }
  }
}
