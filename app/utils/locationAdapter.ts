import { logger } from "~/utils/logger"
import type {
	UnifiedZone,
	UnifiedLocation,
	SystemType,
	SystemConfig,
	EnvironmentSystemConfig,
	LightingSystemConfig,
	DrainageSystemConfig,
	FireSystemConfig,
	SecuritySystemConfig,
	PeopleCountingSystemConfig,
	VehicleAccessSystemConfig,
	PowerSystemConfig,
	LocationSystem,
	UnifiedLocationInput,
} from "~/types/location"
import type { EnvironmentZone, EnvironmentLocation } from "~/types/environment"
import type { LightingZone, LightingLocation } from "~/types/lighting"
import type { HvacZone, HvacLocation } from "~/types/hvac.ts"
import type { AirCirculationZone, AirCirculationLocation } from "~/types/air-circulation"
import type { PeopleCountingZone, PeopleCountingLocation } from "~/types/peopleCounting"
import type { VehicleAccessZone, VehicleAccessLocation } from "~/types/vehicleAccess"
import type { DrainageZone, DrainageLocation } from "~/types/drainage"
import type { PowerZone, PowerLocation } from "~/types/power"
import type { FireZone, FireLocation } from "~/types/fire"
import type { EmergencyRescueZone, EmergencyRescueLocation } from "~/types/emergency-rescue"
import type { SmokeAlarmZone, SmokeAlarmLocation } from "~/types/smoke-alarm"
import { pickSortOrder } from "~/utils/sortOrder"
import {
	normalizeSoyalArea,
	normalizeSoyalDoor,
	normalizeSoyalIoBank,
	normalizeSoyalNode,
} from "~/utils/soyalLinkDevice"
import {
	normalizeLogDisplayColumns,
	toStoredLogDisplayColumns,
} from "~/utils/peopleCountingLogColumns"
import { normalizeFaceSimilarityThreshold } from "~/utils/peopleCountingFaceThreshold";
import {
	normalizeVehicleLogDisplayColumns,
	toStoredVehicleLogDisplayColumns,
} from "~/utils/vehicleAccessLogColumns";
import {
	draftEntryExitStatLabels,
	toStoredEntryExitStatLabels,
	withStoredStatLabels,
} from "~/utils/statLabels";
import type { ElevatorZone, ElevatorLocation } from "~/types/elevator";
import type { ElevatorSystemConfig } from "~/types/location";
import type { IntercomZone, IntercomLocation } from "~/types/intercom";
import {
	formatIntercomDisplayName,
	splitIntercomLocationName,
} from "~/utils/intercom"

/**
 * 後端返回的地點格式（新架構：包含 systems 陣列）
 */
export type BackendLocation = {
	id: string
	zoneId: string
	name: string
	description?: string
	createdAt?: string
	sortOrder?: number
	systems: Array<{
		id: string
		systemType: SystemType
		config: {
			// environment 系統配置
			deviceId?: number
			parameters?: Array<{ type: string; enabled: boolean }>
			// lighting 系統配置
			location?: { x: number; y: number }
			modbus?: any
			// people_counting 系統配置
			dataSource?: string
			personGroupIds?: number[]
			entryDoorIds?: number[]
			exitDoorIds?: number[]
			entryDeviceIds?: number[]
			exitDeviceIds?: number[]
			cameraDeviceIds?: number[]
			// drainage 系統配置
			equipmentKind?: string
			viewCategory?: string
			statusPoints?: Record<string, unknown>
		}
	}>
}

/**
 * 後端返回的區域格式
 */
export type BackendZone = {
	id: string
	name: string
	buildingId?: number
	imageUrl?: string
	description?: string
	sortOrder?: number
	locations: BackendLocation[]
}

/**
 * 將後端返回的區域格式轉換為統一區域格式
 * 注意：後端已經做了格式化，這裡只需要類型轉換
 */
export function backendToUnifiedZone(backendZone: BackendZone): UnifiedZone {
	// 後端 formatZone 已經返回正確格式，直接轉換即可
	return {
		id: backendZone.id,
		name: backendZone.name,
		buildingId: backendZone.buildingId,
		imageUrl: backendZone.imageUrl,
		description: backendZone.description,
		...pickSortOrder(backendZone.sortOrder),
		locations: backendZone.locations.map(backendToUnifiedLocation),
	}
}

/**
 * 類型守衛：檢查是否為環境監測系統配置
 */
function isEnvironmentSystemConfig(config: unknown): config is EnvironmentSystemConfig {
	if (!config || typeof config !== "object") return false
	const c = config as Record<string, unknown>
	return "parameters" in c && Array.isArray(c.parameters)
}

/**
 * 類型守衛：檢查是否為排水系統配置（與照明同時具備 location/modbus 時優先判斷）
 */
function isDrainageSystemConfig(config: unknown): config is DrainageSystemConfig {
	if (!config || typeof config !== "object") return false
	const c = config as Record<string, unknown>
	return "equipmentKind" in c || "viewCategory" in c || "statusPoints" in c
}

/**
 * 類型守衛：檢查是否為電力系統配置
 *
 * 注意：Power 與 Drainage 結構高度相似，唯一明顯差異是 equipmentKind 的可選值。
 * - 若 payload 帶有 equipmentKind，必須落在 power 的允許範圍
 * - 若未帶 equipmentKind，則只要具備任一 power 相關欄位即可視為有效（由 systemType 保證語意）
 */
function isPowerSystemConfig(config: unknown): config is PowerSystemConfig {
	if (!config || typeof config !== "object") return false
	const c = config as Record<string, unknown>

	if ("equipmentKind" in c) {
		return c.equipmentKind === "generator" || c.equipmentKind === "oil_level"
	}

	return (
		"statusPoints" in c ||
		"viewCategory" in c ||
		"location" in c ||
		"modbus" in c ||
		"deviceId" in c
	)
}

/**
 * 類型守衛：檢查是否為照明系統配置
 */
function isLightingSystemConfig(config: unknown): config is LightingSystemConfig {
	if (!config || typeof config !== "object") return false
	if (isDrainageSystemConfig(config)) return false
	const c = config as Record<string, unknown>
	return "location" in c || "modbus" in c || "deviceId" in c
}

/**
 * 類型守衛：檢查是否為空調（HVAC）系統配置
 * 注意：HVAC 可沿用照明結構，也可帶 statusPoints（與 drainage/fire 類似）
 */
function isHvacSystemConfig(
	config: unknown
): config is import("~/types/location").HvacSystemConfig {
	if (!config || typeof config !== "object") return false
	const c = config as Record<string, unknown>
	return "location" in c || "modbus" in c || "deviceId" in c || "statusPoints" in c
}

function isAirCirculationSystemConfig(
	config: unknown
): config is import("~/types/location").AirCirculationSystemConfig {
	if (!config || typeof config !== "object") return false
	const c = config as Record<string, unknown>
	return (
		"location" in c ||
		"modbus" in c ||
		"deviceId" in c ||
		"statusPoints" in c ||
		"equipmentKind" in c ||
		"viewCategory" in c
	)
}

/**
 * 類型守衛：檢查是否為人流統計系統配置
 */
function isPeopleCountingSystemConfig(config: unknown): config is PeopleCountingSystemConfig {
	if (!config || typeof config !== "object") return false
	const c = config as Record<string, unknown>
	if ("personGroupIds" in c && Array.isArray(c.personGroupIds)) return true
	if (
		c.dataSource === "isapi_camera" ||
		c.dataSource === "access_control" ||
		c.dataSource === "soyal"
	) {
		return true
	}
	if ("cameraDeviceIds" in c && Array.isArray((c as { cameraDeviceIds?: unknown }).cameraDeviceIds))
		return true
	if (
		"entryCameraDeviceIds" in c &&
		Array.isArray((c as { entryCameraDeviceIds?: unknown }).entryCameraDeviceIds)
	)
		return true
	if ("entryDoorIds" in c || "exitDoorIds" in c) return true
	if ("entryDeviceIds" in c || "exitDeviceIds" in c) return true
	return false
}

/**
 * 類型守衛：檢查是否為車輛進出系統配置
 */
function isVehicleAccessSystemConfig(config: unknown): config is VehicleAccessSystemConfig {
	if (!config || typeof config !== "object") return false
	const c = config as Record<string, unknown>
	return (
		"entryLaneId" in c ||
		"exitLaneId" in c ||
		"dataSource" in c ||
		"entryCameraDeviceIds" in c ||
		"exitCameraDeviceIds" in c ||
		"vehicleGroupIds" in c ||
		"logDisplayColumns" in c
	)
}

/**
 * 將後端返回的系統配置轉換為正確的類型
 * 如果配置不符合預期類型，返回該系統類型的預設配置
 */
function parseSystemConfig(systemType: SystemType, config: unknown): SystemConfig {
	switch (systemType) {
		case "environment":
			if (isEnvironmentSystemConfig(config)) return config
			return { parameters: [] }
		case "lighting":
			if (isLightingSystemConfig(config)) return config
			return {}
		case "hvac":
			if (isHvacSystemConfig(config)) return config
			return {}
		case "air_circulation":
			if (isAirCirculationSystemConfig(config)) return config
			return {}
		case "drainage":
			if (isDrainageSystemConfig(config)) return config
			return {
				equipmentKind: "pump",
				viewCategory: "drainage",
				statusPoints: {},
			}
		case "power":
			if (isPowerSystemConfig(config)) return config
			return {
				equipmentKind: "generator",
				viewCategory: "generator",
				statusPoints: {},
			}
		case "fire":
			if (isDrainageSystemConfig(config)) return config as FireSystemConfig
			return {
				equipmentKind: "pump",
				viewCategory: "sprinkler",
				statusPoints: {},
			}
		case "emergency_rescue":
			if (isDrainageSystemConfig(config)) return config as FireSystemConfig
			return {
				equipmentKind: "pump",
				viewCategory: "sos",
				statusPoints: {},
			}
		case "smoke_alarm":
			if (isDrainageSystemConfig(config)) return config as FireSystemConfig
			return {
				equipmentKind: "pump",
				viewCategory: "smoke",
				statusPoints: {},
			}
		case "security": {
			const { dataSource: rawDataSource, ...raw } =
				config && typeof config === "object"
					? (config as SecuritySystemConfig)
					: ({} as SecuritySystemConfig)
			const accessDeviceIds = Array.isArray(raw.accessDeviceIds)
				? raw.accessDeviceIds.map(Number).filter((n) => Number.isFinite(n) && n > 0)
				: []
			const dataSource =
				rawDataSource === "di" ||
				rawDataSource === "access_control" ||
				rawDataSource === "both"
					? rawDataSource
					: undefined
			const base = isDrainageSystemConfig(config)
				? raw
				: {
						...raw,
						equipmentKind: "sensor" as const,
						viewCategory: "perimeter",
						statusPoints: {},
					}
			return { ...base, accessDeviceIds, ...(dataSource ? { dataSource } : {}) }
		}
		case "people_counting":
			if (isPeopleCountingSystemConfig(config)) return config
			return { personGroupIds: [] }
		case "roll_call": {
			const raw = config && typeof config === "object" ? (config as { deviceIds?: unknown }) : {}
			const deviceIds = Array.isArray(raw.deviceIds)
				? raw.deviceIds.map((id) => Number(id)).filter((id) => Number.isFinite(id) && id > 0)
				: []
			return { deviceIds }
		}
		case "vehicle_access":
			if (isVehicleAccessSystemConfig(config)) return config
			return { vehicleGroupIds: [] }
		default:
			// SystemType 是有限的聯合類型，理論上不會執行到這裡
			// 但為了類型安全，返回空配置
			logger.warn(`未知的系統類型: ${systemType}`)
			return { parameters: [] }
	}
}

/**
 * 將後端返回的地點格式轉換為統一地點格式
 * 注意：後端已經做了格式化，這裡只需要類型轉換
 */
function backendToUnifiedLocation(backendLoc: BackendLocation): UnifiedLocation {
	// 後端 formatLocation 已經返回正確格式，使用類型守衛確保類型安全
	return {
		id: backendLoc.id,
		zoneId: backendLoc.zoneId,
		name: backendLoc.name,
		description: backendLoc.description,
		...(backendLoc.createdAt && { createdAt: backendLoc.createdAt }),
		...pickSortOrder(backendLoc.sortOrder),
		systems: backendLoc.systems.map((sys) => ({
			id: sys.id,
			systemType: sys.systemType,
			config: parseSystemConfig(sys.systemType, sys.config),
		})),
	}
}

/**
 * 將後端返回的區域格式直接轉換為環境監測區域格式
 */
export function backendToEnvironmentZone(backendZone: BackendZone): EnvironmentZone {
	return unifiedToEnvironmentZone(backendToUnifiedZone(backendZone))
}

/**
 * 將統一區域轉換為環境監測區域
 */
export function unifiedToEnvironmentZone(zone: UnifiedZone): EnvironmentZone {
	return {
		id: zone.id,
		name: zone.name,
		...pickSortOrder(zone.sortOrder),
		locations: zone.locations.flatMap((loc) => {
			const envSystem = loc.systems.find((s) => s.systemType === "environment")
			if (!envSystem || !isEnvironmentSystemConfig(envSystem.config)) {
				return []
			}

			const cfg = envSystem.config
			const deviceIds = Array.isArray(cfg.deviceIds)
				? cfg.deviceIds
				: cfg.deviceId != null
					? [cfg.deviceId]
					: []
			return [
				{
					id: loc.id,
					systemId: envSystem.id,
					name: loc.name,
					...pickSortOrder(loc.sortOrder),
					deviceId: cfg.deviceId ?? deviceIds[0],
					deviceIds: deviceIds.length ? deviceIds : undefined,
					parameters: cfg.parameters || [],
				} as EnvironmentLocation,
			]
		}),
	}
}

/**
 * 將環境監測區域轉換為統一區域（用於傳送給後端）
 */
export function environmentToUnifiedZone(
	zone: EnvironmentZone,
	systemType: SystemType = "environment"
): Omit<UnifiedZone, "id" | "locations"> & { locations: UnifiedLocationInput[] } {
	return {
		name: zone.name,
		...pickSortOrder(zone.sortOrder),
		locations: zone.locations.map((loc) => environmentLocationToUnified(loc, systemType)),
	}
}

/**
 * 將後端返回的區域格式直接轉換為照明區域格式
 */
export function backendToLightingZone(backendZone: BackendZone): LightingZone {
	return unifiedToLightingZone(backendToUnifiedZone(backendZone))
}

/**
 * 將統一區域轉換為照明區域
 */
export function unifiedToLightingZone(zone: UnifiedZone): LightingZone {
	return {
		id: zone.id,
		name: zone.name,
		imageUrl: zone.imageUrl,
		description: zone.description,
		...pickSortOrder(zone.sortOrder),
		locations: zone.locations.flatMap((loc) => {
			const lightingSystem = loc.systems.find((s) => s.systemType === "lighting")
			if (!lightingSystem || !isLightingSystemConfig(lightingSystem.config)) {
				return []
			}

			return [
				{
					id: loc.id,
					systemId: lightingSystem.id,
					name: loc.name,
					...pickSortOrder(loc.sortOrder),
					location: lightingSystem.config.location,
					deviceId: lightingSystem.config.deviceId,
					modbus: lightingSystem.config.modbus,
				} as LightingLocation,
			]
		}),
	}
}

/**
 * 將統一區域轉換為空調（HVAC）區域
 */
export function unifiedToHvacZone(zone: UnifiedZone): HvacZone {
	return {
		id: zone.id,
		name: zone.name,
		imageUrl: zone.imageUrl,
		description: zone.description,
		...pickSortOrder(zone.sortOrder),
		locations: zone.locations.flatMap((loc) => {
			const hvacSystem = loc.systems.find((s) => s.systemType === "hvac")
			if (!hvacSystem || !isHvacSystemConfig(hvacSystem.config)) return []
			return [
				{
					id: loc.id,
					systemId: hvacSystem.id,
					name: loc.name,
					...(loc.createdAt && { createdAt: loc.createdAt }),
					...pickSortOrder(loc.sortOrder),
					location: hvacSystem.config.location,
					deviceId: hvacSystem.config.deviceId,
					modbus: hvacSystem.config.modbus,
					statusPoints: hvacSystem.config.statusPoints,
				} as HvacLocation,
			]
		}),
	}
}

export function unifiedToAirCirculationZone(zone: UnifiedZone): AirCirculationZone {
	return {
		id: zone.id,
		name: zone.name,
		imageUrl: zone.imageUrl,
		description: zone.description,
		...pickSortOrder(zone.sortOrder),
		locations: zone.locations.flatMap((loc) => {
			const sys = loc.systems.find((s) => s.systemType === "air_circulation")
			if (!sys || !isAirCirculationSystemConfig(sys.config)) return []
			return [
				{
					id: loc.id,
					systemId: sys.id,
					name: loc.name,
					...(loc.createdAt && { createdAt: loc.createdAt }),
					...pickSortOrder(loc.sortOrder),
					location: sys.config.location,
					deviceId: sys.config.deviceId,
					modbus: sys.config.modbus,
					statusPoints: sys.config.statusPoints,
					equipmentKind: sys.config.equipmentKind,
					viewCategory: sys.config.viewCategory,
				} as AirCirculationLocation,
			]
		}),
	}
}

/**
 * 將照明區域轉換為統一區域（用於傳送給後端）
 */
export function lightingToUnifiedZone(
	zone: LightingZone,
	systemType: SystemType = "lighting"
): Omit<UnifiedZone, "id" | "locations"> & { locations: UnifiedLocationInput[] } {
	return {
		name: zone.name,
		...(zone.imageUrl !== undefined && { imageUrl: zone.imageUrl }),
		...(zone.description !== undefined && { description: zone.description }),
		...pickSortOrder(zone.sortOrder),
		locations: zone.locations.map((location) => lightingLocationToUnified(location, systemType)),
	}
}

/**
 * 將空調（HVAC）區域轉換為統一區域（用於傳送給後端）
 */
export function hvacToUnifiedZone(
	zone: HvacZone,
	systemType: SystemType = "hvac"
): Omit<UnifiedZone, "id" | "locations"> & { locations: UnifiedLocationInput[] } {
	return {
		name: zone.name,
		...(zone.imageUrl !== undefined && { imageUrl: zone.imageUrl }),
		...(zone.description !== undefined && { description: zone.description }),
		...pickSortOrder(zone.sortOrder),
		locations: zone.locations.map((location) => hvacLocationToUnified(location, systemType)),
	}
}

export function airCirculationToUnifiedZone(
	zone: AirCirculationZone,
	systemType: SystemType = "air_circulation"
): Omit<UnifiedZone, "id" | "locations"> & { locations: UnifiedLocationInput[] } {
	return {
		name: zone.name,
		...(zone.imageUrl !== undefined && { imageUrl: zone.imageUrl }),
		...(zone.description !== undefined && { description: zone.description }),
		...pickSortOrder(zone.sortOrder),
		locations: zone.locations.map((location) =>
			airCirculationLocationToUnified(location, systemType)
		),
	}
}

/**
 * 將統一區域轉換為排水區域
 */
export function unifiedToDrainageZone(zone: UnifiedZone): DrainageZone {
	return {
		id: zone.id,
		name: zone.name,
		imageUrl: zone.imageUrl,
		description: zone.description,
		...pickSortOrder(zone.sortOrder),
		locations: zone.locations.flatMap((loc) => {
			const drainageSystem = loc.systems.find((s) => s.systemType === "drainage")
			if (!drainageSystem || !isDrainageSystemConfig(drainageSystem.config)) {
				return []
			}
			const cfg = drainageSystem.config
			return [
				{
					id: loc.id,
					systemId: drainageSystem.id,
					name: loc.name,
					...(loc.createdAt && { createdAt: loc.createdAt }),
					...pickSortOrder(loc.sortOrder),
					location: cfg.location,
					deviceId: cfg.deviceId,
					modbus: cfg.modbus as DrainageLocation["modbus"],
					equipmentKind: cfg.equipmentKind,
					viewCategory: cfg.viewCategory,
					statusPoints: cfg.statusPoints,
				} as DrainageLocation,
			]
		}),
	}
}

/**
 * 將統一區域轉換為電力區域
 */
export function unifiedToPowerZone(zone: UnifiedZone): PowerZone {
	return {
		id: zone.id,
		name: zone.name,
		imageUrl: zone.imageUrl,
		description: zone.description,
		...pickSortOrder(zone.sortOrder),
		locations: zone.locations.flatMap((loc) => {
			const powerSystem = loc.systems.find((s) => s.systemType === "power")
			if (!powerSystem || !isPowerSystemConfig(powerSystem.config)) {
				return []
			}
			const cfg = powerSystem.config
			return [
				{
					id: loc.id,
					systemId: powerSystem.id,
					name: loc.name,
					...(loc.createdAt && { createdAt: loc.createdAt }),
					...pickSortOrder(loc.sortOrder),
					location: cfg.location,
					deviceId: cfg.deviceId,
					modbus: cfg.modbus as PowerLocation["modbus"],
					equipmentKind: cfg.equipmentKind,
					viewCategory: cfg.viewCategory,
					statusPoints: cfg.statusPoints,
				} as PowerLocation,
			]
		}),
	}
}

const readFireCameraDeviceId = (config: unknown): number | undefined => {
	if (!config || typeof config !== "object") return undefined
	const raw = (config as { cameraDeviceId?: unknown }).cameraDeviceId
	const n = Number(raw)
	return Number.isFinite(n) && n > 0 ? Math.trunc(n) : undefined
}

/**
 * 將統一區域轉換為消防區域
 */
export function unifiedToFireZone(zone: UnifiedZone): FireZone {
	return {
		id: zone.id,
		name: zone.name,
		imageUrl: zone.imageUrl,
		description: zone.description,
		...pickSortOrder(zone.sortOrder),
		locations: zone.locations.flatMap((loc) => {
			const fireSystem = loc.systems.find((s) => s.systemType === "fire")
			if (!fireSystem || !isDrainageSystemConfig(fireSystem.config)) {
				return []
			}
			const cfg = fireSystem.config
			return [
				{
					id: loc.id,
					systemId: fireSystem.id,
					name: loc.name,
					...(loc.createdAt && { createdAt: loc.createdAt }),
					...pickSortOrder(loc.sortOrder),
					location: cfg.location,
					deviceId: cfg.deviceId,
					modbus: cfg.modbus as FireLocation["modbus"],
					equipmentKind: cfg.equipmentKind,
					viewCategory: cfg.viewCategory,
					statusPoints: cfg.statusPoints,
					cameraDeviceId: readFireCameraDeviceId(cfg),
				} as FireLocation,
			]
		}),
	}
}

/**
 * 將消防區域轉換為統一區域（用於傳送給後端）
 */
export function fireToUnifiedZone(
	zone: FireZone,
	systemType: SystemType = "fire"
): Omit<UnifiedZone, "id" | "locations"> & { locations: UnifiedLocationInput[] } {
	return {
		name: zone.name,
		...(zone.imageUrl !== undefined && { imageUrl: zone.imageUrl }),
		...(zone.description !== undefined && { description: zone.description }),
		...pickSortOrder(zone.sortOrder),
		locations: zone.locations.map((location) => fireLocationToUnified(location, systemType)),
	}
}

/**
 * 將消防地點轉換為統一地點格式
 */
export function fireLocationToUnified(
	location: FireLocation | Omit<FireLocation, "id">,
	systemType: SystemType = "fire"
): UnifiedLocationInput {
	const hasId = "id" in location && location.id
	const hasSystemId = "systemId" in location && location.systemId
	const statusPoints =
		location.statusPoints && Object.keys(location.statusPoints).length > 0
			? location.statusPoints
			: {}
	return {
		...(hasId && { id: location.id! }),
		name: location.name,
		...(location.description && { description: location.description }),
		...(location.createdAt && { createdAt: location.createdAt }),
		...pickSortOrder(location.sortOrder),
		systems: [
			{
				...(hasSystemId && { id: location.systemId! }),
				systemType,
				config: {
					deviceId: location.deviceId,
					location: location.location,
					modbus:
						location.modbus != null
							? { ...location.modbus, deviceId: location.deviceId ?? location.modbus.deviceId }
							: undefined,
					equipmentKind: location.equipmentKind ?? "pump",
					viewCategory: location.viewCategory ?? "sprinkler",
					statusPoints,
					cameraDeviceId:
						location.cameraDeviceId != null && location.cameraDeviceId > 0
							? location.cameraDeviceId
							: null,
				} as FireSystemConfig,
			},
		],
	}
}

/**
 * 將統一區域轉換為緊急求救區域
 */
export function unifiedToEmergencyRescueZone(zone: UnifiedZone): EmergencyRescueZone {
	return {
		id: zone.id,
		name: zone.name,
		imageUrl: zone.imageUrl,
		description: zone.description,
		...pickSortOrder(zone.sortOrder),
		locations: zone.locations.flatMap((loc) => {
			const sys = loc.systems.find((s) => s.systemType === "emergency_rescue")
			if (!sys || !isDrainageSystemConfig(sys.config)) {
				return []
			}
			const cfg = sys.config
			return [
				{
					id: loc.id,
					systemId: sys.id,
					name: loc.name,
					...(loc.createdAt && { createdAt: loc.createdAt }),
					...pickSortOrder(loc.sortOrder),
					location: cfg.location,
					deviceId: cfg.deviceId,
					modbus: cfg.modbus as EmergencyRescueLocation["modbus"],
					equipmentKind: cfg.equipmentKind,
					viewCategory: cfg.viewCategory,
					statusPoints: cfg.statusPoints,
				} as EmergencyRescueLocation,
			]
		}),
	}
}

export function emergencyRescueToUnifiedZone(
	zone: EmergencyRescueZone,
	systemType: SystemType = "emergency_rescue"
): Omit<UnifiedZone, "id" | "locations"> & { locations: UnifiedLocationInput[] } {
	return {
		name: zone.name,
		...(zone.imageUrl !== undefined && { imageUrl: zone.imageUrl }),
		...(zone.description !== undefined && { description: zone.description }),
		...pickSortOrder(zone.sortOrder),
		locations: zone.locations.map((location) =>
			emergencyRescueLocationToUnified(location, systemType)
		),
	}
}

export function emergencyRescueLocationToUnified(
	location: EmergencyRescueLocation | Omit<EmergencyRescueLocation, "id">,
	systemType: SystemType = "emergency_rescue"
): UnifiedLocationInput {
	const hasId = "id" in location && location.id
	const hasSystemId = "systemId" in location && location.systemId
	const statusPoints =
		location.statusPoints && Object.keys(location.statusPoints).length > 0
			? location.statusPoints
			: {}
	return {
		...(hasId && { id: location.id! }),
		name: location.name,
		...(location.description && { description: location.description }),
		...(location.createdAt && { createdAt: location.createdAt }),
		...pickSortOrder(location.sortOrder),
		systems: [
			{
				...(hasSystemId && { id: location.systemId! }),
				systemType,
				config: {
					deviceId: location.deviceId,
					location: location.location,
					modbus:
						location.modbus != null
							? { ...location.modbus, deviceId: location.deviceId ?? location.modbus.deviceId }
							: undefined,
					equipmentKind: location.equipmentKind ?? "pump",
					viewCategory: location.viewCategory ?? "sos",
					statusPoints,
				} as FireSystemConfig,
			},
		],
	}
}

/**
 * 將統一區域轉換為煙霧警報區域
 */
export function unifiedToSmokeAlarmZone(zone: UnifiedZone): SmokeAlarmZone {
	return {
		id: zone.id,
		name: zone.name,
		imageUrl: zone.imageUrl,
		description: zone.description,
		...pickSortOrder(zone.sortOrder),
		locations: zone.locations.flatMap((loc) => {
			const sys = loc.systems.find((s) => s.systemType === "smoke_alarm")
			if (!sys || !isDrainageSystemConfig(sys.config)) {
				return []
			}
			const cfg = sys.config
			return [
				{
					id: loc.id,
					systemId: sys.id,
					name: loc.name,
					...(loc.createdAt && { createdAt: loc.createdAt }),
					...pickSortOrder(loc.sortOrder),
					location: cfg.location,
					deviceId: cfg.deviceId,
					modbus: cfg.modbus as SmokeAlarmLocation["modbus"],
					equipmentKind: cfg.equipmentKind,
					viewCategory: cfg.viewCategory,
					statusPoints: cfg.statusPoints,
				} as SmokeAlarmLocation,
			]
		}),
	}
}

export function unifiedToSecurityZone(
	zone: UnifiedZone
): import("~/types/security").SecurityZone {
	return {
		id: zone.id,
		name: zone.name,
		imageUrl: zone.imageUrl,
		description: zone.description,
		...pickSortOrder(zone.sortOrder),
		locations: zone.locations.flatMap((loc) => {
			const sys = loc.systems.find((s) => s.systemType === "security")
			if (!sys || !sys.config || typeof sys.config !== "object") {
				return []
			}
			const cfg = sys.config as SecuritySystemConfig
			const accessDeviceIds = Array.isArray(cfg.accessDeviceIds)
				? cfg.accessDeviceIds.map(Number).filter((n) => n > 0)
				: []
			const hasShape =
				Boolean(isDrainageSystemConfig(cfg)) ||
				accessDeviceIds.length > 0 ||
				"deviceId" in cfg ||
				"location" in cfg ||
				"dataSource" in cfg
			if (!hasShape) return []
			return [
				{
					id: loc.id,
					systemId: sys.id,
					name: loc.name,
					...(loc.createdAt && { createdAt: loc.createdAt }),
					...pickSortOrder(loc.sortOrder),
					dataSource: cfg.dataSource,
					location: cfg.location,
					deviceId: cfg.deviceId,
					modbus: cfg.modbus as import("~/types/security").SecurityLocation["modbus"],
					equipmentKind: cfg.equipmentKind ?? "sensor",
					viewCategory: cfg.viewCategory ?? "perimeter",
					statusPoints: cfg.statusPoints,
					accessDeviceIds,
					armingMode: cfg.armingMode ?? "immediate",
					entryDelaySec: cfg.entryDelaySec,
					exitDelaySec: cfg.exitDelaySec,
					accessAlertResolveSec: cfg.accessAlertResolveSec,
				} as import("~/types/security").SecurityLocation,
			]
		}),
	}
}

export function smokeAlarmToUnifiedZone(
	zone: SmokeAlarmZone,
	systemType: SystemType = "smoke_alarm"
): Omit<UnifiedZone, "id" | "locations"> & { locations: UnifiedLocationInput[] } {
	return {
		name: zone.name,
		...(zone.imageUrl !== undefined && { imageUrl: zone.imageUrl }),
		...(zone.description !== undefined && { description: zone.description }),
		...pickSortOrder(zone.sortOrder),
		locations: zone.locations.map((location) => smokeAlarmLocationToUnified(location, systemType)),
	}
}

export function smokeAlarmLocationToUnified(
	location: SmokeAlarmLocation | Omit<SmokeAlarmLocation, "id">,
	systemType: SystemType = "smoke_alarm"
): UnifiedLocationInput {
	const hasId = "id" in location && location.id
	const hasSystemId = "systemId" in location && location.systemId
	const statusPoints =
		location.statusPoints && Object.keys(location.statusPoints).length > 0
			? location.statusPoints
			: {}
	return {
		...(hasId && { id: location.id! }),
		name: location.name,
		...(location.description && { description: location.description }),
		...(location.createdAt && { createdAt: location.createdAt }),
		...pickSortOrder(location.sortOrder),
		systems: [
			{
				...(hasSystemId && { id: location.systemId! }),
				systemType,
				config: {
					deviceId: location.deviceId,
					location: location.location,
					modbus:
						location.modbus != null
							? { ...location.modbus, deviceId: location.deviceId ?? location.modbus.deviceId }
							: undefined,
					equipmentKind: location.equipmentKind ?? "detector",
					viewCategory: location.viewCategory ?? "smoke",
					statusPoints,
				} as FireSystemConfig,
			},
		],
	}
}

export function securityToUnifiedZone(
	zone: import("~/types/security").SecurityZone,
	systemType: SystemType = "security"
): Omit<UnifiedZone, "id" | "locations"> & { locations: UnifiedLocationInput[] } {
	return {
		name: zone.name,
		...(zone.imageUrl !== undefined && { imageUrl: zone.imageUrl }),
		...(zone.description !== undefined && { description: zone.description }),
		...pickSortOrder(zone.sortOrder),
		locations: zone.locations.map((location) => securityLocationToUnified(location, systemType)),
	}
}

export function securityLocationToUnified(
	location:
		| import("~/types/security").SecurityLocation
		| Omit<import("~/types/security").SecurityLocation, "id">,
	systemType: SystemType = "security"
): UnifiedLocationInput {
	const hasId = "id" in location && location.id
	const hasSystemId = "systemId" in location && location.systemId
	const statusPoints =
		location.statusPoints && Object.keys(location.statusPoints).length > 0
			? location.statusPoints
			: {}
	return {
		...(hasId && { id: location.id! }),
		name: location.name,
		...(location.description && { description: location.description }),
		...(location.createdAt && { createdAt: location.createdAt }),
		...pickSortOrder(location.sortOrder),
		systems: [
			{
				...(hasSystemId && { id: location.systemId! }),
				systemType,
				config: {
					dataSource: location.dataSource,
					deviceId: location.deviceId,
					location: location.location,
					modbus:
						location.modbus != null
							? { ...location.modbus, deviceId: location.deviceId ?? location.modbus.deviceId }
							: undefined,
					equipmentKind: location.equipmentKind ?? "sensor",
					viewCategory: location.viewCategory ?? "perimeter",
					statusPoints,
					accessDeviceIds: location.accessDeviceIds || [],
					armingMode: location.armingMode ?? "immediate",
					entryDelaySec: location.entryDelaySec,
					exitDelaySec: location.exitDelaySec,
					accessAlertResolveSec: location.accessAlertResolveSec,
				} satisfies SecuritySystemConfig,
			},
		],
	}
}

/**
 * 將排水區域轉換為統一區域（用於傳送給後端）
 */
export function drainageToUnifiedZone(
	zone: DrainageZone,
	systemType: SystemType = "drainage"
): Omit<UnifiedZone, "id" | "locations"> & { locations: UnifiedLocationInput[] } {
	return {
		name: zone.name,
		...(zone.imageUrl !== undefined && { imageUrl: zone.imageUrl }),
		...(zone.description !== undefined && { description: zone.description }),
		...pickSortOrder(zone.sortOrder),
		locations: zone.locations.map((location) => drainageLocationToUnified(location, systemType)),
	}
}

export function powerToUnifiedZone(
	zone: PowerZone,
	systemType: SystemType = "power"
): Omit<UnifiedZone, "id" | "locations"> & { locations: UnifiedLocationInput[] } {
	return {
		name: zone.name,
		...(zone.imageUrl !== undefined && { imageUrl: zone.imageUrl }),
		...(zone.description !== undefined && { description: zone.description }),
		...pickSortOrder(zone.sortOrder),
		locations: zone.locations.map((location) => powerLocationToUnified(location, systemType)),
	}
}

/**
 * 將後端返回的區域格式直接轉換為人流統計區域格式
 */
export function backendToPeopleCountingZone(backendZone: BackendZone): PeopleCountingZone {
	return unifiedToPeopleCountingZone(backendToUnifiedZone(backendZone))
}

/**
 * 將統一區域轉換為人流統計區域
 * 須包含 dataSource、entryDeviceId、exitDeviceId，否則門禁設備（本系統）選項會遺失
 */
export function unifiedToPeopleCountingZone(zone: UnifiedZone): PeopleCountingZone {
	return {
		id: zone.id,
		name: zone.name,
		...pickSortOrder(zone.sortOrder),
		locations: zone.locations.flatMap((loc) => {
			const pcSystem = loc.systems.find((s) => s.systemType === "people_counting")
			if (!pcSystem || !isPeopleCountingSystemConfig(pcSystem.config)) {
				return []
			}
			const config = pcSystem.config as PeopleCountingSystemConfig
			return [
				{
					id: loc.id,
					name: loc.name,
					...pickSortOrder(loc.sortOrder),
					personGroupIds: config.personGroupIds || [],
					entryDoorIds: Array.isArray(config.entryDoorIds) ? config.entryDoorIds : [],
					exitDoorIds: Array.isArray(config.exitDoorIds) ? config.exitDoorIds : [],
					dataSource: config.dataSource ?? "yscp",
					entryDeviceIds: Array.isArray(config.entryDeviceIds) ? config.entryDeviceIds : [],
					exitDeviceIds: Array.isArray(config.exitDeviceIds) ? config.exitDeviceIds : [],
					cameraDeviceIds: Array.isArray(config.cameraDeviceIds)
						? config.cameraDeviceIds
						: undefined,
					entryCameraDeviceIds: Array.isArray(config.entryCameraDeviceIds)
						? config.entryCameraDeviceIds
						: undefined,
					exitCameraDeviceIds: Array.isArray(config.exitCameraDeviceIds)
						? config.exitCameraDeviceIds
						: undefined,
					cameraMode: config.cameraMode ?? undefined,
					faceSimilarityThreshold:
						config.faceSimilarityThreshold != null
							? normalizeFaceSimilarityThreshold(config.faceSimilarityThreshold)
							: undefined,
					preferRegion: config.preferRegion ?? undefined,
					entryEventCameraDeviceId: config.entryEventCameraDeviceId ?? undefined,
					entryEventCameraNvrTrackId: config.entryEventCameraNvrTrackId ?? undefined,
					exitEventCameraDeviceId: config.exitEventCameraDeviceId ?? undefined,
					exitEventCameraNvrTrackId: config.exitEventCameraNvrTrackId ?? undefined,
					logDisplayColumns: Array.isArray(config.logDisplayColumns)
						? config.logDisplayColumns
						: undefined,
					statLabels: draftEntryExitStatLabels(config.statLabels),
					entrySoyalDeviceId:
						config.entrySoyalDeviceId ?? config.exitSoyalDeviceId ?? null,
					exitSoyalDeviceId:
						config.entrySoyalDeviceId ?? config.exitSoyalDeviceId ?? null,
					entrySoyalArea: normalizeSoyalArea(config.entrySoyalArea),
					entrySoyalNode: normalizeSoyalNode(config.entrySoyalNode),
					entrySoyalDoor: normalizeSoyalDoor(config.entrySoyalDoor),
					entrySoyalIoBank: normalizeSoyalIoBank(config.entrySoyalIoBank),
					exitSoyalArea: normalizeSoyalArea(config.exitSoyalArea),
					exitSoyalNode: normalizeSoyalNode(config.exitSoyalNode),
					exitSoyalDoor: normalizeSoyalDoor(config.exitSoyalDoor),
					exitSoyalIoBank: normalizeSoyalIoBank(config.exitSoyalIoBank),
				} as PeopleCountingLocation,
			]
		}),
	}
}

/**
 * 將人流統計區域轉換為統一區域（用於傳送給後端）
 */
export function peopleCountingToUnifiedZone(
	zone: PeopleCountingZone,
	systemType: SystemType = "people_counting"
): Omit<UnifiedZone, "id" | "locations"> & { locations: UnifiedLocationInput[] } {
	return {
		name: zone.name,
		...pickSortOrder(zone.sortOrder),
		locations: zone.locations.map((loc) => peopleCountingLocationToUnified(loc, systemType)),
	}
}

/**
 * 將後端返回的區域格式直接轉換為車輛進出區域格式
 */
export function backendToVehicleAccessZone(backendZone: BackendZone): VehicleAccessZone {
	return unifiedToVehicleAccessZone(backendToUnifiedZone(backendZone))
}

/**
 * 將統一區域轉換為車輛進出區域
 */
export function unifiedToVehicleAccessZone(zone: UnifiedZone): VehicleAccessZone {
	return {
		id: zone.id,
		name: zone.name,
		...pickSortOrder(zone.sortOrder),
		locations: zone.locations.flatMap((loc) => {
			const vaSystem = loc.systems.find((s) => s.systemType === "vehicle_access")
			if (!vaSystem || !isVehicleAccessSystemConfig(vaSystem.config)) {
				return []
			}

			return [
				{
					id: loc.id,
					name: loc.name,
					...pickSortOrder(loc.sortOrder),
					dataSource: vaSystem.config.dataSource ?? "yscp",
					operationMode: vaSystem.config.operationMode ?? "construction_flow",
					statsEpochStartedAt: vaSystem.config.statsEpochStartedAt,
					statsResetAt: vaSystem.config.statsResetAt,
					parkingCapacity: vaSystem.config.parkingCapacity,
					entryLaneId: vaSystem.config.entryLaneId ?? undefined,
					exitLaneId: vaSystem.config.exitLaneId ?? undefined,
					entryCameraDeviceIds: vaSystem.config.entryCameraDeviceIds ?? [],
					exitCameraDeviceIds: vaSystem.config.exitCameraDeviceIds ?? [],
					cameraChannelId: vaSystem.config.cameraChannelId ?? 1,
					vehicleGroupIds: vaSystem.config.vehicleGroupIds ?? [],
					logDisplayColumns: normalizeVehicleLogDisplayColumns(
						vaSystem.config.logDisplayColumns
					),
					statLabels: draftEntryExitStatLabels(vaSystem.config.statLabels),
				} as VehicleAccessLocation,
			]
		}),
	}
}

/**
 * 將車輛進出區域轉換為統一區域（用於傳送給後端）
 */
export function vehicleAccessToUnifiedZone(
	zone: VehicleAccessZone,
	systemType: SystemType = "vehicle_access"
): Omit<UnifiedZone, "id" | "locations"> & { locations: UnifiedLocationInput[] } {
	return {
		name: zone.name,
		...pickSortOrder(zone.sortOrder),
		locations: zone.locations.map((loc) => vehicleAccessLocationToUnified(loc, systemType)),
	}
}

/**
 * 輔助函數：將車輛進出地點轉換為統一地點格式
 */
export function vehicleAccessLocationToUnified(
	loc: VehicleAccessLocation | Omit<VehicleAccessLocation, "id">,
	systemType: SystemType = "vehicle_access"
): UnifiedLocationInput {
	const hasId = "id" in loc && loc.id
	return {
		...(hasId && { id: loc.id! }),
		name: loc.name,
		...pickSortOrder((loc as { sortOrder?: unknown }).sortOrder),
		systems: [
			{
				systemType,
				config: {
					dataSource: loc.dataSource ?? "yscp",
					operationMode: loc.operationMode ?? "construction_flow",
					statsEpochStartedAt: loc.statsEpochStartedAt,
					statsResetAt: loc.statsResetAt,
					parkingCapacity: loc.parkingCapacity,
					entryLaneId: loc.entryLaneId ?? undefined,
					exitLaneId: loc.exitLaneId ?? undefined,
					entryCameraDeviceIds: loc.entryCameraDeviceIds ?? [],
					exitCameraDeviceIds: loc.exitCameraDeviceIds ?? [],
					cameraChannelId: loc.cameraChannelId ?? 1,
					vehicleGroupIds: loc.vehicleGroupIds ?? [],
					logDisplayColumns: toStoredVehicleLogDisplayColumns(
						normalizeVehicleLogDisplayColumns(loc.logDisplayColumns)
					),
					...withStoredStatLabels(toStoredEntryExitStatLabels(loc.statLabels)),
				} as VehicleAccessSystemConfig,
			},
		],
	}
}

/**
 * 輔助函數：檢查地點是否有指定類型的系統
 */
export function hasSystem(location: UnifiedLocation, systemType: SystemType): boolean {
	return location.systems.some((s) => s.systemType === systemType)
}

/**
 * 輔助函數：獲取地點的指定類型系統
 */
export function getSystem(
	location: UnifiedLocation,
	systemType: SystemType
): LocationSystem | undefined {
	return location.systems.find((s) => s.systemType === systemType)
}

export type SystemCoordinates = { x: number; y: number }

const isFiniteCoordinate = (v: unknown): v is number => {
	return typeof v === "number" && Number.isFinite(v)
}

export const getSystemCoordinates = (
	location: UnifiedLocation,
	systemType: SystemType
): SystemCoordinates | null => {
	const sys = getSystem(location, systemType)
	if (!sys) return null
	const cfg = sys.config as Record<string, unknown>
	const raw = cfg.location as { x?: unknown; y?: unknown } | undefined
	if (!raw) return null
	if (!isFiniteCoordinate(raw.x) || !isFiniteCoordinate(raw.y)) return null
	return { x: raw.x, y: raw.y }
}

export const hasCoordinatesForSystem = (
	location: UnifiedLocation,
	systemType: SystemType
): boolean => {
	return getSystemCoordinates(location, systemType) != null
}

export const hasAnySystemCoordinates = (location: UnifiedLocation): boolean => {
	for (const s of location.systems || []) {
		if (getSystemCoordinates(location, s.systemType)) return true
	}
	return false
}

export const getLocationStyleBySystem = (
	location: UnifiedLocation,
	systemType: SystemType
): { left: string; top: string } | {} => {
	const c = getSystemCoordinates(location, systemType)
	if (!c) return {}
	return { left: `${c.x}%`, top: `${c.y}%` }
}

/**
 * 輔助函數：將環境監測地點轉換為統一地點格式
 */
export function environmentLocationToUnified(
	loc: EnvironmentLocation | Omit<EnvironmentLocation, "id">,
	systemType: SystemType = "environment"
): UnifiedLocationInput {
	const hasId = "id" in loc && loc.id
	const hasSystemId = "systemId" in loc && loc.systemId
	const deviceIds = Array.isArray(loc.deviceIds)
		? loc.deviceIds
		: loc.deviceId != null
			? [loc.deviceId]
			: []
	return {
		...(hasId && { id: loc.id! }),
		name: loc.name,
		...pickSortOrder((loc as { sortOrder?: unknown }).sortOrder),
		systems: [
			{
				...(hasSystemId && { id: loc.systemId! }),
				systemType,
				config: {
					deviceId: deviceIds[0],
					deviceIds: deviceIds.length ? deviceIds : undefined,
					parameters: loc.parameters || [],
				} as EnvironmentSystemConfig,
			},
		],
	}
}

/**
 * 輔助函數：將照明地點轉換為統一地點格式
 */
export function lightingLocationToUnified(
	location: LightingLocation | Omit<LightingLocation, "id">,
	systemType: SystemType = "lighting"
): UnifiedLocationInput {
	const hasId = "id" in location && location.id
	const hasSystemId = "systemId" in location && location.systemId
	return {
		...(hasId && { id: location.id! }),
		name: location.name,
		...(location.description && { description: location.description }),
		...pickSortOrder(location.sortOrder),
		systems: [
			{
				...(hasSystemId && { id: location.systemId! }),
				systemType,
				config: {
					deviceId: location.deviceId,
					location: location.location,
					// 送出時確保 modbus.deviceId 與 location.deviceId 一致，避免後端存成不一致導致讀寫錯設備
					modbus:
						location.modbus != null
							? { ...location.modbus, deviceId: location.deviceId ?? location.modbus.deviceId }
							: undefined,
				} as LightingSystemConfig,
			},
		],
	}
}

/**
 * 輔助函數：將空調（HVAC）地點轉換為統一地點格式
 */
export function hvacLocationToUnified(
	location: HvacLocation | Omit<HvacLocation, "id">,
	systemType: SystemType = "hvac"
): UnifiedLocationInput {
	const hasId = "id" in location && location.id
	const hasSystemId = "systemId" in location && location.systemId
	const statusPoints =
		location.statusPoints && Object.keys(location.statusPoints).length > 0
			? location.statusPoints
			: {}
	return {
		...(hasId && { id: location.id! }),
		name: location.name,
		...(location.description && { description: location.description }),
		...(location.createdAt && { createdAt: location.createdAt }),
		...pickSortOrder(location.sortOrder),
		systems: [
			{
				...(hasSystemId && { id: location.systemId! }),
				systemType,
				config: {
					deviceId: location.deviceId,
					location: location.location,
					modbus:
						location.modbus != null
							? { ...location.modbus, deviceId: location.deviceId ?? location.modbus.deviceId }
							: undefined,
					statusPoints,
				} as import("~/types/location").HvacSystemConfig,
			},
		],
	}
}

export function airCirculationLocationToUnified(
	location: AirCirculationLocation | Omit<AirCirculationLocation, "id">,
	systemType: SystemType = "air_circulation"
): UnifiedLocationInput {
	const hasId = "id" in location && location.id
	const hasSystemId = "systemId" in location && location.systemId
	const statusPoints =
		location.statusPoints && Object.keys(location.statusPoints).length > 0
			? location.statusPoints
			: {}
	return {
		...(hasId && { id: location.id! }),
		name: location.name,
		...(location.description && { description: location.description }),
		...(location.createdAt && { createdAt: location.createdAt }),
		...pickSortOrder(location.sortOrder),
		systems: [
			{
				...(hasSystemId && { id: location.systemId! }),
				systemType,
				config: {
					deviceId: location.deviceId,
					location: location.location,
					modbus:
						location.modbus != null
							? { ...location.modbus, deviceId: location.deviceId ?? location.modbus.deviceId }
							: undefined,
					statusPoints,
					equipmentKind: location.equipmentKind ?? "pump",
					viewCategory: location.viewCategory ?? "air_circulation",
				} as import("~/types/location").AirCirculationSystemConfig,
			},
		],
	}
}

/**
 * 將排水地點轉換為統一地點格式
 */
export function drainageLocationToUnified(
	location: DrainageLocation | Omit<DrainageLocation, "id">,
	systemType: SystemType = "drainage"
): UnifiedLocationInput {
	const hasId = "id" in location && location.id
	const hasSystemId = "systemId" in location && location.systemId
	const statusPoints =
		location.statusPoints && Object.keys(location.statusPoints).length > 0
			? location.statusPoints
			: {}
	return {
		...(hasId && { id: location.id! }),
		name: location.name,
		...(location.description && { description: location.description }),
		...(location.createdAt && { createdAt: location.createdAt }),
		...pickSortOrder(location.sortOrder),
		systems: [
			{
				...(hasSystemId && { id: location.systemId! }),
				systemType,
				config: {
					deviceId: location.deviceId,
					location: location.location,
					modbus:
						location.modbus != null
							? { ...location.modbus, deviceId: location.deviceId ?? location.modbus.deviceId }
							: undefined,
					equipmentKind: location.equipmentKind ?? "pump",
					viewCategory: location.viewCategory ?? "drainage",
					statusPoints,
				} as DrainageSystemConfig,
			},
		],
	}
}

/**
 * 將電力地點轉換為統一地點格式
 */
export function powerLocationToUnified(
	location: PowerLocation | Omit<PowerLocation, "id">,
	systemType: SystemType = "power"
): UnifiedLocationInput {
	const hasId = "id" in location && location.id
	const hasSystemId = "systemId" in location && location.systemId
	const statusPoints =
		location.statusPoints && Object.keys(location.statusPoints).length > 0
			? location.statusPoints
			: {}
	return {
		...(hasId && { id: location.id! }),
		name: location.name,
		...(location.description && { description: location.description }),
		...(location.createdAt && { createdAt: location.createdAt }),
		...pickSortOrder(location.sortOrder),
		systems: [
			{
				...(hasSystemId && { id: location.systemId! }),
				systemType,
				config: {
					deviceId: location.deviceId,
					location: location.location,
					modbus:
						location.modbus != null
							? { ...location.modbus, deviceId: location.deviceId ?? location.modbus.deviceId }
							: undefined,
					equipmentKind: location.equipmentKind ?? "generator",
					viewCategory: location.viewCategory ?? "generator",
					statusPoints,
				} as PowerSystemConfig,
			},
		],
	}
}

/**
 * access_control 事件調閱攝影機（undefined＝不送出、null＝清除）
 */
const toStoredEventCameraDeviceId = (
	value: number | null | undefined
): number | null | undefined => {
	if (value === undefined) return undefined
	if (value === null) return null
	const n = Number(value)
	return Number.isFinite(n) && n > 0 ? Math.trunc(n) : undefined
}

/**
 * 輔助函數：將人流統計地點轉換為統一地點格式
 * 須送出 dataSource、entryDeviceId、exitDeviceId，否則門禁設備（本系統）儲存後會遺失
 */
export function peopleCountingLocationToUnified(
	loc: PeopleCountingLocation | Omit<PeopleCountingLocation, "id">,
	systemType: SystemType = "people_counting"
): UnifiedLocationInput {
	const hasId = "id" in loc && loc.id
	const cameraDeviceIds = Array.isArray((loc as PeopleCountingLocation).cameraDeviceIds)
		? (loc as PeopleCountingLocation).cameraDeviceIds!.filter(
				(id) => typeof id === "number" && Number.isFinite(id) && id > 0
			)
		: []
	const entryCameraDeviceIds = Array.isArray((loc as PeopleCountingLocation).entryCameraDeviceIds)
		? (loc as PeopleCountingLocation).entryCameraDeviceIds!.filter(
				(id) => typeof id === "number" && Number.isFinite(id) && id > 0
			)
		: []
	const exitCameraDeviceIds = Array.isArray((loc as PeopleCountingLocation).exitCameraDeviceIds)
		? (loc as PeopleCountingLocation).exitCameraDeviceIds!.filter(
				(id) => typeof id === "number" && Number.isFinite(id) && id > 0
			)
		: []
	const isFace = loc.dataSource === "isapi_camera" && loc.cameraMode === "face_recognition"
	const pcLoc = loc as PeopleCountingLocation
	return {
		...(hasId && { id: loc.id! }),
		name: loc.name,
		...pickSortOrder((loc as { sortOrder?: unknown }).sortOrder),
		systems: [
			{
				systemType,
				config: {
					personGroupIds: loc.personGroupIds || [],
					entryDoorIds: loc.entryDoorIds || [],
					exitDoorIds: loc.exitDoorIds || [],
					dataSource: loc.dataSource ?? "yscp",
					entryDeviceIds: loc.entryDeviceIds || [],
					exitDeviceIds: loc.exitDeviceIds || [],
					cameraDeviceIds: !isFace && cameraDeviceIds.length ? cameraDeviceIds : undefined,
					entryCameraDeviceIds: isFace ? entryCameraDeviceIds : undefined,
					exitCameraDeviceIds: isFace ? exitCameraDeviceIds : undefined,
					cameraMode:
						loc.dataSource === "isapi_camera"
							? (loc.cameraMode ?? "people_counting")
							: undefined,
					...(isFace
						? {
								faceSimilarityThreshold: normalizeFaceSimilarityThreshold(
									loc.faceSimilarityThreshold
								),
							}
						: {}),
					preferRegion: loc.dataSource === "isapi_camera" ? true : (loc.preferRegion ?? false),
					...(loc.dataSource === "access_control"
						? {
								entryEventCameraDeviceId: toStoredEventCameraDeviceId(
									pcLoc.entryEventCameraDeviceId
								),
								entryEventCameraNvrTrackId: pcLoc.entryEventCameraNvrTrackId,
								exitEventCameraDeviceId: toStoredEventCameraDeviceId(
									pcLoc.exitEventCameraDeviceId
								),
								exitEventCameraNvrTrackId: pcLoc.exitEventCameraNvrTrackId,
							}
						: {}),
					logDisplayColumns: (() => {
						const stored = toStoredLogDisplayColumns(
							normalizeLogDisplayColumns(loc.logDisplayColumns)
						)
						return stored.length > 0 ? stored : undefined
					})(),
					// null＝明確還原預設（省略會被 PC shallowMerge 保留舊自訂名）
					statLabels: toStoredEntryExitStatLabels(loc.statLabels) ?? null,
					...(loc.dataSource === "soyal"
						? {
								entrySoyalDeviceId:
									pcLoc.entrySoyalDeviceId ?? pcLoc.exitSoyalDeviceId ?? null,
								exitSoyalDeviceId:
									pcLoc.entrySoyalDeviceId ?? pcLoc.exitSoyalDeviceId ?? null,
								entrySoyalArea: normalizeSoyalArea(pcLoc.entrySoyalArea),
								entrySoyalNode: normalizeSoyalNode(pcLoc.entrySoyalNode),
								entrySoyalDoor: normalizeSoyalDoor(pcLoc.entrySoyalDoor),
								entrySoyalIoBank: normalizeSoyalIoBank(pcLoc.entrySoyalIoBank),
								exitSoyalArea: normalizeSoyalArea(pcLoc.exitSoyalArea),
								exitSoyalNode: normalizeSoyalNode(pcLoc.exitSoyalNode),
								exitSoyalDoor: normalizeSoyalDoor(pcLoc.exitSoyalDoor),
								exitSoyalIoBank: normalizeSoyalIoBank(pcLoc.exitSoyalIoBank),
							}
						: {}),
				} as PeopleCountingSystemConfig,
			},
		],
	}
}

/**
 * 統一區域更新數據構建輔助函數
 * 統一處理不同系統的更新邏輯，減少代碼重複
 *
 * @param data - 系統特定的區域更新數據
 * @param options - 轉換選項
 * @returns 統一格式的區域更新數據
 */
export function buildUnifiedZoneUpdateData<TZone extends { name?: string; locations?: any[] }>(
	data: Partial<TZone>,
	options: {
		systemType: SystemType
		locationConverter: (
			location:
				| EnvironmentLocation
				| LightingLocation
				| PeopleCountingLocation
				| VehicleAccessLocation
				| Omit<EnvironmentLocation, "id">
				| Omit<LightingLocation, "id">
				| Omit<PeopleCountingLocation, "id">
				| Omit<VehicleAccessLocation, "id">,
			systemType: SystemType
		) => UnifiedLocationInput
	}
): {
	name?: string
	buildingId?: number
	imageUrl?: string
	description?: string
	sortOrder?: number
	locations?: (UnifiedLocation | UnifiedLocationInput)[]
} {
	const unifiedData: {
		name?: string
		buildingId?: number
		imageUrl?: string
		description?: string
		sortOrder?: number
		locations?: (UnifiedLocation | UnifiedLocationInput)[]
	} = {}

	// 處理基本字段
	if (data.name !== undefined) {
		unifiedData.name = data.name
	}

	// 處理可選字段（使用類型守衛檢查）
	if ("buildingId" in data && data.buildingId !== undefined) {
		unifiedData.buildingId = data.buildingId as number
	}

	if ("imageUrl" in data && data.imageUrl !== undefined) {
		unifiedData.imageUrl = data.imageUrl as string
	}

	if ("description" in data && data.description !== undefined) {
		unifiedData.description = data.description as string
	}

	Object.assign(unifiedData, pickSortOrder((data as { sortOrder?: unknown }).sortOrder))

	// 處理地點轉換
	if ("locations" in data && data.locations !== undefined && Array.isArray(data.locations)) {
		unifiedData.locations = data.locations.map((loc) =>
			options.locationConverter(loc, options.systemType)
		)
	}

	return unifiedData
}

/**
 * 將「完整區域」與「單一系統的編輯資料」合併，避免更新時覆蓋其他系統的地點/系統資料。
 * 用於系統頁面（環境、照明、人流、車輛）儲存區域時：先取回完整區域，只改動當前系統的系統資料，再送出。
 *
 * @param fullZone 後端回傳的完整區域（含所有系統）
 * @param data 當前系統的區域編輯資料（僅含該系統的 locations）
 * @param options systemType 與 locationConverter
 * @returns 合併後的統一格式更新資料，可安全傳給 locationApi.updateZone
 */
export function mergeFullZoneWithSystemUpdate<TZone extends { name?: string; locations?: any[] }>(
	fullZone: UnifiedZone,
	data: Partial<TZone>,
	options: {
		systemType: SystemType
		locationConverter: (location: any, systemType: SystemType) => UnifiedLocationInput
		/** 回 true＝草稿未帶此地點且應省略（如 YSCP 關閉隱藏），勿送回後端以免重驗 */
		shouldPreserveUneditedLocation?: (fullLocation: UnifiedLocation) => boolean
	}
): {
	name?: string
	buildingId?: number
	imageUrl?: string
	description?: string
	sortOrder?: number
	locations?: (UnifiedLocation | UnifiedLocationInput)[]
} {
	const result: {
		name?: string
		buildingId?: number
		imageUrl?: string
		description?: string
		sortOrder?: number
		locations?: (UnifiedLocation | UnifiedLocationInput)[]
	} = {}

	if (data.name !== undefined) {
		result.name = data.name
	}
	if ("buildingId" in data && data.buildingId !== undefined) {
		result.buildingId = data.buildingId as number
	}
	if ("imageUrl" in data && data.imageUrl !== undefined) {
		result.imageUrl = data.imageUrl as string
	}
	if ("description" in data && data.description !== undefined) {
		result.description = data.description as string
	}
	Object.assign(result, pickSortOrder((data as { sortOrder?: unknown }).sortOrder))

	const systemType = options.systemType
	const locationConverter = options.locationConverter
	const shouldPreserveUneditedLocation = options.shouldPreserveUneditedLocation
	const fullLocations = fullZone.locations ?? []

	if ("locations" in data && Array.isArray(data.locations)) {
		const systemLocations = data.locations
		const resolveFullLocationMatch = (sl: {
			id?: string | null
			name?: string | null
		}): UnifiedLocation | undefined => {
			const slId = sl.id != null && String(sl.id).trim() !== "" ? String(sl.id) : ""
			// 與後端 resolveZoneLocationMutation 一致：僅數字 id 視為既有地點
			const isPersistedId = Boolean(slId && /^\d+$/.test(slId))
			// 既有地點只以 ID 配對；過期／找不到的 ID 不可再用同名接走
			if (isPersistedId) {
				return fullLocations.find((fl) => fl.id != null && String(fl.id) === slId)
			}
			const trimmedName = sl.name != null ? String(sl.name).trim() : ""
			if (!trimmedName) return undefined
			return fullLocations.find((fl) => (fl.name || "").trim() === trimmedName)
		}
		const mergeMatched = (
			fullMatch: UnifiedLocation,
			sl: { id?: string; name?: string }
		): UnifiedLocation | UnifiedLocationInput => {
			const otherSystems = (fullMatch.systems ?? []).filter((s) => s.systemType !== systemType)
			const ourUnified = locationConverter(sl, systemType)
			const mergedSystems = [...otherSystems, ...(ourUnified.systems ?? [])]
			// 地點層欄位（名稱、描述、排序等）必須取自編輯結果，否則只合併 systems 會永遠送出舊 name
			return {
				...fullMatch,
				...(ourUnified.name !== undefined ? { name: ourUnified.name } : {}),
				...(ourUnified.description !== undefined
					? { description: ourUnified.description }
					: {}),
				...(ourUnified.createdAt !== undefined ? { createdAt: ourUnified.createdAt } : {}),
				...pickSortOrder((ourUnified as { sortOrder?: unknown }).sortOrder),
				systems: mergedSystems,
			}
		}
		// 依草稿順序組 payload（保留拖曳 sort）；未出現在草稿的 fullZone 地點另外處理
		const draftedIds = new Set<string>()
		const orderedFromDraft: (UnifiedLocation | UnifiedLocationInput)[] = []
		for (const sl of systemLocations as { id?: string; name?: string }[]) {
			const fullMatch = resolveFullLocationMatch(sl)
			if (fullMatch?.id != null) {
				const idKey = String(fullMatch.id)
				draftedIds.add(idKey)
				orderedFromDraft.push(mergeMatched(fullMatch, sl))
				continue
			}
			// 過期 persisted id 保留給後端拒絕（勿剝 id，否則會落入同名合併）
			orderedFromDraft.push(locationConverter(sl, systemType))
		}
		const remainder: (UnifiedLocation | UnifiedLocationInput)[] = []
		for (const fl of fullLocations) {
			if (fl.id != null && draftedIds.has(String(fl.id))) continue
			const hadSystem = (fl.systems || []).some((s) => s.systemType === systemType)
			if (hadSystem) {
				// Feature 隱藏（如 YSCP off）：省略整筆＝後端不碰、不重驗
				if (shouldPreserveUneditedLocation?.(fl)) continue
				// 草稿已移除且曾含本系統 → systems:[]，儲存時由後端卸除該系統
				remainder.push({ ...fl, systems: [] })
				continue
			}
			remainder.push(fl)
		}
		result.locations = [...orderedFromDraft, ...remainder]
	}

	return result
}

/** 電梯系統：統一區域 → ElevatorZone */
export function unifiedToElevatorZone(zone: UnifiedZone): ElevatorZone {
	return {
		id: zone.id,
		name: zone.name,
		...pickSortOrder(zone.sortOrder),
		locations: zone.locations.flatMap((loc) => {
			const elSystem = loc.systems.find((s) => s.systemType === "elevator")
			if (!elSystem) return []
			const cfg = (elSystem.config || {}) as ElevatorSystemConfig
			const floors = Array.isArray(cfg.floors) ? cfg.floors : []
			const ladderDevice = cfg.ladderDevice ?? null
			const callDevice = cfg.callDevice ?? null
			return [
				{
					id: loc.id,
					name: loc.name,
					...pickSortOrder(loc.sortOrder),
					panel: cfg.panel,
					floors,
					ladderDevice,
					callDevice,
					floorDetection: cfg.floorDetection ?? null,
					callCommandType: "visitor",
					accessDeviceIds: Array.isArray(cfg.accessDeviceIds)
						? cfg.accessDeviceIds
						: [],
				},
			]
		}),
	}
}

export function elevatorToUnifiedZone(
	zone: ElevatorZone,
	systemType: SystemType = "elevator",
): Omit<UnifiedZone, "id" | "locations"> & { locations: UnifiedLocationInput[] } {
	return {
		name: zone.name,
		...pickSortOrder(zone.sortOrder),
		locations: zone.locations.map((location) => elevatorLocationToUnified(location, systemType)),
	}
}

export function elevatorLocationToUnified(
	loc: ElevatorLocation | Omit<ElevatorLocation, "id">,
	systemType: SystemType = "elevator",
): UnifiedLocationInput {
	const hasId = "id" in loc && loc.id
	const floors = Array.isArray(loc.floors) ? loc.floors : []
	return {
		...(hasId && { id: loc.id! }),
		name: loc.name,
		...pickSortOrder(loc.sortOrder),
		systems: [
			{
				systemType,
				config: {
					...(loc.panel ? { panel: loc.panel } : {}),
					...(floors.length ? { floors } : {}),
					...(loc.ladderDevice ? { ladderDevice: loc.ladderDevice } : {}),
					...(loc.callDevice ? { callDevice: loc.callDevice } : {}),
					...(loc.floorDetection ? { floorDetection: loc.floorDetection } : {}),
					callCommandType: "visitor",
					accessDeviceIds: Array.isArray(loc.accessDeviceIds)
						? loc.accessDeviceIds.filter((id) => Number.isFinite(id) && id > 0)
						: [],
				},
			},
		],
	}
}

export function unifiedToIntercomZone(zone: UnifiedZone): IntercomZone {
	const locations = zone.locations.flatMap((loc) => {
		const sys = loc.systems.find((s) => s.systemType === "intercom")
		if (!sys) return []
		const cfg = sys.config as {
			indoorDeviceId?: number
			indoor_device_id?: number
			deviceId?: number
			floor?: string
			manageDeviceId?: number
			manage_device_id?: number
		}
		const indoorId = Number(cfg.indoorDeviceId ?? cfg.indoor_device_id ?? cfg.deviceId)
		const indoor = Number.isFinite(indoorId) && indoorId > 0 ? indoorId : undefined
		const manageRaw = Number(cfg.manageDeviceId ?? cfg.manage_device_id)
		const manageDeviceId = Number.isFinite(manageRaw) && manageRaw > 0 ? manageRaw : undefined
		const { floor, unitName } = splitIntercomLocationName(loc.name, cfg.floor)
		return [
			{
				id: loc.id,
				systemId: sys.id,
				name: unitName,
				floor,
				...(loc.createdAt && { createdAt: loc.createdAt }),
				...pickSortOrder(loc.sortOrder),
				indoorDeviceId: indoor,
				deviceId: indoor,
				manageDeviceId,
			} as IntercomLocation,
		]
	})
	const manageDeviceId = locations.find((loc) => loc.manageDeviceId)?.manageDeviceId
	return {
		id: zone.id,
		name: zone.name,
		imageUrl: zone.imageUrl,
		description: zone.description,
		...pickSortOrder(zone.sortOrder),
		locations,
		manageDeviceId,
	}
}

export function intercomToUnifiedZone(
	zone: IntercomZone,
	systemType: SystemType = "intercom"
): Omit<UnifiedZone, "id" | "locations"> & { locations: UnifiedLocationInput[] } {
	return {
		name: zone.name,
		...(zone.imageUrl !== undefined && { imageUrl: zone.imageUrl }),
		...(zone.description !== undefined && { description: zone.description }),
		...pickSortOrder(zone.sortOrder),
		locations: zone.locations.map((location) =>
			intercomLocationToUnified(location, systemType, zone.manageDeviceId)
		),
	}
}

export function intercomLocationToUnified(
	location: IntercomLocation | Omit<IntercomLocation, "id">,
	systemType: SystemType = "intercom",
	zoneManageDeviceId?: number
): UnifiedLocationInput {
	const hasId = "id" in location && location.id
	const hasSystemId = "systemId" in location && location.systemId
	const indoorId = location.indoorDeviceId ?? location.deviceId
	const floor = String(location.floor || "").trim()
	const manageRaw = Number(zoneManageDeviceId ?? location.manageDeviceId)
	const manageDeviceId = Number.isFinite(manageRaw) && manageRaw > 0 ? manageRaw : undefined
	return {
		...(hasId && { id: location.id! }),
		name: formatIntercomDisplayName(floor, location.name),
		...(location.createdAt && { createdAt: location.createdAt }),
		...pickSortOrder(location.sortOrder),
		systems: [
			{
				...(hasSystemId && { id: location.systemId! }),
				systemType,
				config: {
					indoorDeviceId: indoorId,
					deviceId: indoorId,
					...(floor ? { floor } : {}),
					...(manageDeviceId ? { manageDeviceId } : {}),
				},
			},
		],
	}
}

