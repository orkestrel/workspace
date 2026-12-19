import { existsSync } from 'node:fs'
import { scanMatrix } from '@orkestrel/test'
import { describe, expect, it } from 'vitest'
import {
	appendRawManagerMatrixRow,
	appendRawWorkspaceMatrixRow,
	buildManagerScenarios,
	buildManagerTransitions,
	buildWorkspaceScenarios,
	buildWorkspaceTransitions,
	collectManagerCases,
	collectWorkspaceCases,
	createManagerScenarioContext,
	createWorkspaceScenarioContext,
	MANAGER_OPERATIONS,
	MANAGER_OUTCOMES,
	MANAGER_SPOKEN_RULES,
	MANAGER_STATES,
	ManagerScenarioContext,
	PACKAGE_ROOT,
	readManagerMatrix,
	readWorkspaceMatrix,
	TLA_CASES,
	TLA_DIRECTORY,
	WORKSPACE_OPERATIONS,
	WORKSPACE_OUTCOMES,
	WORKSPACE_SPOKEN_RULES,
	WORKSPACE_STATES,
	WorkspaceScenarioContext,
} from './setupServer.js'

describe('Workspace and WorkspaceManager matrix setup helpers', () => {
	it('parses clean matrices and exposes complete domain catalogs', async () => {
		const workspaceMatrix = readWorkspaceMatrix()
		const managerMatrix = readManagerMatrix()

		expect(scanMatrix(workspaceMatrix)).toEqual([])
		expect(scanMatrix(managerMatrix)).toEqual([])
		expect(WORKSPACE_STATES).toHaveLength(3)
		expect(WORKSPACE_OPERATIONS).toHaveLength(10)
		expect(WORKSPACE_OUTCOMES).toHaveLength(15)
		expect(WORKSPACE_SPOKEN_RULES).toHaveLength(2)
		expect(MANAGER_STATES).toHaveLength(3)
		expect(MANAGER_OPERATIONS).toHaveLength(7)
		expect(MANAGER_OUTCOMES).toHaveLength(8)
		expect(MANAGER_SPOKEN_RULES).toHaveLength(2)

		expect(buildWorkspaceTransitions()).toHaveLength(30)
		expect(buildWorkspaceScenarios()).toHaveLength(30)
		expect(collectWorkspaceCases()).toHaveLength(30)
		expect(buildManagerTransitions()).toHaveLength(21)
		expect(buildManagerScenarios()).toHaveLength(21)
		expect(await collectManagerCases()).toHaveLength(21)

		expect(createWorkspaceScenarioContext()).toBeInstanceOf(WorkspaceScenarioContext)
		expect(createManagerScenarioContext()).toBeInstanceOf(ManagerScenarioContext)

		const extraWorkspace = appendRawWorkspaceMatrixRow(
			'| workspace-extra | missing | remove | missing | ignored | While missing, remove returns false extra. | holds | |',
		)
		const extraManager = appendRawManagerMatrixRow(
			'| manager-extra | empty | clear | empty | cleared | From any state, clear resets extra. | holds | |',
		)
		expect(extraWorkspace.rows.length).toBeGreaterThan(workspaceMatrix.rows.length)
		expect(extraManager.rows.length).toBeGreaterThan(managerMatrix.rows.length)
	})
})

describe('TLA_CASES', () => {
	it('freezes TLA_CASES with one control per invariant and resolves existing fixture directories', () => {
		expect(Object.isFrozen(TLA_CASES)).toBe(true)
		expect(existsSync(PACKAGE_ROOT)).toBe(true)
		expect(existsSync(TLA_DIRECTORY)).toBe(true)
		expect(TLA_DIRECTORY.endsWith('tla')).toBe(true)
		expect(TLA_CASES.map((entry) => entry.name)).toStrictEqual(['workspaceManagerOpen'])
		for (const entry of TLA_CASES) {
			expect(entry.controls.map((control) => control.target)).toStrictEqual([...entry.invariants])
		}
	})
})
