import { onScopeDispose, toValue, watch, type MaybeRefOrGetter } from "vue"
import { useWebSocket } from "~/composables/websocket/useWebSocket"

type UseWsReconnectSyncOptions = {
	callback: () => void | Promise<void>
	/** 額外門檻（預設 true）；重連當下為 false 則略過 */
	active?: MaybeRefOrGetter<boolean>
}

/**
 * WS 為唯一即時來源；斷線期間漏掉的事件，在「斷線後重連成功」時以 REST 補同步一次。
 * 首次連線不觸發（頁面自己的初始載入負責）；沒有任何計時器。
 */
export const useWsReconnectSync = (options: UseWsReconnectSyncOptions) => {
	const { isConnected } = useWebSocket()
	let hasBeenConnected = isConnected.value

	const stopWatch = watch(isConnected, (connected, wasConnected) => {
		if (!connected) return
		const isReconnect = hasBeenConnected && !wasConnected
		hasBeenConnected = true
		if (!isReconnect || !toValue(options.active ?? true)) return
		void options.callback()
	})

	onScopeDispose(stopWatch)
}
