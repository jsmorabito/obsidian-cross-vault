import { describe, expect, it } from 'vitest';
import { createNote } from '../src/create';
import { isExcluded, setExcluded } from '../src/files';
import { CapacitorFilesystem, capacitorFiles, mobileVaults } from '../src/mobile';
import { createTypedNote, loadNoteTypes } from '../src/note-types';
import { copyToVault } from '../src/move';
import { NoteIndex, searchNotes } from '../src/search';

/** A stand-in for the phone's Documents folder. Like Capacitor, its write replaces files. */
function phone(initial: Record<string, string>) {
	const files = new Map(Object.entries(initial));
	const made = new Set<string>();
	const isDirectory = (path: string) => path === '' || made.has(path) || [...files.keys()].some((key) => key.startsWith(`${path}/`));
	const stat = (path: string) => {
		if (files.has(path)) return { type: 'file', mtime: 1, size: files.get(path)?.length };
		if (isDirectory(path)) return { type: 'directory', mtime: 1, size: 0 };
		throw new Error('File does not exist');
	};
	const filesystem: CapacitorFilesystem = {
		readdir: async ({ path }) => {
			if (!isDirectory(path)) throw new Error('Folder does not exist');
			const prefix = path ? `${path}/` : '';
			const names = new Set([...files.keys()].filter((key) => key.startsWith(prefix)).map((key) => key.slice(prefix.length).split('/')[0] ?? ''));
			return { files: [...names].map((name) => ({ name, ...stat(prefix + name) })) };
		},
		stat: async ({ path }) => stat(path),
		readFile: async ({ path }) => {
			const data = files.get(path);
			if (data === undefined) throw new Error('File does not exist');
			return { data };
		},
		writeFile: async ({ path, data, encoding }) => { files.set(path, encoding ? data : atob(data)); },
		mkdir: async ({ path }) => { made.add(path); },
	};
	return { files, filesystem, access: capacitorFiles(filesystem) };
}

describe('phone', () => {
	it('lists the other vaults', async () => {
		const { access } = phone({ 'Here/a.md': '', 'Test/a.md': '', 'My Notes/a.md': '', '.Trash/x.md': '' });
		expect((await mobileVaults(access, 'Here/')).map((vault) => vault.path)).toEqual(['My Notes', 'Test']);
	});

	it('searches another vault', async () => {
		const { access } = phone({ 'Test/sub/Garden.md': 'plants', 'Test/.obsidian/hidden.md': 'plants' });
		const { notes } = await new NoteIndex(access).refresh([{ id: 'Test', name: 'Test', path: 'Test' }]);
		expect(searchNotes(notes, 'plants', true).map((result) => result.note.path)).toEqual(['sub/Garden.md']);
	});

	it('creates a note and never replaces one', async () => {
		const { access, files } = phone({ 'Test/a.md': 'keep' });
		expect(await createNote(access, 'Test', 'In', 'New', 'body')).toBe('In/New.md');
		expect(files.get('Test/In/New.md')).toBe('body');
		await expect(createNote(access, 'Test', '', 'a', 'gone')).rejects.toThrow('already exists');
		expect(files.get('Test/a.md')).toBe('keep');
		await expect(createNote(access, 'Test', '../Other', 'x', '')).rejects.toThrow();
	});

	it('creates a typed note from that vault\'s template', async () => {
		const data = JSON.stringify({ noteTypes: [{ id: '1', name: 'Task', templatePath: 'T.md', saveFolder: 'Tasks', fields: [{ key: 'project' }] }] });
		const { access, files } = phone({ 'Test/.obsidian/plugins/filtered-file-commands/data.json': data, 'Test/T.md': '# {{title}}' });
		const [type] = await loadNoteTypes(access, 'Test');
		if (!type) throw new Error('no type');
		await createTypedNote(access, 'Test', type, type.folder, 'Do it', { project: 'Home' }, '');
		expect(files.get('Test/Tasks/Do it.md')).toBe('---\nproject: Home\n---\n\n# Do it');
	});

	it('copies a file byte for byte and never replaces one', async () => {
		const { access, files } = phone({ 'Test/a.png': 'keep' });
		const data = new Uint8Array([0, 200, 255]).buffer;
		expect(await copyToVault(access, 'Test', 'img', 'b.png', data)).toBe('img/b.png');
		expect([...(files.get('Test/img/b.png') ?? '')].map((char) => char.charCodeAt(0))).toEqual([0, 200, 255]);
		await expect(copyToVault(access, 'Test', '', 'a.png', data)).rejects.toThrow('already exists');
		expect(files.get('Test/a.png')).toBe('keep');
	});

	it('never writes over a file just because stat fails', async () => {
		const { files, filesystem } = phone({ 'Test/a.md': 'keep' });
		const access = capacitorFiles({ ...filesystem, stat: async () => { throw new Error('stat broke'); } });
		await expect(access.writeNew('Test/a.md', 'gone')).rejects.toThrow();
		await expect(access.writeNewBytes('Test/A.md', new ArrayBuffer(1))).rejects.toThrow();
		expect([...files]).toEqual([['Test/a.md', 'keep']]);
	});

	it('names the broken copy it leaves behind', async () => {
		const { access } = phone({ 'Test/a.md': '' });
		const short = { ...access, writeNewBytes: (path: string) => access.writeNew(path, '') };
		await expect(copyToVault(short, 'Test', '', 'b.png', new ArrayBuffer(3))).rejects.toThrow('Delete "b.png"');
	});

	it('keeps a vault excluded across devices', () => {
		const desktop = { id: '9f2c', name: 'Work', path: '/Users/me/Work' };
		const onPhone = { id: 'Work', name: 'Work', path: 'Work' };
		const excluded = setExcluded([], desktop, true);
		expect(isExcluded(excluded, onPhone)).toBe(true);
		expect(isExcluded(setExcluded(excluded, onPhone, false), onPhone)).toBe(false);
	});
});
