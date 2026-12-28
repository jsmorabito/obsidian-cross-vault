// What the plugin needs from a file system. Desktop (Node) and phone (Capacitor)
// each provide it, so nothing that imports this file may use Node.

export interface VaultInfo {
	id: string;
	name: string;
	/** Absolute on desktop; the folder's name on a phone. */
	path: string;
}

export interface Entry {
	name: string;
	isDirectory: boolean;
}

export interface Files {
	/** Files and folders in `path`. Links are left out. */
	list(path: string): Promise<Entry[]>;
	stat(path: string): Promise<{ mtime: number; size: number }>;
	read(path: string): Promise<string>;
	/** Creates `path` and any missing parents. Fine if it exists. */
	mkdirs(path: string): Promise<void>;
	/** Writes a file that must not exist yet, failing with `ExistsError` if it does. */
	writeNew(path: string, content: string): Promise<void>;
	/** `writeNew` for any kind of file. */
	writeNewBytes(path: string, data: ArrayBuffer): Promise<void>;
	/** Throws if `path`, or its nearest existing parent, leads outside `root`. */
	assertInside(root: string, path: string): Promise<void>;
}

export class ExistsError extends Error {}

export const joinPath = (...parts: string[]): string => parts.filter(Boolean).join('/');

export function openUri(vaultId: string, file: string): string {
	return `obsidian://open?vault=${encodeURIComponent(vaultId)}&file=${encodeURIComponent(file)}`;
}

// Desktop identifies a vault by a random id and a phone by its folder's name, so
// an exclusion records both.
const nameKey = (vault: VaultInfo): string => `name:${vault.path.replace(/[\\/]+$/, '').split(/[\\/]/).pop()?.toLowerCase() ?? ''}`;

export const isExcluded = (excluded: string[], vault: VaultInfo): boolean =>
	excluded.includes(vault.id) || excluded.includes(nameKey(vault));

export function setExcluded(excluded: string[], vault: VaultInfo, exclude: boolean): string[] {
	const others = excluded.filter((key) => key !== vault.id && key !== nameKey(vault));
	return exclude ? [...others, vault.id, nameKey(vault)] : others;
}
