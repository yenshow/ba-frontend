/**
 * 未解決警報數量：WebSocket alert:count + 重連後 REST 補一次
 */

import type { AlertSource } from "~/types/alert"
import type { AlertCountEvent } from "~/types/websocket"
import { ref, watch, onScopeDispose } from "vue"
import { logger } from "~/utils/logger"
import { useAlertApi } from "~/composables/systems/alerts/useAlertApi"
import { useWebSocket } from "~/composables/websocket/useWebSocket"
import { useAccessGate } from "~/composables/core/useAccessGate"
import { PERM } from "~/config/permissionCodes"
import { EVENT_COALESCE_MS } from "~/utils/realtimeTiming"

const countLogger = logger.createLogger("UnresolvedAlertCount")

export const useUnresolvedAlertCount = ({ monitor = false } = {}) => {
	const alertApi = useAlertApi()
	const { isConnected, on, off } = useWebSocket()
	const { canLoadFeature, useWsModuleGate } = useAccessGate()
	const alertGate = { permissionCode: PERM.alertLog.module } as const
	const canSubscribe = useWsModuleGate(null, alertGate)

	const unresolvedAlertCount = useState<number>("alert-monitor:unresolved-count", () => 0)
	const isLoadingCount = useState<boolean>("alert-monitor:unresolved-count-loading", () => false)
	const monitoringAllowed = ref(false)

	let handleAlertCount: ((data: AlertCountEvent) => void) | null = null
	let countDebounceTimer: ReturnType<typeof setTimeout> | null = null
	let latestCountPayload: AlertCountEvent | null = null

	const loadUnresolvedAlertCount = async (filters?: { source?: AlertSource }) => {
		if (!canLoadFeature(null, alertGate)) {
			unresolvedAlertCount.value = 0
			return
		}
		if (isLoadingCount.value) return

		isLoadingCount.value = true
		try {
			const result = await alertApi.getUnresolvedAlertCount({
				...filters,
			})
			unresolvedAlertCount.value = result.count || 0
		} catch (error) {
			countLogger.warn("載入未解決警報數量失敗", { error })
		} finally {
			isLoadingCount.value = false
		}
	}

	const applyLatestCount = () => {
		if (latestCountPayload && typeof latestCountPayload.count === "number") {
			unresolvedAlertCount.value = latestCountPayload.count
		}
		latestCountPayload = null
		countDebounceTimer = null
	}

	const handleAlertCountEvent = (data: AlertCountEvent) => {
		latestCountPayload = data
		if (countDebounceTimer) clearTimeout(countDebounceTimer)
		countDebounceTimer = setTimeout(applyLatestCount, EVENT_COALESCE_MS)
	}

	const syncAlertCountSubscription = (ready: boolean) => {
		if (!handleAlertCount) return
		off("alert:count", handleAlertCount)
		if (ready) on("alert:count", handleAlertCount)
	}

	const clearCountDebounce = () => {
		if (countDebounceTimer) {
			clearTimeout(countDebounceTimer)
			countDebounceTimer = null
		}
		latestCountPayload = null
	}

	const startAlertCountMonitoring = () => {
		if (!monitor || monitoringAllowed.value) return
		if (!canLoadFeature(null, alertGate)) {
			unresolvedAlertCount.value = 0
			monitoringAllowed.value = false
			handleAlertCount = null
			return
		}

		handleAlertCount = handleAlertCountEvent
		monitoringAllowed.value = true
		if (!isConnected.value || !canSubscribe.value) void loadUnresolvedAlertCount()
	}

	const stopAlertCountMonitoring = () => {
		monitoringAllowed.value = false
		if (handleAlertCount) {
			off("alert:count", handleAlertCount)
			handleAlertCount = null
		}
		clearCountDebounce()
	}

	if (monitor) {
		let refreshPending = false
		watch(
			[() => monitoringAllowed.value && canSubscribe.value && isConnected.value, isLoadingCount],
			([ready, loading], [wasReady]) => {
				if (ready !== wasReady) {
					syncAlertCountSubscription(ready)
					refreshPending = ready
				}
				if (!refreshPending || loading) return
				refreshPending = false
				void loadUnresolvedAlertCount()
			},
		)
		onScopeDispose(stopAlertCountMonitoring)
	}

	return {
		unresolvedAlertCount: readonly(unresolvedAlertCount),
		isLoadingCount: readonly(isLoadingCount),
		loadUnresolvedAlertCount,
		startAlertCountMonitoring,
		stopAlertCountMonitoring,
	}
}
