import { mkdir, readdir, readFile, realpath, stat, writeFile } from 'fs/promises';
import { readFileSync } from 'fs';
import { homedir } from 'os';
import { dirname, isAbsolute, relative, sep } from 'path';
import { ExistsError, Files, VaultInfo } from './files';
import { parseVaultList, vaultListPath } from './vaults';

/** Writes a file that isn't there yet. */
async function create(path: string, data: string | Uint8Array): Promise<void> {
	try {
		await writeFile(path, data, { encoding: 'utf8', flag: 'wx' });
	} catch (error) {
		if ((error as { code?: string }).code === 'EEXIST') throw new ExistsError();
		throw error;
	}
}

export const nodeFiles: Files = {
	async list(path) {
		const entries = await readdir(path, { withFileTypes: true });
		return entries
			.filter((entry) => entry.isFile() || entry.isDirectory())
			.map((entry) => ({ name: entry.name, isDirectory: entry.isDirectory() }));
	},
	async stat(path) {
		const info = await stat(path);
		return { mtime: info.mtimeMs, size: info.size };
	},
	read: (path) => readFile(path, 'utf8'),
	async mkdirs(path) {
		await mkdir(path, { recursive: true });
	},
	writeNew: (path, content) => create(path, content),
	writeNewBytes: (path, data) => create(path, new Uint8Array(data)),
	async assertInside(root, path) {
		let existing = path;
		let real: string | null = null;
		while (real === null) {
			real = await realpath(existing).catch(() => null);
			if (real === null) {
				if (dirname(existing) === existing) break;
				existing = dirname(existing);
			}
		}
		const rel = real === null ? '..' : relative(await realpath(root), real);
		if (rel === '..' || rel.startsWith(`..${sep}`) || isAbsolute(rel)) throw new Error('That folder is outside the vault.');
	},
};

export function desktopVaults(currentPath: string): VaultInfo[] {
	return parseVaultList(readFileSync(vaultListPath(process.platform, process.env, homedir()), 'utf8'), currentPath);
}
