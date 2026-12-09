import type { WorkspaceSnapshot, WorkspaceStoreInterface } from '../../types.js'

/**
 * Holds workspace snapshots in the current process.
 *
 * @example
 * ```ts
 * import { InMemoryWorkspaceStore } from '@orkestrel/workspace'
 *
 * const store = new InMemoryWorkspaceStore()
 * ```
 */
export class InMemoryWorkspaceStore implements WorkspaceStoreInterface {
	readonly #snapshots = new Map<string, WorkspaceSnapshot>()

	/**
	 * Resolves a snapshot from the in-memory map by workspace id.
	 *
	 * @param id - The workspace identifier
	 * @returns The snapshot, or `undefined` when absent
	 */
	get(id: string): Promise<WorkspaceSnapshot | undefined> {
		return Promise.resolve(this.#snapshots.get(id))
	}

	/**
	 * Stores or replaces a snapshot in the in-memory map under its identifier.
	 *
	 * @param snapshot - The snapshot to persist
	 * @returns A promise that resolves when persistence completes
	 */
	set(snapshot: WorkspaceSnapshot): Promise<void> {
		this.#snapshots.set(snapshot.id, snapshot)
		return Promise.resolve()
	}

	/**
	 * Deletes a snapshot from the in-memory map when present.
	 *
	 * @param id - The workspace identifier
	 * @returns A promise that resolves when deletion completes
	 */
	delete(id: string): Promise<void> {
		this.#snapshots.delete(id)
		return Promise.resolve()
	}
}
