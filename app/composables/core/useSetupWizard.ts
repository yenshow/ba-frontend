import { TOAST } from "~/config/toastCatalog"
import {
	SETUP_WIZARD_SETTINGS_KEY,
	SETUP_WIZARD_TOUR_STEPS,
	SETUP_WIZARD_VERSION,
	parseSetupWizardState,
	type SetupWizardState,
	type SetupWizardStatus,
} from "~/config/setupWizardCatalog"
import { useAuth, useAdminOnly } from "~/composables/core/useAuth"
import { useApiBase } from "~/composables/core/useApiBase"
import { useToast } from "~/composables/core/useToast"
import { useErrorHandler } from "~/composables/core/useErrorHandler"
import { resolveFormApiError } from "~/utils/apiError"

const SETTINGS_PATH = `/settings/${SETUP_WIZARD_SETTINGS_KEY}`
const LAST_STEP = SETUP_WIZARD_TOUR_STEPS.length - 1
const pauseStorageKey = (id: number) => `setup_wizard_pause:${id}`

export const useSetupWizard = () => {
	const { user, isAuthenticated } = useAuth()
	const canAdmin = useAdminOnly()
	const { request } = useApiBase()
	const toast = useToast()
	const { handleError } = useErrorHandler()
	const route = useRoute()
	const router = useRouter()

	const adminId = computed(() => (isAuthenticated.value && canAdmin.value ? user.value?.id ?? null : null))
	const remoteState = useState<SetupWizardState | null>("setup_wizard_remote", () => null)
	const replayFor = useState<number | null>("setup_wizard_replay_for", () => null)
	const isSaving = useState("setup_wizard_saving", () => false)
	const isNavigating = useState("setup_wizard_navigating", () => false)
	const isPaused = useState("setup_wizard_paused", () => false)
	const isBusy = computed(() => isSaving.value || isNavigating.value)
	const saveError = useState("setup_wizard_save_error", () => "")
	const currentIndex = useState("setup_wizard_index", () => 0)
	const currentStep = computed(() => SETUP_WIZARD_TOUR_STEPS[currentIndex.value]!)
	const hasTour = computed(() =>
		adminId.value !== null &&
		(remoteState.value?.status === "pending" || replayFor.value === adminId.value),
	)
	const isOnHome = computed(() => import.meta.client && route.path === "/" && hasTour.value)
	const isDialogOpen = computed(() => isOnHome.value && !isPaused.value)
	const showResume = computed(() => isOnHome.value && isPaused.value)

	const clearPausedStep = (id: number) => {
		try {
			sessionStorage.removeItem(pauseStorageKey(id))
		} catch {
			// 儲存空間不可用時，導覽仍可在目前頁面運作。
		}
	}

	const pauseTour = () => {
		const id = adminId.value
		if (id === null || !hasTour.value || currentIndex.value === 0 || isPaused.value) return
		isPaused.value = true
		const mode = replayFor.value === id ? "replay" : "pending"
		try {
			sessionStorage.setItem(pauseStorageKey(id), `${mode}:${currentStep.value.id}`)
		} catch {
			// 儲存空間不可用時，仍可在同一次前端執行期間接續。
		}
	}

	const resumeTour = () => {
		const id = adminId.value
		if (id === null || !showResume.value) return
		clearPausedStep(id)
		isPaused.value = false
	}

	const restorePausedStep = (id: number) => {
		try {
			const [mode, stepId] = sessionStorage.getItem(pauseStorageKey(id))?.split(":") ?? []
			if (mode !== "pending" && mode !== "replay") return
			const index = SETUP_WIZARD_TOUR_STEPS.findIndex((step) => step.id === stepId)
			if (index <= 0 || (mode !== "replay" && remoteState.value?.status !== "pending")) return
			if (mode === "replay") replayFor.value = id
			currentIndex.value = index
			isPaused.value = true
		} catch {
			// 儲存空間不可用時，從介紹卡開始。
		}
	}

	const resetStep = () => {
		isPaused.value = false
		currentIndex.value = 0
		saveError.value = ""
	}

	const loadState = async (signal: AbortSignal) => {
		remoteState.value = null
		replayFor.value = null
		resetStep()
		const id = adminId.value
		if (id === null) return
		try {
			const response = await request<{ setting: { value: string | null } | null }>(
				SETTINGS_PATH,
				{ signal },
			)
			if (!signal.aborted && adminId.value === id) {
				remoteState.value = parseSetupWizardState(response?.setting?.value ?? null)
				restorePausedStep(id)
			}
		} catch (error) {
			if (!signal.aborted && adminId.value === id) handleError(error, "無法載入平台導覽狀態")
		}
	}

	const finishTour = async (status: Exclude<SetupWizardStatus, "pending">) => {
		const id = adminId.value
		if (id === null || !isDialogOpen.value || isBusy.value) return false

		if (remoteState.value?.status === "pending") {
			const next: SetupWizardState = {
				status,
				version: SETUP_WIZARD_VERSION,
				updatedAt: new Date().toISOString(),
				updatedBy: id,
			}
			isSaving.value = true
			saveError.value = ""
			try {
				await request(SETTINGS_PATH, {
					method: "PUT",
					body: { value: JSON.stringify(next), description: "平台導覽站台狀態" },
				})
				if (adminId.value !== id) return false
				remoteState.value = next
			} catch (error) {
				if (adminId.value === id) {
					saveError.value = resolveFormApiError(error, "無法儲存導覽進度，請再試一次。")
				}
				return false
			} finally {
				isSaving.value = false
			}
		}

		clearPausedStep(id)
		replayFor.value = null
		resetStep()
		if (status === "completed") toast.success(TOAST.SETUP_WIZARD_COMPLETED)
		else toast.success(TOAST.SETUP_WIZARD_SKIPPED)
		return true
	}

	const navigateFromTour = async (path: string) => {
		if (!isDialogOpen.value || isBusy.value) return
		isNavigating.value = true
		try {
			await router.push(path)
		} catch (error) {
			handleError(error, "無法開啟頁面")
		} finally {
			isNavigating.value = false
		}
	}

	const completeAndOpenLicense = async () => {
		if (!(await finishTour("completed"))) return
		try {
			await navigateTo("/core/license")
		} catch (error) {
			handleError(error, "無法開啟頁面")
		}
	}

	const reopenWizard = async () => {
		const id = adminId.value
		if (id === null || isBusy.value) return
		try {
			if (route.path !== "/") await navigateTo("/")
			if (router.currentRoute.value.path !== "/" || adminId.value !== id) return
			clearPausedStep(id)
			resetStep()
			replayFor.value = id
		} catch (error) {
			handleError(error, "無法開啟平台導覽")
		}
	}

	const goNext = () => {
		if (isBusy.value) return
		if (currentIndex.value === LAST_STEP) return finishTour("completed")
		saveError.value = ""
		currentIndex.value += 1
	}

	const goPrev = () => {
		if (isBusy.value || currentIndex.value === 0) return
		saveError.value = ""
		currentIndex.value -= 1
	}

	return {
		adminId,
		loadState,
		currentStep,
		currentIndex: readonly(currentIndex),
		progressLabel: computed(() => `${currentIndex.value} / ${LAST_STEP}`),
		isSaving: readonly(isSaving),
		isNavigating: readonly(isNavigating),
		isBusy,
		showResume,
		pauseTour,
		resumeTour,
		navigateFromTour,
		saveError: readonly(saveError),
		isDialogOpen,
		finishTour,
		completeAndOpenLicense,
		reopenWizard,
		goNext,
		goPrev,
	}
}
