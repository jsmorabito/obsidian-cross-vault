import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { mkdir, mkdtemp, readFile, rm, symlink, writeFile } from 'fs/promises';
import { tmpdir } from 'os';
import { join } from 'path';
import { configFolder, createNote, defaultNoteFolder, sanitizeTitle } from '../src/create';
import { NoteIndex, parseAliases, searchNotes } from '../src/search';
import { nodeFiles } from '../src/desktop';
import { openUri } from '../src/files';
import { parseVaultList } from '../src/vaults';

let root: string;
let vault: { id: string; name: string; path: string };

beforeEach(async () => {
	root = await mkdtemp(join(tmpdir(), 'cross-vault-'));
	vault = { id: 'abc', name: 'Other', path: join(root, 'Other') };
	await mkdir(join(vault.path, '.obsidian'), { recursive: true });
});
afterEach(() => rm(root, { recursive: true, force: true }));

describe('vault list', () => {
	it('leaves out the current vault', () => {
		const json = JSON.stringify({ vaults: { a: { path: '/v/One' }, b: { path: '/v/Two' } } });
		expect(parseVaultList(json, '/v/One/')).toEqual([{ id: 'b', name: 'Two', path: '/v/Two' }]);
	});
	it('encodes the open link', () => {
		expect(openUri('abc', 'a b/c&d.md')).toBe('obsidian://open?vault=abc&file=a%20b%2Fc%26d.md');
	});
});

describe('search', () => {
	it('reads aliases in each frontmatter shape', () => {
		expect(parseAliases('---\naliases:\n  - One\n  - "Two"\n---')).toEqual(['One', 'Two']);
		expect(parseAliases('---\naliases: [One, Two]\n---')).toEqual(['One', 'Two']);
		expect(parseAliases('---\nalias: One\n---')).toEqual(['One']);
		expect(parseAliases('---\naliases:\ntags: x\n---')).toEqual([]);
	});
	it('ranks title matches over content and skips dot folders', async () => {
		await writeFile(join(vault.path, 'Garden.md'), 'plants');
		await writeFile(join(vault.path, 'Other note.md'), 'about the garden');
		await writeFile(join(vault.path, '.obsidian', 'garden.md'), 'hidden');
		const { notes } = await new NoteIndex(nodeFiles).refresh([vault]);
		expect(searchNotes(notes, 'garden', true).map((r) => r.note.title)).toEqual(['Garden', 'Other note']);
		expect(searchNotes(notes, 'garden', false).map((r) => r.note.title)).toEqual(['Garden']);
		expect(searchNotes(notes, 'garden missing', true)).toEqual([]);
	});
	it('reports a vault it cannot read', async () => {
		const gone = { id: 'x', name: 'Gone', path: join(root, 'Gone') };
		expect((await new NoteIndex(nodeFiles).refresh([gone])).failed).toEqual([gone]);
	});
});

describe('create', () => {
	it('creates a note in a new folder and never overwrites', async () => {
		expect(await createNote(nodeFiles, vault.path, 'In/Box', 'Idea: one', 'body')).toBe('In/Box/Idea one.md');
		await expect(createNote(nodeFiles, vault.path, 'In/Box', 'Idea: one', 'new')).rejects.toThrow('already exists');
		expect(await readFile(join(vault.path, 'In/Box/Idea one.md'), 'utf8')).toBe('body');
	});
	it('stays inside the vault', async () => {
		await symlink(root, join(vault.path, 'link'));
		await expect(createNote(nodeFiles, vault.path, '../x', 'a', '')).rejects.toThrow();
		await expect(createNote(nodeFiles, vault.path, 'link', 'a', '')).rejects.toThrow('outside');
		await expect(createNote(nodeFiles, vault.path, 'link/deeper', 'a', '')).rejects.toThrow('outside');
		expect(sanitizeTitle('../..')).not.toContain('/');
	});
	it('finds a renamed config folder', async () => {
		expect(await configFolder(nodeFiles, vault.path)).toBe(join(vault.path, '.obsidian'));
		await mkdir(join(vault.path, '.config'));
		await writeFile(join(vault.path, '.config', 'app.json'), '{}');
		expect(await configFolder(nodeFiles, vault.path)).toBe(join(vault.path, '.config'));
	});
	it("uses the vault's new note folder", async () => {
		expect(await defaultNoteFolder(nodeFiles, vault.path)).toBe('');
		await writeFile(join(vault.path, '.obsidian', 'app.json'), '{"newFileLocation":"folder","newFileFolderPath":"Inbox"}');
		expect(await defaultNoteFolder(nodeFiles, vault.path)).toBe('Inbox');
	});
});
