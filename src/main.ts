import { FileSystemAdapter, MarkdownView, Notice, Plugin } from 'obsidian';
import { readFileSync } from 'fs';
import { homedir } from 'os';
import { NoteIndex } from './search';
import { CrossVaultSettings, CrossVaultSettingTab, DEFAULT_SETTINGS } from './settings';
import { CreateModal } from './ui/create-modal';
import { SearchModal } from './ui/search-modal';
import { openUri, parseVaultList, VaultInfo, vaultListPath } from './vaults';

export default class CrossVaultPlugin extends Plugin {
	settings: CrossVaultSettings = DEFAULT_SETTINGS;
	index = new NoteIndex();

	async onload(): Promise<void> {
		this.settings = { ...DEFAULT_SETTINGS, ...((await this.loadData()) as Partial<CrossVaultSettings> | null) };
		this.addSettingTab(new CrossVaultSettingTab(this.app, this));

		this.addCommand({
			id: 'search',
			name: 'Search other vaults',
			callback: () => {
				if (this.requireVaults()) new SearchModal(this.app, this).open();
			},
		});
		this.addCommand({
			id: 'create-note',
			name: 'Create note in another vault',
			callback: () => {
				const vaults = this.requireVaults();
				if (!vaults) return;
				const selection = this.app.workspace.getActiveViewOfType(MarkdownView)?.editor.getSelection() ?? '';
				new CreateModal(this.app, this, vaults, selection.split('\n')[0]?.trim() ?? '').open();
			},
		});
	}

	allVaults(): VaultInfo[] {
		const adapter = this.app.vault.adapter;
		if (!(adapter instanceof FileSystemAdapter)) return [];
		try {
			const json = readFileSync(vaultListPath(process.platform, process.env, homedir()), 'utf8');
			return parseVaultList(json, adapter.getBasePath());
		} catch (error) {
			console.error('Cross Vault: could not read the vault list', error);
			return [];
		}
	}

	vaults(): VaultInfo[] {
		return this.allVaults().filter((vault) => !this.settings.excludedVaults.includes(vault.id));
	}

	open(vault: VaultInfo, path: string): void {
		window.open(openUri(vault.id, path));
	}

	private requireVaults(): [VaultInfo, ...VaultInfo[]] | null {
		const [first, ...rest] = this.vaults();
		if (first) return [first, ...rest];
		new Notice('No other vaults found. Check the Cross Vault settings.');
		return null;
	}
}
