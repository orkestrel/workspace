import {
	appendMatrixConflict,
	buildMatrixSubjects,
	collectMatrixOwed,
	dropMatrixRow,
	executeScenarios,
	renderMatrixFindings,
	renderTLAFindings,
	replaceMatrixOutcome,
	scanMatrix,
	scanMatrixCases,
	scanMatrixIdle,
	scanMatrixSilent,
	scanMatrixSpoken,
	scanMatrixTransitions,
	scanMatrixUnlisted,
} from '@orkestrel/test'
import { listTLASpecs, readTLASpec, scanTLA, scanTLACitations } from '@orkestrel/test/server'
import * as tla from 'tla'
import { describe, expect, it } from 'vitest'
import {
	appendRawManagerMatrixRow,
	appendRawWorkspaceMatrixRow,
	buildManagerScenarios,
	buildWorkspaceScenarios,
	collectManagerCases,
	collectWorkspaceCases,
	createManagerScenarioContext,
	createWorkspaceScenarioContext,
	MANAGER_OPERATIONS,
	MANAGER_SPOKEN_RULES,
	MANAGER_STATES,
	PACKAGE_ROOT,
	readManagerMatrix,
	readWorkspaceMatrix,
	TLA_CASES,
	TLA_DIRECTORY,
	WORKSPACE_OPERATIONS,
	WORKSPACE_SPOKEN_RULES,
	WORKSPACE_STATES,
} from './setupServer.js'

const WORKSPACE_MATRIX = readWorkspaceMatrix()
const MANAGER_MATRIX = readManagerMatrix()

describe('workspace slot modality transition matrix proofs', () => {
	it('passes structural validation and has zero conflicts across ruled and today', () => {
		const findings = scanMatrix(WORKSPACE_MATRIX)

		expect(WORKSPACE_MATRIX.findings).toEqual([])
		expect(WORKSPACE_MATRIX.rows).toHaveLength(28)
		expect(renderMatrixFindings(findings)).toBe('')
		expect(findings).toEqual([])
		expect(collectMatrixOwed([WORKSPACE_MATRIX])).toEqual([])
	})

	it('proves state-event completeness, determinism, reachability, and zero sinks', () => {
		const ruled = scanMatrixTransitions(WORKSPACE_MATRIX, {
			states: [...WORKSPACE_STATES],
			events: [...WORKSPACE_OPERATIONS],
			initial: ['missing', 'binary'],
			time: 'ruled',
		})
		const today = scanMatrixTransitions(WORKSPACE_MATRIX, {
			states: [...WORKSPACE_STATES],
			events: [...WORKSPACE_OPERATIONS],
			initial: ['missing', 'binary'],
			time: 'today',
		})

		expect(renderMatrixFindings(ruled)).toBe('')
		expect(renderMatrixFindings(today)).toBe('')
		expect(ruled).toEqual([])
		expect(today).toEqual([])
	})

	it('covers every declared Workspace state and operation in condition columns', () => {
		const missingStates = scanMatrixUnlisted(WORKSPACE_MATRIX, 'from', [...WORKSPACE_STATES])
		const missingEvents = scanMatrixUnlisted(WORKSPACE_MATRIX, 'event', [...WORKSPACE_OPERATIONS])

		expect(renderMatrixFindings(missingStates)).toBe('')
		expect(renderMatrixFindings(missingEvents)).toBe('')
		expect(missingStates).toEqual([])
		expect(missingEvents).toEqual([])
	})

	it('grounds every rationale sentence in matching condition checks', () => {
		const findings = scanMatrixSpoken(WORKSPACE_MATRIX, WORKSPACE_SPOKEN_RULES)

		expect(renderMatrixFindings(findings)).toBe('')
		expect(findings).toEqual([])
	})

	it('reaches every rule row and verifies all 30 real Workspace transitions without silent outcomes', () => {
		const subjects = buildMatrixSubjects({ from: WORKSPACE_STATES, event: WORKSPACE_OPERATIONS })
		const cases = collectWorkspaceCases()

		expect(cases).toHaveLength(30)
		expect(renderMatrixFindings(scanMatrixIdle(WORKSPACE_MATRIX, subjects, 'today'))).toBe('')
		expect(renderMatrixFindings(scanMatrixSilent(WORKSPACE_MATRIX, subjects, 'to', 'today'))).toBe(
			'',
		)
		expect(
			renderMatrixFindings(scanMatrixSilent(WORKSPACE_MATRIX, subjects, 'outcome', 'today')),
		).toBe('')
		expect(renderMatrixFindings(scanMatrixCases(WORKSPACE_MATRIX, cases, 'today'))).toBe('')
		expect(renderMatrixFindings(scanMatrixCases(WORKSPACE_MATRIX, cases, 'ruled'))).toBe('')
	})

	it('drives all 30 Workspace StateScenario transitions sequentially through executeScenarios', async () => {
		const scenarios = buildWorkspaceScenarios()

		await executeScenarios(scenarios, () => createWorkspaceScenarioContext())

		expect(scenarios).toHaveLength(30)
	})
})

describe('workspace manager registry transition matrix proofs', () => {
	it('passes structural validation and has zero conflicts across ruled and today', () => {
		const findings = scanMatrix(MANAGER_MATRIX)

		expect(MANAGER_MATRIX.findings).toEqual([])
		expect(MANAGER_MATRIX.rows).toHaveLength(19)
		expect(renderMatrixFindings(findings)).toBe('')
		expect(findings).toEqual([])
		expect(collectMatrixOwed([MANAGER_MATRIX])).toEqual([])
	})

	it('proves state-event completeness, determinism, reachability, and zero sinks', () => {
		const ruled = scanMatrixTransitions(MANAGER_MATRIX, {
			states: [...MANAGER_STATES],
			events: [...MANAGER_OPERATIONS],
			initial: ['empty'],
			time: 'ruled',
		})
		const today = scanMatrixTransitions(MANAGER_MATRIX, {
			states: [...MANAGER_STATES],
			events: [...MANAGER_OPERATIONS],
			initial: ['empty'],
			time: 'today',
		})

		expect(renderMatrixFindings(ruled)).toBe('')
		expect(renderMatrixFindings(today)).toBe('')
		expect(ruled).toEqual([])
		expect(today).toEqual([])
	})

	it('covers every declared WorkspaceManager state and operation in condition columns', () => {
		const missingStates = scanMatrixUnlisted(MANAGER_MATRIX, 'from', [...MANAGER_STATES])
		const missingEvents = scanMatrixUnlisted(MANAGER_MATRIX, 'event', [...MANAGER_OPERATIONS])

		expect(renderMatrixFindings(missingStates)).toBe('')
		expect(renderMatrixFindings(missingEvents)).toBe('')
		expect(missingStates).toEqual([])
		expect(missingEvents).toEqual([])
	})

	it('grounds every rationale sentence in matching condition checks', () => {
		const findings = scanMatrixSpoken(MANAGER_MATRIX, MANAGER_SPOKEN_RULES)

		expect(renderMatrixFindings(findings)).toBe('')
		expect(findings).toEqual([])
	})

	it('reaches every rule row and verifies all 21 real WorkspaceManager transitions without silent outcomes', async () => {
		const subjects = buildMatrixSubjects({ from: MANAGER_STATES, event: MANAGER_OPERATIONS })
		const cases = await collectManagerCases()

		expect(cases).toHaveLength(21)
		expect(renderMatrixFindings(scanMatrixIdle(MANAGER_MATRIX, subjects, 'today'))).toBe('')
		expect(renderMatrixFindings(scanMatrixSilent(MANAGER_MATRIX, subjects, 'to', 'today'))).toBe('')
		expect(
			renderMatrixFindings(scanMatrixSilent(MANAGER_MATRIX, subjects, 'outcome', 'today')),
		).toBe('')
		expect(renderMatrixFindings(scanMatrixCases(MANAGER_MATRIX, cases, 'today'))).toBe('')
		expect(renderMatrixFindings(scanMatrixCases(MANAGER_MATRIX, cases, 'ruled'))).toBe('')
	})

	it('drives all 21 WorkspaceManager StateScenario transitions sequentially through executeScenarios', async () => {
		const scenarios = buildManagerScenarios()

		await executeScenarios(scenarios, () => createManagerScenarioContext())

		expect(scenarios).toHaveLength(21)
	})
})

describe('workspace matrix planted negative controls', () => {
	it('flags a missing state-event cell with scanMatrixTransitions', () => {
		const partial = dropMatrixRow(WORKSPACE_MATRIX, 'workspace-9')

		expect(
			scanMatrixTransitions(partial, {
				states: [...WORKSPACE_STATES],
				events: [...WORKSPACE_OPERATIONS],
				initial: ['missing', 'binary'],
				time: 'today',
			}),
		).not.toEqual([])
	})

	it('flags overlapping conflicting transition rules with scanMatrix', () => {
		const conflicted = appendMatrixConflict(
			WORKSPACE_MATRIX,
			'workspace-9',
			'outcome',
			'created',
			'workspace-conflict',
		)

		expect(scanMatrix(conflicted)).not.toEqual([])
	})

	it('flags an unreachable state with scanMatrixTransitions', () => {
		const withOrphan = appendRawWorkspaceMatrixRow(
			'| workspace-orphan | orphan | readPlain | orphan | missing | While missing, readPlain fails. | holds | |',
		)

		expect(
			scanMatrixTransitions(withOrphan, {
				states: [...WORKSPACE_STATES, 'orphan'],
				events: [...WORKSPACE_OPERATIONS],
				initial: ['missing', 'binary'],
				time: 'today',
			}),
		).not.toEqual([])
	})

	it('flags ungrounded state prose with scanMatrixSpoken', () => {
		const ungrounded = appendRawManagerMatrixRow(
			'| manager-bad | | removeActive | empty | absent | While active, removeActive ignores state. | holds | |',
			['manager-16', 'manager-17', 'manager-18'],
		)

		expect(scanMatrixSpoken(ungrounded, MANAGER_SPOKEN_RULES)).not.toEqual([])
	})

	it('flags an unreachable rule row with scanMatrixIdle', () => {
		const unused = appendRawWorkspaceMatrixRow(
			'| workspace-unused | missing | flush | missing | ignored | While missing, flush never runs. | holds | |',
		)
		const subjects = buildMatrixSubjects({ from: WORKSPACE_STATES, event: WORKSPACE_OPERATIONS })

		expect(scanMatrixIdle(unused, subjects, 'today')).not.toEqual([])
	})

	it('flags a code mismatch against expected matrix outcome with scanMatrixCases', () => {
		const mutated = replaceMatrixOutcome(WORKSPACE_MATRIX, 'workspace-9', 'outcome', 'created')
		const cases = collectWorkspaceCases()

		expect(scanMatrixCases(mutated, cases, 'today')).not.toEqual([])
	})

	it('flags an unlisted matrix operation with scanMatrixUnlisted', () => {
		const findings = scanMatrixUnlisted(MANAGER_MATRIX, 'event', [...MANAGER_OPERATIONS, 'archive'])

		expect(findings).not.toEqual([])
	})
})

describe('TLA-ts concurrency models', () => {
	it('lists every tracked TLA-ts specification 1:1 with TLA_CASES', () => {
		const names = TLA_CASES.map((entry) => entry.name)
		expect(listTLASpecs(TLA_DIRECTORY)).toStrictEqual(
			names.toSorted((left, right) => left.localeCompare(right, 'en')),
		)
	})

	it.for(TLA_CASES)(
		'verifies $name TLA-ts model and negative controls',
		{ timeout: 60_000 },
		async (entry) => {
			const source = readTLASpec(TLA_DIRECTORY, entry.name)
			expect(renderTLAFindings(scanTLACitations(PACKAGE_ROOT, entry, source))).toBe('')
			const result = await scanTLA(tla, entry, source)
			expect(renderTLAFindings(result.findings)).toBe('')
			expect(result.distinct).toBeGreaterThan(0)
		},
	)
})
