/**
 * 啟動／重連校準 active 集合，斷線後以伺服器游標補狀態。
 */
import type { Alert, AlertListResponse } from "~/types/alert"
import { useAlertApi } from "~/composables/systems/alerts/useAlertApi"
import { useErrorHandler } from "~/composables/core/useErrorHandler"

const PAGE_SIZE = 50
const MAX_PAGES = 200

export const useAlertPolling = () => {
	const { getAlerts } = useAlertApi()
	const { handleError } = useErrorHandler()
	let cursor: NonNullable<AlertListResponse["nextCursor"]> | null = null
	let pending: Promise<void> | null = null
	let generation = 0

	const syncAlerts = async (
		apply: (alert: Alert) => void,
		removeMissing: (activeIds: Set<number>) => void,
		full = false,
	) => {
		const currentGeneration = generation
		if (full) {
			while (pending) await pending
		}
		if (pending || currentGeneration !== generation) return
		const isCurrent = () => currentGeneration === generation

		pending = (async () => {
			try {
				if (full || !cursor) {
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
							apply(alert)
						}
						if (result.alerts.length < PAGE_SIZE) {
							if (!asOf) throw new Error("警示查詢缺少伺服器時間")
							removeMissing(activeIds)
							cursor = { afterUpdatedAt: asOf, afterId: 0 }
							break
						}
						const nextId = result.alerts.at(-1)?.id ?? 0
						if (nextId <= afterId) throw new Error("作用中警示分頁未前進")
						afterId = nextId
						if (page === MAX_PAGES - 1) throw new Error("作用中警示校準超過頁數上限")
					}
				}

				for (let page = 0; cursor && page < MAX_PAGES; page += 1) {
					const result = await getAlerts({
						limit: PAGE_SIZE, after_updated_at: cursor.afterUpdatedAt, after_id: cursor.afterId,
					})
					if (!isCurrent() || result.alerts.length === 0) return
					const next = result.nextCursor
					if (!next || (next.afterUpdatedAt === cursor.afterUpdatedAt && next.afterId === cursor.afterId)) {
						throw new Error("警示增量游標未前進")
					}
					for (const alert of result.alerts) apply(alert)
					cursor = next
					if (result.alerts.length < PAGE_SIZE) return
				}
			} catch (error) {
				if (isCurrent()) handleError(error, "同步警示失敗")
			}
		})()

		try {
			await pending
		} finally {
			pending = null
		}
	}

	const reset = () => {
		generation += 1
		cursor = null
	}

	return { syncAlerts, reset }
}
