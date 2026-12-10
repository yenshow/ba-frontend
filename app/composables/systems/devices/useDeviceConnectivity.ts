import { onScopeDispose, ref, watch, type Ref } from "vue"
import type { DeviceConnectivityDisplayStatus, DeviceConnectivityStatus, IoModuleHealth } from "~/types/device"
import { useDeviceApi } from "~/composables/systems/devices/useDeviceApi"
import { DEVICE_CONNECTIVITY_DEBOUNCE_MS } from "~/utils/realtimeTiming"

type DeviceConnectivitySnapshotItem = {
	device_id: number
	status: DeviceConnectivityStatus
	modules?: IoModuleHealth[]
}

const toSortedUniqueIds = (ids: number[]) => {
	return [...new Set(ids.filter((n) => Number.isFinite(n)))].sort((a, b) => a - b)
}

const labels: Readonly<Record<DeviceConnectivityDisplayStatus, string>> = {
	online: "線上",
	offline: "離線",
	unknown: "尚未取得狀態",
}

const badgeClasses: Record<DeviceConnectivityDisplayStatus, string> = {
	online: "bg-sky-500/20 text-sky-200",
	offline: "bg-zinc-500/20 text-zinc-200",
	unknown: "bg-white/10 text-white/65",
}

export const useDeviceConnectivity = (options?: { debounceMs?: number }) => {
	const debounceMs = Math.max(0, Number(options?.debounceMs ?? DEVICE_CONNECTIVITY_DEBOUNCE_MS))

	const deviceApi = useDeviceApi()

	const connectivityByDeviceId = ref<Record<number, DeviceConnectivityStatus>>({})
	const modulesByDeviceId = ref<Record<number, IoModuleHealth[]>>({})
	const isLoadingByDeviceId = ref<Record<number, boolean>>({})
	const revisions = new Map<number, number>()
	let revision = 0

	const getBadgeClass = (status: DeviceConnectivityDisplayStatus) => badgeClasses[status]

	const getStatus = (deviceId: number): DeviceConnectivityDisplayStatus => {
		return connectivityByDeviceId.value[deviceId] ?? "unknown"
	}

	const getModules = (deviceId: number): IoModuleHealth[] => {
		return modulesByDeviceId.value[deviceId] || []
	}

	const isLoading = (deviceId: number) => Boolean(isLoadingByDeviceId.value[deviceId])

	const refresh = async (rawIds: number[]) => {
		const ids = toSortedUniqueIds(rawIds || [])
		if (ids.length === 0) return

		const requestRevision = ++revision
		for (const id of ids) {
			revisions.set(id, requestRevision)
			if (!connectivityByDeviceId.value[id]) isLoadingByDeviceId.value[id] = true
		}

		let items: DeviceConnectivitySnapshotItem[] = []
		try {
			const res = await deviceApi.getDeviceConnectivity({ device_ids: ids })
			items = res.items || []
		} catch {
			// 保留最後取得的設備狀態。
		}

		for (const it of items) {
			if (!it?.device_id || revisions.get(it.device_id) !== requestRevision) continue
			if (it.status !== "online" && it.status !== "offline") continue
			connectivityByDeviceId.value[it.device_id] = it.status
			if (Array.isArray(it.modules)) modulesByDeviceId.value[it.device_id] = it.modules
		}
		for (const id of ids) {
			if (revisions.get(id) === requestRevision) delete isLoadingByDeviceId.value[id]
		}
	}

	let debounceTimer: ReturnType<typeof setTimeout> | null = null
	const refreshDebounced = (ids: number[]) => {
		if (debounceTimer) clearTimeout(debounceTimer)
		debounceTimer = setTimeout(() => {
			debounceTimer = null
			void refresh(ids)
		}, debounceMs)
	}
	const cancelPendingRefresh = () => {
		if (debounceTimer) clearTimeout(debounceTimer)
		debounceTimer = null
		revisions.clear()
	}
	onScopeDispose(cancelPendingRefresh)

	const bindDeviceIds = (deviceIds: Ref<number[]>) => {
		watch(
			() => toSortedUniqueIds(deviceIds.value || []).join(","),
			() => refreshDebounced(deviceIds.value || []),
			{ immediate: true }
		)
	}

	const reset = () => {
		cancelPendingRefresh()
		connectivityByDeviceId.value = {}
		modulesByDeviceId.value = {}
		isLoadingByDeviceId.value = {}
	}

	const removeDevice = (deviceId: number) => {
		revisions.delete(deviceId)
		delete connectivityByDeviceId.value[deviceId]
		delete modulesByDeviceId.value[deviceId]
		delete isLoadingByDeviceId.value[deviceId]
	}

	const applyWsStatus = (
		deviceId: number,
		status: "online" | "offline",
		modules?: IoModuleHealth[],
	) => {
		revisions.set(deviceId, ++revision)
		connectivityByDeviceId.value[deviceId] = status
		if (Array.isArray(modules)) modulesByDeviceId.value[deviceId] = modules
		delete isLoadingByDeviceId.value[deviceId]
	}

	return {
		labels,
		getBadgeClass,
		getStatus,
		getModules,
		isLoading,
		refresh,
		refreshDebounced,
		bindDeviceIds,
		reset,
		removeDevice,
		applyWsStatus,
	}
}

