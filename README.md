# Cross Vault

An Obsidian plugin for working with your other vaults without leaving the one you're in. Works on desktop, and on iPhone with vaults stored on the device.

## Features

**Search other vaults**
Run **Search other vaults** to search titles, aliases, paths and note contents. Picking a result opens it in its own vault.

**Create note in another vault**
Run **Create note in another vault**, then pick the vault, title and folder. The folder starts at that vault's default location for new notes. An existing note is never overwritten. A notice gives you a link to the new note, and you stay in your current vault until you click it.

**Move a file to another vault**
With a file open, run **Move current file to another vault**, then pick the vault and folder. The original is removed only after the copy is confirmed, following your *Deleted files* setting. An existing file is never overwritten. Only that one file moves: links to it in this vault stop working, and files it embeds stay behind. The dialog tells you how many of each there are.

**Typed notes**
If the other vault uses [Note Types](https://github.com/jsmorabito/obsidian-note-types), pick one of its types to use its template, save folder and fields.

Some things differ from creating the note inside that vault:

- The only Templater command filled in is `<% tp.file.title %>`. Others stay as text and you get a warning.
- Types that save next to the current file save to the vault root instead.

## File access

Obsidian's plugin API only covers the open vault, so this plugin uses the file system directly: Node on desktop, and on iPhone the file access the Obsidian app is built on. The latter is undocumented, so an Obsidian update could break it. The plugin:

- finds your vaults from Obsidian's list (`obsidian.json`) on desktop, or the app's Documents folder on iPhone
- reads Markdown files and settings in the vaults you include
- creates new notes and moved files, and any missing folders for them, in the vault you choose

It makes no network requests. Under the plugin's settings you can leave vaults out or turn off content search.

Vaults stored in iCloud are not supported on iPhone, and Android is untested.

## Installation

Download `main.js` and `manifest.json` from the [latest release](https://github.com/jsmorabito/obsidian-cross-vault/releases/latest) into `<Vault>/.obsidian/plugins/cross-vault/`, reload Obsidian, and enable **Cross Vault** under Settings → Community plugins.

## Development

`npm run dev` watches for changes. `npm test` and `npm run lint` check them.

## License

[MIT](LICENSE)
