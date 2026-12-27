import { App, PluginSettingTab, SettingDefinitionItem } from 'obsidian';
import type CrossVaultPlugin from './main';

export interface CrossVaultSettings {
	excludedVaults: string[];
	searchContent: boolean;
	openAfterCreate: boolean;
}

export const DEFAULT_SETTINGS: CrossVaultSettings = {
	excludedVaults: [],
	searchContent: true,
	openAfterCreate: true,
};

const VAULT_KEY = 'vault:';

export class CrossVaultSettingTab extends PluginSettingTab {
	constructor(app: App, private plugin: CrossVaultPlugin) {
		super(app, plugin);
	}

	getSettingDefinitions(): SettingDefinitionItem[] {
		return [
			{ name: 'Search note contents', desc: 'When off, only titles, aliases and paths are searched.', control: { type: 'toggle', key: 'searchContent' } },
			{ name: 'Open notes after creating them', desc: 'Switches to the other vault.', control: { type: 'toggle', key: 'openAfterCreate' } },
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
		if (key.startsWith(VAULT_KEY)) return !settings.excludedVaults.includes(key.slice(VAULT_KEY.length));
		return settings[key as keyof CrossVaultSettings];
	}

	async setControlValue(key: string, value: unknown): Promise<void> {
		const { settings } = this.plugin;
		if (key.startsWith(VAULT_KEY)) {
			const id = key.slice(VAULT_KEY.length);
			settings.excludedVaults = settings.excludedVaults.filter((other) => other !== id);
			if (!value) settings.excludedVaults.push(id);
		} else if (key === 'searchContent' || key === 'openAfterCreate') {
			settings[key] = value === true;
		}
		await this.plugin.saveData(settings);
	}
}
