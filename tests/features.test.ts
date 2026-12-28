import { describe, expect, it } from 'vitest';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'fs/promises';
import { tmpdir } from 'os';
import { join } from 'path';
import { AttachmentRef, attachmentFolder, copyAttachment, rewriteLinks } from '../src/attachments';
import { nodeFiles } from '../src/desktop';
import { crossVaultLink, movedStub, vaultKey } from '../src/links';

describe('links', () => {
	const work = { id: '1', name: 'Work', path: '/a/Work' };
	it('names a vault by folder unless two share it', () => {
		expect(vaultKey(work, [work], 'Here')).toBe('Work');
		expect(vaultKey(work, [work], 'Work')).toBe('1');
		expect(vaultKey(work, [work, { id: '2', name: 'Work', path: '/b/Work' }], 'Here')).toBe('1');
	});
	it('survives brackets and parentheses', () => {
		expect(crossVaultLink('My Vault', 'a (1).md', 'a [1]')).toBe('[a \\[1\\]](obsidian://open?vault=My%20Vault&file=a%20%281%29.md)');
	});
	it('keeps aliases in the note left behind', () => {
		expect(movedStub('[x](y)', 'Work', ['Old: name'])).toBe('---\naliases:\n  - "Old: name"\n---\n\nMoved to Work: [x](y)\n');
		expect(movedStub('[x](y)', 'Work', [])).toBe('Moved to Work: [x](y)\n');
	});
});

describe('attachments', () => {
	it('points links at the new place', () => {
		const refs: AttachmentRef[] = [
			{ original: '![[pic.png|200]]', link: 'pic.png', path: 'pic.png' },
			{ original: '[doc](old/my%20doc.pdf#page=2)', link: 'old/my doc.pdf#page=2', path: 'old/my doc.pdf' },
			{ original: '![[stays.png]]', link: 'stays.png', path: 'stays.png' },
		];
		const moved = new Map([['pic.png', 'files/pic 1.png'], ['old/my doc.pdf', 'files/my doc.pdf']]);
		expect(rewriteLinks('![[pic.png|200]] [doc](old/my%20doc.pdf#page=2) ![[stays.png]] ![[pic.png|200]]', refs, moved))
			.toBe('![[files/pic 1.png|200]] [doc](files/my%20doc.pdf#page=2) ![[stays.png]] ![[files/pic 1.png|200]]');
	});

	it('renames each link once and keeps titles', () => {
		const refs: AttachmentRef[] = [
			{ original: '![[a.png]]', link: 'a.png', path: 'a.png' },
			{ original: '![[a 1.png]]', link: 'a 1.png', path: 'a 1.png' },
			{ original: '![x](b.png "Figure 1")', link: 'b.png', path: 'b.png' },
		];
		const moved = new Map([['a.png', 'a 1.png'], ['a 1.png', 'a 1 1.png'], ['b.png', 'in/b.png']]);
		expect(rewriteLinks('![[a.png]] ![[a 1.png]] ![x](b.png "Figure 1")', refs, moved)).toBe('![[a 1.png]] ![[a 1 1.png]] ![x](in/b.png "Figure 1")');
	});

	it("follows the target vault's attachment setting and never replaces a file", async () => {
		const vault = await mkdtemp(join(tmpdir(), 'cross-vault-att-'));
		await mkdir(join(vault, '.obsidian'));
		expect(await attachmentFolder(nodeFiles, vault, 'In')).toBe('');
		for (const [setting, folder] of [['Assets', 'Assets'], ['./', 'In'], ['./img', 'In/img'], ['/', '']]) {
			await writeFile(join(vault, '.obsidian', 'app.json'), JSON.stringify({ attachmentFolderPath: setting }));
			expect(await attachmentFolder(nodeFiles, vault, 'In')).toBe(folder);
		}
		await writeFile(join(vault, '.obsidian', 'app.json'), JSON.stringify({ attachmentFolderPath: '.hidden' }));
		await expect(attachmentFolder(nodeFiles, vault, '')).rejects.toThrow('The other vault keeps attachments');
		await writeFile(join(vault, 'a.png'), 'keep');
		expect(await copyAttachment(nodeFiles, vault, '', 'a.png', new ArrayBuffer(2))).toBe('a 1.png');
		expect(await readFile(join(vault, 'a.png'), 'utf8')).toBe('keep');
		await rm(vault, { recursive: true, force: true });
	});
});
