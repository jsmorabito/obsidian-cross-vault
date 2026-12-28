import { App, Notice, SuggestModal } from 'obsidian';
import type CrossVaultPlugin from '../main';
import { IndexedNote, SearchResult, searchNotes } from '../search';

export class SearchModal extends SuggestModal<SearchResult> {
	private notes: Promise<IndexedNote[]>;

	/** `insert` puts a link in the editor; on its own, search offers it with Shift+Enter. */
	constructor(app: App, private plugin: CrossVaultPlugin, private insert: ((note: IndexedNote) => void) | null, private insertOnly = false) {
		super(app);
		this.setPlaceholder(insertOnly ? 'Link to a note in another vault...' : 'Search other vaults...');
		if (insert && !insertOnly) {
			this.scope.register(['Shift'], 'Enter', (event) => {
				this.selectActiveSuggestion(event);
				return false;
			});
			this.setInstructions([{ command: '↵', purpose: 'to open' }, { command: 'shift ↵', purpose: 'to insert a link' }]);
		}
		this.emptyStateText = 'No matching notes.';
		this.notes = plugin.index.refresh(plugin.vaults()).then(({ notes, failed }) => {
			if (failed.length) new Notice(`Couldn't read: ${failed.map((vault) => vault.name).join(', ')}`);
			return notes;
		});
	}

	async getSuggestions(query: string): Promise<SearchResult[]> {
		return searchNotes(await this.notes, query, this.plugin.settings.searchContent);
	}

	renderSuggestion({ note, snippet }: SearchResult, el: HTMLElement): void {
		el.addClass('mod-complex');
		const content = el.createDiv({ cls: 'suggestion-content' });
		content.createDiv({ cls: 'suggestion-title', text: note.title });
		content.createDiv({ cls: 'suggestion-note', text: snippet || note.path });
		el.createDiv({ cls: 'suggestion-aux' }).createSpan({ cls: 'suggestion-flair', text: note.vault.name });
	}

	onChooseSuggestion({ note }: SearchResult, event: MouseEvent | KeyboardEvent): void {
		if (this.insert && (this.insertOnly || event.shiftKey)) this.insert(note);
		else this.plugin.open(note.vault, note.path);
	}
}
