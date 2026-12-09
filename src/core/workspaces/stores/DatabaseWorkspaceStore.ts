import type {
	WorkspaceSnapshot,
	WorkspaceSnapshotRow,
	WorkspaceStoreInterface,
} from '../../types.js'
import type { TableInterface } from '@orkestrel/database'
import { isWorkspaceSnapshot } from '../../validators.js'

/**
 * Persists workspace snapshots in a database table.
 *
 * Snapshots occupy one opaque column and are narrowed when read back from the storage boundary.
 *
 * @example
 * ```ts
 * import { rawShape, stringShape } from '@orkestrel/contract'
 * import { createDatabase, createInMemoryDriver } from '@orkestrel/database'
 * import { DatabaseWorkspaceStore } from '@orkestrel/workspace'
 *
 * const database = createDatabase({
 * 	driver: createInMemoryDriver(),
 * 	tables: { workspaces: { id: stringShape(), snapshot: rawShape({}) } },
 * })
 * const store = new DatabaseWorkspaceStore(database.table('workspaces'))
 * ```
 */
export class DatabaseWorkspaceStore implements WorkspaceStoreInterface {
	readonly #table: TableInterface<WorkspaceSnapshotRow>

	/**
	 * Wraps a workspace snapshot table.
	 *
	 * @param table - The table keyed by workspace identifier
	 */
	constructor(table: TableInterface<WorkspaceSnapshotRow>) {
		this.#table = table
	}

	/**
	 * Reads a row from the database table and narrows its snapshot when valid.
	 *
	 * @param id - The workspace identifier
	 * @returns The snapshot, or `undefined` when absent or invalid
	 */
	async get(id: string): Promise<WorkspaceSnapshot | undefined> {
		const row = await this.#table.get(id)
		if (row === undefined) return undefined
		return isWorkspaceSnapshot(row.snapshot) ? row.snapshot : undefined
	}

	/**
	 * Writes or replaces a workspace snapshot row in the database table.
	 *
	 * @param snapshot - The snapshot to persist
	 * @returns A promise that resolves when persistence completes
	 */
	async set(snapshot: WorkspaceSnapshot): Promise<void> {
		await this.#table.set({ id: snapshot.id, snapshot })
	}

	/**
	 * Removes a workspace snapshot row from the database table when present.
	 *
	 * @param id - The workspace identifier
	 * @returns A promise that resolves when deletion completes
	 */
	async delete(id: string): Promise<void> {
		await this.#table.remove(id)
	}
}
