import { attempt } from '@orkestrel/contract'
import type { WorkspaceEventMap } from '@src/core'
import {
	createBinaryContent,
	createFile,
	createWorkspace,
	isTextContent,
	isWorkspaceError,
	rangeOf,
	Workspace,
} from '@src/core'
import { createRecorder, createRecorders } from '@orkestrel/test'
import { describe, expect, it } from 'vitest'
import {
	createSecretWorkspace,
	imageWorkspace,
	MALFORMED_PATHS,
	SCOPED_SEARCH_OPTIONS,
} from '../../../setup.js'

// The in-memory Workspace edit surface (real data, no mocks). Every edit
// replaces the immutable File at a path (transitioning created → modified); the modality
// matrix governs text-only ops on a binary file; the emitter observes each mutation after
// it completes. The edit surface itself only ever mints TEXT Files, so a genuine binary File
// (built with the public createFile + createBinaryContent) is placed through the Workspace's
// optional construction-time seed — the same hydration seam a future FileStore uses — never
// a stub.

describe('Workspace — write / read round-trip + state transition', () => {
	it('writes a new text file as created and reads it back', () => {
		const workspace = createWorkspace()

		workspace.write('src/main.ts', 'const x = 1')

		expect(workspace.read('src/main.ts')).toBe('const x = 1')
		expect(workspace.file('src/main.ts')?.state).toBe('created')
		expect(workspace.count).toBe(1)
	})

	it('transitions an existing file to modified on a re-write', () => {
		const workspace = createWorkspace()

		workspace.write('a.ts', 'first')
		expect(workspace.file('a.ts')?.state).toBe('created')
		workspace.write('a.ts', 'second')

		expect(workspace.read('a.ts')).toBe('second')
		expect(workspace.file('a.ts')?.state).toBe('modified')
		expect(workspace.count).toBe(1)
	})

	it('infers the language from the path on a fresh write, preserving it on re-write', () => {
		const workspace = createWorkspace()

		workspace.write('main.ts', 'x')
		const created = workspace.file('main.ts')
		expect(
			created !== undefined && isTextContent(created.content) && created.content.language,
		).toBe('typescript')

		workspace.write('main.ts', 'y')
		const modified = workspace.file('main.ts')
		expect(
			modified !== undefined && isTextContent(modified.content) && modified.content.language,
		).toBe('typescript')
	})

	it('mints a NEW immutable File on each edit (never mutates in place)', () => {
		const workspace = createWorkspace()

		workspace.write('a.ts', 'one')
		const before = workspace.file('a.ts')
		workspace.write('a.ts', 'two')
		const after = workspace.file('a.ts')

		expect(before).not.toBe(after)
		expect(before !== undefined && isTextContent(before.content) && before.content.text).toBe('one')
		expect(after !== undefined && isTextContent(after.content) && after.content.text).toBe('two')
	})

	it('reads an absent path as undefined', () => {
		expect(createWorkspace().read('missing.ts')).toBeUndefined()
	})
})

describe('Workspace — ranged write (splice) + clamping', () => {
	it('splices a range of an existing text file and marks it modified', () => {
		const workspace = createWorkspace()
		workspace.write('a.ts', 'const x = 1')

		workspace.write('a.ts', '2', rangeOf(1, 11, 1, 12)) // replace the '1'

		expect(workspace.read('a.ts')).toBe('const x = 2')
		expect(workspace.file('a.ts')?.state).toBe('modified')
	})

	it('clamps a past-the-end range to the content', () => {
		const workspace = createWorkspace()
		workspace.write('a.ts', 'abc')

		workspace.write('a.ts', 'XYZ', rangeOf(1, 2, 9, 9)) // from column 2 to the end

		expect(workspace.read('a.ts')).toBe('aXYZ')
	})

	it('reads a clamped range, reporting the actual span applied', () => {
		const workspace = createWorkspace()
		workspace.write('a.ts', 'hello\nworld')

		const result = workspace.read('a.ts', rangeOf(1, 1, 1, 6))

		expect(result).toEqual({ content: 'hello', range: rangeOf(1, 1, 1, 6) })
	})

	it('reports the trimmed range when the read reaches past the end', () => {
		const workspace = createWorkspace()
		workspace.write('a.ts', 'ab')

		const result = workspace.read('a.ts', rangeOf(1, 1, 9, 9))

		expect(result).toEqual({ content: 'ab', range: rangeOf(1, 1, 1, 3) })
	})

	it('throws RANGE on a structurally invalid ranged write (inverted / sub-1)', () => {
		const workspace = createWorkspace()
		workspace.write('a.ts', 'abc')

		expect(() => workspace.write('a.ts', 'x', rangeOf(2, 1, 1, 1))).toThrow(
			expect.objectContaining({ name: 'WorkspaceError', code: 'RANGE' }),
		)
		expect(() => workspace.write('a.ts', 'x', rangeOf(0, 1, 1, 1))).toThrow(
			expect.objectContaining({ code: 'RANGE' }),
		)
	})

	it('throws MISSING on a ranged write to an absent path (no text file to splice)', () => {
		expect(() => createWorkspace().write('missing.ts', 'x', rangeOf(1, 1, 1, 1))).toThrow(
			expect.objectContaining({
				code: 'MISSING',
				message: 'Cannot splice a range of a missing file: missing.ts',
			}),
		)
	})
})

describe('Workspace — prepend / append (incl. create-on-absent)', () => {
	it('prepends and appends to an existing file', () => {
		const workspace = createWorkspace()
		workspace.write('a.ts', 'middle')

		workspace.prepend('a.ts', 'start ')
		workspace.append('a.ts', ' end')

		expect(workspace.read('a.ts')).toBe('start middle end')
		expect(workspace.file('a.ts')?.state).toBe('modified')
	})

	it('creates the file on prepend / append to an absent path (missing treated as empty)', () => {
		const workspace = createWorkspace()

		workspace.prepend('p.ts', 'hello')
		workspace.append('q.ts', 'world')

		expect(workspace.read('p.ts')).toBe('hello')
		expect(workspace.read('q.ts')).toBe('world')
		expect(workspace.file('p.ts')?.state).toBe('created')
		expect(workspace.file('q.ts')?.state).toBe('created')
	})

	it('applies a record batch of prepends / appends per entry', () => {
		const workspace = createWorkspace()
		workspace.write({ 'a.ts': 'A', 'b.ts': 'B' })

		workspace.prepend({ 'a.ts': '1', 'b.ts': '2' })

		expect(workspace.read('a.ts')).toBe('1A')
		expect(workspace.read('b.ts')).toBe('2B')
	})
})

describe('Workspace — batch write / read / has', () => {
	it('writes a record batch, one File per entry', () => {
		const workspace = createWorkspace()

		workspace.write({ 'a.ts': 'aaa', 'b.ts': 'bbb' })

		expect(workspace.count).toBe(2)
		expect(workspace.read(['a.ts', 'b.ts'])).toEqual({ 'a.ts': 'aaa', 'b.ts': 'bbb' })
	})

	it('omits absent paths from a batch read', () => {
		const workspace = createWorkspace()
		workspace.write('a.ts', 'x')

		expect(workspace.read(['a.ts', 'missing.ts'])).toEqual({ 'a.ts': 'x' })
	})

	it('reports membership for a single path and all-present for a batch', () => {
		const workspace = createWorkspace()
		workspace.write('a.ts', 'x')
		workspace.write('b.ts', 'y')

		expect(workspace.has('a.ts')).toBe(true)
		expect(workspace.has('missing.ts')).toBe(false)
		expect(workspace.has(['a.ts', 'b.ts'])).toBe(true) // every path present
		expect(workspace.has(['a.ts', 'missing.ts'])).toBe(false) // one absent fails the batch
		expect(workspace.has(['missing.ts', 'gone.ts'])).toBe(false)
	})
})

describe('Workspace — search', () => {
	it('finds literal substring matches with 1-based line/column + the full line', () => {
		const workspace = createWorkspace()
		workspace.write('a.ts', 'const x = 1\nconst y = 2')

		const matches = workspace.search('const')

		expect(matches).toEqual([
			{ path: 'a.ts', line: 1, column: 1, length: 5, content: 'const x = 1' },
			{ path: 'a.ts', line: 2, column: 1, length: 5, content: 'const y = 2' },
		])
	})

	it('reports a CRLF line without its carriage return, keeping the coordinates readable', () => {
		const workspace = createWorkspace()
		workspace.write('a.ts', 'const x = 1\r\nconst y = 2')

		const matches = workspace.search('const')

		// A line scan that split on '\n' alone leaves '\r' on every line but the last, so the
		// reported content lies and a `$`-anchored regex pattern never matches a line end.
		expect(matches.map((match) => match.content)).toEqual(['const x = 1', 'const y = 2'])
		// The reported line stays a valid input to a ranged read, whose offset arithmetic counts one
		// character per separator, so the search split and that arithmetic agree on line indices.
		expect(workspace.read('a.ts', rangeOf(2, 1, 2, 6))?.content).toBe('const')
	})

	it('matches every metacharacter in a default query as literal text', () => {
		const workspace = createWorkspace()
		workspace.write('a.ts', 'file1.ts\nfile[1].ts?\nfile[1]xts')

		const matches = workspace.search('file[1].ts?')

		expect(matches).toEqual([
			{ path: 'a.ts', line: 2, column: 1, length: 11, content: 'file[1].ts?' },
		])
		expect(workspace.search('(')).toEqual([])
	})

	it('treats the query as a regex when regex:true', () => {
		const workspace = createWorkspace()
		workspace.write('a.ts', 'a1 b2 c3')

		const matches = workspace.search('[a-z]\\d', { regex: true })

		expect(matches.map((m) => m.content)).toEqual(['a1 b2 c3', 'a1 b2 c3', 'a1 b2 c3'])
		expect(matches.map((m) => m.column)).toEqual([1, 4, 7])
	})

	it('is case-sensitive by default and case-insensitive with sensitive:false', () => {
		const workspace = createWorkspace()
		workspace.write('a.ts', 'Hello hello HELLO')

		expect(workspace.search('hello')).toHaveLength(1)
		expect(workspace.search('hello', { sensitive: false })).toHaveLength(3)
	})

	it('stops at the limit across files in insertion order', () => {
		const workspace = createWorkspace()
		workspace.write('a.ts', 'x x x')
		workspace.write('b.ts', 'x x')

		const matches = workspace.search('x', { limit: 4 })

		expect(matches).toHaveLength(4)
		expect(matches.map((m) => m.path)).toEqual(['a.ts', 'a.ts', 'a.ts', 'b.ts'])
	})

	it('throws PATTERN on an invalid regex', () => {
		expect(() => createWorkspace().search('(', { regex: true })).toThrow(
			expect.objectContaining({ name: 'WorkspaceError', code: 'PATTERN' }),
		)
	})

	it('terminates on a zero-width regex match without looping (the lastIndex guard)', () => {
		const workspace = createWorkspace()
		workspace.write('a.ts', 'baa')

		// `a*` can match the empty string — the per-line scan must advance past a
		// zero-width hit (bumping lastIndex) instead of re-matching the same index forever.
		const matches = workspace.search('a*', { regex: true })

		expect(matches.map((match) => match.column)).toEqual([1, 2, 4])
		expect(matches.map((match) => match.length)).toEqual([0, 2, 0])
	})

	it('returns no matches over an empty workspace', () => {
		expect(createWorkspace().search('anything')).toEqual([])
	})
})

describe('Workspace — replace', () => {
	it('replaces across every text file and tallies occurrences + files changed', () => {
		const workspace = createWorkspace()
		workspace.write('a.ts', 'const x = 1\nconst y = 2')
		workspace.write('b.ts', 'const z = 3')
		workspace.write('c.ts', 'let w = 4') // no match

		const result = workspace.replace('const', 'let')

		expect(result).toEqual({ occurrences: 3, files: 2 })
		expect(workspace.read('a.ts')).toBe('let x = 1\nlet y = 2')
		expect(workspace.read('b.ts')).toBe('let z = 3')
		expect(workspace.read('c.ts')).toBe('let w = 4') // untouched
	})

	it('marks each changed file modified and fires one write event per changed file', () => {
		const workspace = createWorkspace()
		workspace.write('a.ts', 'aa')
		workspace.write('b.ts', 'aa')
		const events = createRecorders<WorkspaceEventMap, 'write'>(workspace.emitter, ['write'])

		const result = workspace.replace('a', 'b')

		expect(result).toEqual({ occurrences: 4, files: 2 })
		expect(events.write.count).toBe(2) // one per changed file, not per occurrence
		expect(workspace.file('a.ts')?.state).toBe('modified')
	})

	it('replaces a default query containing metacharacters as literal text', () => {
		const workspace = createWorkspace()
		workspace.write('a.ts', 'a.b axb a.b')

		expect(workspace.replace('a.b', 'X')).toEqual({ occurrences: 2, files: 1 })
		expect(workspace.read('a.ts')).toBe('X axb X')
	})

	it('honors a regex replacement and a limit', () => {
		const workspace = createWorkspace()
		workspace.write('a.ts', 'a1 a2 a3')

		const result = workspace.replace('a\\d', 'X', { regex: true, limit: 2 })

		expect(result.occurrences).toBe(2)
		expect(workspace.read('a.ts')).toBe('X X a3')
	})

	it('shares sensitive behavior with search while keeping the default unchanged', () => {
		const workspace = createWorkspace()
		workspace.write('a.ts', 'Hello hello HELLO')

		expect(workspace.replace('hello', 'x')).toEqual({ occurrences: 1, files: 1 })
		expect(workspace.read('a.ts')).toBe('Hello x HELLO')
		expect(workspace.replace('hello', 'y', { sensitive: false })).toEqual({
			occurrences: 2,
			files: 1,
		})
		expect(workspace.read('a.ts')).toBe('y x y')
	})

	it('throws PATTERN on an invalid regex', () => {
		const workspace = createWorkspace()
		workspace.write('a.ts', 'x')

		expect(() => workspace.replace('(', 'y', { regex: true })).toThrow(
			expect.objectContaining({ code: 'PATTERN' }),
		)
	})
})

// `secret.md` sits first in insertion order, so a skip applied after the walk, or a limit counted
// before the skip, would surface its text or spend the limit on it.
describe('Workspace — paths', () => {
	it('searches the listed files alone, counting the limit within them', () => {
		const workspace = createSecretWorkspace()

		const matches = workspace.search('vault', { paths: ['notes.md'], limit: 2 })

		expect(matches.map((match) => [match.path, match.line])).toEqual([
			['notes.md', 1],
			['notes.md', 2],
		])
	})

	it('replaces in the listed files alone, leaving an unlisted file the same value', () => {
		const workspace = createSecretWorkspace()
		const secret = workspace.file('secret.md')
		const events = createRecorders<WorkspaceEventMap, 'write'>(workspace.emitter, ['write'])

		const result = workspace.replace('vault', 'safe', { paths: ['notes.md'] })

		expect(result).toEqual({ occurrences: 2, files: 1 })
		expect(workspace.file('secret.md')).toBe(secret)
		expect(events.write.calls.map(([file]) => file.path)).toEqual(['notes.md'])
		expect(workspace.read('notes.md')).toBe('The safe holds notes.\nThe safe holds more notes.')
	})

	it('lands a limited replacement in the listed file', () => {
		const workspace = createSecretWorkspace()
		const secret = workspace.file('secret.md')

		const result = workspace.replace('vault', 'safe', { paths: ['notes.md'], limit: 1 })

		expect(result).toEqual({ occurrences: 1, files: 1 })
		expect(workspace.file('secret.md')).toBe(secret)
		expect(workspace.read('notes.md')).toBe('The safe holds notes.\nThe vault holds more notes.')
	})

	it('reads an empty list as no file and a listed absent path as no error', () => {
		const workspace = createSecretWorkspace()
		const files = workspace.files()
		const events = createRecorders<WorkspaceEventMap, 'write'>(workspace.emitter, ['write'])

		expect(workspace.search('vault', { paths: [] })).toEqual([])
		expect(workspace.replace('vault', 'safe', { paths: [] })).toEqual({ occurrences: 0, files: 0 })
		expect(workspace.search('vault', { paths: ['ghost.md'] })).toEqual([])
		expect(workspace.replace('vault', 'safe', { paths: ['ghost.md'] })).toEqual({
			occurrences: 0,
			files: 0,
		})
		expect(workspace.files().every((file, index) => file === files[index])).toBe(true)
		expect(events.write.count).toBe(0)
		expect(
			workspace.search('vault', { paths: ['ghost.md', 'notes.md'] }).map((match) => match.path),
		).toEqual(['notes.md', 'notes.md'])
		// The pattern compiles before the list is read, so an empty list still refuses bad source.
		expect(() => workspace.search('(', { regex: true, paths: [] })).toThrow(
			expect.objectContaining({ code: 'PATTERN' }),
		)
	})

	it('stays inside the list under every regex, sensitive, and limit setting', () => {
		// `notes.md` holds the query once on each of its two lines, so a row's expected count is its
		// limit capped at two, read from the fixture rather than from the walk under test.
		const observed = SCOPED_SEARCH_OPTIONS.map((options) => {
			const workspace = createSecretWorkspace()
			const secret = workspace.file('secret.md')
			const events = createRecorders<WorkspaceEventMap, 'write'>(workspace.emitter, ['write'])
			const hits = workspace.search('vault', { ...options, paths: ['notes.md'] })
			const result = workspace.replace('vault', 'safe', { ...options, paths: ['notes.md'] })
			return {
				options,
				hits: hits.map((hit) => [hit.path, hit.line]),
				result,
				kept: workspace.file('secret.md') === secret,
				writes: events.write.calls.map(([file]) => file.path),
			}
		})

		expect(SCOPED_SEARCH_OPTIONS).toHaveLength(36)
		expect(observed).toEqual(
			SCOPED_SEARCH_OPTIONS.map((options) => ({
				options,
				hits: [
					['notes.md', 1],
					['notes.md', 2],
				].slice(0, Math.min(options.limit ?? 2, 2)),
				result: { occurrences: Math.min(options.limit ?? 2, 2), files: 1 },
				kept: true,
				writes: ['notes.md'],
			})),
		)
	})

	it('matches a listed path exactly and acts once for a repeated path', () => {
		const workspace = createSecretWorkspace()
		const files = workspace.files()
		const unmatched = ['./notes.md', 'NOTES.md', 'SECRET.md']

		expect(workspace.search('vault', { paths: unmatched })).toEqual([])
		expect(workspace.replace('vault', 'safe', { paths: unmatched })).toEqual({
			occurrences: 0,
			files: 0,
		})
		expect(workspace.files().every((file, index) => file === files[index])).toBe(true)
		expect(
			workspace
				.search('vault', { paths: ['notes.md', 'notes.md', 'notes.md'] })
				.map((hit) => [hit.path, hit.line]),
		).toEqual([
			['notes.md', 1],
			['notes.md', 2],
		])
		expect(workspace.replace('vault', 'safe', { paths: ['notes.md', 'notes.md'] })).toEqual({
			occurrences: 2,
			files: 1,
		})
		expect(workspace.file('secret.md')).toBe(files[0])
	})

	it.for(MALFORMED_PATHS.map(([name, value]) => ({ name, value })))(
		'refuses $name as paths for search and replace without changing files',
		({ value }) => {
			const workspace = createSecretWorkspace()
			const files = workspace.files()

			const outcomes = [
				attempt(() => Reflect.apply(workspace.search, workspace, ['vault', { paths: value }])),
				attempt(() =>
					Reflect.apply(workspace.replace, workspace, ['vault', 'safe', { paths: value }]),
				),
			]

			expect(
				outcomes.map(
					(outcome) => !outcome.success && isWorkspaceError(outcome.error) && outcome.error.code,
				),
			).toEqual(['PATHS', 'PATHS'])
			expect(workspace.files().every((file, index) => file === files[index])).toBe(true)
		},
	)
})

describe('Workspace — move', () => {
	it('re-keys a file to a new path and marks it modified', () => {
		const workspace = createWorkspace()
		workspace.write('old.ts', 'body')

		expect(workspace.move('old.ts', 'new.ts')).toBe(true)
		expect(workspace.has('old.ts')).toBe(false)
		expect(workspace.read('new.ts')).toBe('body')
		expect(workspace.file('new.ts')?.path).toBe('new.ts')
		expect(workspace.file('new.ts')?.state).toBe('modified')
	})

	it('overwrites an occupied target (last write wins, no conflict error)', () => {
		const workspace = createWorkspace()
		workspace.write('a.ts', 'from')
		workspace.write('b.ts', 'to')
		workspace.write('c.ts', 'after')

		expect(workspace.move('a.ts', 'b.ts')).toBe(true)
		expect(workspace.read('b.ts')).toBe('from')
		expect(workspace.count).toBe(2)
		expect(workspace.files().map((file) => file.path)).toEqual(['b.ts', 'c.ts'])
	})

	it('returns false for an absent source', () => {
		expect(createWorkspace().move('missing.ts', 'x.ts')).toBe(false)
	})

	it('applies a mapping batch, true only when every entry moved', () => {
		const workspace = createWorkspace()
		workspace.write('a.ts', 'A')
		workspace.write('b.ts', 'B')

		expect(workspace.move({ 'a.ts': 'x.ts', 'b.ts': 'y.ts' })).toBe(true)
		expect(workspace.read('x.ts')).toBe('A')
		expect(workspace.read('y.ts')).toBe('B')

		expect(workspace.move({ 'gone.ts': 'z.ts' })).toBe(false) // none moved
	})

	it('reports false for a partial mapping batch while still moving what it can', () => {
		const workspace = createWorkspace()
		workspace.write('a.ts', 'A')

		expect(workspace.move({ 'a.ts': 'x.ts', 'gone.ts': 'z.ts' })).toBe(false)
		expect(workspace.read('x.ts')).toBe('A') // the present entry still moved
		expect(workspace.has('a.ts')).toBe(false)
	})

	it('preserves the source slot across files, snapshots, search, and replacement', () => {
		const workspace = createWorkspace()
		workspace.write('a.ts', 'alpha')
		workspace.write('b.ts', 'needle')
		workspace.write('c.ts', 'charlie')

		expect(workspace.move('b.ts', 'x.ts')).toBe(true)
		expect(workspace.files().map((file) => file.path)).toEqual(['a.ts', 'x.ts', 'c.ts'])
		expect(workspace.snapshot().files.map((file) => file.path)).toEqual(['a.ts', 'x.ts', 'c.ts'])
		expect(workspace.search('needle').map((match) => match.path)).toEqual(['x.ts'])
		expect(workspace.replace('needle', 'changed')).toEqual({ occurrences: 1, files: 1 })
		expect(workspace.files().map((file) => file.path)).toEqual(['a.ts', 'x.ts', 'c.ts'])
		expect(workspace.read('x.ts')).toBe('changed')
	})

	it('treats a same-path move as an exact no-op', () => {
		const workspace = createWorkspace()
		workspace.write('a.ts', 'alpha')
		const file = workspace.file('a.ts')
		const snapshot = workspace.snapshot()
		const events = createRecorders<WorkspaceEventMap, 'move'>(workspace.emitter, ['move'])

		expect(workspace.move('a.ts', 'a.ts')).toBe(false)
		expect(workspace.file('a.ts')).toBe(file)
		expect(workspace.snapshot()).toEqual(snapshot)
		expect(events.move.count).toBe(0)
	})
})

describe('Workspace — remove / clear', () => {
	it('removes a single path, returning whether one was dropped', () => {
		const workspace = createWorkspace()
		workspace.write('a.ts', 'x')

		expect(workspace.remove('a.ts')).toBe(true)
		expect(workspace.has('a.ts')).toBe(false)
		expect(workspace.remove('a.ts')).toBe(false) // already gone
	})

	it('removes a batch, true only when every path was removed', () => {
		const workspace = createWorkspace()
		workspace.write({ 'a.ts': 'A', 'b.ts': 'B' })

		expect(workspace.remove(['a.ts', 'b.ts'])).toBe(true) // every path dropped
		expect(workspace.count).toBe(0)

		workspace.write({ 'a.ts': 'A', 'b.ts': 'B' })
		expect(workspace.remove(['a.ts', 'missing.ts'])).toBe(false) // one absent fails the batch
		expect(workspace.count).toBe(1) // a.ts still dropped
		expect(workspace.remove(['gone.ts'])).toBe(false)
	})

	it('empties the workspace with clear()', () => {
		const workspace = createWorkspace()
		workspace.write({ 'a.ts': 'A', 'b.ts': 'B' })

		workspace.clear()

		expect(workspace.count).toBe(0)
	})
})

describe('Workspace — empty batch forms', () => {
	it('reports true for has([]) while changing and emitting nothing', () => {
		const workspace = createWorkspace()
		workspace.write('a.ts', 'A')
		const events = createRecorders<WorkspaceEventMap, 'write' | 'remove' | 'move'>(
			workspace.emitter,
			['write', 'remove', 'move'],
		)

		expect(workspace.has([])).toBe(true) // no entry is present to fail the batch

		expect(workspace.count).toBe(1)
		expect(workspace.read('a.ts')).toBe('A')
		expect(events.write.count).toBe(0)
		expect(events.move.count).toBe(0)
		expect(events.remove.count).toBe(0)
	})

	it('reports true for move({}) while changing and emitting nothing', () => {
		const workspace = createWorkspace()
		workspace.write('a.ts', 'A')
		const events = createRecorders<WorkspaceEventMap, 'write' | 'remove' | 'move'>(
			workspace.emitter,
			['write', 'remove', 'move'],
		)

		expect(workspace.move({})).toBe(true)

		expect(workspace.count).toBe(1)
		expect(workspace.read('a.ts')).toBe('A')
		expect(events.write.count).toBe(0)
		expect(events.move.count).toBe(0)
		expect(events.remove.count).toBe(0)
	})

	it('reports true for remove([]) while changing and emitting nothing', () => {
		const workspace = createWorkspace()
		workspace.write('a.ts', 'A')
		const events = createRecorders<WorkspaceEventMap, 'write' | 'remove' | 'move'>(
			workspace.emitter,
			['write', 'remove', 'move'],
		)

		expect(workspace.remove([])).toBe(true)

		expect(workspace.count).toBe(1)
		expect(workspace.read('a.ts')).toBe('A')
		expect(events.write.count).toBe(0)
		expect(events.move.count).toBe(0)
		expect(events.remove.count).toBe(0)
	})
})

describe('Workspace — count + insertion order', () => {
	it('tracks count and lists files in insertion order', () => {
		const workspace = createWorkspace()

		workspace.write('c.ts', '3')
		workspace.write('a.ts', '1')
		workspace.write('b.ts', '2')

		expect(workspace.count).toBe(3)
		expect(workspace.files().map((file) => file.path)).toEqual(['c.ts', 'a.ts', 'b.ts'])
	})

	it('preserves the insertion slot of a file on re-write', () => {
		const workspace = createWorkspace()
		workspace.write('a.ts', '1')
		workspace.write('b.ts', '2')

		workspace.write('a.ts', '1-edited') // re-write keeps its original slot

		expect(workspace.files().map((file) => file.path)).toEqual(['a.ts', 'b.ts'])
	})
})

describe('Workspace — modality matrix (text-only ops on an image file)', () => {
	it('returns undefined for a plain read of an image file', () => {
		const workspace = imageWorkspace()

		expect(workspace.read('icon.png')).toBeUndefined()
	})

	it('throws MODALITY for a ranged read of an image file', () => {
		const workspace = imageWorkspace()

		expect(() => workspace.read('icon.png', rangeOf(1, 1, 1, 2))).toThrow(
			expect.objectContaining({ code: 'MODALITY' }),
		)
	})

	it('throws MODALITY for a ranged write to an image file', () => {
		const workspace = imageWorkspace()

		expect(() => workspace.write('icon.png', 'x', rangeOf(1, 1, 1, 2))).toThrow(
			expect.objectContaining({
				code: 'MODALITY',
				message: 'Cannot splice a range of a binary file: icon.png',
			}),
		)
	})

	it('throws MODALITY for prepend / append on an image file', () => {
		const workspace = imageWorkspace()

		expect(() => workspace.prepend('icon.png', 'x')).toThrow(
			expect.objectContaining({ code: 'MODALITY' }),
		)
		expect(() => workspace.append('icon.png', 'x')).toThrow(
			expect.objectContaining({ code: 'MODALITY' }),
		)
	})

	it('skips image files in search and replace', () => {
		const workspace = imageWorkspace()
		workspace.write('a.ts', 'AAAA') // a text file with the same content as the image base64

		expect(workspace.search('AAAA')).toHaveLength(1) // only the text file
		expect(workspace.replace('AAAA', 'x')).toEqual({ occurrences: 1, files: 1 })
		expect(workspace.read('icon.png')).toBeUndefined() // image untouched
	})

	it('omits an image path from a batch read', () => {
		const workspace = imageWorkspace()
		workspace.write('a.ts', 'text')

		expect(workspace.read(['a.ts', 'icon.png'])).toEqual({ 'a.ts': 'text' })
	})

	it('retypes a binary path to a text file on a whole-file string write (a deliberate replacement)', () => {
		const workspace = imageWorkspace()

		workspace.write('icon.png', 'now text')

		expect(workspace.read('icon.png')).toBe('now text')
		const retyped = workspace.file('icon.png')
		expect(retyped !== undefined && isTextContent(retyped.content)).toBe(true)
		expect(workspace.file('icon.png')?.state).toBe('modified') // it existed → modified
	})
})

describe('Workspace — emitter events + listener isolation', () => {
	it('emits write / remove / move / clear after the mutation', () => {
		const workspace = createWorkspace()
		const events = createRecorders<WorkspaceEventMap, 'write' | 'remove' | 'move' | 'clear'>(
			workspace.emitter,
			['write', 'remove', 'move', 'clear'],
		)

		workspace.write('a.ts', 'x') // write
		workspace.move('a.ts', 'b.ts') // move
		workspace.remove('b.ts') // remove
		workspace.write('c.ts', 'y')
		workspace.clear() // clear

		expect(events.write.calls.map(([file]) => file.path)).toEqual(['a.ts', 'c.ts'])
		expect(events.move.calls).toEqual([['a.ts', 'b.ts']])
		expect(events.remove.calls).toEqual([['b.ts']])
		expect(events.clear.count).toBe(1)
	})

	it('emits clear from clear(), the canonical emptied signal', () => {
		const workspace = createWorkspace()
		workspace.write('a.ts', 'x')
		const events = createRecorders<WorkspaceEventMap, 'clear' | 'remove'>(workspace.emitter, [
			'clear',
			'remove',
		])

		workspace.clear()

		expect(events.clear.count).toBe(1)
		expect(events.remove.count).toBe(0)
	})

	it('omits remove emission when the path was absent', () => {
		const workspace = createWorkspace()
		const events = createRecorders<WorkspaceEventMap, 'remove'>(workspace.emitter, ['remove'])

		expect(workspace.remove('missing.ts')).toBe(false)

		expect(events.remove.count).toBe(0)
	})

	it('isolates a throwing listener, routing the throw to the error handler', () => {
		const errors = createRecorder<readonly [error: unknown, event: string]>()
		const workspace = createWorkspace({
			on: {
				write: () => {
					throw new Error('listener boom')
				},
			},
			error: (error, event) => errors.handler(error, event),
		})

		// The throw is isolated — the mutation still lands and the write call returns normally.
		expect(() => workspace.write('a.ts', 'x')).not.toThrow()
		expect(workspace.read('a.ts')).toBe('x')
		expect(errors.count).toBe(1)
		expect(errors.calls[0]?.[1]).toBe('write')
	})
})

describe('isWorkspaceError', () => {
	it('narrows a thrown WorkspaceError and rejects other values', () => {
		const workspace = createWorkspace()
		// Capture the thrown value WITHOUT a conditional expect — run the throwing call and
		// keep whatever it threw, then assert unconditionally.
		const outcome = attempt(() => workspace.search('(', { regex: true }))
		const thrown = outcome.success ? undefined : outcome.error

		expect(isWorkspaceError(thrown)).toBe(true)
		expect(isWorkspaceError(thrown) && thrown.code).toBe('PATTERN')
		expect(isWorkspaceError(new Error('plain'))).toBe(false)
		expect(isWorkspaceError('PATTERN')).toBe(false)
	})
})

describe('Workspace — id (minted or supplied)', () => {
	it('mints a fresh id when none is supplied', () => {
		const a = createWorkspace()
		const b = createWorkspace()

		expect(typeof a.id).toBe('string')
		expect(a.id.length).toBeGreaterThan(0)
		expect(a.id).not.toBe(b.id) // each mint is distinct
	})

	it('uses the supplied id from options (constructor or factory)', () => {
		expect(createWorkspace({ id: 'fixed' }).id).toBe('fixed')
		// The id is honored alongside the optional construction-time seed.
		const file = createFile({
			path: 'a.ts',
			content: { text: 'x', language: 'typescript' },
		})
		const seeded = new Workspace({ id: 'seeded', seed: [file] })
		expect(seeded.id).toBe('seeded')
	})
})

describe('Workspace — construction-time seed (the hydration seam)', () => {
	it('seats pre-built files (incl. a non-text binary) without emitting', () => {
		const image = createFile({
			path: 'icon.png',
			content: createBinaryContent('AAAA', 'image/png'),
		})
		const text = createFile({
			path: 'a.ts',
			content: { text: 'x', language: 'typescript' },
		})
		const writes: string[] = []
		const workspace = new Workspace({
			seed: [image, text],
			on: { write: (file) => writes.push(file.path) },
		})

		expect(workspace.count).toBe(2)
		expect(workspace.files().map((file) => file.path)).toEqual(['icon.png', 'a.ts'])
		const seededImage = workspace.file('icon.png')
		expect(seededImage !== undefined && !isTextContent(seededImage.content)).toBe(true)
		expect(workspace.read('a.ts')).toBe('x')
		expect(writes).toEqual([])
	})

	it('keys seed values by file.path with duplicate paths using the last value', () => {
		const first = createFile({
			path: 'same.txt',
			content: { text: 'first', language: 'text' },
			state: 'created',
		})
		const last = createFile({
			path: 'same.txt',
			content: { text: 'last', language: 'text' },
			state: 'modified',
		})
		const workspace = createWorkspace({ seed: [first, last] })

		expect(workspace.count).toBe(1)
		expect(workspace.file('same.txt')).toBe(last)
		expect(workspace.snapshot().files).toEqual([last])
	})
})

describe('Workspace — destroy lifecycle', () => {
	it('destroys its owned emitter last and remains functional but unobserved', () => {
		const written: string[] = []
		const workspace = createWorkspace({ on: { write: (file) => written.push(file.path) } })
		workspace.write('before.txt', 'before')
		const emitter = workspace.emitter

		workspace.destroy()

		expect(emitter.destroyed).toBe(true)
		expect(workspace.read('before.txt')).toBe('before')
		workspace.write('after.txt', 'after')
		expect(workspace.read('after.txt')).toBe('after')
		expect(written).toEqual(['before.txt'])
	})

	it('is idempotent when destroyed twice', () => {
		const workspace = createWorkspace()
		workspace.destroy()
		expect(() => workspace.destroy()).not.toThrow()
		expect(workspace.emitter.destroyed).toBe(true)
	})
})
