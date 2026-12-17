/**
 * 啟動／重連時校準作用中警報：
 * 1. 分頁讀全部 active，套用並移除已不在清單內的 Toast
 * 2. 再以第 1 步的伺服器時間為起點，追補校準期間的變更（含已結案）
 */
import type { Alert } from "~/types/alert"
import { useAlertApi } from "~/composables/systems/alerts/useAlertApi"
import { useErrorHandler } from "~/composables/core/useErrorHandler"

const PAGE_SIZE = 50
const MAX_PAGES = 200

export const useAlertReconcile = () => {
	const { getAlerts } = useAlertApi()
	const { handleError } = useErrorHandler()
	let pending: Promise<void> | null = null
	let generation = 0
	let observed: Map<number, { timestamp: number; live: boolean }> | null = null

	const applyVersion = (alert: Alert, apply: (alert: Alert) => void, live: boolean) => {
		const timestamp = Date.parse(alert.updated_at || alert.created_at)
		const previous = observed?.get(alert.id)
		if (previous && (timestamp < previous.timestamp ||
			(!live && previous.live && !(timestamp > previous.timestamp)))) return
		observed?.set(alert.id, { timestamp, live })
		apply(alert)
	}

	const applyLiveAlert = (alert: Alert, apply: (alert: Alert) => void) =>
		applyVersion(alert, apply, true)

	const reconcileActiveAlerts = async (
		apply: (alert: Alert) => void,
		removeMissing: (activeIds: Set<number>) => void,
	) => {
		const currentGeneration = generation
		while (pending) await pending
		if (currentGeneration !== generation) return
		const isCurrent = () => currentGeneration === generation

		const versions = new Map<number, { timestamp: number; live: boolean }>()
		observed = versions
		pending = (async () => {
			try {
				const activeIds = new Set<number>()
				let afterId = 0
				let asOf: string | undefined

				for (let page = 0; page < MAX_PAGES; page += 1) {
					const result = await getAlerts({
						status: "active", limit: PAGE_SIZE, orderBy: "id", order: "asc", after_id: afterId,
					})
					if (!isCurrent()) return
					asOf ??= result.asOf
					for (const alert of result.alerts) {
						activeIds.add(alert.id)
						applyVersion(alert, apply, false)
					}
					if (result.alerts.length < PAGE_SIZE) break
					const nextId = result.alerts.at(-1)?.id ?? 0
					if (nextId <= afterId) throw new Error("作用中警示分頁未前進")
					afterId = nextId
					if (page === MAX_PAGES - 1) throw new Error("作用中警示校準超過頁數上限")
				}
				if (!asOf) throw new Error("警示查詢缺少伺服器時間")
				// 保留分頁期間已由 WebSocket 更新的警報。
				for (const [id, version] of versions) if (version.live) activeIds.add(id)
				removeMissing(activeIds)

				let cursor = { afterUpdatedAt: asOf, afterId: 0 }
				for (let page = 0; page < MAX_PAGES; page += 1) {
					const result = await getAlerts({
						limit: PAGE_SIZE, after_updated_at: cursor.afterUpdatedAt, after_id: cursor.afterId,
					})
					if (!isCurrent() || result.alerts.length === 0) return
					const next = result.nextCursor
					if (!next || (next.afterUpdatedAt === cursor.afterUpdatedAt && next.afterId === cursor.afterId)) {
						throw new Error("警示增量游標未前進")
					}
					for (const alert of result.alerts) applyVersion(alert, apply, false)
					cursor = next
					if (result.alerts.length < PAGE_SIZE) return
				}
				throw new Error("警示增量校準超過頁數上限")
			} catch (error) {
				if (isCurrent()) handleError(error, "同步警示失敗")
			}
		})()

		try {
			await pending
		} finally {
			observed = null
			pending = null
		}
	}

	/** 停止監控時呼叫：丟棄進行中的校準結果 */
	const reset = () => {
		generation += 1
		observed = null
	}

	return { reconcileActiveAlerts, applyLiveAlert, reset }
}
