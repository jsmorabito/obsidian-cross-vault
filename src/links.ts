// Markdown links that open a note in another vault.
import type { VaultInfo } from './files';

/**
 * The vault's folder name, which works on every device it has that name on.
 * Its id only when another vault, or the current one, shares the name.
 */
export function vaultKey(vault: VaultInfo, all: VaultInfo[], currentName: string): string {
	const folder = (path: string): string => path.replace(/[\\/]+$/, '').split(/[\\/]/).pop() ?? path;
	const name = folder(vault.path);
	return name === currentName || all.some((other) => other.id !== vault.id && folder(other.path) === name) ? vault.id : name;
}

// Brackets and parentheses would end a Markdown link early.
const encode = (text: string): string => encodeURIComponent(text).replace(/\(/g, '%28').replace(/\)/g, '%29');

export function crossVaultLink(vaultKey: string, path: string, title: string): string {
	return `[${title.replace(/[\\[\]]/g, '\\$&')}](obsidian://open?vault=${encode(vaultKey)}&file=${encode(path)})`;
}

export const titleOf = (path: string): string => path.slice(path.lastIndexOf('/') + 1).replace(/\.md$/i, '');

/** What stays behind when a note moves: its aliases, so links by alias still resolve, and where it went. */
export function movedStub(link: string, vaultName: string, aliases: string[]): string {
	const frontmatter = aliases.length ? `---\naliases:\n${aliases.map((alias) => `  - ${JSON.stringify(alias)}`).join('\n')}\n---\n\n` : '';
	return `${frontmatter}Moved to ${vaultName}: ${link}\n`;
}
