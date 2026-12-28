// The mobile app keeps its on-device vaults side by side in the system's
// Documents folder, reachable through the Capacitor file plugin it is built on.
// This is undocumented: an Obsidian update could break it.
import { ExistsError, Files, joinPath, VaultInfo } from './files';

interface Info { type?: string; mtime?: number; size?: number }
type Target = { path: string; directory: string };
export interface CapacitorFilesystem {
	readdir(options: Target): Promise<{ files: ({ name: string } & Info)[] }>;
	stat(options: Target): Promise<Info>;
	readFile(options: Target & { encoding: string }): Promise<{ data: string }>;
	writeFile(options: Target & { data: string; encoding?: string }): Promise<unknown>;
	mkdir(options: Target & { recursive: boolean }): Promise<unknown>;
}

/** Capacitor takes a file that isn't text as base64. */
function base64(data: ArrayBuffer): string {
	const bytes = new Uint8Array(data);
	let binary = '';
	for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
	return btoa(binary);
}

export function capacitorFiles(filesystem: CapacitorFilesystem): Files {
	const at = (path: string): Target => ({ path, directory: 'DOCUMENTS' });
	const exists = (path: string): Promise<boolean> => filesystem.stat(at(path)).then(() => true, () => false);
	// A failed `stat` doesn't prove a file is absent, and Capacitor's write replaces
	// files. So look in the folder too: if that can't be read, nothing is written.
	const assertNew = async (path: string): Promise<void> => {
		const slash = path.lastIndexOf('/');
		const fold = (name: string): string => name.normalize('NFC').toLowerCase();
		const name = fold(path.slice(slash + 1));
		const { files } = await filesystem.readdir(at(path.slice(0, Math.max(slash, 0))));
		if (files.some((file) => fold(file.name) === name) || (await exists(path))) throw new ExistsError();
	};
	return {
		async list(path) {
			const { files } = await filesystem.readdir(at(path));
			return files.map((file) => ({ name: file.name, isDirectory: file.type === 'directory' }));
		},
		async stat(path) {
			const info = await filesystem.stat(at(path));
			return { mtime: info.mtime ?? 0, size: info.size ?? 0 };
		},
		async read(path) {
			return (await filesystem.readFile({ ...at(path), encoding: 'utf8' })).data;
		},
		async mkdirs(path) {
			if (await exists(path)) return;
			await filesystem.mkdir({ ...at(path), recursive: true });
		},
		async writeNew(path, content) {
			await assertNew(path);
			await filesystem.writeFile({ ...at(path), data: content, encoding: 'utf8' });
		},
		async writeNewBytes(path, data) {
			await assertNew(path);
			await filesystem.writeFile({ ...at(path), data: base64(data) });
		},
		// The app's Documents folder has no links, and ".." is refused before this.
		assertInside: (root, path) =>
			joinPath(path).startsWith(`${root}/`) && !path.split('/').includes('..')
				? Promise.resolve()
				: Promise.reject(new Error('That folder is outside the vault.')),
	};
}

export async function mobileVaults(files: Files, current: string): Promise<VaultInfo[]> {
	const own = current.replace(/\/+$/, '');
	return (await files.list(''))
		.filter((entry) => entry.isDirectory && !entry.name.startsWith('.') && entry.name !== own)
		.map(({ name }) => ({ id: name, name, path: name }))
		.sort((a, b) => a.name.localeCompare(b.name));
}
