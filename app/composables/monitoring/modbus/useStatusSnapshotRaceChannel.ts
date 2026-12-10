import type { StatusSnapshotFetchOptions } from "~/composables/monitoring/modbus/statusSnapshotPolicy"

export type SnapshotRaceContext = {
	isStale: () => boolean
}

/** 一般讀取可合併，重連補讀排在當前讀取之後。 */
export function createStatusSnapshotRaceChannel() {
	let inflightSnapshot: Promise<void> | null = null
	let queuedRefresh: Promise<void> | null = null
	let disposed = false

	const runSnapshotLoad = (
		options: StatusSnapshotFetchOptions | undefined,
		execute: (ctx: SnapshotRaceContext) => Promise<void>,
		afterCurrent = false
	): Promise<void> => {
		if (disposed) return Promise.resolve()
		if (afterCurrent && inflightSnapshot) {
			if (queuedRefresh) return queuedRefresh
			const queued: Promise<void> = inflightSnapshot.catch(() => undefined).then(() => {
				if (queuedRefresh !== queued) return
				queuedRefresh = null
				return runSnapshotLoad(options, execute, true)
			})
			queuedRefresh = queued
			return queued
		}
		if (inflightSnapshot && !options?.force) return inflightSnapshot

		const promise: Promise<void> = Promise.resolve().then(() => {
			if (inflightSnapshot !== promise) return
			return execute({ isStale: () => inflightSnapshot !== promise })
		}).finally(() => {
			if (inflightSnapshot === promise) inflightSnapshot = null
		})

		inflightSnapshot = promise
		return promise
	}

	const invalidate = () => {
		inflightSnapshot = null
		queuedRefresh = null
	}
	const dispose = () => {
		disposed = true
		invalidate()
	}

	return { runSnapshotLoad, invalidate, dispose }
}
