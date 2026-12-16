/**
 * 統一地點管理類型定義（多系統架構）
 */

import type { VehicleAccessOperationMode } from "~/types/vehicleAccess"
import type {
	ElevatorDeviceRole,
	ElevatorLogicalFloor,
	ElevatorPanelConfig,
} from "~/utils/elevatorFloorModel"
import type { SecurityLocation } from "~/types/security"

/**
 * 系統類型
 */
export type SystemType =
	| "environment"
	| "lighting"
	| "hvac"
	| "air_circulation"
	| "drainage"
	| "power"
	| "fire"
	| "emergency_rescue"
	| "smoke_alarm"
	| "people_counting"
	| "roll_call"
	| "vehicle_access"
	| "elevator"
	| "intercom"
	| "security";

export const SYSTEM_TYPE_LABELS: Record<SystemType, string> = {
	environment: "環境監測",
	lighting: "照明系統",
	drainage: "排水系統",
	hvac: "空調系統",
	air_circulation: "空氣循環",
	power: "電力系統",
	fire: "消防系統",
	emergency_rescue: "緊急求救",
	smoke_alarm: "煙霧警報",
	people_counting: "門禁管理",
	roll_call: "時段簽到",
	vehicle_access: "車輛進出",
	elevator: "電梯管理",
	intercom: "對講系統",
	security: "保全系統",
};

export const getSystemTypeLabel = (systemType: SystemType): string =>
	SYSTEM_TYPE_LABELS[systemType] || String(systemType);

/**
 * 系統配置（根據系統類型不同）
 */
export type SystemConfig =
	| EnvironmentSystemConfig
	| LightingSystemConfig
	| HvacSystemConfig
	| AirCirculationSystemConfig
	| DrainageSystemConfig
	| PowerSystemConfig
	| FireSystemConfig
	| EmergencyRescueSystemConfig
	| SmokeAlarmSystemConfig
	| SecuritySystemConfig
	| PeopleCountingSystemConfig
	| RollCallSystemConfig
	| VehicleAccessSystemConfig
	| ElevatorSystemConfig
	| IntercomSystemConfig;

/** 時段簽到僅工地頁使用；智慧管理平台保留設定以免覆寫門禁機綁定 */
export interface RollCallSystemConfig {
	deviceIds?: number[];
	/** 應到／實到／未到顯示名稱（可選） */
	statLabels?: {
		expected?: string;
		present?: string;
		absent?: string;
	};
}

/**
 * 環境監測系統配置
 */
export interface EnvironmentSystemConfig {
	deviceId?: number;
	/** 感測器設備 ID 列表（複選）；送出時以 deviceIds 為準 */
	deviceIds?: number[];
	parameters: Array<{
		type: string;
		enabled: boolean;
	}>;
}

/**
 * 照明系統配置
 */
export interface LightingSystemConfig {
	deviceId?: number;
	location?: {
		x: number;
		y: number;
	};
	modbus?: {
		deviceId?: number;
		points?: Array<{
			address: number;
			type: "DI" | "DO";
			note?: string;
		}>;
	};
}

/**
 * 空調（HVAC）系統配置
 *
 * - `modbus`：沿用 lighting 的 DI/DO 點位（可用於 ON/OFF 回授與控制）
 * - `statusPoints`：沿用 drainage/fire 的彈性點位定義（可用於溫度等 holding/input）
 * - 偵測溫度／設定溫度／風速為同一組 `deviceId`（可與主控制器分離）
 */
export interface HvacSystemConfig {
	deviceId?: number;
	location?: { x: number; y: number };
	modbus?: LightingSystemConfig["modbus"];
	statusPoints?: Record<string, ModbusStatusPointDef>;
}

/**
 * 空氣循環系統配置（獨立於 HVAC）
 *
 * - `statusPoints`：監控主讀點（通常 `running`，discrete／coil），對齊緊急求救／煙霧警報
 * - `modbus`：僅相容舊版照明式 `points[]`；新資料請以 `status_points` 為準
 */
export interface AirCirculationSystemConfig {
	deviceId?: number;
	location?: { x: number; y: number };
	modbus?: {
		deviceId?: number;
		points?: Array<{ address: number; type: "DI" | "DO" }>;
	};
	statusPoints?: Record<string, ModbusStatusPointDef>;
	/** 與排水/消防對齊的設備語意（目前後端已支援） */
	equipmentKind?: "pump" | "tank";
	/** 檢視分類（使用者自訂字串；後端預設為 air_circulation） */
	viewCategory?: string;
}

/** 排水狀態點位（對應後端 status_points）；可每點獨立指定控制器 */
export interface ModbusStatusPointDef {
	registerType: "coil" | "discrete" | "holding" | "input";
	address: number;
	length?: number;
	/** 若省略則使用地點層級的 deviceId */
	deviceId?: number;
	/**
	 * 風速等離散 AO：寫入／顯示用的列舉值（例 `[1,2,3,4]` 或 `[0,33,66,100]`）。
	 * 省略時 UI 預設 `[1,2,3,4]`。
	 */
	levels?: number[];
	/**
	 * 轉換公式（與設備型號感測器相同語意；例 `value / 10`、`/ 10`、`* 0.1`）。
	 * 讀：套用公式得到顯示值；寫（可反解線性式）：raw = invert(display)。
	 */
	transform?: string;
	/**
	 * @deprecated 舊資料相容：無 transform 時視為 `value * scale`。新存檔請用 transform。
	 * 顯示倍率：display = raw * scale（預設 1）。
	 */
	scale?: number;
}

/**
 * 衛生排水系統配置
 */
export interface DrainageSystemConfig {
	deviceId?: number;
	location?: { x: number; y: number };
	modbus?: LightingSystemConfig["modbus"];
	equipmentKind?: "pump" | "tank";
	/** 檢視分類（使用者自訂字串；舊資料可能為 pumping／sewage／drainage） */
	viewCategory?: string;
	statusPoints?: Record<string, ModbusStatusPointDef>;
}

/** 電力系統配置（欄位與排水類似；equipmentKind 為發電機／油位） */
export interface PowerSystemConfig {
	deviceId?: number;
	location?: { x: number; y: number };
	modbus?: LightingSystemConfig["modbus"];
	equipmentKind?: "generator" | "oil_level";
	/** 檢視分類（使用者自訂字串） */
	viewCategory?: string;
	statusPoints?: Record<string, ModbusStatusPointDef>;
}

/** 消防系統配置（欄位與排水相同；可另綁火災檢測攝影機） */
export interface FireSystemConfig extends DrainageSystemConfig {
	/** 火災檢測攝影機 devices.id；有 active TMA 時此點位走 fire 警報 */
	cameraDeviceId?: number | null;
}

/** 緊急求救（與消防／排水相同點位結構；預設檢視分類 sos） */
export type EmergencyRescueSystemConfig = DrainageSystemConfig;

/** 煙霧警報（與消防／排水相同點位結構；預設檢視分類 smoke） */
export type SmokeAlarmSystemConfig = DrainageSystemConfig;

export type SecuritySystemConfig = Pick<
	SecurityLocation,
	| "dataSource"
	| "deviceId"
	| "location"
	| "modbus"
	| "equipmentKind"
	| "viewCategory"
	| "statusPoints"
	| "accessDeviceIds"
	| "armingMode"
	| "entryDelaySec"
	| "exitDelaySec"
	| "accessAlertResolveSec"
>;

/**
 * 人流統計系統配置
 * dataSource 為 access_control 時使用 entryDeviceIds / exitDeviceIds；yscp 時使用 entryDoorIds / exitDoorIds；
 * isapi_camera：people_counting 用 cameraDeviceIds；face_recognition 用 entryCameraDeviceIds / exitCameraDeviceIds。
 */
export interface PeopleCountingSystemConfig {
	personGroupIds?: number[];
	entryDoorIds?: number[];
	exitDoorIds?: number[];
	/** 資料來源：yscp（預設）/ access_control / isapi_camera / soyal */
	dataSource?: "yscp" | "access_control" | "isapi_camera" | "soyal";
	/** 本系統門禁設備 ID（devices.id），dataSource 為 access_control 時使用 */
	entryDeviceIds?: number[];
	exitDeviceIds?: number[];
	/** access_control：入口進出事件調閱攝影機（devices.id，type camera） */
	entryEventCameraDeviceId?: number | null;
	entryEventCameraNvrTrackId?: number | null;
	/** access_control：出口進出事件調閱攝影機 */
	exitEventCameraDeviceId?: number | null;
	exitEventCameraNvrTrackId?: number | null;
	/** ISAPI 人流統計模式攝影機（devices.id）列表 */
	cameraDeviceIds?: number[];
	/** 人臉辨識：進場攝影機 */
	entryCameraDeviceIds?: number[];
	/** 人臉辨識：出場攝影機 */
	exitCameraDeviceIds?: number[];
	/**
	 * isapi_camera：people_counting（分區）｜ face_recognition（人員群組＋進／出攝影機）
	 */
	cameraMode?: "people_counting" | "face_recognition";
	preferRegion?: boolean;
	/** 進出紀錄表格顯示欄位 keys */
	logDisplayColumns?: string[];
	/** 人臉辨識：比對準確度下限（0–100，預設 50） */
	faceSimilarityThreshold?: number;
	/** 進場／出場／在場人數顯示名稱（可選） */
	statLabels?: {
		entry?: string;
		exit?: string;
		current?: string;
	};
	/** dataSource=soyal：入口／出口 701 主機＋Area／站／門／ioBank */
	entrySoyalDeviceId?: number | null;
	exitSoyalDeviceId?: number | null;
	entrySoyalArea?: number;
	entrySoyalNode?: number;
	entrySoyalDoor?: number;
	entrySoyalIoBank?: "Main" | "WG";
	exitSoyalArea?: number;
	exitSoyalNode?: number;
	exitSoyalDoor?: number;
	exitSoyalIoBank?: "Main" | "WG";
	/** @deprecated 舊扁平門點；改用 dataSource=soyal 欄位 */
	soyalLink?: {
		enabled?: boolean;
		area?: number;
		node?: number;
		door?: number;
		ioBank?: "Main" | "WG";
	};
}

/**
 * 車輛進出系統配置（車道來自 vehiclebiz.lane_info；entry_lane_id／exit_lane_id 對應入口／出口車道）
 */
export interface VehicleAccessSystemConfig {
	dataSource?: "yscp" | "isapi_camera";
	/** 營運模式：車流統計（營運日）| 停車場（session + 持續在場） */
	operationMode?: VehicleAccessOperationMode;
	statsEpochStartedAt?: string;
	statsResetAt?: string;
	/** 停車場：在場車輛上限 */
	parkingCapacity?: number;
	entryLaneId?: number | null;
	exitLaneId?: number | null;
	entryCameraDeviceIds?: number[];
	exitCameraDeviceIds?: number[];
	cameraChannelId?: number;
	vehicleGroupIds?: number[];
	logDisplayColumns?: string[];
	/** 進場／出場／在場車輛顯示名稱（可選） */
	statLabels?: {
		entry?: string;
		exit?: string;
		current?: string;
	};
}

/**
 * 電梯系統配置（邏輯樓層 SSOT；對齊 location_systems.system_config）
 */
export interface ElevatorSystemConfig {
	panel?: ElevatorPanelConfig;
	floors?: ElevatorLogicalFloor[];
	ladderDevice?: ElevatorDeviceRole | null;
	callDevice?: ElevatorDeviceRole | null;
	floorDetection?: ElevatorDeviceRole | null;
	accessDeviceIds?: number[];
	/** 固定 visitor（SDK command 5） */
	callCommandType?: "visitor";
}

/**
 * 對講系統（視訊對講）地點配置
 * 後端持久化為 system_config.indoor_device_id、system_config.floor；manage_device_id 選填
 */
export interface IntercomSystemConfig {
	indoorDeviceId?: number;
	/** 與 indoorDeviceId 同義（表單／adapter 相容） */
	deviceId?: number;
	/** 樓層標籤（1F / 2F / B1） */
	floor?: string;
	/** 區域主機（選填；對講／廣播不經此欄） */
	manageDeviceId?: number;
}

/**
 * 地點系統
 */
export interface LocationSystem {
	id: string;
	systemType: SystemType;
	config: SystemConfig;
}

/**
 * 統一區域
 */
export interface UnifiedZone {
	id: string;
	name: string;
	buildingId?: number;
	imageUrl?: string; // 照明系統專用
	description?: string;
	/** 區域排序（小者在前），由後端與區域表單維護 */
	sortOrder?: number;
	locations: UnifiedLocation[];
}

/**
 * 統一地點（支援多系統）
 */
export interface UnifiedLocation {
	id: string;
	zoneId: string;
	name: string;
	description?: string;
	/** 地點列建立時間（ISO 8601），供前端排序；未持久化前可由前端填入 */
	createdAt?: string;
	/** 同區域內地點排序（小者在前） */
	sortOrder?: number;
	systems: LocationSystem[];
}

/**
 * 地點系統輸入類型（用於創建和更新，系統可能沒有 id）
 */
export type LocationSystemInput = LocationSystem | Omit<LocationSystem, "id">;

/**
 * 統一地點輸入類型（用於創建和更新，地點和系統可能沒有 id）
 */
export type UnifiedLocationInput = Omit<UnifiedLocation, "zoneId" | "systems"> & {
	systems: LocationSystemInput[];
};
