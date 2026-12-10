import { computed, onScopeDispose, ref, watch, type Ref } from "vue"
import { extractWritePoints, type ModbusDeviceConfig } from "~/utils/modbusPoints"
import { normalizeOptionalDeviceId } from "~/utils/deviceIdUtils"
import { useApiBase } from "~/composables/core/useApiBase"
import { useErrorHandler } from "~/composables/core/useErrorHandler"
import { useSnapshotSyncHealth } from "~/composables/monitoring/modbus/useSnapshotSyncHealth"
import { useMonitoringSnapshotWebSocket } from "~/composables/monitoring/useMonitoringSnapshotWebSocket"
import { createStatusSnapshotRaceChannel } from "~/composables/monitoring/modbus/useStatusSnapshotRaceChannel"
import { useAccessGate } from "~/composables/core/useAccessGate"
import { useAlertDrivenStatusRefresh } from "~/composables/monitoring/modbus/useAlertDrivenStatusRefresh"
import type { FeatureKey } from "~/types/license"
import type { ZoneUiKeyable } from "~/utils/locationUiId"
import {
	collectDeviceIdsFromZones,
	extractModbusDeviceConfig,
	type ModbusDeviceConn,
	type ModbusIntegrationZone,
	type ToggleModbusSnapshotApplyResult,
	useModbusIntegrationDeviceCache,
} from "~/composables/monitoring/modbus/modbusIntegrationShared"
import { assertModbusWriteOk } from "~/utils/modbusWriteResult"

import {
	UI_ACTION_DEBOUNCE_MS,
	TOGGLE_ROUNDTRIP_DELAY_MS,
	TOGGLE_SNAPSHOT_HOLD_MS,
} from "~/utils/realtimeTiming"
import { useWsFallbackPolling } from "~/composables/monitoring/useWsFallbackPolling"

export type ToggleModbusSnapshotApplyArgs<TLocationStatus, TSnapshotItem> = {
	status: TLocationStatus
	item: TSnapshotItem
	uiKey: string
	now: number
	holdUntil: number
	clearHold: (uiKey: string) => void
}

export type CreateToggleModbusIntegrationConfig<
	TLocation extends { name?: string; modbus?: unknown },
	TZone extends ModbusIntegrationZone & ZoneUiKeyable & { locations: TLocation[] },
	TSnapshotItem extends { locationId: string | number },
	TLocationStatus,
> = {
	loadErrorLabel: string
	systemKey: string
	zones: Ref<TZone[]>
	/** 監控中心列全區 → 一律全區快照（不依平面圖 selectedZone 過濾） */
	fetchSnapshot: (options?: { force?: boolean }) => Promise<{ items?: TSnapshotItem[] | null }>
	buildLocationUiKey: (zone: TZone, location: TLocation, locationIndex: number) => string
	findLocationByUiKey: (
		uiKey: string,
		requireDbId?: boolean
	) => { location: TLocation } | null | undefined
	ensureLocationStatus: (
		uiKey: string,
		store: Ref<Record<string, TLocationStatus>>
	) => TLocationStatus
	initializeLocationStatuses?: (store: Ref<Record<string, TLocationStatus>>) => void
	applySnapshotItem: (
		args: ToggleModbusSnapshotApplyArgs<TLocationStatus, TSnapshotItem>
	) => ToggleModbusSnapshotApplyResult
	buildDisabledMap: (toggling: Ref<Set<string>>) => Record<string, boolean>
	collectDeviceIds?: (zones: TZone[]) => number[]
	canToggleLocation: (location: TLocation) => boolean
	getToggleValue: (status: TLocationStatus | undefined) => boolean
	setToggleValue: (status: TLocationStatus, value: boolean) => void
	onToggleFailed?: (status: TLocationStatus, previousValue: boolean) => void
	resolveInlineDeviceConfig?: (location: TLocation) => ModbusDeviceConn | null
	buildExtraReturns?: (ctx: {
		locationStatuses: Ref<Record<string, TLocationStatus>>
		locationToggling: Ref<Set<string>>
		writeHoldingRegister: (
			address: number,
			value: number,
			deviceConfig: ModbusDeviceConfig
		) => Promise<{ address: number; value: number; success: boolean }>
		getLocationDeviceConfig: (
			location: TLocation,
			options?: { forceRefresh?: boolean }
		) => Promise<ModbusDeviceConn | null>
		findLocationByUiKey: (
			uiKey: string,
			requireDbId?: boolean
		) => { location: TLocation } | null | undefined
		setSnapshotHold: (uiKey: string) => void
		clearSnapshotHold: (uiKey: string) => void
		scheduleRoundtripRefresh: (locationUiKey: string) => void
		loadAllLocationStatuses: (options?: { force?: boolean }) => Promise<void>
		ensureStatus: (uiKey: string) => TLocationStatus
	}) => Record<string, unknown>
	/** 為 false 時 zones 變更不觸發 preload／status 請求（全區點位聚合快照用） */
	shouldFetchOnZonesChange?: () => boolean
	/** Modbus 寫入權限範圍（lighting / hvac） */
	controlScope: "lighting" | "hvac"
}

export const createToggleModbusIntegration = <
	TLocation extends { name?: string; modbus?: unknown; deviceId?: number },
	TZone extends ModbusIntegrationZone & ZoneUiKeyable & { locations: TLocation[] },
	TSnapshotItem extends { locationId: string | number },
	TLocationStatus,
>(
	config: CreateToggleModbusIntegrationConfig<TLocation, TZone, TSnapshotItem, TLocationStatus>
) => {
	const {
		loadErrorLabel,
		systemKey,
		zones,
		fetchSnapshot,
		buildLocationUiKey,
		findLocationByUiKey,
		ensureLocationStatus,
		applySnapshotItem,
		buildDisabledMap,
		collectDeviceIds = collectDeviceIdsFromZones,
		canToggleLocation,
		getToggleValue,
		setToggleValue,
		onToggleFailed,
		initializeLocationStatuses,
		resolveInlineDeviceConfig,
		buildExtraReturns,
		shouldFetchOnZonesChange,
		controlScope,
	} = config

	const { request } = useApiBase()
	const { handleError } = useErrorHandler()
	const { deviceConfigCache, loadDeviceInfo, preloadDeviceInfos } = useModbusIntegrationDeviceCache()
	const syncHealth = useSnapshotSyncHealth()
	const { useWsModuleGate } = useAccessGate()
	const canSubscribe = useWsModuleGate(systemKey as FeatureKey)

	const locationStatuses = ref<Record<string, TLocationStatus>>({}) as Ref<
		Record<string, TLocationStatus>
	>
	const ensureStatus = (uiKey: string) => ensureLocationStatus(uiKey, locationStatuses)
	const locationToggling = ref<Set<string>>(new Set())
	const snapshotHoldUntilByUiKey = ref<Record<string, number>>({})
	const toggleDebounceTimers = new Map<string, ReturnType<typeof setTimeout>>()
	const roundtripTimers = new Map<string, ReturnType<typeof setTimeout>>()
	const race = createStatusSnapshotRaceChannel()
	onScopeDispose(race.dispose)
	let updatingItems: Map<string, TSnapshotItem> | null = null

	const setSnapshotHold = (uiKey: string) => {
		snapshotHoldUntilByUiKey.value = {
			...snapshotHoldUntilByUiKey.value,
			[uiKey]: Date.now() + TOGGLE_SNAPSHOT_HOLD_MS,
		}
	}

	const clearSnapshotHold = (uiKey: string) => {
		if (!snapshotHoldUntilByUiKey.value[uiKey]) return
		const { [uiKey]: _removed, ...rest } = snapshotHoldUntilByUiKey.value
		snapshotHoldUntilByUiKey.value = rest
	}

	const writeCoil = async (address: number, value: boolean, deviceConfig: ModbusDeviceConfig) => {
		const queryParams = new URLSearchParams({
			host: deviceConfig.host,
			port: String(deviceConfig.port),
			unitId: String(deviceConfig.unitId),
			controlScope,
		})
		const result = await request<{
			address: number
			value: boolean
			success: boolean
			device: ModbusDeviceConfig
		}>(`/modbus/coils?${queryParams.toString()}`, {
			method: "PUT",
			body: JSON.stringify({ address, value }),
		})
		assertModbusWriteOk(result, `線圈寫入失敗（位址 ${address}）`)
		return result
	}

	const writeHoldingRegister = async (
		address: number,
		value: number,
		deviceConfig: ModbusDeviceConfig
	) => {
		const queryParams = new URLSearchParams({
			host: deviceConfig.host,
			port: String(deviceConfig.port),
			unitId: String(deviceConfig.unitId),
			controlScope,
		})
		const result = await request<{
			address: number
			value: number
			success: boolean
			device: ModbusDeviceConfig
		}>(`/modbus/holding-registers?${queryParams.toString()}`, {
			method: "PUT",
			body: JSON.stringify({ address, value }),
		})
		assertModbusWriteOk(result, `暫存器寫入失敗（位址 ${address}）`)
		return result
	}

	const getLocationDeviceConfig = async (
		location: TLocation,
		options?: { forceRefresh?: boolean }
	): Promise<ModbusDeviceConn | null> => {
		const modbus = location.modbus as
			| ({ host?: string; port?: number; unitId?: number } & Record<string, unknown>)
			| undefined
			| null
		if (!modbus) return null

		const effectiveDeviceId = normalizeOptionalDeviceId(location.deviceId)
		if (!effectiveDeviceId) {
			if (resolveInlineDeviceConfig) return resolveInlineDeviceConfig(location)
			if (modbus.host && modbus.port !== undefined && modbus.unitId !== undefined) {
				return {
					host: String(modbus.host),
					port: Number(modbus.port),
					unitId: Number(modbus.unitId),
				}
			}
			return null
		}

		if (!options?.forceRefresh && deviceConfigCache.value.has(effectiveDeviceId)) {
			return deviceConfigCache.value.get(effectiveDeviceId)!
		}

		const device = await loadDeviceInfo(effectiveDeviceId, { force: options?.forceRefresh })
		if (!device) return null
		return deviceConfigCache.value.get(effectiveDeviceId) || extractModbusDeviceConfig(device)
	}

	const clearRoundtripTimer = (locationUiKey: string) => {
		const existing = roundtripTimers.get(locationUiKey)
		if (existing) {
			clearTimeout(existing)
			roundtripTimers.delete(locationUiKey)
		}
	}

	const scheduleRoundtripRefresh = (locationUiKey: string) => {
		clearRoundtripTimer(locationUiKey)
		const timer = setTimeout(async () => {
			roundtripTimers.delete(locationUiKey)
			try {
				await loadAllLocationStatuses({ force: true })
			} finally {
				locationToggling.value.delete(locationUiKey)
			}
		}, TOGGLE_ROUNDTRIP_DELAY_MS)
		roundtripTimers.set(locationUiKey, timer)
	}

	const applyBackendSnapshotItems = (items: TSnapshotItem[]) => {
		const locationIdToUiKey = new Map<string, string>()
		for (const zone of zones.value) {
			for (let i = 0; i < zone.locations.length; i++) {
				const loc = zone.locations[i]!
				const locId = (loc as { id?: string | number }).id
				if (locId == null || String(locId).trim() === "") continue
				locationIdToUiKey.set(String(locId), buildLocationUiKey(zone, loc, i))
			}
		}

		const now = Date.now()
		for (const item of items || []) {
			const uiKey = locationIdToUiKey.get(String(item.locationId))
			if (!uiKey) continue
			const status = ensureStatus(uiKey)
			const holdUntil = snapshotHoldUntilByUiKey.value[uiKey] ?? 0
			const result = applySnapshotItem({
				status,
				item,
				uiKey,
				now,
				holdUntil,
				clearHold: clearSnapshotHold,
			})
			if (result === "hold") continue
		}
	}

	const applySnapshotItems = (items: TSnapshotItem[]) => {
		for (const item of items || []) updatingItems?.set(String(item.locationId), item)
		applyBackendSnapshotItems(items || [])
		syncHealth.recordSuccess()
	}

	const loadAllLocationStatuses = async (options?: { force?: boolean }, afterCurrent = false) => {
		await race.runSnapshotLoad(undefined, async ({ isStale }) => {
			const updates = new Map<string, TSnapshotItem>()
			updatingItems = updates
			try {
				const backendStatus = await fetchSnapshot({ force: options?.force })
				if (isStale()) return
				const snapshot = new Map((backendStatus.items || []).map((item) => [String(item.locationId), item]))
				for (const [id, item] of updates) snapshot.set(id, item)
				applyBackendSnapshotItems([...snapshot.values()])
				syncHealth.recordSuccess()
			} catch (error) {
				if (isStale()) return
				syncHealth.recordFailure()
				handleError(error, loadErrorLabel)
			} finally {
				if (updatingItems === updates) updatingItems = null
			}
		}, afterCurrent)
	}

	useAlertDrivenStatusRefresh({
		systemKey,
		reload: () => loadAllLocationStatuses({ force: true }),
	})

	const executeToggle = async (locationUiKey: string, targetValue: boolean) => {
		const found = findLocationByUiKey(locationUiKey, true)
		if (!found) return

		const { location } = found
		if (!canToggleLocation(location)) return
		if (locationToggling.value.has(locationUiKey)) return

		locationToggling.value.add(locationUiKey)
		setSnapshotHold(locationUiKey)

		const status = ensureStatus(locationUiKey)
		const previousValue = getToggleValue(status)

		try {
			setToggleValue(status, targetValue)
			// 手動控制前重新驗證端點，避免設備設定變更後仍寫向舊址
			const deviceConfig = await getLocationDeviceConfig(location, { forceRefresh: true })
			if (!deviceConfig) {
				setToggleValue(status, previousValue)
				clearSnapshotHold(locationUiKey)
				locationToggling.value.delete(locationUiKey)
				return
			}

			const modbus = location.modbus
			const writeAddresses = modbus
				? extractWritePoints(modbus as Parameters<typeof extractWritePoints>[0])
				: []
			if (writeAddresses.length === 0) {
				setToggleValue(status, previousValue)
				clearSnapshotHold(locationUiKey)
				locationToggling.value.delete(locationUiKey)
				return
			}

			await Promise.all(
				writeAddresses.map((address) => writeCoil(address, targetValue, deviceConfig))
			)
			scheduleRoundtripRefresh(locationUiKey)
		} catch (error) {
			clearRoundtripTimer(locationUiKey)
			setToggleValue(status, previousValue)
			onToggleFailed?.(status, previousValue)
			handleError(error, `控制 ${location.name ?? locationUiKey} 失敗`)
			clearSnapshotHold(locationUiKey)
			locationToggling.value.delete(locationUiKey)
		}
	}

	const handleLocationToggle = async (locationUiKey: string, targetValue: boolean) => {
		if (locationToggling.value.has(locationUiKey)) return
		const existingTimer = toggleDebounceTimers.get(locationUiKey)
		if (existingTimer) clearTimeout(existingTimer)

		const timer = setTimeout(async () => {
			await executeToggle(locationUiKey, targetValue)
			toggleDebounceTimers.delete(locationUiKey)
		}, UI_ACTION_DEBOUNCE_MS)
		toggleDebounceTimers.set(locationUiKey, timer)
	}

	const locationDisabledMap = computed(() => buildDisabledMap(locationToggling))

	const snapshotWs = useMonitoringSnapshotWebSocket({
		systems: [systemKey],
		enabled: canSubscribe,
		onSnapshotUpdated: (event) => {
			applySnapshotItems((event.items || []) as TSnapshotItem[])
		},
		onReconnect: () => void loadAllLocationStatuses(undefined, true),
	})

	useWsFallbackPolling({
		callback: () => loadAllLocationStatuses(),
		active: () => snapshotWs.isStarted.value && canSubscribe.value,
	})

	const startSnapshotSync = () => snapshotWs.start()
	const stopSnapshotSync = () => {
		snapshotWs.stop()
		race.invalidate()
		for (const timer of toggleDebounceTimers.values()) clearTimeout(timer)
		toggleDebounceTimers.clear()
		for (const timer of roundtripTimers.values()) clearTimeout(timer)
		roundtripTimers.clear()
		locationToggling.value.clear()
		snapshotHoldUntilByUiKey.value = {}
	}

	const handleVisibilityChange = async () => {
		if (typeof document === "undefined") return
		if (document.visibilityState === "visible") {
			await loadAllLocationStatuses()
		}
	}

	watch(
		() => zones.value,
		async () => {
			if (shouldFetchOnZonesChange && !shouldFetchOnZonesChange()) return
			initializeLocationStatuses?.(locationStatuses)
			await preloadDeviceInfos(zones.value, collectDeviceIds)
			void loadAllLocationStatuses()
		},
		{ deep: true }
	)

	return {
		syncHealthState: syncHealth.state,
		lastSuccessAt: syncHealth.lastSuccessAt,
		locationStatuses,
		locationToggling,
		locationDisabledMap,
		initializeLocationStatuses: () => initializeLocationStatuses?.(locationStatuses),
		preloadDeviceInfos: () => preloadDeviceInfos(zones.value, collectDeviceIds),
		loadAllLocationStatuses,
		applySnapshotItems,
		handleLocationToggle,
		startSnapshotSync,
		stopSnapshotSync,
		handleVisibilityChange,
		...(buildExtraReturns?.({
			locationStatuses,
			locationToggling,
			writeHoldingRegister,
			getLocationDeviceConfig,
			findLocationByUiKey,
			setSnapshotHold,
			clearSnapshotHold,
			scheduleRoundtripRefresh,
			loadAllLocationStatuses,
			ensureStatus,
		}) ?? {}),
	}
}
