import { useEnergyApi } from "~/composables/systems/energy/useEnergyApi"
import { useWsFallbackPolling } from "~/composables/monitoring/useWsFallbackPolling"
import type { EnergyAlertDisplayItem } from "~/types/energy"

export const useEnergyNotifications = () => {
	const api = useEnergyApi()
	const items = ref<EnergyAlertDisplayItem[]>([])
	const totalIncidents = ref(0)
	const totalInsights = ref(0)
	let refreshVersion = 0

	const refreshNotifications = async () => {
		const version = ++refreshVersion
		try {
			const res = await api.getNotifications({ limit: 50 })
			if (version !== refreshVersion) return
			items.value = Array.isArray(res?.items) ? res.items : []
			totalIncidents.value = Number(res?.totalIncidents) || 0
			totalInsights.value = Number(res?.totalInsights) || 0
		} catch {
			// 暫時讀取失敗時保留最近一次成功的警報清單。
		}
	}

	useWsFallbackPolling({
		callback: () => refreshNotifications(),
	})

	return {
		items,
		totalIncidents,
		totalInsights,
		refreshNotifications,
	}
}
