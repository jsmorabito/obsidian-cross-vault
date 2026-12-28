// Reads another vault's Note Types settings and builds a note the way Note Types
// does (`createNote` in obsidian-objects/src/main.ts). Unlike it, frontmatter
// edits stay inside the frontmatter and quote values, and dates are local.
import { configFolder, createNote, sanitizeTitle } from './create';
import { Files, joinPath } from './files';
import { setList, setText } from './frontmatter';

export interface NoteField {
	key: string;
	label: string;
	type: 'text' | 'list';
}

export interface NoteType {
	id: string;
	name: string;
	templatePath: string;
	folder: string;
	fields: NoteField[];
}

interface StoredType {
	id?: unknown;
	name?: unknown;
	templatePath?: unknown;
	saveFolder?: unknown;
	saveLocation?: unknown;
	fields?: unknown;
}

function parseFields(stored: unknown): NoteField[] {
	if (!Array.isArray(stored)) return [];
	return (stored as (Partial<NoteField> | null)[]).flatMap((field) => {
		if (typeof field?.key !== 'string' || !field.key) return [];
		const label = typeof field.label === 'string' && field.label ? field.label : field.key;
		return [{ key: field.key, label, type: field.type === 'list' ? 'list' as const : 'text' as const }];
	});
}

/** The vault's note types, or an empty list when it doesn't use Note Types. */
export async function loadNoteTypes(files: Files, vaultPath: string): Promise<NoteType[]> {
	let stored: StoredType[];
	try {
		const file = joinPath(await configFolder(files, vaultPath), 'plugins', 'filtered-file-commands', 'data.json');
		const data = JSON.parse(await files.read(file)) as { noteTypes?: StoredType[] };
		stored = Array.isArray(data.noteTypes) ? data.noteTypes : [];
	} catch {
		return [];
	}
	return stored.flatMap((type) => {
		if (typeof type?.id !== 'string' || typeof type.name !== 'string') return [];
		const saveFolder = typeof type.saveFolder === 'string' ? type.saveFolder.trim() : '';
		// "current" means next to the active file, which another vault doesn't have: use its root.
		const location = type.saveLocation ?? (saveFolder ? 'folder' : 'vault');
		return [{
			id: type.id,
			name: type.name,
			templatePath: typeof type.templatePath === 'string' ? type.templatePath : '',
			folder: location === 'folder' ? saveFolder.replace(/\/$/, '') : '',
			fields: parseFields(type.fields),
		}];
	});
}

const twoDigits = (value: number): string => String(value).padStart(2, '0');

function appendDescription(content: string, description: string): string {
	const frontmatter = /^---\r?\n[\s\S]*?\r?\n---[ \t]*(\r?\n|$)/.exec(content);
	if (frontmatter && !content.slice(frontmatter[0].length).trim()) return `${frontmatter[0]}\n${description}\n`;
	return content.trim() ? `${content.trimEnd()}\n\n${description}\n` : `${description}\n`;
}

export function buildContent(
	template: string,
	title: string,
	fields: NoteField[],
	values: Record<string, string>,
	description: string,
	now = new Date(),
): string {
	let content = template
		.replace(/\{\{title\}\}/gi, () => title)
		.replace(/\{\{date\}\}/gi, `${now.getFullYear()}-${twoDigits(now.getMonth() + 1)}-${twoDigits(now.getDate())}`)
		.replace(/\{\{time\}\}/gi, now.toTimeString().slice(0, 8))
		// The one Templater command that can be filled in from outside its vault.
		.replace(/<%\s*tp\.file\.title\s*%>/g, () => title);
	for (const field of fields) {
		const value = (values[field.key] ?? '').trim();
		if (!value) continue;
		content = field.type === 'list'
			? setList(content, field.key, value.split(',').map((item) => item.trim()).filter(Boolean))
			: setText(content, field.key, value);
	}
	return description.trim() ? appendDescription(content, description.trim()) : content;
}

/** The template's text, or null when it is missing or points outside the vault. */
async function readTemplate(files: Files, vaultPath: string, templatePath: string): Promise<string | null> {
	if (templatePath.split(/[\\/]/).includes('..')) return null;
	try {
		const file = joinPath(vaultPath, templatePath);
		await files.assertInside(vaultPath, file);
		return await files.read(file);
	} catch {
		return null;
	}
}

export async function createTypedNote(
	files: Files,
	vaultPath: string,
	type: NoteType,
	folder: string,
	rawTitle: string,
	values: Record<string, string>,
	description: string,
): Promise<{ path: string; warnings: string[] }> {
	const title = sanitizeTitle(rawTitle).slice(0, 100).trim();
	const warnings: string[] = [];
	let template = '';
	if (type.templatePath) {
		const text = await readTemplate(files, vaultPath, type.templatePath);
		if (text === null) warnings.push(`Template not found: ${type.templatePath}`);
		else template = text;
	}
	const content = buildContent(template, title, type.fields, values, description);
	if (content.includes('<%')) warnings.push('The note still has Templater commands that did not run.');
	return { path: await createNote(files, vaultPath, folder, title, content), warnings };
}
