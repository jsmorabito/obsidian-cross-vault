import { Notice } from 'obsidian';
import type CrossVaultPlugin from '../main';
import type { VaultInfo } from '../files';

/** Says where a file went and offers to open it; nothing switches vaults by itself. */
export function announce(plugin: CrossVaultPlugin, vault: VaultInfo, path: string, verb: string, warnings: string[] = []): void {
	const message = createFragment((fragment) => {
		fragment.createDiv({ text: `${verb} ${path} in ${vault.name}` });
		for (const warning of warnings) fragment.createDiv({ text: warning });
		fragment.createEl('a', { text: `Open in ${vault.name}`, href: '#' }).addEventListener('click', (event) => {
			event.preventDefault();
			plugin.open(vault, path);
		});
	});
	new Notice(message, 10000);
}
