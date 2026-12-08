import type { BinaryMIME, FileState } from '@src/core'
import {
	createBinaryContent,
	createFile,
	createTextContent,
	isFile,
	isWorkspaceSnapshot,
} from '@src/core'
import { createHostileValues } from '@orkestrel/test'
import { describe, expect, it } from 'vitest'

describe('persistence guards', () => {
	it('accepts both file states and every closed binary MIME', () => {
		for (const state of ['created', 'modified'] satisfies readonly FileState[]) {
			const file = createFile({
				path: `${state}.txt`,
				content: createTextContent('x', 'text'),
				state,
			})
			expect(isFile(file)).toBe(true)
			expect(isWorkspaceSnapshot({ id: state, files: [file] })).toBe(true)
		}
		for (const mime of [
			'image/png',
			'image/jpeg',
			'image/gif',
			'image/webp',
		] satisfies readonly BinaryMIME[]) {
			const file = createFile({ path: mime, content: createBinaryContent('AA==', mime) })
			expect(isFile(file)).toBe(true)
			expect(isWorkspaceSnapshot({ id: mime, files: [file] })).toBe(true)
		}
	})

	it('rejects invalid state and MIME literals', () => {
		for (const state of ['archived', '', 'loaded', 'deleted']) {
			const file = {
				path: 'a.txt',
				content: { text: 'a', language: 'text' },
				state,
				size: 1,
				lines: 1,
			}
			expect(isFile(file)).toBe(false)
			expect(isWorkspaceSnapshot({ id: state, files: [file] })).toBe(false)
		}
		for (const mime of ['application/pdf', 'image/avif', 'arbitrary']) {
			const file = {
				path: 'a.bin',
				content: { base64: 'AA==', mime },
				state: 'created',
				size: 1,
				lines: 0,
			}
			expect(isFile(file)).toBe(false)
			expect(isWorkspaceSnapshot({ id: mime, files: [file] })).toBe(false)
		}
	})

	it('keeps file and snapshot guards total across every hostile value the package ships', () => {
		// `createHostileValues` owns the hostile population and may grow it in a release, so the
		// whole returned set runs in one loop and each failure names the index it came from.
		for (const [index, value] of createHostileValues().entries()) {
			expect(() => isFile(value), `hostile value ${index}`).not.toThrow()
			expect(isFile(value), `hostile value ${index}`).toBe(false)
			expect(() => isWorkspaceSnapshot(value), `hostile value ${index}`).not.toThrow()
			expect(isWorkspaceSnapshot(value), `hostile value ${index}`).toBe(false)
		}
	})

	it('rejects extra enumerable and non-enumerable string keys on file, snapshot, and content', () => {
		const validFile = {
			path: 'a.txt',
			content: { text: 'a', language: 'text' },
			state: 'created',
			size: 1,
			lines: 1,
		}
		expect(isFile({ ...validFile, extra: true })).toBe(false)
		expect(
			isFile({
				...validFile,
				content: { text: 'a', language: 'text', extra: true },
			}),
		).toBe(false)
		expect(
			isFile({
				path: 'a.png',
				content: { base64: 'AA==', mime: 'image/png', extra: true },
				state: 'created',
				size: 1,
				lines: 0,
			}),
		).toBe(false)
		expect(isWorkspaceSnapshot({ id: 'work', files: [validFile], extra: true })).toBe(false)
		expect(isWorkspaceSnapshot({ id: 'work', files: [{ ...validFile, extra: true }] })).toBe(false)

		const hiddenFile = Object.defineProperty({ ...validFile }, 'hidden', {
			value: true,
			enumerable: false,
		})
		const hiddenContent = Object.defineProperty({ text: 'a', language: 'text' }, 'hidden', {
			value: true,
			enumerable: false,
		})
		const hiddenBinary = Object.defineProperty({ base64: 'AA==', mime: 'image/png' }, 'hidden', {
			value: true,
			enumerable: false,
		})
		const hiddenSnapshot = Object.defineProperty({ id: 'work', files: [validFile] }, 'hidden', {
			value: true,
			enumerable: false,
		})
		expect(isFile(hiddenFile)).toBe(false)
		expect(isFile({ ...validFile, content: hiddenContent })).toBe(false)
		expect(isFile({ ...validFile, content: hiddenBinary })).toBe(false)
		expect(isWorkspaceSnapshot(hiddenSnapshot)).toBe(false)
	})

	it('ignores own symbol keys for JSON fidelity while enforcing own string keys', () => {
		const marker = Symbol('marker')
		const fileWithSymbol = {
			path: 'a.txt',
			content: { text: 'a', language: 'text', [marker]: 1 },
			state: 'created',
			size: 1,
			lines: 1,
			[marker]: 2,
		}
		expect(isFile(fileWithSymbol)).toBe(true)
		expect(isWorkspaceSnapshot({ id: 'work', files: [fileWithSymbol], [marker]: 3 })).toBe(true)
	})

	it('rejects empty path and id strings', () => {
		const emptyPathFile = {
			path: '',
			content: { text: '', language: 'text' },
			state: 'created',
			size: 0,
			lines: 0,
		}
		expect(isFile(emptyPathFile)).toBe(false)
		expect(isWorkspaceSnapshot({ id: 'work', files: [emptyPathFile] })).toBe(false)
		expect(isWorkspaceSnapshot({ id: '', files: [] })).toBe(false)
	})

	it('rejects mixed text and binary content fields', () => {
		const mixedFile = {
			path: 'a.txt',
			content: { text: 'a', language: 'text', base64: 'AA==', mime: 'image/png' },
			state: 'created',
			size: 1,
			lines: 1,
		}
		expect(isFile(mixedFile)).toBe(false)
		expect(isWorkspaceSnapshot({ id: 'work', files: [mixedFile] })).toBe(false)
	})

	it('rejects negative, fractional, NaN, and infinite size or lines', () => {
		for (const bad of [
			-1,
			-0.5,
			1.5,
			Number.NaN,
			Number.POSITIVE_INFINITY,
			Number.NEGATIVE_INFINITY,
		]) {
			const badSize = {
				path: 'a.txt',
				content: { text: 'a', language: 'text' },
				state: 'created',
				size: bad,
				lines: 1,
			}
			const badLines = {
				path: 'a.txt',
				content: { text: 'a', language: 'text' },
				state: 'created',
				size: 1,
				lines: bad,
			}
			expect(isFile(badSize)).toBe(false)
			expect(isFile(badLines)).toBe(false)
			expect(isWorkspaceSnapshot({ id: 'work', files: [badSize] })).toBe(false)
			expect(isWorkspaceSnapshot({ id: 'work', files: [badLines] })).toBe(false)
		}
	})
})
