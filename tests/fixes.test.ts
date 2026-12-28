import { describe, expect, it } from 'vitest';
import { mkdir, mkdtemp, rm, writeFile } from 'fs/promises';
import { tmpdir } from 'os';
import { join } from 'path';
import { parse } from 'yaml';
import { nodeFiles } from '../src/desktop';
import { sanitizeTitle } from '../src/create';
import { setList, setText } from '../src/frontmatter';
import { buildContent, loadNoteTypes } from '../src/note-types';
import { parseVaultList } from '../src/vaults';

const properties = (content: string) => parse(/^---\r?\n([\s\S]*?)---/.exec(content)?.[1] ?? '') as Record<string, unknown>;

describe('frontmatter', () => {
	it('handles unindented lists', () => {
		const note = '---\ntags:\n- issue\nstatus: open\n---\nbody\n';
		expect(properties(setList(note, 'tags', ['bug']))).toEqual({ tags: ['issue', 'bug'], status: 'open' });
		expect(properties(setText(note, 'tags', 'bug'))).toEqual({ tags: 'bug', status: 'open' });
	});

	it('leaves the body alone', () => {
		const body = 'project: see below\ntags: [a]\n';
		const note = `---\nx: 1\n---\n${body}`;
		const out = setList(setText(note, 'project', 'Home'), 'tags', ['b']);
		expect(out.endsWith(`---\n${body}`)).toBe(true);
		expect(properties(out)).toEqual({ x: 1, project: 'Home', tags: ['b'] });
	});

	it('quotes values YAML would misread', () => {
		for (const value of ['Phase 2: build', '#urgent', '[draft]', '{a}', '@me', 'a # b', '"q" r', 'ends:', '- x']) {
			expect(properties(setText('', 'k', value))).toEqual({ k: value });
			expect(properties(setList('', 'k', [value]))).toEqual({ k: [value] });
		}
		expect(setText('', 'url', 'https://a.b/c#d')).toContain('url: https://a.b/c#d\n');
	});

	it('keeps wikilinks and commas in inline lists', () => {
		const note = '---\ntopics: ["[[A]]", "b, c", [[D]]]\n---\n';
		const out = setList(note, 'topics', ['[[E]]', '[[A]]']);
		expect(out).toBe('---\ntopics: ["[[A]]", "b, c", [[D]], "[[E]]"]\n---\n');
	});

	it('keeps Windows line endings', () => {
		expect(setText('---\r\na: 1\r\n---\r\nbody', 'a', '2')).toBe('---\r\na: 2\r\n---\r\nbody');
	});
});

describe('other fixes', () => {
	it('uses the local date', () => {
		expect(buildContent('{{date}}', 't', [], {}, '', new Date(2026, 0, 5, 23, 30))).toBe('2026-01-05');
		expect(buildContent('{{date}}', 't', [], {}, '', new Date(2026, 0, 5, 0, 30))).toBe('2026-01-05');
	});

	it('never leaves a leading dot', () => {
		expect(sanitizeTitle('. .env notes')).toBe('env notes');
	});

	it('tolerates damaged fields', async () => {
		const root = await mkdtemp(join(tmpdir(), 'cross-vault-fields-'));
		const dir = join(root, '.obsidian', 'plugins', 'filtered-file-commands');
		await mkdir(dir, { recursive: true });
		await writeFile(join(dir, 'data.json'), JSON.stringify({ noteTypes: [
			{ id: '1', name: 'A', fields: {} },
			{ id: '2', name: 'B', fields: [null, { key: 'k' }] },
		] }));
		expect((await loadNoteTypes(nodeFiles, root)).map((type) => type.fields.length)).toEqual([0, 1]);
		await rm(root, { recursive: true, force: true });
	});

	it('tells apart vaults with the same folder name', () => {
		const json = JSON.stringify({ vaults: { a: { path: '/Work/Notes' }, b: { path: '/Home/Notes' } } });
		expect(parseVaultList(json, '/x').map((vault) => vault.name)).toEqual(['Notes (Home)', 'Notes (Work)']);
	});
});
