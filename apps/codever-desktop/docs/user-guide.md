# Codever Vault user guide

Codever Vault is a Mac app for notes that nobody else should read. It encrypts
them on your computer, needs no account, and sends nothing over the network.

> **Preview for developers.** The app has no developer signature yet. Without it,
> macOS lets other programs that run under your account, such as malware or a bad
> npm package, add their own code to the app when they start it, and that code
> can read your notes. The vault still protects your notes much better than plain
> text files. If you use it for real notes, turn on the app lock, make a backup,
> and leave out anything that would do serious harm in the wrong hands.

- [What belongs where](#what-belongs-where)
- [Install the app](#install-the-app)
- [Write your first note](#write-your-first-note)
- [Make a backup](#make-a-backup)
- [Decide on the app lock](#decide-on-the-app-lock)
- [Restore a backup](#restore-a-backup)
- [If you cannot open the vault](#if-you-cannot-open-the-vault)
- [What is protected, and what is not](#what-is-protected-and-what-is-not)
- [Copying, importing and exporting](#copying-importing-and-exporting)
- [Update or remove the app](#update-or-remove-the-app)

## What belongs where

| What | Where | Why |
|---|---|---|
| Recovery codes, account details, private documents as text | Codever Vault | encrypted, and only on your computer |
| Code snippets, how-tos and all other notes | [codever.dev](https://www.codever.dev) | you can read, search and share them in any browser |
| Passwords | a password manager | it fills them in, and checks that you are on the right website |

The vault takes Markdown text. It cannot store Jupyter notebooks or other files.

## Install the app

You need a Mac with macOS 13 or newer. There is no download yet, so you build
the app from its source code. This needs Git and Node.js 22.

1. Get the source code and build the app:

   ```bash
   git clone https://github.com/CodeverDotDev/codever.git
   cd codever/apps/codever-ui && npm install
   cd ../codever-desktop && npm install
   npm run package
   ```

2. Open the new folder in `out`. Its name starts with "Codever Vault-darwin".
3. Drag **Codever Vault** into your Applications folder and open it.

If macOS asks whether Codever Vault may use the Keychain, allow it. The Keychain
is where macOS keeps keys and passwords, and it holds the key that opens your
vault. macOS can ask again after you build a new version.

The app creates an empty vault and opens it. You do not choose a passphrase yet.

**Turn on FileVault**, if it is off: System Settings > Privacy & Security >
FileVault. It encrypts the whole disk. macOS can move parts of the memory to the
disk, also of an open vault, and only FileVault protects those.

## Write your first note

1. Under **Notes**, choose **New note**.
2. Enter a title and the content. Tags are optional.
3. For values you often copy, such as a customer number or an IBAN, choose
   **Add a field**. You can then copy them with one click.
4. Choose **Save**.

Put sensitive details into the content or the copyable fields, not into the title
or tags. All of it is encrypted on your computer. But if you sync notes in a
future version, titles and tags will be readable online.

While you type, the app keeps unsaved changes as an encrypted draft. After a
crash or a restart, choose **Continue editing** to go on.

Deleting a note cannot be undone. Backups you made earlier still contain it.

## Make a backup

**Until you make a backup, your notes exist only on this Mac.** If it is lost or
breaks, so are your notes. A copy of the app's files, for example by Time
Machine, is not enough: without a passphrase, only this Mac's Keychain can open
them.

1. Under **Backup**, choose **Create a backup**.
2. The first time, choose a passphrase with at least 12 characters. Several
   random words are easier to remember than a short one with special characters.
3. You then see your **recovery key**. It opens the vault if you forget the
   passphrase. Print it or write it down, and choose **I have saved it**.
4. Enter the part of the recovery key that the app asks for, and choose
   **Finish**.
5. Save the file, which ends in `.codever-backup`, on another disk or computer.

Keep in mind:

- **Codever cannot reset the passphrase or the recovery key.** If you lose both,
  nobody can open your backups.
- Do not keep the recovery key only on this Mac, or next to the backup. Anyone
  who has both can read your notes. **Save as a text file** writes the key in
  readable form, so delete that file once you have printed it.
- A backup opens with the passphrase and recovery key you had when you made it.
  Changing them later does not change older backups. If someone knows your old
  passphrase, delete the backups made with it.
- Unsaved changes are not in the backup.
- The app reminds you if notes have changed and your last backup is older than
  30 days.

Try restoring a backup once, before you need it.

## Decide on the app lock

Without the app lock, the vault opens by itself when you start the app. With it,
the vault opens only with your passphrase or recovery key. It locks when you quit
the app, when your Mac sleeps or its screen locks, and after 5 minutes without
input. You can change this time.

Turn it on if other people use your Mac while you are logged in, or if a note
would do serious harm in the wrong hands.

1. Under **Security**, choose **Turn on the app lock**.
2. Enter your passphrase. If you have none yet, the app sets it up with you, as
   for the first backup.
3. Confirm the question with **Turn on**.

**Lock now** locks the vault at once.

> **With the app lock on, losing both the passphrase and the recovery key means
> losing your notes.**

**The app lock does not protect older copies.** Copies of the app's files from
before you turned it on, such as those of Time Machine, still have this Mac's
copy of the key. Together with this Mac's Keychain, they open without the
passphrase. The app cannot reach these copies. If this matters to you, delete
them yourself. Backups you made in the app do not contain this copy of the key.
They keep opening with the passphrase and recovery key from when you made them.

## Restore a backup

This works on the same Mac or a new one.

1. Install and open the app.
2. Under **Backup**, choose **Restore a backup**, and then **Choose a file**.
3. Enter the passphrase that was valid when you made the backup. To use the
   recovery key instead, choose **Forgot your passphrase?**.
4. Choose **Check the backup**. The app checks every note and shows the date and
   the number of notes. Nothing has changed so far.
5. Choose **Replace the vault**.
6. If you used the recovery key, choose a new passphrase.

The notes and unsaved changes in the current vault are replaced. The app does not
delete the old vault, but keeps it in a folder of its own. **Show in Finder**
under **Backup** takes you there. Once you are sure that you do not need it,
delete the folder whose name starts with `vault.previous`.

The app lock stays as it was on this Mac. On a new Mac it is off, so turn it on
again if you want it.

<details>
<summary>Go back to the vault from before a restore</summary>

1. Quit the app.
2. In the Finder, choose Go > Go to Folder, and enter
   `~/Library/Application Support/Codever Vault`.
3. Rename `vault` to something else, for example `vault-restored`.
4. Rename the folder that starts with `vault.previous` to `vault`.
5. Open the app. If the app lock is on, enter the passphrase from before the
   restore.

</details>

## If you cannot open the vault

| What happened | What to do |
|---|---|
| You forgot the passphrase, and the app lock is on | On the lock screen, choose **Forgot your passphrase?**, enter the recovery key and choose a new passphrase. |
| You forgot the passphrase, and the app lock is off | Under **Security**, choose **Change the passphrase**. You do not need the old one. Then make a new backup, since older ones still need the old passphrase or the recovery key. |
| You lost the recovery key | Under **Security**, choose **Replace the recovery key**. Then make a new backup. |
| You lost both, and the app lock is on | The notes cannot be recovered. |
| The app says that the key is not in the Keychain | Choose **Try the Keychain again** and allow access. If that does not help, enter your passphrase or restore a backup. |
| The vault is damaged | Choose **Restore a backup** on the same screen. |
| Single notes cannot be read | All other notes still work. An older backup may still have the damaged ones. |

## What is protected, and what is not

| Who could read your notes? | App lock off | App lock on |
|---|---|---|
| Someone with your switched-off Mac or its disk | Only with your Mac's login password | Only with your passphrase or recovery key |
| Someone at your Mac while you are logged in | **Yes** | Not while the vault is locked |
| Other programs on your Mac | The files are encrypted, and macOS asks you before it gives them the key | The Keychain has no key to give |
| Malware, or an AI agent that controls your screen | **Yes** | **Yes**, once you unlock the vault |
| Someone who has a backup file | Only with its passphrase or recovery key | The same |
| Codever | No, the app sends nothing | The same |

The table is about the signed app. The preview is weaker, as the note at the top
says.

Also not protected:

- **What the files reveal.** Anyone who has them can see how many notes you have,
  roughly how long they are, and when the files changed.
- **A weak passphrase.** Someone with a copy of the files or a backup can try as
  many passphrases as they like. The app makes each try slow, but a passphrase
  that is easy to guess stays easy to guess.
- **Copies from before a change.** A new passphrase or recovery key does not
  change older backups and copies.
- **What leaves the app.** This is the topic of the next section.

## Copying, importing and exporting

**Copying.** Text you copy with a copy button is removed from the clipboard after
60 seconds, and when the vault locks or the app quits. This does not cover:

- the history of the clipboard, in macOS or in a clipboard manager. **The app
  does not clear it.** Exclude Codever Vault in your clipboard manager if it can
  do that, or delete the entry there
- text you copy with Cmd+C
- programs that read the clipboard before it is cleared

**Importing.** **Import a file** makes a note from a Markdown file. The original
stays where it is and stays readable. Delete it, and empty the Trash, if it
should not be there anymore. Older copies, for example in Time Machine, remain.

**Exporting.** **Export notes** under **Backup** writes all notes as normal files
that other programs can open. **They are not encrypted.** Do not save them in a
folder that is synced or shared, and delete them when you are done. An export is
not a backup: the app cannot restore it.

**Links and images.** The app loads nothing from the web. Images from the web
appear as links. A link opens in your browser only when you click it or press
Enter on it, and the website then knows that you opened it.

## Update or remove the app

The app does not look for updates itself. **Check for Updates…** in the menu
opens the download page in your browser. Until there are downloads, get the
latest source code with `git pull` and build the app again. Make a backup first.

Moving the app to the Trash does not delete your notes. They stay, encrypted, in
`~/Library/Application Support/Codever Vault`. Delete this folder only if you do
not need the notes anymore, or have a backup that you have tried.
