/**
 * Local Collaborate shortlist (Svelte 5 runes). In memory for this tab only.
 *
 * Later: wire this to the workspace Compare shortlist, so suggestions can be compared side by
 * side, and to Funders, where shortlisted charities become possible co-applicants.
 */
import type { ReasonKind } from './logic.js';

export type ShortlistEntry = {
	id: string;
	name: string;
	number: string;
	focusId: string;
	/** The group it was added from. */
	reason: ReasonKind;
	illustrative: boolean;
};

class CollaborateShortlist {
	entries = $state<ShortlistEntry[]>([]);

	has(id: string) {
		return this.entries.some((e) => e.id === id);
	}

	add(entry: ShortlistEntry) {
		if (!this.has(entry.id)) this.entries = [...this.entries, entry];
	}

	remove(id: string) {
		this.entries = this.entries.filter((e) => e.id !== id);
	}

	toggle(entry: ShortlistEntry) {
		if (this.has(entry.id)) this.remove(entry.id);
		else this.add(entry);
	}

	clear() {
		this.entries = [];
	}
}

export const shortlist = new CollaborateShortlist();
