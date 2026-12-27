# Cross Vault

Obsidian plugin (desktop only): search and create notes in other vaults.

- `npm run build`, `npm run lint`, `npm test`.
- Other vaults are reached through Node's file system, since Obsidian's API only covers the open vault. Never overwrite or delete a file in another vault.
- Keep logic that doesn't import `obsidian` in `src/vaults.ts`, `src/search.ts`, `src/create.ts`, `src/frontmatter.ts` and `src/note-types.ts` so it stays testable in Node.
- `src/note-types.ts` follows how Note Types builds a note (`createNote` in obsidian-objects), but deliberately differs: frontmatter edits (`src/frontmatter.ts`) stay in the frontmatter and quote values, and dates are local.
