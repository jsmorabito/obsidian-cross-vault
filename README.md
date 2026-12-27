# Cross Vault

An Obsidian plugin for working with your other vaults without leaving the one you're in. Desktop only.

## Features

**Search other vaults**
Run **Search other vaults** to search titles, aliases, paths and note contents. Picking a result opens it in its own vault.

**Create note in another vault**
Run **Create note in another vault**, then pick the vault, title and folder. The folder starts at that vault's default location for new notes. An existing note is never overwritten. A notice gives you a link to the new note, and you stay in your current vault until you click it.

**Typed notes**
If the other vault uses [Note Types](https://github.com/jsmorabito/obsidian-note-types), pick one of its types to use its template, save folder and fields.

Some things differ from creating the note inside that vault:

- The only Templater command filled in is `<% tp.file.title %>`. Others stay as text and you get a warning.
- Types that save next to the current file save to the vault root instead.

## File access

Obsidian's plugin API only covers the open vault, so this plugin uses the file system directly. It:

- reads Obsidian's list of your vaults (`obsidian.json`)
- reads Markdown files and settings in the vaults you include
- creates new notes, and any missing folders for them, in the vault you choose

It makes no network requests. Under the plugin's settings you can leave vaults out or turn off content search.

## Installation

Download `main.js` and `manifest.json` from the [latest release](https://github.com/jsmorabito/obsidian-cross-vault/releases/latest) into `<Vault>/.obsidian/plugins/cross-vault/`, reload Obsidian, and enable **Cross Vault** under Settings → Community plugins.

## Development

`npm run dev` watches for changes. `npm test` and `npm run lint` check them.

## License

[MIT](LICENSE)
