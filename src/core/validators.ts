import type { FileInterface, WorkspaceSnapshot } from './types.js'
import {
	arrayOf,
	isNonEmptyString,
	isNonNegativeInteger,
	isString,
	literalOf,
	recordOf,
	unionOf,
} from '@orkestrel/contract'

/**
 * Narrows an unknown value to an immutable file record.
 *
 * @remarks
 * Requires an exact plain record matching {@link FileInterface}: a non-empty `path`, exact
 * text or binary `content` without extra string keys, a `'created'` or `'modified'` `state`,
 * and non-negative integer `size` and `lines`. Extra own string keys, including non-enumerable
 * ones, are refused; symbol keys are ignored for JSON fidelity.
 *
 * @param value - The value to inspect
 * @returns True if the value has the file shape; false otherwise
 *
 * @example
 * ```ts
 * isFile({ path: 'a.txt', content: { text: 'a', language: 'text' }, state: 'created', size: 1, lines: 1 })
 * ```
 */
export function isFile(value: unknown): value is FileInterface {
	return recordOf({
		path: isNonEmptyString,
		content: unionOf(
			recordOf({ text: isString, language: isString }),
			recordOf({
				base64: isString,
				mime: literalOf('image/png', 'image/jpeg', 'image/gif', 'image/webp'),
			}),
		),
		state: literalOf('created', 'modified'),
		size: isNonNegativeInteger,
		lines: isNonNegativeInteger,
	})(value)
}

/**
 * Narrows an unknown value to a workspace snapshot.
 *
 * @remarks
 * Requires an exact plain record with a non-empty `id` and a dense array of valid
 * {@link FileInterface} records. Extra own string keys, including non-enumerable ones, are
 * refused; symbol keys are ignored for JSON fidelity.
 *
 * @param value - The value read from a persistence boundary
 * @returns True if the value has the workspace snapshot shape; false otherwise
 *
 * @example
 * ```ts
 * isWorkspaceSnapshot({ id: 'work', files: [] }) // true
 * ```
 */
export function isWorkspaceSnapshot(value: unknown): value is WorkspaceSnapshot {
	return recordOf({
		id: isNonEmptyString,
		files: arrayOf(isFile),
	})(value)
}
