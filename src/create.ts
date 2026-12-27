import { mkdir, readdir, readFile, realpath, stat, writeFile } from 'fs/promises';
import { dirname, join, relative, resolve, isAbsolute, sep } from 'path';

export function sanitizeTitle(title: string): string {
	return title.replace(/[\\/:*?"<>|#^[\]]/g, ' ').replace(/\s+/g, ' ').replace(/^[.\s]+/, '').trim();
}

/**
 * The vault's config folder. It can be renamed per vault and Obsidian doesn't
 * record the name on disk, so pick the dot folder whose settings changed last.
 */
export async function configFolder(vaultPath: string): Promise<string> {
	let best = '.obsidian';
	let newest = 0;
	const entries = await readdir(vaultPath, { withFileTypes: true }).catch(() => []);
	for (const entry of entries) {
		if (!entry.isDirectory() || !entry.name.startsWith('.')) continue;
		for (const file of ['app.json', 'workspace.json']) {
			const changed = await stat(join(vaultPath, entry.name, file)).then((info) => info.mtimeMs, () => 0);
			if (changed > newest) {
				newest = changed;
				best = entry.name;
			}
		}
	}
	return join(vaultPath, best);
}

/** The target vault's "Default location for new notes", when it is a fixed folder. */
export async function defaultNoteFolder(vaultPath: string): Promise<string> {
	try {
		const config = JSON.parse(await readFile(join(await configFolder(vaultPath), 'app.json'), 'utf8')) as {
			newFileLocation?: string;
			newFileFolderPath?: string;
		};
		return config.newFileLocation === 'folder' ? config.newFileFolderPath ?? '' : '';
	} catch {
		return '';
	}
}

export function isInside(root: string, target: string): boolean {
	const rel = relative(root, target);
	return rel !== '..' && !rel.startsWith(`..${sep}`) && !isAbsolute(rel);
}

/** Creates a note and returns its path inside the vault. Never overwrites. */
export async function createNote(vaultPath: string, folder: string, title: string, content: string): Promise<string> {
	const name = sanitizeTitle(title);
	if (!name) throw new Error('Enter a title.');
	const parts = folder.split(/[\\/]/).map((part) => part.trim()).filter(Boolean);
	if (parts.some((part) => part.startsWith('.'))) throw new Error('The folder name can\'t start with a dot.');
	const path = [...parts, `${name}.md`].join('/');
	const root = await realpath(vaultPath);
	const full = resolve(root, path);

	// Check the nearest existing folder first, so a symlink can't lead us outside the vault.
	let existing = dirname(full);
	let real: string | null = null;
	while (real === null) {
		real = await realpath(existing).catch(() => null);
		if (real === null) existing = dirname(existing);
	}
	if (!isInside(root, real)) throw new Error('That folder is outside the vault.');

	await mkdir(dirname(full), { recursive: true });
	try {
		await writeFile(full, content, { encoding: 'utf8', flag: 'wx' });
	} catch (error) {
		if ((error as { code?: string }).code === 'EEXIST') throw new Error(`"${path}" already exists.`);
		throw error;
	}
	return path;
}
