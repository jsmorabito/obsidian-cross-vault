import { join, resolve, basename, dirname } from 'path';

export interface VaultInfo {
	id: string;
	name: string;
	path: string;
}

/** Where the desktop app keeps its list of known vaults. */
export function vaultListPath(platform: string, env: Record<string, string | undefined>, home: string): string {
	if (platform === 'darwin') return join(home, 'Library', 'Application Support', 'obsidian', 'obsidian.json');
	if (platform === 'win32') return join(env.APPDATA ?? join(home, 'AppData', 'Roaming'), 'obsidian', 'obsidian.json');
	return join(env.XDG_CONFIG_HOME ?? join(home, '.config'), 'obsidian', 'obsidian.json');
}

/** Every known vault except the one at `currentPath`, sorted by name. */
export function parseVaultList(json: string, currentPath: string): VaultInfo[] {
	const data = JSON.parse(json) as { vaults?: Record<string, { path?: unknown }> };
	const current = resolve(currentPath);
	const vaults: VaultInfo[] = [];
	for (const [id, entry] of Object.entries(data.vaults ?? {})) {
		if (typeof entry?.path !== 'string' || resolve(entry.path) === current) continue;
		vaults.push({ id, name: basename(entry.path), path: entry.path });
	}
	// Tell apart vaults whose folders share a name.
	const repeated = (list: VaultInfo[]) => list.filter((vault) => list.some((other) => other !== vault && other.name === vault.name));
	for (const vault of repeated(vaults)) vault.name = `${vault.name} (${basename(dirname(vault.path))})`;
	for (const vault of repeated(vaults)) vault.name = vault.path;
	return vaults.sort((a, b) => a.name.localeCompare(b.name));
}

export function openUri(vaultId: string, file: string): string {
	return `obsidian://open?vault=${encodeURIComponent(vaultId)}&file=${encodeURIComponent(file)}`;
}
