import { App, getLinkpath, Modal, Notice, parseFrontMatterAliases, Setting, TextComponent, TextFileView, TFile } from 'obsidian';
import type CrossVaultPlugin from '../main';
import { AttachmentRef, attachmentFolder, copyAttachment, rewriteLinks } from '../attachments';
import { defaultNoteFolder, sanitizeFolder } from '../create';
import { joinPath, VaultInfo } from '../files';
import { movedStub } from '../links';
import { copyToVault, sameBytes } from '../move';
import { announce } from './created-notice';

export class MoveModal extends Modal {
	private vault: VaultInfo;
	private folder = '';
	private folderInput: TextComponent | null = null;
	private loading: Promise<void> = Promise.resolve();
	private busy = false;
	private closed = false;
	private takeAttachments = true;
	private leaveLink = false;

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
		const attachments = new Set(this.attachmentRefs().map((ref) => ref.path)).size;
		if (attachments) {
			new Setting(this.contentEl)
				.setName(`Move attachments (${attachments})`)
				.setDesc('Ones that other files here use are copied, and also kept in this vault.')
				.addToggle((toggle) => toggle.setValue(this.takeAttachments).onChange((value) => { this.takeAttachments = value; }));
		}
		if (this.file.extension === 'md') {
			new Setting(this.contentEl)
				.setName('Leave a link behind')
				.setDesc('Replaces this note with a link to its new place, so links to it here still lead there. Links to its headings or blocks will not.')
				.addToggle((toggle) => toggle.setValue(this.leaveLink).onChange((value) => { this.leaveLink = value; }));
		}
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

	/** What the move affects beyond the file itself. */
	private linkWarnings(): string[] {
		const { resolvedLinks } = this.app.metadataCache;
		const incoming = Object.entries(resolvedLinks).filter(([source, targets]) => source !== this.file.path && this.file.path in targets).length;
		const outgoing = Object.keys(resolvedLinks[this.file.path] ?? {}).filter((target) => target !== this.file.path && /\.(md|canvas|base)$/.test(target)).length;
		const warnings: string[] = [];
		if (incoming) warnings.push(`Notes in this vault that link to it: ${incoming}. Unless you leave a link behind, those links will stop working.`);
		if (outgoing) warnings.push(`Notes, canvases and bases it links to: ${outgoing}. They stay in this vault.`);
		return warnings;
	}

	/** Every link from `file` to something in this vault, with where it leads. */
	private refsFrom(file: TFile): { original: string; link: string; target: TFile }[] {
		const cache = this.app.metadataCache.getFileCache(file);
		return [...(cache?.embeds ?? []), ...(cache?.links ?? []), ...(cache?.frontmatterLinks ?? [])].flatMap(({ original, link }) => {
			const target = this.app.metadataCache.getFirstLinkpathDest(getLinkpath(link), file.path);
			return target ? [{ original, link, target }] : [];
		});
	}

	/** Links to files that aren't notes: images, PDFs and the like. */
	private attachmentRefs(): AttachmentRef[] {
		if (this.file.extension !== 'md') return [];
		return this.refsFrom(this.file)
			.filter(({ target }) => !['md', 'canvas', 'base'].includes(target.extension))
			.map(({ original, link, target }) => ({ original, link, path: target.path }));
	}

	/** Whether any other note or canvas here still points at `path`. */
	private async usedElsewhere(path: string): Promise<boolean> {
		for (const file of this.app.vault.getFiles()) {
			if (file === this.file) continue;
			if (file.extension === 'md') {
				if (this.app.metadataCache.resolvedLinks[file.path]?.[path]) return true;
				if (this.refsFrom(file).some(({ target }) => target.path === path)) return true;
			} else if (file.extension === 'canvas' || file.extension === 'base') {
				const text = await this.app.vault.cachedRead(file);
				if (text.includes(path.slice(path.lastIndexOf('/') + 1))) return true;
			}
		}
		return false;
	}

	/** Says what was left in the other vault when the attachments stayed here too. */
	private copiesLeft(vault: VaultInfo, count: number): string {
		return count ? `Attachments already copied to ${vault.name}: ${count}. The originals are still here.` : '';
	}

	/** Copies the note's attachments and returns the note with its links pointing at them. */
	private async copyAttachments(vault: VaultInfo, target: string, data: ArrayBuffer, copied: Map<string, ArrayBuffer>): Promise<ArrayBuffer> {
		const refs = this.attachmentRefs();
		if (!refs.length) return data;

		// Don't copy anything if the note itself has nowhere to go.
		const destination = joinPath(vault.path, ...sanitizeFolder(target), this.file.name);
		if (await this.plugin.files.stat(destination).then(() => true, () => false)) {
			throw new Error(`"${this.file.name}" already exists in that folder.`);
		}

		const folder = await attachmentFolder(this.plugin.files, vault.path, target);
		const moved = new Map<string, string>();
		for (const { path } of refs) {
			const file = this.app.vault.getFileByPath(path);
			if (!file || moved.has(path)) continue;
			const bytes = await this.app.vault.readBinary(file);
			moved.set(path, await copyAttachment(this.plugin.files, vault.path, folder, file.name, bytes));
			copied.set(path, bytes);
		}
		const text = new TextDecoder('utf-8', { ignoreBOM: true }).decode(data);
		return new TextEncoder().encode(rewriteLinks(text, refs, moved)).buffer;
	}

	/** Removes the original, or swaps it for a link to the copy. False if it was left as it is. */
	private async removeOriginal(vault: VaultInfo, path: string, data: ArrayBuffer, leaveLink: boolean): Promise<boolean> {
		if (!leaveLink || this.file.extension !== 'md') {
			// Follows the user's "Deleted files" setting.
			await this.app.fileManager.trashFile(this.file);
			return true;
		}
		const aliases = parseFrontMatterAliases(this.app.metadataCache.getFileCache(this.file)?.frontmatter ?? null) ?? [];
		const stub = movedStub(this.plugin.linkTo(vault, path), vault.name, aliases);
		// A byte order mark may or may not survive being read, so leave it out of the comparison.
		const bare = (text: string): string => text.replace(/^\uFEFF/, '');
		const moved = bare(new TextDecoder().decode(data));
		let written = false;
		await this.app.vault.process(this.file, (current) => {
			written = bare(current) === moved;
			return written ? stub : current;
		});
		return written;
	}

	/** Trashes the attachments that went along and that nothing else here uses. */
	private async removeAttachments(copied: Map<string, ArrayBuffer>): Promise<{ inUse: string[]; failed: string[] }> {
		const inUse: string[] = [];
		const failed: string[] = [];
		for (const [path, bytes] of copied) {
			const file = this.app.vault.getFileByPath(path);
			if (!file) continue;
			try {
				if ((await this.usedElsewhere(path)) || !sameBytes(bytes, await this.app.vault.readBinary(file))) inUse.push(file.name);
				else await this.app.fileManager.trashFile(file);
			} catch {
				failed.push(file.name);
			}
		}
		return { inUse, failed };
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
		const copied = new Map<string, ArrayBuffer>();
		let arrived = '';
		try {
			await this.loading;
			// Read once, so edits to the dialog during a slow move don't split it.
			const vault = this.vault;
			const { folder, takeAttachments, leaveLink } = this;
			await this.saveOpenEditors();
			const data = await this.app.vault.readBinary(this.file);
			if (this.closed) return;
			const content = takeAttachments ? await this.copyAttachments(vault, folder, data, copied) : data;
			if (this.closed) {
				if (copied.size) new Notice(`Move cancelled. ${this.copiesLeft(vault, copied.size)}`, 10000);
				return;
			}
			const path = await copyToVault(this.plugin.files, vault.path, folder, this.file.name, content);
			arrived = `${path} to ${vault.name}`;
			// The original goes only if it's still what was copied and the user didn't back out.
			await this.saveOpenEditors();
			const unchanged = sameBytes(data, await this.app.vault.readBinary(this.file));
			if (this.closed || !unchanged) {
				const reason = this.closed ? 'the move was cancelled' : 'the file changed meanwhile';
				new Notice(`Copied ${arrived}, but ${reason}, so the original was kept. ${this.copiesLeft(vault, copied.size)}`.trim(), 10000);
				this.close();
				return;
			}
			this.close();
			const warnings: string[] = [];
			let verb = 'Moved to';
			if (await this.removeOriginal(vault, path, data, leaveLink)) {
				const { inUse, failed } = await this.removeAttachments(copied);
				if (inUse.length) warnings.push(`Also kept here, because they're still in use: ${inUse.join(', ')}`);
				if (failed.length) warnings.push(`Couldn't remove from this vault: ${failed.join(', ')}`);
			} else {
				verb = 'Copied to';
				warnings.push('The note changed meanwhile, so it and its attachments were also kept here, with no link left behind.');
			}
			announce(this.plugin, vault, path, verb, warnings);
		} catch (error) {
			const message = error instanceof Error ? error.message : String(error);
			const note = arrived
				? `Copied ${arrived}, but couldn't remove the original: ${message}`
				: message;
			const left = this.copiesLeft(this.vault, copied.size);
			new Notice(`${note} ${left}`.trim(), arrived || left ? 10000 : undefined);
		} finally {
			this.busy = false;
		}
	}
}
