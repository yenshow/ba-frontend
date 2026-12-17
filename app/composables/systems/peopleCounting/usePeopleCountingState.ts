/**
 * 人流統計狀態管理 Composable
 * 統一管理頁面狀態和數據載入邏輯
 *
 * 職權分離：
 * - 集中管理所有狀態
 * - 統一處理數據載入和錯誤處理
 * - 頁面組件只負責 UI 渲染和用戶交互
 */

import { ref } from "vue"
import { setupDebouncedRefetchListeners } from "~/composables/websocket/useWebSocket"
import { useAccessGate } from "~/composables/core/useAccessGate"
import { PERM } from "~/config/permissionCodes"
import { useModuleRegistry } from "~/composables/core/useModuleRegistry"
import type {
	PeopleCountingLocation,
	PeopleCountingPersonnel,
	PeopleCountingLog,
	PeopleCountingZone,
} from "~/types/peopleCounting"
import { usePeopleCountingApi } from "~/composables/systems/peopleCounting/usePeopleCountingApi"
import { usePeopleCountingLocationApi } from "~/composables/location/api/usePeopleCountingLocationApi"
import { useErrorHandler } from "~/composables/core/useErrorHandler"
import { logger } from "~/utils/logger"
import { firstFlatSiteMatchingSortedZoneLocations } from "~/utils/sortOrder"
import { isFaceRecognitionCameraMode } from "~/utils/peopleCountingCameraMode"
import {
	PEOPLE_COUNTING_DASHBOARD_LAYOUT,
	resolveDashboardLayout,
} from "~/utils/peopleCountingDashboardLayout"
import {
	ENTRY_EXIT_DASHBOARD_LOGS_PAGE_SIZE,
	capEntryExitDashboardLogsTotal,
	maxEntryExitDashboardLogsOffset,
} from "~/utils/entryExitTimeRange"
import {
	EVENT_COALESCE_MS,
	PEOPLE_COUNTING_WS_MAX_WAIT_MS,
} from "~/utils/realtimeTiming"

const stateLogger = logger.createLogger("PeopleCounting State")

const YSCP_ACS_EVENT = "yscp:event:acs"
const ACCESS_CONTROL_EVENT = "people-counting:access-control:event"
const ISAPI_CAMERA_EVENT = "people-counting:isapi-camera:event"
const ISAPI_FACE_CONTRAST_EVENT = "people-counting:isapi-camera:face-contrast"
const STATS_RESET_EVENT = "people-counting:stats-reset"

export type PeopleCountingWsDirty = {
	locationIds: number[]
	hasUnknownLocation: boolean
}

const extractWsLocationId = (payload: unknown): number | null => {
	if (!payload || typeof payload !== "object") return null
	const raw = (payload as { locationId?: unknown }).locationId
	if (raw == null || !Number.isFinite(Number(raw))) return null
	const id = Math.trunc(Number(raw))
	return id > 0 ? id : null
}

const mergePeopleCountingWsDirty = (
	previous: unknown,
	next: unknown
): PeopleCountingWsDirty => {
	const prev =
		previous &&
		typeof previous === "object" &&
		Array.isArray((previous as PeopleCountingWsDirty).locationIds)
			? (previous as PeopleCountingWsDirty)
			: { locationIds: [] as number[], hasUnknownLocation: false }
	const locationIds = [...prev.locationIds]
	const id = extractWsLocationId(next)
	if (id == null) {
		return { locationIds, hasUnknownLocation: true }
	}
	if (!locationIds.includes(id)) locationIds.push(id)
	return {
		locationIds,
		hasUnknownLocation: Boolean(prev.hasUnknownLocation),
	}
}

/**
 * 人流統計狀態管理
 */
export const usePeopleCountingState = () => {
	const peopleCountingApi = usePeopleCountingApi()
	const peopleCountingLocationApi = usePeopleCountingLocationApi()
	const { handleError } = useErrorHandler()
	const { enableYscpPeopleCounting } = useModuleRegistry()
	const { useWsModuleGate } = useAccessGate()
	const canSubscribe = useWsModuleGate("people_counting", {
		permissionCode: PERM.peopleCounting.module,
	})

	// 狀態定義
	const locations = ref<PeopleCountingLocation[]>([])
	const selectedLocation = ref<PeopleCountingLocation | null>(null)
	const personnel = ref<PeopleCountingPersonnel[]>([])
	const logs = ref<PeopleCountingLog[]>([])
	const logsOffset = ref(0)
	const logsTotal = ref(0)
	const isLoadingLogs = ref(false)
	const peopleCountingZones = ref<PeopleCountingZone[]>([])

	// 載入狀態
	const isLoadingLocations = ref(false)
	const isLoadingLocation = ref(false)
	const isLoadingZones = ref(false)
	const loadError = ref<string | null>(null)

	// 選中的單位 ID
	const selectedUnitId = ref<number | null>(null)

	/**
	 * 載入地點列表
	 * @param existingZones - 可選的現有區域列表，如果提供則直接使用，避免重複 API 調用
	 */
	const loadLocations = async (existingZones?: { zones: PeopleCountingZone[] }): Promise<void> => {
		isLoadingLocations.value = true
		try {
			const result = await peopleCountingApi.getLocations(existingZones)
			locations.value = result.locations

			if (result.zones && result.zones.length > 0) {
				peopleCountingZones.value = result.zones
			}

			// 如果當前有選中的地點，同步更新 selectedLocation 的統計資料
			// 這樣可以確保總覽卡片和詳情面板的資料保持一致
			if (selectedLocation.value?.locationId) {
				const updatedLocation = locations.value.find(
					(loc) => loc.locationId === selectedLocation.value?.locationId
				)
				if (updatedLocation) {
					selectedLocation.value = {
						...selectedLocation.value,
						dataSource: updatedLocation.dataSource,
						cameraMode: updatedLocation.cameraMode,
						entrySoyalDeviceId: updatedLocation.entrySoyalDeviceId,
						entrySoyalArea: updatedLocation.entrySoyalArea,
						entrySoyalNode: updatedLocation.entrySoyalNode,
						entrySoyalDoor: updatedLocation.entrySoyalDoor,
						entrySoyalIoBank: updatedLocation.entrySoyalIoBank,
						exitSoyalDeviceId: updatedLocation.exitSoyalDeviceId,
						exitSoyalArea: updatedLocation.exitSoyalArea,
						exitSoyalNode: updatedLocation.exitSoyalNode,
						exitSoyalDoor: updatedLocation.exitSoyalDoor,
						exitSoyalIoBank: updatedLocation.exitSoyalIoBank,
						logDisplayColumns: updatedLocation.logDisplayColumns,
						dashboardLayout: updatedLocation.dashboardLayout,
						statLabels: updatedLocation.statLabels,
						entryCount: updatedLocation.entryCount,
						exitCount: updatedLocation.exitCount,
						currentCount: updatedLocation.currentCount,
						// 門禁名單變更後可能新增/移除群組，須以 API 回傳的完整 units 為準
						units: updatedLocation.units ?? [],
					}
				}
			}

			stateLogger.debug("載入地點列表成功", { count: locations.value.length })
		} catch (error) {
			handleError(error, "載入地點列表失敗")
			throw error
		} finally {
			isLoadingLocations.value = false
		}
	}

	/**
	 * 載入地點詳情
	 */
	const loadLocationDetail = async (
		locationId: number,
		opts?: { preserveUnitId?: number | null; preserveLogsOffset?: boolean }
	): Promise<void> => {
		isLoadingLocation.value = true
		loadError.value = null
		const keepUnitId = opts?.preserveUnitId
		if (!opts?.preserveLogsOffset) {
			logsOffset.value = 0
		}
		if (keepUnitId == null) {
			selectedUnitId.value = null
		}

		try {
			selectedLocation.value = await peopleCountingApi.getLocationDetail(
				locationId,
				locations.value
			)

			const isCamera = selectedLocation.value.dataSource === "isapi_camera"
			const isCameraFace = isCamera && isFaceRecognitionCameraMode(selectedLocation.value.cameraMode)
			const useGroupCards =
				resolveDashboardLayout({
					dashboardLayout: selectedLocation.value.dashboardLayout,
					dataSource: selectedLocation.value.dataSource,
					cameraMode: selectedLocation.value.cameraMode,
				}) === PEOPLE_COUNTING_DASHBOARD_LAYOUT.GROUP_CARDS
			// 主畫面 logs 一律地點級（不依人員群組過濾）；攝影機人流模式不載入人員名單
			if (useGroupCards) {
				selectedUnitId.value = null
				logs.value = []
				logsTotal.value = 0
				await loadAllUnitsPersonnel()
			} else if (isCamera && !isCameraFace) {
				selectedUnitId.value = null
				personnel.value = []
				await loadLocationLogs(locationId)
			} else if (keepUnitId != null) {
				selectedUnitId.value = keepUnitId
				await Promise.all([loadUnitPersonnel(keepUnitId), loadLocationLogs(locationId)])
			} else {
				const firstUnit = selectedLocation.value.units?.[0]
				if (firstUnit) {
					selectedUnitId.value = firstUnit.id
					await Promise.all([loadUnitPersonnel(firstUnit.id), loadLocationLogs(locationId)])
				} else {
					personnel.value = []
					await loadLocationLogs(locationId)
				}
			}
		} catch (error) {
			const errorMsg = handleError(error, "載入地點詳情失敗")
			loadError.value = errorMsg || "載入地點詳情失敗"
			throw error
		} finally {
			isLoadingLocation.value = false
		}
	}

	/**
	 * 載入單位人員
	 */
	const loadUnitPersonnel = async (unitId: number): Promise<void> => {
		try {
			const locationId = selectedLocation.value?.locationId
			personnel.value = await peopleCountingApi.getUnitPersonnel(unitId, locationId)
		} catch (error) {
			handleError(error, "載入單位人員失敗")
			throw error
		}
	}

	/** 群組＋人員卡片：並行載入各地點群組名單 */
	const loadAllUnitsPersonnel = async (): Promise<void> => {
		try {
			const locationId = selectedLocation.value?.locationId
			const units = selectedLocation.value?.units ?? []
			if (locationId == null || units.length === 0) {
				personnel.value = []
				return
			}
			const results = await Promise.all(
				units.map((unit) =>
					peopleCountingApi.getUnitPersonnel(unit.id, locationId).catch((error) => {
						handleError(error, `載入群組人員失敗（${unit.name}）`)
						return [] as PeopleCountingPersonnel[]
					})
				)
			)
			personnel.value = results.flat()
		} catch (error) {
			handleError(error, "載入人員名單失敗")
			throw error
		}
	}

	/**
	 * 載入地點進出場記錄（今日、分頁）
	 */
	const loadLocationLogs = async (locationId: number): Promise<void> => {
		isLoadingLogs.value = true
		const maxOffset = maxEntryExitDashboardLogsOffset()
		if (logsOffset.value > maxOffset) logsOffset.value = maxOffset
		try {
			const { logs: rows, total } = await peopleCountingApi.getLocationLogs(locationId, {
				limit: ENTRY_EXIT_DASHBOARD_LOGS_PAGE_SIZE,
				offset: logsOffset.value,
			})
			logs.value = rows
			logsTotal.value = capEntryExitDashboardLogsTotal(total)
		} catch (error) {
			handleError(error, "載入進出場記錄失敗")
			throw error
		} finally {
			isLoadingLogs.value = false
		}
	}

	const handleLogsPrevious = async (): Promise<void> => {
		const locationId = selectedLocation.value?.locationId
		if (locationId == null || logsOffset.value === 0) return
		logsOffset.value = Math.max(0, logsOffset.value - ENTRY_EXIT_DASHBOARD_LOGS_PAGE_SIZE)
		await loadLocationLogs(locationId)
	}

	const handleLogsNext = async (): Promise<void> => {
		const locationId = selectedLocation.value?.locationId
		if (locationId == null) return
		if (logsOffset.value + ENTRY_EXIT_DASHBOARD_LOGS_PAGE_SIZE >= logsTotal.value) return
		logsOffset.value += ENTRY_EXIT_DASHBOARD_LOGS_PAGE_SIZE
		await loadLocationLogs(locationId)
	}

	/**
	 * 載入區域列表
	 */
	const loadZones = async (): Promise<void> => {
		if (isLoadingZones.value) return
		isLoadingZones.value = true
		try {
			const result = await peopleCountingLocationApi.getZones()
			peopleCountingZones.value = result.zones || []
		} catch (error) {
			handleError(error, "載入區域列表失敗")
			throw error
		} finally {
			isLoadingZones.value = false
		}
	}

	/**
	 * 處理單位選擇
	 */
	const handleUnitSelect = async (unitId: number | null): Promise<void> => {
		selectedUnitId.value = unitId
		if (unitId != null) {
			await loadUnitPersonnel(unitId)
		} else {
			personnel.value = []
		}
	}

	/**
	 * 獲取地點所屬的區域名稱
	 */
	const getLocationZone = (location: PeopleCountingLocation): string | null => {
		const zone = peopleCountingZones.value.find((zone) =>
			zone.locations?.some((loc) => {
				if (!loc.id) return false
				const locationId = Number(loc.id)
				return !isNaN(locationId) && locationId === location.locationId
			})
		)
		return zone?.name || null
	}

	/**
	 * WS 事件後輕量刷新：進出記錄與單位人員（統計由前置 loadLocations 同步）
	 */
	const refreshSelectedLocationLive = async (): Promise<void> => {
		const locationId = selectedLocation.value?.locationId
		if (locationId == null) return

		logsOffset.value = 0

		const useGroupCards =
			resolveDashboardLayout({
				dashboardLayout: selectedLocation.value?.dashboardLayout,
				dataSource: selectedLocation.value?.dataSource,
				cameraMode: selectedLocation.value?.cameraMode,
			}) === PEOPLE_COUNTING_DASHBOARD_LAYOUT.GROUP_CARDS
		if (useGroupCards) {
			await loadAllUnitsPersonnel()
			return
		}

		const unitId = selectedUnitId.value
		const isCamera = selectedLocation.value?.dataSource === "isapi_camera"
		const isCameraFace = isCamera && isFaceRecognitionCameraMode(selectedLocation.value?.cameraMode)
		if (isCamera && !isCameraFace) {
			await loadLocationLogs(locationId)
			return
		}
		if (unitId != null) {
			await Promise.all([loadUnitPersonnel(unitId), loadLocationLogs(locationId)])
			return
		}
		await loadLocationLogs(locationId)
	}

	const refreshAfterZoneChange = async (): Promise<void> => {
		await loadZones()
		await loadLocations()

		if (selectedLocation.value?.locationId != null) {
			const stillExists = locations.value.some(
				(loc) => loc.locationId === selectedLocation.value?.locationId
			)
			if (stillExists) {
				await loadLocationDetail(selectedLocation.value.locationId, {
					preserveUnitId: selectedUnitId.value,
					preserveLogsOffset: true,
				})
				return
			}
		}

		const first = firstFlatSiteMatchingSortedZoneLocations(
			peopleCountingZones.value,
			locations.value.filter(
				(l): l is PeopleCountingLocation & { locationId: number } => l.locationId != null
			)
		)
		if (first?.locationId != null) {
			await loadLocationDetail(first.locationId)
		} else {
			selectedLocation.value = null
		}
	}

	const resetStatsForSelectedSite = async (): Promise<void> => {
		const locationId = selectedLocation.value?.locationId
		if (locationId == null) return
		const preserveUnitId = selectedUnitId.value
		await peopleCountingApi.resetSiteStats(locationId)
		await loadLocations()
		await loadLocationDetail(locationId, { preserveUnitId })
	}

	const setupEventListeners = (
		onRefetch: (dirty?: PeopleCountingWsDirty) => void | Promise<void>,
		debounceMs = EVENT_COALESCE_MS
	) =>
		setupDebouncedRefetchListeners(
			(payload) => onRefetch(payload as PeopleCountingWsDirty | undefined),
			[
				{ event: YSCP_ACS_EVENT, enabled: enableYscpPeopleCounting },
				{ event: ACCESS_CONTROL_EVENT },
				{ event: ISAPI_CAMERA_EVENT },
				{ event: ISAPI_FACE_CONTRAST_EVENT },
				{ event: STATS_RESET_EVENT },
			],
			debounceMs,
			"PeopleCounting WebSocket",
			{
				enabled: canSubscribe,
				maxWaitMs: PEOPLE_COUNTING_WS_MAX_WAIT_MS,
				mergePayload: mergePeopleCountingWsDirty,
				refetchOnReconnect: true,
			}
		)

	return {
		// 狀態
		locations,
		selectedLocation,
		personnel,
		logs,
		logsOffset,
		logsTotal,
		isLoadingLogs,
		peopleCountingZones,
		isLoadingLocations,
		isLoadingLocation,
		isLoadingZones,
		loadError,
		selectedUnitId,

		// 方法
		loadLocations,
		loadLocationDetail,
		loadUnitPersonnel,
		loadLocationLogs,
		handleLogsPrevious,
		handleLogsNext,
		loadZones,
		refreshAfterZoneChange,
		handleUnitSelect,
		getLocationZone,
		refreshSelectedLocationLive,
		setupEventListeners,
		resetStatsForSelectedSite,
	}
}
