// Traces: src/core/workspaces/WorkspaceManager.ts:64-76
// Traces: src/core/workspaces/WorkspaceManager.ts:85-104
// Traces: src/core/workspaces/WorkspaceManager.ts:122-127
interface WorkspaceManagerOpenState {
	epoch: 0 | 1 | 2
	mounted: 'none' | 'add' | 'first' | 'second'
	mountedEpoch: 0 | 1 | 2
	addLive: boolean
	openCount: 0 | 1 | 2
	active: boolean
	openFirstPending: boolean
	openSecondPending: boolean
	openFirstEpoch: 0 | 1 | 2
	openSecondEpoch: 0 | 1 | 2
}

const state: WorkspaceManagerOpenState = {
	epoch: 0,
	mounted: 'none',
	mountedEpoch: 0,
	addLive: false,
	openCount: 0,
	active: false,
	openFirstPending: false,
	openSecondPending: false,
	openFirstEpoch: 0,
	openSecondEpoch: 0,
}

export function addLive(): void {
	state.mounted = 'add'
	state.mountedEpoch = state.epoch
	state.addLive = true
	state.active = true
}

export function beginOpen(slot: 'first' | 'second'): void {
	if (state.epoch === 2) return
	if (state.mounted !== 'none') {
		state.active = true
		return
	}
	if (slot === 'first' && !state.openFirstPending) {
		state.openFirstPending = true
		state.openFirstEpoch = state.epoch
		return
	}
	if (slot === 'second' && !state.openSecondPending) {
		state.openSecondPending = true
		state.openSecondEpoch = state.epoch
	}
}

export function finishOpen(slot: 'first' | 'second'): void {
	if (slot === 'first') {
		if (!state.openFirstPending) return
		state.openFirstPending = false
		if (state.openFirstEpoch !== state.epoch) return
		if (state.mounted === 'add') return
		if (state.mounted === 'second') return
		state.mounted = 'first'
		state.mountedEpoch = state.openFirstEpoch
		state.openCount = state.openCount === 0 ? 1 : 2
		state.active = true
		return
	}
	if (!state.openSecondPending) return
	state.openSecondPending = false
	if (state.openSecondEpoch !== state.epoch) return
	if (state.mounted === 'add') return
	if (state.mounted === 'first') return
	state.mounted = 'second'
	state.mountedEpoch = state.openSecondEpoch
	state.openCount = state.openCount === 0 ? 1 : 2
	state.active = true
}

export function clear(): void {
	state.epoch = state.epoch === 0 ? 1 : 2
	state.mounted = 'none'
	state.mountedEpoch = state.epoch
	state.addLive = false
	state.openCount = 0
	state.active = false
}

export function noDuplicateInstanceOnConcurrentOpen(): boolean {
	return state.openCount !== 2
}

export function noOverwriteLiveAddOnOpen(): boolean {
	return !state.addLive || state.mounted === 'add'
}

export function noResurrectAfterClear(): boolean {
	return state.mounted === 'none' || state.mountedEpoch === state.epoch
}

export function activeAlwaysRegistered(): boolean {
	return !state.active || state.mounted !== 'none'
}
