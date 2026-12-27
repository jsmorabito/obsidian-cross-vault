import { App, Modal, Notice, Setting, TextComponent } from 'obsidian';
import type CrossVaultPlugin from '../main';
import { createNote, defaultNoteFolder } from '../create';
import { createTypedNote, loadNoteTypes, NoteType } from '../note-types';
import type { VaultInfo } from '../vaults';

export class CreateModal extends Modal {
	private vault: VaultInfo;
	private folder = '';
	private content = '';
	private folderInput: TextComponent | null = null;
	private types: NoteType[] = [];
	private type: NoteType | null = null;
	private values: Record<string, string> = {};
	private typeSetting: Setting | null = null;
	private fieldsEl: HTMLElement | null = null;
	private contentSetting: Setting | null = null;
	private defaultFolder = '';
	private loading: Promise<void> = Promise.resolve();
	private busy = false;

	constructor(app: App, private plugin: CrossVaultPlugin, private vaults: [VaultInfo, ...VaultInfo[]], private title: string) {
		super(app);
		this.vault = vaults[0];
	}

	onOpen(): void {
		this.setTitle('Create note in another vault');
		new Setting(this.contentEl).setName('Vault').addDropdown((dropdown) => {
			for (const vault of this.vaults) dropdown.addOption(vault.id, vault.name);
			dropdown.onChange((id) => {
				this.vault = this.vaults.find((vault) => vault.id === id) ?? this.vault;
				this.loading = this.loadVault();
			});
		});
		this.typeSetting = new Setting(this.contentEl).setName('Note type');
		new Setting(this.contentEl).setName('Title').addText((text) => {
			text.setValue(this.title).onChange((value) => { this.title = value; });
			this.submitOnEnter(text);
			window.setTimeout(() => text.inputEl.focus(), 0);
		});
		new Setting(this.contentEl).setName('Folder').setDesc('Leave empty for the vault root.').addText((text) => {
			this.folderInput = text;
			text.onChange((value) => { this.folder = value; });
		});
		this.fieldsEl = this.contentEl.createDiv();
		this.contentSetting = new Setting(this.contentEl).setName('Content').addTextArea((area) => {
			area.inputEl.rows = 6;
			area.onChange((value) => { this.content = value; });
		});
		new Setting(this.contentEl).addButton((button) => {
			button.setButtonText('Create').setCta().onClick(() => void this.submit());
		});
		this.loading = this.loadVault();
	}

	private submitOnEnter(text: TextComponent): void {
		text.inputEl.addEventListener('keydown', (event) => {
			if (event.key === 'Enter' && !event.isComposing) {
				event.preventDefault();
				void this.submit();
			}
		});
	}

	private async loadVault(): Promise<void> {
		const vault = this.vault;
		this.showTypes([]);
		const [folder, types] = await Promise.all([defaultNoteFolder(vault.path), loadNoteTypes(vault.path)]);
		if (vault !== this.vault) return;
		this.defaultFolder = folder;
		this.showTypes(types);
	}

	/** Rebuilt only when the vault changes, so picking a type keeps keyboard focus. */
	private showTypes(types: NoteType[]): void {
		this.types = types;
		this.typeSetting?.clear().addDropdown((dropdown) => {
			dropdown.addOption('', 'None');
			for (const type of types) dropdown.addOption(type.id, type.name);
			dropdown.onChange((value) => this.selectType(value));
		});
		this.selectType('');
	}

	private selectType(id: string): void {
		this.type = this.types.find((type) => type.id === id) ?? null;
		this.values = {};
		this.folder = this.type ? this.type.folder : this.defaultFolder;
		this.folderInput?.setValue(this.folder);
		this.contentSetting?.setName(this.type ? 'Description' : 'Content');

		this.fieldsEl?.empty();
		for (const field of this.type?.fields ?? []) {
			const setting = new Setting(this.fieldsEl as HTMLElement).setName(field.label);
			if (field.type === 'list') setting.setDesc('Separate items with commas.');
			setting.addText((text) => {
				text.onChange((value) => { this.values[field.key] = value; });
				this.submitOnEnter(text);
			});
		}
	}

	/** Says where the note went and offers to open it; creating never switches vaults by itself. */
	private announce(vault: VaultInfo, path: string, warnings: string[]): void {
		const message = createFragment((fragment) => {
			fragment.createDiv({ text: `Created ${path} in ${vault.name}` });
			for (const warning of warnings) fragment.createDiv({ text: warning });
			fragment.createEl('a', { text: `Open in ${vault.name}`, href: '#' }).addEventListener('click', (event) => {
				event.preventDefault();
				this.plugin.open(vault, path);
			});
		});
		new Notice(message, 10000);
	}

	private async submit(): Promise<void> {
		if (this.busy) return;
		this.busy = true;
		try {
			await this.loading;
			const vault = this.vault;
			const { path, warnings } = this.type
				? await createTypedNote(vault.path, this.type, this.folder, this.title, this.values, this.content)
				: { path: await createNote(vault.path, this.folder, this.title, this.content), warnings: [] };
			this.close();
			this.announce(vault, path, warnings);
		} catch (error) {
			new Notice(error instanceof Error ? error.message : String(error));
		} finally {
			this.busy = false;
		}
	}
}
