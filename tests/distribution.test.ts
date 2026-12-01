import { cpSync } from 'node:fs'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import {
	buildDistributionCases,
	createDistributionSuite,
	readDistributionOutput,
	runDistributionNode,
	writeDistributionFile,
} from './setupDistribution.js'

const RECOGNITION = `import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { pathToFileURL } from 'node:url'
const require = createRequire(import.meta.url)
const copies = [
	await import('@orkestrel/workspace'),
	require('@orkestrel/workspace'),
	await import(pathToFileURL(process.argv[2]).href),
]
assert.equal(new Set(copies.map((entry) => entry.WorkspaceError)).size, copies.length)
for (const producer of copies) {
	const error = new producer.WorkspaceError('PATTERN', 'failure', { pass: 'gate' })
	class Derived extends producer.WorkspaceError {
		constructor() { super('PATTERN', 'subclass'); this.name = 'Derived' }
	}
	const key = Symbol.for('@orkestrel/workspace.WorkspaceError')
	const descriptor = Object.getOwnPropertyDescriptor(error, key)
	assert.equal(descriptor?.value, error)
	assert.equal(descriptor?.enumerable, false)
	assert.equal(descriptor?.writable, false)
	for (const consumer of copies) {
		assert.equal(consumer.isWorkspaceError(error), true)
		assert.equal(consumer.isWorkspaceError(new Derived()), true)
		assert.equal(consumer.isWorkspaceError(Object.assign(new Error('look-alike'), { code: 'PATTERN' })), false)
		assert.equal(consumer.isWorkspaceError(new Proxy(error, {})), false)
		assert.equal(consumer.isWorkspaceError({ [key]: error }), false)
	}
}
`

const DISTRIBUTION_SUITE = createDistributionSuite()

describe('installed package consumer', () => {
	const cases = buildDistributionCases(DISTRIBUTION_SUITE).map((row) => [row.label, row] as const)

	beforeAll(() => DISTRIBUTION_SUITE.start())

	afterAll(() => DISTRIBUTION_SUITE.destroy())

	it.for(cases)('proves the package %s', async ([, row], context) => {
		const observation = await row.observe(context)
		expect(observation.actual).toStrictEqual(observation.expected)
	})

	it('publishes no browser face this proof cannot drive [requires the registry]', (context) => {
		const faces = DISTRIBUTION_SUITE.read(context).entries.filter((entry) => entry.browsable)
		expect(faces.map((entry) => entry.subpath)).toStrictEqual([])
	})

	it('recognizes branded errors across installed copies and module formats [requires the registry]', (context) => {
		const stage = DISTRIBUTION_SUITE.read(context)
		const copy = join(stage.consumer, 'node_modules', '@orkestrel', 'workspace-copy')
		cpSync(stage.installed, copy, { recursive: true })
		const driver = join(stage.consumer, 'errors.mjs')
		writeDistributionFile(driver, RECOGNITION)
		const result = runDistributionNode(
			[driver, join(copy, 'dist', 'src', 'core', 'index.js')],
			stage.consumer,
		)
		expect(readDistributionOutput(result)).toBe('')
		expect(result.status).toBe(0)
	})
})
