import { TOAST } from "~/config/toastCatalog"
import { useApiBase } from "~/composables/core/useApiBase"
import { useToast } from "~/composables/core/useToast"
import { useErrorHandler } from "~/composables/core/useErrorHandler"

/** construction 跑馬燈開關（system_settings；缺省＝顯示） */
export const SAFETY_BANNER_ENABLED_KEY = "safety_banner_enabled" as const

const parseEnabled = (raw: string | null | undefined): boolean => {
	const v = String(raw ?? "").trim().toLowerCase()
	if (!v) return true
	return v !== "false" && v !== "0" && v !== "off"
}

type SettingRow = { value: string | null } | null

/**
 * 跨 layout／環境設定共用狀態：關閉後首頁不顯示跑馬燈。
 */
export const useSafetyBannerEnabled = () => {
	const { request } = useApiBase()
	const { showToast } = useToast()
	const { handleError } = useErrorHandler()

	const enabled = useState<boolean>("ba.safetyBannerEnabled", () => true)
	const isLoaded = useState<boolean>("ba.safetyBannerEnabledLoaded", () => false)
	const isLoading = ref(false)
	const isSaving = ref(false)

	const load = async () => {
		if (!import.meta.client) return
		isLoading.value = true
		try {
			const response = await request<{ setting: SettingRow }>(
				`/settings/${SAFETY_BANNER_ENABLED_KEY}`,
			)
			enabled.value = parseEnabled(response?.setting?.value)
			isLoaded.value = true
		} catch {
			enabled.value = true
			isLoaded.value = true
		} finally {
			isLoading.value = false
		}
	}

	const setEnabled = async (next: boolean) => {
		const prev = enabled.value
		enabled.value = next
		isSaving.value = true
		try {
			await request(`/settings/${SAFETY_BANNER_ENABLED_KEY}`, {
				method: "PUT",
				body: { value: next ? "true" : "false" },
			})
			isLoaded.value = true
			showToast("success", TOAST.SETTINGS_SAVED)
		} catch (error) {
			enabled.value = prev
			handleError(error, "儲存跑馬燈設定失敗")
			throw error
		} finally {
			isSaving.value = false
		}
	}

	return { enabled, isLoaded, isLoading, isSaving, load, setEnabled }
}
