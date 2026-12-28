import { describe, expect, it } from 'vitest';
import { mkdtemp, readFile, rm, writeFile } from 'fs/promises';
import { tmpdir } from 'os';
import { join } from 'path';
import { nodeFiles } from '../src/desktop';
import { copyToVault } from '../src/move';

describe('copy to vault', () => {
	it('copies byte for byte and never replaces a file', async () => {
		const vault = await mkdtemp(join(tmpdir(), 'cross-vault-move-'));
		const data = new Uint8Array([0, 200, 255]).buffer;
		expect(await copyToVault(nodeFiles, vault, 'img', 'b.png', data)).toBe('img/b.png');
		expect([...(await readFile(join(vault, 'img/b.png')))]).toEqual([0, 200, 255]);
		await writeFile(join(vault, 'a.md'), 'keep');
		await expect(copyToVault(nodeFiles, vault, '', 'a.md', data)).rejects.toThrow('already exists');
		expect(await readFile(join(vault, 'a.md'), 'utf8')).toBe('keep');
		await rm(vault, { recursive: true, force: true });
	});
});
