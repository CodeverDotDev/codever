# Vault format, version 1

How Codever Vault stores notes on disk. With this description and the
passphrase or recovery key, a vault can be read without the app.

## Files

```
vault.json          vault ID, passphrase and recovery key data
device.json         this computer's copy of the vault key
notes/<id>.json     one file per note
drafts/<id>.json    unsaved changes of a note
backup.json         date of the last backup
```

- All files are UTF-8 JSON. Binary data is Base64 with padding (RFC 4648).
- IDs are random UUIDs in lowercase.
- A file is replaced by writing `.<name>.<random>.tmp` next to it and renaming
  that. Leftovers of an interrupted write are deleted when the vault opens.

## Encryption

Everything is encrypted with XChaCha20-Poly1305 (IETF), with 256-bit keys, as
in libsodium's `crypto_aead_xchacha20poly1305_ietf_encrypt`. An encrypted
value is:

```
Base64( nonce (24 random bytes) + encrypted data + tag (16 bytes) )
```

Each value is bound to its place by "associated data". It is not stored, but
decrypting fails unless it is the same. It is the UTF-8 text of a JSON array
without spaces:

| Value | Associated data |
|---|---|
| vault key, by passphrase | `["codever-vault/vault-key",1,"<vaultId>","passphrase"]` |
| vault key, by recovery key | `["codever-vault/vault-key",1,"<vaultId>","recovery-key"]` |
| title and tags of a note | `["codever-vault/note",1,"<vaultId>","<id>",<revision>,"meta"]` |
| rest of a note | `["codever-vault/note",1,"<vaultId>","<id>",<revision>,"body"]` |
| draft | `["codever-vault/draft",1,"<vaultId>","<id>",<noteRevision>]` |
| list of a backup's contents | `["codever-vault/backup",1,"<vaultId>"]` |

The `1` is the format version.

## Keys

The **vault key** is 32 random bytes. It encrypts all notes and never changes.
It is stored only in encrypted copies:

```
passphrase --Argon2id--> key A --> copy in vault.json
recovery key --hash----> key B --> copy in vault.json
Keychain ------------------------> copy in device.json
```

**Key A** is `crypto_pwhash` with Argon2id version 1.3 and 32 bytes of output.
Its input is the passphrase in Unicode form NFKC, as UTF-8. Salt (16 bytes),
passes and memory are in `vault.json`. The app accepts 2 to 10 passes and 64
to 1024 MiB.

**Key B** is BLAKE2b (`crypto_generichash`) with 32 bytes of output, the text
`codever-vault/recovery-key/wrap` as message and the recovery key's 32 bytes
as key.

The **recovery key** is 32 random bytes and a 3-byte checksum, written as 56
characters in groups of four. The characters are Crockford's Base32
(`0123456789ABCDEFGHJKMNPQRSTVWXYZ`), highest bits first. The checksum is the
start of the 32-byte BLAKE2b hash of the 32 bytes, with
`codever-vault/recovery-key/checksum` as key. When reading, case, spaces and
dashes are ignored, `O` counts as `0`, and `I` and `L` as `1`.

## vault.json

```json
{
  "formatVersion": 1,
  "vaultId": "<uuid>",
  "passphrase": {
    "keyDerivation": {
      "algorithm": "argon2id",
      "passes": 3,
      "memoryMiB": 256,
      "salt": "<Base64>"
    },
    "vaultKey": "<encrypted vault key>"
  },
  "recoveryKey": { "vaultKey": "<encrypted vault key>" }
}
```

`passphrase` and `recoveryKey` are missing until the user sets them up, and
independent of each other.

## device.json

```json
{
  "formatVersion": 1,
  "appLock": false,
  "lockAfterMinutes": 5,
  "vaultKey": "<protected by the system>"
}
```

`vaultKey` is the result of Electron's `safeStorage` for the text
`{"vaultId":"<uuid>","key":"<Base64 of the vault key>"}`. Only the app on this
computer can read it. While the app lock is on, it is missing. This file is
never part of a backup.

If the file is missing or damaged and `vault.json` has a passphrase, the app
lock counts as on. The next unlock then writes the file again, without a key.

`lockAfterMinutes` is 1, 5, 15 or 60, and used only while the app lock is on.
It is missing until the user changes it, which means 5.

## notes/&lt;id&gt;.json

```json
{
  "formatVersion": 1,
  "id": "<uuid>",
  "revision": 1,
  "deleted": false,
  "meta": "<encrypted JSON>",
  "body": "<encrypted JSON>"
}
```

- `revision` starts at 1 and goes up by one with every change. Both parts are
  encrypted again each time.
- `meta` contains `title`, `tags`, `createdAt` and `updatedAt`. Dates are ISO
  8601 in UTC.
- `body` contains `content` and `contentType` (`markdown`), and if used
  `copyableFields` (a list of `label` and `value`), `reference` and
  `sourceFileName`.
- The `contentType` `notebook`, with the raw `.ipynb` text in
  `notebookContent` and the text of its cells in `content`, is reserved. The
  app does not write such notes. It shows and searches only their `content`,
  and does not change them.
- For a deleted note, `deleted` is `true`, and `meta` and `body` are missing.

Readable without a key are the number of notes, their approximate size,
revisions and file dates. The deleted flag and an old but complete version of
a file are not detected as changes made outside the app.

## drafts/&lt;id&gt;.json

```json
{
  "formatVersion": 1,
  "id": "<uuid>",
  "noteRevision": 1,
  "draft": "<encrypted JSON>"
}
```

- `id` is the ID of the note. A new note keeps the ID of its draft when it is
  saved.
- `noteRevision` is the revision of the note that was being edited, or 0 for a
  new note. If the note has a higher revision, the draft is a leftover and is
  removed.
- `draft` contains `savedAt` and `note`, which has the fields of `body`, `id`,
  `title` and `tags`. It may be incomplete or break the limits of a note.

Drafts are never part of a backup. Before the app replaces or removes a draft
that it cannot read, it renames the file to
`<id>.unreadable-<random ID>.json`. Such files are ignored.

## backup.json

```json
{
  "formatVersion": 1,
  "lastBackupAt": "2026-12-28T10:00:00.000Z",
  "remindAfter": "2027-01-04T10:00:00.000Z"
}
```

Used only for the reminder, and never part of a backup. Both dates can be
missing, and so can the file. After a restore, `lastBackupAt` is the date of
the restored backup.

## Backup file

One file with a JSON object on each line:

```
{"formatVersion":1,"type":"codever-vault-backup","vault":{ vault.json }}
{"formatVersion":1,"id":"<uuid>","revision":1, ...}
{"formatVersion":1,"contents":"<encrypted JSON>"}
```

- The first line contains `vault.json`, so the passphrase and recovery key
  that were valid when the backup was made open it.
- Then follows one line per note, the same as `notes/<id>.json`. Deleted notes
  are included, and damaged ones are left out.
- `contents` in the last line has `createdAt` and `notes`, a list of `id`,
  `revision` and `deleted` of all notes in the order of the file. `skipped` is
  how many damaged notes were left out, and is missing in older backups. The app
  refuses a backup whose notes differ from this list, have a part that cannot be
  decrypted, or a `contentType` other than `markdown` and `notebook`.

Readable without a key is the same as in a vault, but not the date.

## Folders of a restore

A restore writes `vault.restoring` next to the folder `vault`, renames it to
`vault.restored` once it is complete, renames the old vault to
`vault.previous-<time>`, and then `vault.restored` to `vault`. After a crash,
the next start finishes this if there is no `vault`, and otherwise removes the
two unfinished folders. The app never deletes a `vault.previous-<time>`.

## Versions

The app refuses a vault whose `formatVersion` in `vault.json` is higher than it
knows, and changes nothing, also not the folders of an unfinished restore. A
future version must therefore raise that number before it writes the first file
in a new format.

## Sample

[`sample-vault`](sample-vault) contains a Markdown note, a note of the
reserved type `notebook` and a deleted note. It has no `device.json`, since
that would work on one computer only. Its credentials are public, so never
use them for a real vault:

- Passphrase: `sample passphrase`
- Recovery key:
  `5FH4-Q6P0-DEEG-5BZT-K1D5-3X10-MA4N-2V42-TC1Y-TKX0-V1F3-1C06-NQHX-07SF`

[`sample.codever-backup`](sample.codever-backup) is a backup of it with the
same credentials.

`test/sample-vault.test.ts` opens both. They must never be created again: they
prove that existing vaults and backups stay readable.
