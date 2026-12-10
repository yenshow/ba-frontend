import { getCurrentScope, onScopeDispose, ref, watch, type ComputedRef, type Ref, type WatchStopHandle } from "vue"
import type { MonitoringSnapshotUpdatedEvent } from "~/types/websocket"
import { useWebSocket } from "~/composables/websocket/useWebSocket"

type MonitoringSnapshotWebSocketOptions = {
	onSnapshotUpdated: (event: MonitoringSnapshotUpdatedEvent) => void
	onReconnect?: () => void
	/** 若指定，僅處理這些 systemKey */
	systems?: string[] | (() => string[])
	enabled?: Ref<boolean> | ComputedRef<boolean> | (() => boolean)
}

/**
 * 訂閱 monitoring:snapshot:updated（Push-First UI 更新）
 */
export const useMonitoringSnapshotWebSocket = (
	options: MonitoringSnapshotWebSocketOptions
) => {
	const { on, off, isConnected } = useWebSocket()
	let stopWatcher: WatchStopHandle | null = null
	const isStarted = ref(false)
	let needsRefresh = false

	const isEnabled = () => {
		const gate = options.enabled
		if (!gate) return true
		return typeof gate === "function" ? gate() : gate.value
	}

	const resolveSystems = (): Set<string> | null => {
		const raw = options.systems
		if (!raw) return null
		const list = typeof raw === "function" ? raw() : raw
		return new Set(list)
	}

	const handleEvent = (event: MonitoringSnapshotUpdatedEvent) => {
		const allowed = resolveSystems()
		if (allowed && !allowed.has(event.system)) return
		options.onSnapshotUpdated(event)
	}

	const syncSubscription = () => {
		off("monitoring:snapshot:updated", handleEvent)
		if (!isStarted.value) return
		if (!isConnected.value) {
			needsRefresh = true
			return
		}
		if (!isEnabled()) return
		on("monitoring:snapshot:updated", handleEvent)
		if (needsRefresh) {
			needsRefresh = false
			options.onReconnect?.()
		}
	}

	const start = () => {
		if (isStarted.value) return
		isStarted.value = true
		needsRefresh = !isConnected.value
		const sources = options.enabled ? [isConnected, options.enabled] : [isConnected]
		stopWatcher = watch(sources, syncSubscription, { immediate: true, flush: "sync" })
	}

	const stop = () => {
		if (!isStarted.value) return
		isStarted.value = false
		needsRefresh = false
		off("monitoring:snapshot:updated", handleEvent)
		if (stopWatcher) {
			stopWatcher()
			stopWatcher = null
		}
	}

	if (getCurrentScope()) onScopeDispose(stop)

	return { start, stop, isStarted }
}
