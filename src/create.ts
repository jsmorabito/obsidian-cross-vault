import { ExistsError, Files, joinPath } from './files';

export function sanitizeTitle(title: string): string {
	return title.replace(/[\\/:*?"<>|#^[\]]/g, ' ').replace(/\s+/g, ' ').trim().replace(/^[.\s]+/, '').trim();
}

/**
 * The vault's config folder. It can be renamed per vault and Obsidian doesn't
 * record the name on disk, so pick the dot folder whose settings changed last.
 */
export async function configFolder(files: Files, vaultPath: string): Promise<string> {
	let best = '.obsidian';
	let newest = 0;
	const entries = await files.list(vaultPath).catch(() => []);
	for (const entry of entries) {
		if (!entry.isDirectory || !entry.name.startsWith('.')) continue;
		for (const file of ['app.json', 'workspace.json']) {
			const changed = await files.stat(joinPath(vaultPath, entry.name, file)).then((info) => info.mtime, () => 0);
			if (changed > newest) {
				newest = changed;
				best = entry.name;
			}
		}
	}
	return joinPath(vaultPath, best);
}

/** The target vault's "Default location for new notes", when it is a fixed folder. */
export async function defaultNoteFolder(files: Files, vaultPath: string): Promise<string> {
	try {
		const config = JSON.parse(await files.read(joinPath(await configFolder(files, vaultPath), 'app.json'))) as {
			newFileLocation?: string;
			newFileFolderPath?: string;
		};
		return config.newFileLocation === 'folder' ? config.newFileFolderPath ?? '' : '';
	} catch {
		return '';
	}
}

/** A folder path's parts. Hidden folders and ".." are refused. */
export function sanitizeFolder(folder: string): string[] {
	const parts = folder.split(/[\\/]/).map((part) => part.trim()).filter(Boolean);
	if (parts.some((part) => part.startsWith('.'))) throw new Error('The folder name can\'t start with a dot.');
	return parts;
}

/** Creates a note and returns its path inside the vault. Never overwrites. */
export async function createNote(files: Files, vaultPath: string, folder: string, title: string, content: string): Promise<string> {
	const name = sanitizeTitle(title);
	if (!name) throw new Error('Enter a title.');
	return placeFile(files, vaultPath, folder, `${name}.md`, (full) => files.writeNew(full, content));
}

/** Puts a new file in a vault folder using `write`, and returns its path inside the vault. */
export async function placeFile(
	files: Files,
	vaultPath: string,
	folder: string,
	fileName: string,
	write: (fullPath: string) => Promise<void>,
): Promise<string> {
	const parts = sanitizeFolder(folder);
	const path = joinPath(...parts, fileName);

	// Checked before creating folders, so a link can't lead us outside the vault.
	const parent = joinPath(vaultPath, ...parts);
	await files.assertInside(vaultPath, joinPath(vaultPath, path));
	await files.mkdirs(parent);
	try {
		await write(joinPath(vaultPath, path));
	} catch (error) {
		if (error instanceof ExistsError) throw new Error(`"${path}" already exists.`);
		throw error;
	}
	return path;
}
