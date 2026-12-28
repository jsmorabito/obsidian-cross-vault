import { FileSystemAdapter, MarkdownView, Notice, Platform, Plugin } from 'obsidian';
import { Files, isExcluded, openUri, setExcluded, VaultInfo } from './files';
import { CapacitorFilesystem, capacitorFiles, mobileVaults } from './mobile';
import { NoteIndex } from './search';
import { CrossVaultSettings, CrossVaultSettingTab, DEFAULT_SETTINGS } from './settings';
import { CreateModal } from './ui/create-modal';
import { MoveModal } from './ui/move-modal';
import { SearchModal } from './ui/search-modal';

interface Backend {
	files: Files;
	listVaults(): Promise<VaultInfo[]>;
}

export default class CrossVaultPlugin extends Plugin {
	settings: CrossVaultSettings = DEFAULT_SETTINGS;
	files!: Files;
	index!: NoteIndex;
	private backend!: Backend;
	private known: VaultInfo[] = [];

	async onload(): Promise<void> {
		this.settings = { ...DEFAULT_SETTINGS, ...((await this.loadData()) as Partial<CrossVaultSettings> | null) };
		const backend = this.createBackend();
		if (!backend) {
			new Notice('Cross Vault works on desktop, and on iPhone only with vaults stored on the device (not iCloud).');
			return;
		}
		this.backend = backend;
		this.files = backend.files;
		this.index = new NoteIndex(this.files);
		await this.loadVaults();
		this.addSettingTab(new CrossVaultSettingTab(this.app, this));

		this.addCommand({
			id: 'search',
			name: 'Search other vaults',
			callback: () => void this.requireVaults().then((vaults) => {
				if (vaults) new SearchModal(this.app, this).open();
			}),
		});
		this.addCommand({
			id: 'create-note',
			name: 'Create note in another vault',
			callback: () => {
				const selection = this.app.workspace.getActiveViewOfType(MarkdownView)?.editor.getSelection() ?? '';
				void this.requireVaults().then((vaults) => {
					if (vaults) new CreateModal(this.app, this, vaults, selection.split('\n')[0]?.trim() ?? '').open();
				});
			},
		});
		this.addCommand({
			id: 'move-file',
			name: 'Move current file to another vault',
			checkCallback: (checking) => {
				const file = this.app.workspace.getActiveFile();
				if (!file) return false;
				if (!checking) {
					void this.requireVaults().then((vaults) => {
						if (vaults) new MoveModal(this.app, this, vaults, file).open();
					});
				}
				return true;
			},
		});
	}

	private createBackend(): Backend | null {
		const { adapter } = this.app.vault;
		if (Platform.isDesktopApp) {
			if (!(adapter instanceof FileSystemAdapter)) return null;
			// Required here because phones have no Node.
			// eslint-disable-next-line @typescript-eslint/no-require-imports -- must stay lazy
			const { nodeFiles, desktopVaults } = require('./desktop') as typeof import('./desktop');
			return { files: nodeFiles, listVaults: () => Promise.resolve(desktopVaults(adapter.getBasePath())) };
		}
		const mobile = adapter as unknown as { basePath?: string; fs?: { dir?: string } };
		const filesystem = (window as unknown as { Capacitor?: { Plugins?: { Filesystem?: CapacitorFilesystem } } }).Capacitor?.Plugins?.Filesystem;
		// Vaults in iCloud or elsewhere aren't next to each other in Documents.
		if (!filesystem || mobile.fs?.dir !== 'DOCUMENTS' || !mobile.basePath) return null;
		const files = capacitorFiles(filesystem);
		const current = mobile.basePath;
		return { files, listVaults: () => mobileVaults(files, current) };
	}

	/** Re-reads the vault list, and says whether it changed. */
	async loadVaults(): Promise<boolean> {
		const before = JSON.stringify(this.known);
		try {
			this.known = await this.backend.listVaults();
		} catch (error) {
			console.error('Cross Vault: could not list vaults', error);
			this.known = [];
		}
		// Exclusions saved before names were recorded pick theirs up here.
		let excluded = this.settings.excludedVaults;
		for (const vault of this.known) {
			if (excluded.includes(vault.id)) excluded = setExcluded(excluded, vault, true);
		}
		if (excluded.length !== this.settings.excludedVaults.length) {
			this.settings.excludedVaults = excluded;
			await this.saveData(this.settings);
		}
		return before !== JSON.stringify(this.known);
	}

	/** As of the last `loadVaults`. */
	allVaults(): VaultInfo[] {
		return this.known;
	}

	vaults(): VaultInfo[] {
		return this.known.filter((vault) => !isExcluded(this.settings.excludedVaults, vault));
	}

	open(vault: VaultInfo, path: string): void {
		window.open(openUri(vault.id, path));
	}

	private async requireVaults(): Promise<[VaultInfo, ...VaultInfo[]] | null> {
		await this.loadVaults();
		const [first, ...rest] = this.vaults();
		if (first) return [first, ...rest];
		new Notice('No other vaults found. Check this plugin\'s settings.');
		return null;
	}
}
