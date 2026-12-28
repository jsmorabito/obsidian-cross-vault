import { App, PluginSettingTab, SettingDefinitionItem } from 'obsidian';
import { isExcluded, setExcluded } from './files';
import type CrossVaultPlugin from './main';

export interface CrossVaultSettings {
	excludedVaults: string[];
	searchContent: boolean;
}

export const DEFAULT_SETTINGS: CrossVaultSettings = {
	excludedVaults: [],
	searchContent: true,
};

const VAULT_KEY = 'vault:';

export class CrossVaultSettingTab extends PluginSettingTab {
	constructor(app: App, private plugin: CrossVaultPlugin) {
		super(app, plugin);
	}

	getSettingDefinitions(): SettingDefinitionItem[] {
		// Vaults may have been added since the list was last read.
		void this.plugin.loadVaults().then((changed) => {
			if (changed) this.update();
		});
		return [
			{ name: 'Search note contents', desc: 'When off, only titles, aliases and paths are searched.', control: { type: 'toggle', key: 'searchContent' } },
			{
				type: 'group',
				heading: 'Vaults to include',
				items: this.plugin.allVaults().map((vault) => ({
					name: vault.name,
					desc: vault.path,
					control: { type: 'toggle' as const, key: `${VAULT_KEY}${vault.id}` },
				})),
			},
		];
	}

	getControlValue(key: string): unknown {
		const { settings } = this.plugin;
		if (key.startsWith(VAULT_KEY)) {
			const vault = this.vaultFor(key);
			return !!vault && !isExcluded(settings.excludedVaults, vault);
		}
		return settings[key as keyof CrossVaultSettings];
	}

	async setControlValue(key: string, value: unknown): Promise<void> {
		const { settings } = this.plugin;
		if (key.startsWith(VAULT_KEY)) {
			const vault = this.vaultFor(key);
			if (vault) settings.excludedVaults = setExcluded(settings.excludedVaults, vault, !value);
		} else if (key === 'searchContent') {
			settings[key] = value === true;
		}
		await this.plugin.saveData(settings);
	}

	private vaultFor(key: string) {
		return this.plugin.allVaults().find((vault) => vault.id === key.slice(VAULT_KEY.length));
	}
}
