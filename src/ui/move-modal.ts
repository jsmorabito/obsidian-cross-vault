import { App, Modal, Notice, Setting, TextComponent, TextFileView, TFile } from 'obsidian';
import type CrossVaultPlugin from '../main';
import { defaultNoteFolder } from '../create';
import type { VaultInfo } from '../files';
import { copyToVault, sameBytes } from '../move';
import { announce } from './created-notice';

export class MoveModal extends Modal {
	private vault: VaultInfo;
	private folder = '';
	private folderInput: TextComponent | null = null;
	private loading: Promise<void> = Promise.resolve();
	private busy = false;
	private closed = false;

	constructor(app: App, private plugin: CrossVaultPlugin, private vaults: [VaultInfo, ...VaultInfo[]], private file: TFile) {
		super(app);
		this.vault = vaults[0];
	}

	onOpen(): void {
		this.setTitle(`Move "${this.file.name}" to another vault`);
		for (const warning of this.linkWarnings()) this.contentEl.createEl('p', { text: warning });
		new Setting(this.contentEl).setName('Vault').addDropdown((dropdown) => {
			for (const vault of this.vaults) dropdown.addOption(vault.id, vault.name);
			dropdown.onChange((id) => {
				this.vault = this.vaults.find((vault) => vault.id === id) ?? this.vault;
				this.loading = this.loadFolder();
			});
		});
		new Setting(this.contentEl).setName('Folder').setDesc('Leave empty for the vault root.').addText((text) => {
			this.folderInput = text;
			text.onChange((value) => { this.folder = value; });
		});
		const buttons = this.contentEl.createDiv({ cls: 'modal-button-container' });
		buttons.createEl('button', { text: 'Move', cls: 'mod-cta' }).addEventListener('click', () => void this.submit());
		buttons.createEl('button', { text: 'Cancel', cls: 'mod-cancel' }).addEventListener('click', () => this.close());
		this.loading = this.loadFolder();
	}

	onClose(): void {
		this.closed = true;
	}

	/** Writes out edits that an open editor hasn't saved yet. */
	private async saveOpenEditors(): Promise<void> {
		const saves: Promise<void>[] = [];
		this.app.workspace.iterateAllLeaves(({ view }) => {
			if (view instanceof TextFileView && view.file === this.file) saves.push(view.save());
		});
		await Promise.all(saves);
	}

	/** Moving one file leaves the links to and from it behind. */
	private linkWarnings(): string[] {
		const { resolvedLinks } = this.app.metadataCache;
		const incoming = Object.entries(resolvedLinks).filter(([source, targets]) => source !== this.file.path && this.file.path in targets).length;
		const outgoing = Object.keys(resolvedLinks[this.file.path] ?? {}).filter((target) => target !== this.file.path).length;
		const warnings: string[] = [];
		if (incoming) warnings.push(`Notes in this vault that link to it: ${incoming}. Those links will stop working.`);
		if (outgoing) warnings.push(`Files it links to or embeds: ${outgoing}. They stay in this vault.`);
		return warnings;
	}

	private async loadFolder(): Promise<void> {
		const vault = this.vault;
		const folder = await defaultNoteFolder(this.plugin.files, vault.path);
		if (vault !== this.vault) return;
		this.folder = folder;
		this.folderInput?.setValue(folder);
	}

	private async submit(): Promise<void> {
		if (this.busy) return;
		this.busy = true;
		try {
			await this.loading;
			const vault = this.vault;
			await this.saveOpenEditors();
			const data = await this.app.vault.readBinary(this.file);
			if (this.closed) return;
			const path = await copyToVault(this.plugin.files, vault.path, this.folder, this.file.name, data);
			// The original goes only if it still matches the copy and the user didn't back out.
			await this.saveOpenEditors();
			const unchanged = sameBytes(data, await this.app.vault.readBinary(this.file));
			if (this.closed || !unchanged) {
				const reason = this.closed ? 'the move was cancelled' : 'the file changed meanwhile';
				new Notice(`Copied ${path} to ${vault.name}, but ${reason}, so the original was kept.`, 10000);
				this.close();
				return;
			}
			this.close();
			// Follows the user's "Deleted files" setting.
			await this.app.fileManager.trashFile(this.file);
			announce(this.plugin, vault, path, 'Moved to');
		} catch (error) {
			new Notice(error instanceof Error ? error.message : String(error));
		} finally {
			this.busy = false;
		}
	}
}
