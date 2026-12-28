// Copies a file into another vault and confirms it arrived. Removing the
// original is the caller's job, and only after this succeeds.
import { placeFile } from './create';
import { ExistsError, Files, joinPath } from './files';

export const sameBytes = (a: ArrayBuffer, b: ArrayBuffer): boolean => {
	const other = new Uint8Array(b);
	return a.byteLength === b.byteLength && new Uint8Array(a).every((byte, i) => byte === other[i]);
};

export async function copyToVault(files: Files, vaultPath: string, folder: string, fileName: string, data: ArrayBuffer): Promise<string> {
	// Nothing is deleted in another vault, so a broken copy has to be named for the user.
	const leftover = (path: string): Error =>
		new Error(`The copy is incomplete, so the original was kept. Delete "${path}" from the other vault before trying again.`);
	let written = '';
	const path = await placeFile(files, vaultPath, folder, fileName, async (full) => {
		written = full.slice(vaultPath.length + 1);
		try {
			await files.writeNewBytes(full, data);
		} catch (error) {
			if (error instanceof ExistsError) throw error;
			const partial = await files.stat(full).then(() => true, () => false);
			throw partial ? leftover(written) : error;
		}
	});
	const { size } = await files.stat(joinPath(vaultPath, path));
	if (size !== data.byteLength) throw leftover(path);
	return path;
}
