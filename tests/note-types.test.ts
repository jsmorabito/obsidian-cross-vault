import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'fs/promises';
import { tmpdir } from 'os';
import { join } from 'path';
import { nodeFiles } from '../src/desktop';
import { buildContent, createTypedNote, loadNoteTypes, NoteField } from '../src/note-types';

let root: string;
const pluginDir = () => join(root, '.obsidian', 'plugins', 'filtered-file-commands');

beforeEach(async () => {
	root = await mkdtemp(join(tmpdir(), 'cross-vault-types-'));
	await mkdir(pluginDir(), { recursive: true });
});
afterEach(() => rm(root, { recursive: true, force: true }));

const save = (noteTypes: unknown[]) => writeFile(join(pluginDir(), 'data.json'), JSON.stringify({ noteTypes }));

describe('note types', () => {
	it('resolves each save location', async () => {
		await save([
			{ id: '1', name: 'Legacy', saveFolder: 'Tasks/' },
			{ id: '2', name: 'Root', saveLocation: 'vault', saveFolder: 'Old' },
			{ id: '3', name: 'Current', saveLocation: 'current' },
		]);
		expect((await loadNoteTypes(nodeFiles, root)).map((type) => type.folder)).toEqual(['Tasks', '', '']);
		expect(await loadNoteTypes(nodeFiles, join(root, 'missing'))).toEqual([]);
	});

	it('fills placeholders, fields and the description', () => {
		const fields: NoteField[] = [
			{ key: 'tags', label: 'Tags', type: 'list' },
			{ key: 'project', label: 'Project', type: 'text' },
			{ key: 'topics', label: 'Topics', type: 'list' },
		];
		const template = '---\ntags:\n  - issue\nproject:\n---\n# {{title}} <% tp.file.title %>\n{{date}}\n';
		const out = buildContent(template, 'A $& B', fields, { tags: 'bug', project: '[[Home]]', topics: 'x, y' }, 'More', new Date('2026-05-04T12:00:00Z'));
		expect(out).toBe('---\ntopics: [x, y]\ntags:\n  - issue\n  - bug\nproject: "[[Home]]"\n---\n# A $& B A $& B\n2026-05-04\n\nMore\n');
	});

	it('adds frontmatter when the template has none', () => {
		const fields: NoteField[] = [{ key: 'url', label: 'URL', type: 'text' }];
		expect(buildContent('', 't', fields, { url: 'https://a.b' }, '')).toBe('---\nurl: https://a.b\n---\n\n');
	});

	it('creates from a template and warns about what it could not do', async () => {
		await writeFile(join(root, 'T.md'), '# {{title}}\n<% tp.date.now() %>');
		const type = { id: '1', name: 'X', templatePath: 'T.md', folder: 'In', fields: [] };
		const made = await createTypedNote(nodeFiles, root, type, 'In', 'Hello', {}, '');
		expect(made.path).toBe('In/Hello.md');
		expect(made.warnings).toEqual(['The note still has Templater commands that did not run.']);
		expect(await readFile(join(root, made.path), 'utf8')).toContain('# Hello');

		const outside = await createTypedNote(nodeFiles, root, { ...type, templatePath: '../nope.md' }, '', 'Other', {}, '');
		expect(outside.warnings).toEqual(['Template not found: ../nope.md']);
	});
});
