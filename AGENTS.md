# Cross Vault

Obsidian plugin: search and create notes in other vaults, on desktop and iPhone.

- `npm run build`, `npm run lint`, `npm test`.
- Other vaults are reached through the `Files` interface (`src/files.ts`): Node on desktop (`src/desktop.ts`), Capacitor on phones (`src/mobile.ts`). Never overwrite or delete a file in another vault.
- Phones have no Node. Only `src/desktop.ts` and `src/vaults.ts` may import it, and `main.ts` must load `desktop.ts` with a lazy `require`.
- `src/note-types.ts` follows how Note Types builds a note (`createNote` in obsidian-objects), but deliberately differs: frontmatter edits (`src/frontmatter.ts`) stay in the frontmatter and quote values, and dates are local.
