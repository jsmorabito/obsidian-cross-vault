import { readdir, readFile, stat } from 'fs/promises';
import { join } from 'path';
import type { VaultInfo } from './vaults';

const MAX_CONTENT_BYTES = 1_000_000;
const BATCH = 32;

export interface IndexedNote {
	vault: VaultInfo;
	/** Path inside the vault, with forward slashes. */
	path: string;
	title: string;
	aliases: string[];
	content: string;
	mtime: number;
}

export interface SearchResult {
	note: IndexedNote;
	score: number;
	snippet: string;
}

/** Aliases written in frontmatter as a string, an inline list or a block list. */
export function parseAliases(text: string): string[] {
	const frontmatter = /^---\r?\n([\s\S]*?)\r?\n---/.exec(text)?.[1];
	if (!frontmatter) return [];
	const match = /^alias(?:es)?:[ \t]*(.*(?:\r?\n[ \t]*-[ \t]+.*)*)/m.exec(frontmatter);
	if (!match?.[1]) return [];
	const value = match[1].trim();
	const items = value.startsWith('-')
		? value.split(/\r?\n/).map((line) => line.replace(/^\s*-\s+/, ''))
		: value.replace(/^\[|\]$/g, '').split(',');
	return items.map((item) => item.trim().replace(/^(["'])(.*)\1$/, '$2')).filter(Boolean);
}

/** Markdown files under `root`, skipping dot folders, node_modules and symlinks. */
export async function listMarkdownFiles(root: string, dir = ''): Promise<string[]> {
	const entries = await readdir(join(root, dir), { withFileTypes: true });
	const files: string[] = [];
	for (const entry of entries) {
		if (entry.name.startsWith('.') || entry.name === 'node_modules') continue;
		const path = dir ? `${dir}/${entry.name}` : entry.name;
		if (entry.isDirectory()) files.push(...(await listMarkdownFiles(root, path).catch(() => [])));
		else if (entry.isFile() && entry.name.toLowerCase().endsWith('.md')) files.push(path);
	}
	return files;
}

export class NoteIndex {
	private cache = new Map<string, IndexedNote>();

	/** Re-reads only the files that changed since the last refresh. */
	async refresh(vaults: VaultInfo[]): Promise<{ notes: IndexedNote[]; failed: VaultInfo[] }> {
		const next = new Map<string, IndexedNote>();
		const failed: VaultInfo[] = [];
		for (const vault of vaults) {
			let files: string[];
			try {
				files = await listMarkdownFiles(vault.path);
			} catch {
				failed.push(vault);
				continue;
			}
			for (let i = 0; i < files.length; i += BATCH) {
				await Promise.all(files.slice(i, i + BATCH).map(async (path) => {
					const full = join(vault.path, path);
					try {
						const info = await stat(full);
						const cached = this.cache.get(full);
						if (cached?.mtime === info.mtimeMs) {
							next.set(full, cached);
							return;
						}
						const text = info.size <= MAX_CONTENT_BYTES ? await readFile(full, 'utf8') : '';
						next.set(full, {
							vault,
							path,
							title: path.slice(path.lastIndexOf('/') + 1, -3),
							aliases: parseAliases(text),
							content: text,
							mtime: info.mtimeMs,
						});
					} catch {
						// The file vanished or can't be read; leave it out.
					}
				}));
			}
		}
		this.cache = next;
		return { notes: [...next.values()], failed };
	}
}

function snippetAround(content: string, index: number): string {
	const start = Math.max(0, index - 30);
	return content.slice(start, index + 70).replace(/\s+/g, ' ').trim();
}

/** Every word of the query must appear somewhere; title matches rank first, then newest. */
export function searchNotes(notes: IndexedNote[], query: string, includeContent: boolean, limit = 50): SearchResult[] {
	const words = query.toLowerCase().split(/\s+/).filter(Boolean);
	const phrase = words.join(' ');
	const results: SearchResult[] = [];
	for (const note of notes) {
		const title = note.title.toLowerCase();
		const aliases = note.aliases.join('\n').toLowerCase();
		const path = note.path.toLowerCase();
		const content = includeContent ? note.content.toLowerCase() : '';
		let score = title === phrase ? 100 : title.startsWith(phrase) && phrase ? 50 : 0;
		let snippet = '';
		const matched = words.every((word) => {
			if (title.includes(word)) score += 10;
			else if (aliases.includes(word)) score += 8;
			else if (path.includes(word)) score += 4;
			else {
				const index = content.indexOf(word);
				if (index < 0) return false;
				score += 1;
				snippet ||= snippetAround(note.content, index);
			}
			return true;
		});
		if (matched) results.push({ note, score, snippet });
	}
	return results.sort((a, b) => b.score - a.score || b.note.mtime - a.note.mtime).slice(0, limit);
}
