import type { Matrix, MatrixCase, StateScenario, StateTransition, TLACase } from '@orkestrel/test'
import type {
	WorkspaceInterface,
	WorkspaceManagerInterface,
	WorkspaceStoreInterface,
} from '@src/core'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { filterMatrixDistinct, parseMatrix, resolveMatrix, resolveRoot } from '@orkestrel/test'
import { readMatrix } from '@orkestrel/test/server'
import {
	createBinaryContent,
	createFile,
	createInMemoryWorkspaceStore,
	createTextContent,
	createWorkspace,
	createWorkspaceManager,
	isTextContent,
	isWorkspaceError,
	rangeOf,
	Workspace,
	WorkspaceManager,
} from '@src/core'

const WORKSPACE_ROOT = resolveRoot(import.meta)
/** Holds the package root directory path anchored from `tests/setupServer.ts`. */
export const PACKAGE_ROOT: string = fileURLToPath(WORKSPACE_ROOT)
/** Holds the TLA-ts fixtures directory path under `tests/fixtures/tla`. */
export const TLA_DIRECTORY: string = fileURLToPath(new URL('tests/fixtures/tla', WORKSPACE_ROOT))
const MATRIX_DIRECTORY = new URL('tests/fixtures/matrices/', WORKSPACE_ROOT)
const WORKSPACE_MATRIX_FILE = new URL('tests/fixtures/matrices/workspace.md', WORKSPACE_ROOT)
const MANAGER_MATRIX_FILE = new URL('tests/fixtures/matrices/manager.md', WORKSPACE_ROOT)

/** Lists all slot modality states modeled for `Workspace`. */
export const WORKSPACE_STATES: readonly string[] = Object.freeze(['missing', 'text', 'binary'])

/** Lists all file operations modeled for `Workspace`. */
export const WORKSPACE_OPERATIONS: readonly string[] = Object.freeze([
	'readPlain',
	'readRange',
	'writeWhole',
	'writeRange',
	'prepend',
	'append',
	'move',
	'remove',
	'search',
	'replace',
])

/** Lists all operation outcomes modeled for `Workspace`. */
export const WORKSPACE_OUTCOMES: readonly string[] = Object.freeze([
	'missing',
	'created',
	'modified',
	'retyped',
	'moved',
	'removed',
	'ignored',
	'readText',
	'readRange',
	'matchedText',
	'noMatch',
	'replacedText',
	'replacedZero',
	'rejectedMissing',
	'rejectedModality',
])

/** Maps prose concepts in `workspace.md` to the condition columns that ground them. */
export const WORKSPACE_SPOKEN_RULES: ReadonlyArray<
	readonly [pattern: RegExp, fields: readonly string[]]
> = Object.freeze([
	[
		/\bwhile missing\b|\bwhile text\b|\bwhile binary\b|\bwhen present as text or binary\b/iu,
		['from'],
	],
	[/\breadPlain\b|\breadRange\b|\bwriteWhole\b|\bwriteRange\b|\bprepend\b|\bappend\b/iu, ['event']],
])

/** Names a modeled `Workspace` slot modality state. */
export type WorkspaceSlotState = 'missing' | 'text' | 'binary'

/** Names a modeled `Workspace` operation. */
export type WorkspaceSlotEvent =
	| 'readPlain'
	| 'readRange'
	| 'writeWhole'
	| 'writeRange'
	| 'prepend'
	| 'append'
	| 'move'
	| 'remove'
	| 'search'
	| 'replace'

/** Names a modeled `Workspace` operation outcome. */
export type WorkspaceSlotOutcome =
	| 'missing'
	| 'created'
	| 'modified'
	| 'retyped'
	| 'moved'
	| 'removed'
	| 'ignored'
	| 'readText'
	| 'readRange'
	| 'matchedText'
	| 'noMatch'
	| 'replacedText'
	| 'replacedZero'
	| 'rejectedMissing'
	| 'rejectedModality'

function observeSlotState(workspace: WorkspaceInterface, path: string): WorkspaceSlotState {
	const file = workspace.file(path)
	if (file === undefined) return 'missing'
	return isTextContent(file.content) ? 'text' : 'binary'
}

/** Owns one workspace instance, target path, and observed outcome for a `Workspace` slot transition. */
export class WorkspaceScenarioContext {
	readonly #useFactory: boolean
	#workspace: WorkspaceInterface
	#path = 'target.txt'
	#from: WorkspaceSlotState = 'missing'
	#event: WorkspaceSlotEvent = 'readPlain'
	#outcome: WorkspaceSlotOutcome = 'missing'

	constructor(useFactory = false) {
		this.#useFactory = useFactory
		this.#workspace = useFactory ? createWorkspace({ id: 'slot' }) : new Workspace({ id: 'slot' })
	}

	get outcome(): WorkspaceSlotOutcome {
		return this.#outcome
	}

	arrange(state: WorkspaceSlotState): void {
		this.#from = state
		if (state === 'missing') {
			this.#path = 'target.txt'
			this.#workspace = this.#buildWorkspace()
			return
		}
		if (state === 'text') {
			this.#path = 'target.txt'
			this.#workspace = this.#buildWorkspace([
				createFile({ path: this.#path, content: createTextContent('needle', 'text') }),
			])
			return
		}
		this.#path = 'target.bin'
		this.#workspace = this.#buildWorkspace([
			createFile({ path: this.#path, content: createBinaryContent('AAAA', 'image/png') }),
		])
	}

	act(event: WorkspaceSlotEvent): void {
		this.#event = event
		if (event === 'readPlain') {
			this.#outcome = this.#workspace.read(this.#path) === undefined ? 'missing' : 'readText'
			return
		}
		if (event === 'readRange') {
			this.#readRange()
			return
		}
		if (event === 'writeWhole') {
			this.#writeWhole()
			return
		}
		if (event === 'writeRange') {
			this.#writeRange()
			return
		}
		if (event === 'prepend') {
			this.#prepend()
			return
		}
		if (event === 'append') {
			this.#append()
			return
		}
		if (event === 'move') {
			this.#outcome = this.#workspace.move(this.#path, 'moved.txt') ? 'moved' : 'ignored'
			return
		}
		if (event === 'remove') {
			this.#outcome = this.#workspace.remove(this.#path) ? 'removed' : 'ignored'
			return
		}
		if (event === 'search') {
			const query = this.#from === 'binary' ? 'AAAA' : 'needle'
			this.#outcome = this.#workspace.search(query).length > 0 ? 'matchedText' : 'noMatch'
			return
		}
		const query = this.#from === 'binary' ? 'AAAA' : 'needle'
		const result = this.#workspace.replace(query, 'next')
		this.#outcome = result.files > 0 ? 'replacedText' : 'replacedZero'
	}

	assert(to: WorkspaceSlotState, matrix: Matrix): void {
		try {
			const expected = resolveMatrix(matrix, { from: this.#from, event: this.#event }, 'today')
			if (expected.to !== to || expected.outcome !== this.#outcome) {
				throw new Error(
					`Matrix mismatch for (${this.#from}, ${this.#event}): expected ${JSON.stringify(expected)}, got to=${to}, outcome=${this.#outcome}`,
				)
			}
			const observed = observeSlotState(this.#workspace, this.#path)
			if (observed !== to) {
				throw new Error(
					`State mismatch for (${this.#from}, ${this.#event}): expected ${to}, observed ${observed}`,
				)
			}
		} finally {
			this.#workspace.destroy()
		}
	}

	#buildWorkspace(seed?: ReadonlyArray<ReturnType<typeof createFile>>): WorkspaceInterface {
		const options = seed === undefined ? { id: 'slot' } : { id: 'slot', seed }
		return this.#useFactory ? createWorkspace(options) : new Workspace(options)
	}

	#readRange(): void {
		try {
			const sliced = this.#workspace.read(this.#path, rangeOf(1, 1, 1, 7))
			this.#outcome = sliced === undefined ? 'missing' : 'readRange'
		} catch (error) {
			if (isWorkspaceError(error) && error.code === 'MODALITY') {
				this.#outcome = 'rejectedModality'
				return
			}
			throw error
		}
	}

	#writeWhole(): void {
		this.#workspace.write(this.#path, 'updated')
		if (this.#from === 'binary') {
			this.#outcome = 'retyped'
			return
		}
		this.#outcome = this.#from === 'missing' ? 'created' : 'modified'
	}

	#writeRange(): void {
		try {
			this.#workspace.write(this.#path, 'next', rangeOf(1, 1, 1, 7))
			this.#outcome = 'modified'
		} catch (error) {
			if (isWorkspaceError(error) && error.code === 'MISSING') {
				this.#outcome = 'rejectedMissing'
				return
			}
			if (isWorkspaceError(error) && error.code === 'MODALITY') {
				this.#outcome = 'rejectedModality'
				return
			}
			throw error
		}
	}

	#prepend(): void {
		try {
			this.#workspace.prepend(this.#path, 'pre ')
			this.#outcome = this.#from === 'missing' ? 'created' : 'modified'
		} catch (error) {
			if (isWorkspaceError(error) && error.code === 'MODALITY') {
				this.#outcome = 'rejectedModality'
				return
			}
			throw error
		}
	}

	#append(): void {
		try {
			this.#workspace.append(this.#path, ' post')
			this.#outcome = this.#from === 'missing' ? 'created' : 'modified'
		} catch (error) {
			if (isWorkspaceError(error) && error.code === 'MODALITY') {
				this.#outcome = 'rejectedModality'
				return
			}
			throw error
		}
	}
}

/** Reads and parses the tracked `workspace` Markdown decision matrix fixture. */
export function readWorkspaceMatrix(): Matrix {
	return readMatrix(MATRIX_DIRECTORY, 'workspace')
}

function narrowWorkspaceState(value: string): WorkspaceSlotState {
	if (value === 'missing' || value === 'text' || value === 'binary') return value
	throw new Error(`Invalid workspace state: ${value}`)
}

function narrowWorkspaceEvent(value: string): WorkspaceSlotEvent {
	if (
		value === 'readPlain' ||
		value === 'readRange' ||
		value === 'writeWhole' ||
		value === 'writeRange' ||
		value === 'prepend' ||
		value === 'append' ||
		value === 'move' ||
		value === 'remove' ||
		value === 'search' ||
		value === 'replace'
	) {
		return value
	}
	throw new Error(`Invalid workspace event: ${value}`)
}

/** Builds typed `StateTransition` records for all 30 `Workspace` `(from × event)` cells. */
export function buildWorkspaceTransitions(): ReadonlyArray<
	StateTransition<WorkspaceSlotState, WorkspaceSlotEvent>
> {
	const matrix = readWorkspaceMatrix()
	return WORKSPACE_STATES.flatMap((fromValue) =>
		WORKSPACE_OPERATIONS.map((eventValue) => {
			const from = narrowWorkspaceState(fromValue)
			const event = narrowWorkspaceEvent(eventValue)
			const resolved = resolveMatrix(matrix, { from, event }, 'today')
			return {
				name: `${from} --(${event})--> ${String(resolved.to)}`,
				from,
				event,
				to: narrowWorkspaceState(String(resolved.to)),
			}
		}),
	)
}

/** Builds executable `StateScenario` records covering all 30 `Workspace` slot transitions. */
export function buildWorkspaceScenarios(): ReadonlyArray<
	StateScenario<WorkspaceSlotState, WorkspaceSlotEvent, WorkspaceScenarioContext>
> {
	const matrix = readWorkspaceMatrix()
	return buildWorkspaceTransitions().map((transition) => ({
		transition,
		arrange(context, state) {
			context.arrange(state)
		},
		act(context, event) {
			context.act(event)
		},
		assert(context, state) {
			context.assert(state, matrix)
		},
	}))
}

/** Creates a fresh `WorkspaceScenarioContext` alternating between `new Workspace()` and `createWorkspace()`. */
export function createWorkspaceScenarioContext(index = 0): WorkspaceScenarioContext {
	return new WorkspaceScenarioContext(index % 2 === 1)
}

/** Executes all 30 `Workspace` `(from × event)` transitions and returns distinct `MatrixCase` rows. */
export function collectWorkspaceCases(): readonly MatrixCase[] {
	const matrix = readWorkspaceMatrix()
	const cases: MatrixCase[] = []
	for (const [index, transition] of buildWorkspaceTransitions().entries()) {
		const context = createWorkspaceScenarioContext(index)
		context.arrange(transition.from)
		context.act(transition.event)
		context.assert(transition.to, matrix)
		cases.push({
			label: transition.name,
			subject: { from: transition.from, event: transition.event },
			observed: { to: transition.to, outcome: context.outcome },
		})
	}
	return filterMatrixDistinct(cases)
}

/** Appends a raw Markdown rule line to the `workspace` matrix text (optionally dropping row ids) and re-parses it. */
export function appendRawWorkspaceMatrixRow(
	rawLine: string,
	dropIds: readonly string[] = [],
): Matrix {
	const lines = readFileSync(WORKSPACE_MATRIX_FILE, 'utf8')
		.trimEnd()
		.split(/\r?\n/u)
		.filter((line) => !dropIds.some((id) => line.startsWith(`| ${id} `)))
	return parseMatrix('workspace', `${lines.join('\n')}\n${rawLine}\n`)
}

/** Lists all lifecycle states modeled for `WorkspaceManager`. */
export const MANAGER_STATES: readonly string[] = Object.freeze(['empty', 'active', 'detached'])

/** Lists all lifecycle operations modeled for `WorkspaceManager`. */
export const MANAGER_OPERATIONS: readonly string[] = Object.freeze([
	'add',
	'switchKnown',
	'openStored',
	'openUnknown',
	'saveKnown',
	'removeActive',
	'clear',
])

/** Lists all operation outcomes modeled for `WorkspaceManager`. */
export const MANAGER_OUTCOMES: readonly string[] = Object.freeze([
	'activated',
	'keptActive',
	'switched',
	'hydrated',
	'saved',
	'removed',
	'cleared',
	'absent',
])

/** Maps prose concepts in `manager.md` to the condition columns that ground them. */
export const MANAGER_SPOKEN_RULES: ReadonlyArray<
	readonly [pattern: RegExp, fields: readonly string[]]
> = Object.freeze([
	[/\bwhile empty\b|\bwhile active\b|\bwhile detached\b/iu, ['from']],
	[/\bswitchKnown\b|\bopenStored\b|\bopenUnknown\b|\bsaveKnown\b|\bremoveActive\b/iu, ['event']],
])

/** Names a modeled `WorkspaceManager` lifecycle state. */
export type ManagerLifecycleState = 'empty' | 'active' | 'detached'

/** Names a modeled `WorkspaceManager` lifecycle operation. */
export type ManagerLifecycleEvent =
	| 'add'
	| 'switchKnown'
	| 'openStored'
	| 'openUnknown'
	| 'saveKnown'
	| 'removeActive'
	| 'clear'

/** Names a modeled `WorkspaceManager` operation outcome. */
export type ManagerLifecycleOutcome =
	| 'activated'
	| 'keptActive'
	| 'switched'
	| 'hydrated'
	| 'saved'
	| 'removed'
	| 'cleared'
	| 'absent'

function observeManagerState(manager: WorkspaceManagerInterface): ManagerLifecycleState {
	if (manager.count === 0) return 'empty'
	return manager.active === undefined ? 'detached' : 'active'
}

/** Owns the arranged manager, real memory store, and observed outcome for one `WorkspaceManager` transition. */
export class ManagerScenarioContext {
	readonly #store: WorkspaceStoreInterface = createInMemoryWorkspaceStore()
	readonly #manager: WorkspaceManagerInterface
	#from: ManagerLifecycleState = 'empty'
	#event: ManagerLifecycleEvent = 'add'
	#outcome: ManagerLifecycleOutcome = 'activated'

	constructor(useFactory = false) {
		this.#manager = useFactory
			? createWorkspaceManager({ store: this.#store })
			: new WorkspaceManager({ store: this.#store })
	}

	get outcome(): ManagerLifecycleOutcome {
		return this.#outcome
	}

	async arrange(state: ManagerLifecycleState): Promise<void> {
		this.#from = state
		await this.#store.set({
			id: 'persisted',
			files: [createFile({ path: 'stored.txt', content: createTextContent('stored', 'text') })],
		})
		if (state === 'empty') return
		this.#manager.add({ id: 'alpha' })
		this.#manager.add({ id: 'beta' })
		if (state === 'detached') this.#manager.remove('alpha')
	}

	async act(event: ManagerLifecycleEvent): Promise<void> {
		this.#event = event
		if (event === 'add') {
			const hadActive = this.#manager.active !== undefined
			this.#manager.add({ id: 'gamma' })
			this.#outcome = hadActive ? 'keptActive' : 'activated'
			return
		}
		if (event === 'switchKnown') {
			this.#outcome = this.#manager.switch('beta') === undefined ? 'absent' : 'switched'
			return
		}
		if (event === 'openStored') {
			const opened = await this.#manager.open('persisted')
			this.#outcome = opened === undefined ? 'absent' : 'hydrated'
			return
		}
		if (event === 'openUnknown') {
			const opened = await this.#manager.open('ghost')
			this.#outcome = opened === undefined ? 'absent' : 'hydrated'
			return
		}
		if (event === 'saveKnown') {
			const targetId = this.#from === 'detached' ? 'beta' : 'alpha'
			this.#outcome = (await this.#manager.save(targetId)) ? 'saved' : 'absent'
			return
		}
		if (event === 'removeActive') {
			this.#outcome = this.#manager.remove('alpha') ? 'removed' : 'absent'
			return
		}
		this.#manager.clear()
		this.#outcome = 'cleared'
	}

	assert(to: ManagerLifecycleState, matrix: Matrix): void {
		try {
			const expected = resolveMatrix(matrix, { from: this.#from, event: this.#event }, 'today')
			if (expected.to !== to || expected.outcome !== this.#outcome) {
				throw new Error(
					`Matrix mismatch for (${this.#from}, ${this.#event}): expected ${JSON.stringify(expected)}, got to=${to}, outcome=${this.#outcome}`,
				)
			}
			const observed = observeManagerState(this.#manager)
			if (observed !== to) {
				throw new Error(
					`State mismatch for (${this.#from}, ${this.#event}): expected ${to}, observed ${observed}`,
				)
			}
		} finally {
			this.#manager.clear()
		}
	}
}

/** Reads and parses the tracked `manager` Markdown decision matrix fixture. */
export function readManagerMatrix(): Matrix {
	return readMatrix(MATRIX_DIRECTORY, 'manager')
}

function narrowManagerState(value: string): ManagerLifecycleState {
	if (value === 'empty' || value === 'active' || value === 'detached') return value
	throw new Error(`Invalid manager state: ${value}`)
}

function narrowManagerEvent(value: string): ManagerLifecycleEvent {
	if (
		value === 'add' ||
		value === 'switchKnown' ||
		value === 'openStored' ||
		value === 'openUnknown' ||
		value === 'saveKnown' ||
		value === 'removeActive' ||
		value === 'clear'
	) {
		return value
	}
	throw new Error(`Invalid manager event: ${value}`)
}

/** Builds typed `StateTransition` records for all 21 `WorkspaceManager` `(from × event)` cells. */
export function buildManagerTransitions(): ReadonlyArray<
	StateTransition<ManagerLifecycleState, ManagerLifecycleEvent>
> {
	const matrix = readManagerMatrix()
	return MANAGER_STATES.flatMap((fromValue) =>
		MANAGER_OPERATIONS.map((eventValue) => {
			const from = narrowManagerState(fromValue)
			const event = narrowManagerEvent(eventValue)
			const resolved = resolveMatrix(matrix, { from, event }, 'today')
			return {
				name: `${from} --(${event})--> ${String(resolved.to)}`,
				from,
				event,
				to: narrowManagerState(String(resolved.to)),
			}
		}),
	)
}

/** Builds executable `StateScenario` records covering all 21 `WorkspaceManager` transitions. */
export function buildManagerScenarios(): ReadonlyArray<
	StateScenario<ManagerLifecycleState, ManagerLifecycleEvent, ManagerScenarioContext>
> {
	const matrix = readManagerMatrix()
	return buildManagerTransitions().map((transition) => ({
		transition,
		async arrange(context, state) {
			await context.arrange(state)
		},
		async act(context, event) {
			await context.act(event)
		},
		assert(context, state) {
			context.assert(state, matrix)
		},
	}))
}

/** Creates a fresh `ManagerScenarioContext` alternating between `new WorkspaceManager()` and `createWorkspaceManager()`. */
export function createManagerScenarioContext(index = 0): ManagerScenarioContext {
	return new ManagerScenarioContext(index % 2 === 1)
}

/** Executes all 21 `WorkspaceManager` `(from × event)` transitions and returns distinct `MatrixCase` rows. */
export async function collectManagerCases(): Promise<readonly MatrixCase[]> {
	const matrix = readManagerMatrix()
	const cases: MatrixCase[] = []
	for (const [index, transition] of buildManagerTransitions().entries()) {
		const context = createManagerScenarioContext(index)
		await context.arrange(transition.from)
		await context.act(transition.event)
		context.assert(transition.to, matrix)
		cases.push({
			label: transition.name,
			subject: { from: transition.from, event: transition.event },
			observed: { to: transition.to, outcome: context.outcome },
		})
	}
	return filterMatrixDistinct(cases)
}

/** Appends a raw Markdown rule line to the `manager` matrix text (optionally dropping row ids) and re-parses it. */
export function appendRawManagerMatrixRow(
	rawLine: string,
	dropIds: readonly string[] = [],
): Matrix {
	const lines = readFileSync(MANAGER_MATRIX_FILE, 'utf8')
		.trimEnd()
		.split(/\r?\n/u)
		.filter((line) => !dropIds.some((id) => line.startsWith(`| ${id} `)))
	return parseMatrix('manager', `${lines.join('\n')}\n${rawLine}\n`)
}

/** Declares the bounded TLA-ts concurrency models verified by `tests/tree.test.ts`. */
export const TLA_CASES: readonly TLACase[] = Object.freeze([
	Object.freeze({
		name: 'workspaceManagerOpen',
		subjects: Object.freeze(['src/core/workspaces/WorkspaceManager.ts']),
		deadlock: false,
		invariants: Object.freeze([
			'noDuplicateInstanceOnConcurrentOpen',
			'noOverwriteLiveAddOnOpen',
			'noResurrectAfterClear',
			'activeAlwaysRegistered',
		]),
		states: 256,
		controls: Object.freeze([
			Object.freeze({
				target: 'noDuplicateInstanceOnConcurrentOpen',
				from: "\t\tif (state.mounted === 'second') return\n\t\tstate.mounted = 'first'",
				to: "\t\tstate.mounted = 'first'",
			}),
			Object.freeze({
				target: 'noOverwriteLiveAddOnOpen',
				from: "\t\tif (state.mounted === 'add') return\n\t\tif (state.mounted === 'second') return",
				to: "\t\tif (state.mounted === 'second') return",
			}),
			Object.freeze({
				target: 'noResurrectAfterClear',
				from: "\t\tif (state.openFirstEpoch !== state.epoch) return\n\t\tif (state.mounted === 'add') return",
				to: "\t\tif (state.mounted === 'add') return",
			}),
			Object.freeze({
				target: 'activeAlwaysRegistered',
				from: '\tstate.openCount = 0\n\tstate.active = false',
				to: '\tstate.openCount = 0',
			}),
		]),
	}),
])
