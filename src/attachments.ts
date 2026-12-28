// Takes a note's attachments along when it moves to another vault.
import { configFolder, sanitizeFolder } from './create';
import { Files, joinPath } from './files';
import { copyToVault } from './move';

/** One link or embed in the note that points at an attachment. */
export interface AttachmentRef {
	/** The link exactly as written, such as `![[image.png|200]]`. */
	original: string;
	/** Its target as written, without the display text. */
	link: string;
	/** The attachment's path in the current vault. */
	path: string;
}

/** The folder the target vault keeps attachments in, for a note saved in `noteFolder`. */
export async function attachmentFolder(files: Files, vaultPath: string, noteFolder: string): Promise<string> {
	let setting = '/';
	try {
		const config = JSON.parse(await files.read(joinPath(await configFolder(files, vaultPath), 'app.json'))) as { attachmentFolderPath?: string };
		setting = config.attachmentFolderPath ?? '/';
	} catch {
		// No settings: Obsidian's default is the vault root.
	}
	const nextToNote = setting === '.' || setting.startsWith('./');
	const folder = nextToNote ? joinPath(noteFolder, setting.slice(2)) : setting;
	try {
		return joinPath(...sanitizeFolder(folder));
	} catch {
		throw new Error(`The other vault keeps attachments in "${folder}", a hidden folder this plugin won't write to. Turn off Move attachments, or change that vault's setting.`);
	}
}

/** Copies one attachment under the first name that's free, and returns its new path. */
export async function copyAttachment(files: Files, vaultPath: string, folder: string, name: string, data: ArrayBuffer): Promise<string> {
	const dot = name.lastIndexOf('.');
	const [base, extension] = dot > 0 ? [name.slice(0, dot), name.slice(dot)] : [name, ''];
	for (let number = 0; ; number++) {
		const candidate = number ? `${base} ${number}${extension}` : name;
		const taken = await files.stat(joinPath(vaultPath, folder, candidate)).then(() => true, () => false);
		if (!taken) return copyToVault(files, vaultPath, folder, candidate, data);
		if (number > 999) throw new Error(`Couldn't find a free name for "${name}".`);
	}
}

/** Points the note's links at where the attachments ended up. */
export function rewriteLinks(content: string, refs: AttachmentRef[], moved: Map<string, string>): string {
	const replacements = new Map<string, string>();
	for (const { original, link, path } of refs) {
		const target = moved.get(path);
		if (!target) continue;
		const hash = link.indexOf('#');
		const subpath = hash < 0 ? '' : link.slice(hash);
		const linkPath = hash < 0 ? link : link.slice(0, hash);
		const title = original.match(/\s+(?:"[^"]*"|'[^']*')\)$/)?.[0].slice(0, -1) ?? '';
		replacements.set(original, original.includes('[[')
			? original.replace(linkPath, () => target)
			: original.replace(/\]\([\s\S]*\)$/, () => `](${encodeURI(target + subpath).replace(/\(/g, '%28').replace(/\)/g, '%29')}${title})`));
	}
	if (!replacements.size) return content;
	// One pass, so a new name that matches another original link isn't renamed again.
	const originals = [...replacements.keys()].sort((a, b) => b.length - a.length);
	const pattern = new RegExp(originals.map((text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|'), 'g');
	return content.replace(pattern, (original) => replacements.get(original) ?? original);
}
