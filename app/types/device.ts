// 設備類型代碼（從後端動態讀取，這裡僅作為類型參考）
export type DeviceTypeCode =
	| "camera"
	| "controller"
	| "sensor"
	| "access_control"
	| "video_intercom"
	| "modbus"
	| "di_do"
	| string;

// 設備連線狀態（設備本體）
// UI 僅顯示線上/離線；讀取中由前端 spinner 呈現
export type DeviceConnectivityStatus = "online" | "offline";
export type DeviceConnectivityDisplayStatus = DeviceConnectivityStatus;

export interface DeviceConnectivitySnapshotItem {
	device_id: number;
	status: DeviceConnectivityStatus;
	updated_at: string | null;
}

export interface DeviceConnectivitySnapshotResponse {
	items: DeviceConnectivitySnapshotItem[];
}

// 設備類型
export interface DeviceType {
	id: number;
	name: string;
	code: DeviceTypeCode;
	created_at?: string;
	updated_at?: string;
}

/** Modbus 功能碼 / API 方法（對應後端 readCoils, readDiscreteInputs, readHoldingRegisters, readInputRegisters） */
export type ModbusRegisterType = "coils" | "discrete" | "holding" | "input";

/** Modbus 暫存器解碼型別（環境感測器／能源表計；與後端 energyParameterCatalog 對齊） */
export type SensorModbusDataType =
	| "uint16"
	| "uint32_be"
	| "uint32_le"
	| "float32_be"
	| "float32_le"
	| "float64_be"
	| "float64_le";

// 感測器參數的 Modbus 配置（定義在設備型號中）
export interface SensorParameterModbusConfig {
	address: number; // Modbus 地址（必填）
	/** 暫存器長度（uint32／float32 通常為 2；float64 為 4） */
	length?: number;
	/** 資料型別 */
	dataType?: SensorModbusDataType;
	transform?: string; // 轉換公式（如：value / 10, value - 1）
}

// 設備型號中的感測器參數配置定義
export interface SensorParameterDefinition {
	type: string; // 參數類型（環境或能源 catalog keys）
	modbusConfig: SensorParameterModbusConfig; // Modbus 配置
}

// 設備型號配置（根據設備類型有不同的結構）
export interface SensorDeviceModelConfig {
	/** 本型號統一使用的 Modbus API 方法（FC01～FC04），預設 holding */
	registerType?: ModbusRegisterType;
	/** 能源表計種類（選填） */
	meterKind?: "electricity" | "water";
	// 感測器型號的參數配置列表
	sensorParameters?: SensorParameterDefinition[];
}

export const getSensorParametersFromModelConfig = (
	config: SensorDeviceModelConfig | Record<string, unknown> | undefined
): SensorParameterDefinition[] => {
	if (!config || typeof config !== "object") return [];
	const parameters = (config as SensorDeviceModelConfig).sensorParameters;
	return Array.isArray(parameters) ? parameters : [];
};

/** 門禁設備型號：目前平台僅支援 CaptureFaceData(biary) */
export interface AccessControlDeviceModelConfig {
	isapi?: {
		captureFaceData?: Record<string, never>;
	};
}

/** 控制器型號：HCNetSDK 梯控 */
export interface ControllerDeviceModelConfig {
	protocol?: "hcnet_sdk" | string;
}

export const isHcnetSdkDeviceModel = (
	model: Pick<DeviceModel, "config"> | null | undefined
): boolean =>
	String((model?.config as ControllerDeviceModelConfig | undefined)?.protocol ?? "")
		.toLowerCase() === "hcnet_sdk"

export const isHcnetSdkDevice = (
	device: Pick<Device, "type_code" | "config"> | null | undefined
): boolean =>
	device?.type_code === "controller" &&
	String((device.config as ControllerDeviceConfig | undefined)?.protocol ?? "")
		.toLowerCase() === "hcnet_sdk"

// 設備型號
export interface DeviceModel {
	id: number;
	name: string;
	type_code: DeviceTypeCode;
	/** 型號分類（互斥單選；供各系統抓取） */
	category_code?: string | null;
	port?: number | null; // 端口號（選填，Modbus 標準 502 可留空由設備填寫）
	unit_id?: number | null; // Unit ID（選填，感測器/控制器每設備可不同）
	description?: string;
	// 根據設備類型，可能包含不同的配置欄位
	// 對於感測器類型，config 應符合 SensorDeviceModelConfig 結構
	config?: Record<string, any> | SensorDeviceModelConfig;
	type_name?: string;
	created_at?: string;
	updated_at?: string;
}

// 設備配置 - 根據不同設備類型有不同的配置
export interface DeviceConfigBase {
	type: DeviceTypeCode;
	/** API 回傳：是否已設定連線密碼（不回明文） */
	password_set?: boolean;
}

// 控制器配置（Modbus 或 HCNetSDK 梯控）
/** Modbus DI/DO 主／副擴充（同 unitId 連續絕對位址；0-based） */
export type IoModuleRole = "master" | "slave"

export interface IoModuleConfig {
	role: IoModuleRole
	/** master=0；slave=1,2,… */
	moduleId: number
	serial?: string
	addressStart: number
	addressEnd: number
}

export type IoModuleHealthStatus = "online" | "offline"

export interface IoModuleHealth extends IoModuleConfig {
	status: IoModuleHealthStatus
}

export interface ControllerDeviceConfig extends DeviceConfigBase {
	type: "controller";
	host: string;
	port?: number;
	protocol?: "hcnet_sdk" | string;
	username?: string;
	password?: string;
	// unitId 由後端自動生成，前端不應提供（但在讀取時可能包含）
	unitId?: number;
	/** 非 hcnet：主／副機區間；省略則執行期視為 master 0–15 */
	ioModules?: IoModuleConfig[];
}

// 影像設備配置（串流機需 rtsp_url；NVR＝is_nvr＋host／帳密／ISAPI 埠，虛擬通道不建子設備）
export interface CameraDeviceConfig extends DeviceConfigBase {
	type: "camera";
	/** RTSP URL（串流攝影機必填）；NVR（is_nvr）省略 */
	rtsp_url?: string;
	/** 火災檢測熱成像 RTSP（可省略；可由可見光 Channels/1xx 推導 2xx） */
	thermal_rtsp_url?: string;
	host?: string;
	ip_address?: string;
	/** 串流＝RTSP 埠（預設 554）；NVR＝ISAPI HTTP 埠（預設 80） */
	port?: number;
	username?: string;
	password?: string;
	/** 攝影機群組（用於設備管理與影像監控篩選） */
	group?: string;
	/** 型號分類為 NVR 時為 true（虛擬通道；無 rtsp_url） */
	is_nvr?: boolean;
	/** NVR 即時 RTSP 埠（預設 554） */
	rtsp_port?: number;
}

// 感測器配置
export interface SensorDeviceConfig extends DeviceConfigBase {
	type: "sensor";
	protocol: "modbus" | "http" | "mqtt";
	host?: string;
	port?: number;
	// unitId 由後端自動生成（僅 Modbus 協議），前端不應提供（但在讀取時可能包含）
	unitId?: number;
	connection_string?: string; // 其他協議用
	api_endpoint?: string; // HTTP 專用
	/** 能源用途系統（僅電表；見 energyUsageSystems.ts） */
	energy_usage_system?: string;
}

// 門禁設備配置（ISAPI Digest Auth）
export interface AccessControlDeviceConfig extends DeviceConfigBase {
	type: "access_control";
	host: string;
	port?: number;
	username: string;
	password: string;
	/** 701ServerSQL TCP-Link 主機（對齊 category soyal_701） */
	is_soyal_link?: boolean;
	/** TCP-Link 登入帳號（與 username 同步） */
	loginUser?: string;
	/** 輪詢 Area（預設 0） */
	area?: number;
	/** 站號起迄（虛擬節點，不建子設備） */
	nodeStart?: number;
	nodeEnd?: number;
}

/** 視訊對講（VIS）：管理中心主機／室內機／門口機 */
export type VideoIntercomUnitType = "manage" | "indoor" | "outdoor";

export interface VideoIntercomDeviceConfig extends DeviceConfigBase {
	type: "video_intercom";
	host: string;
	port?: number;
	username: string;
	password: string;
	unitType: VideoIntercomUnitType;
	/** 室內機 SIP 埠，預設 5060 */
	sipPort?: number;
	/** 室內機 VoIP 號碼（層 2 INVITE To） */
	voipNumber?: string;
}

// 聯合類型
export type DeviceConfig =
	| ControllerDeviceConfig
	| CameraDeviceConfig
	| SensorDeviceConfig
	| AccessControlDeviceConfig
	| VideoIntercomDeviceConfig;

/** 串流啟動回傳（POST /api/devices/:id/stream/start） */
export interface DeviceStreamStartResponse {
	streamId: string;
	pathName: string;
	webrtcUrl: string;
	webrtcPort?: number;
	status: string;
}

/** 串流狀態回傳（GET /api/devices/:id/stream/status） */
export interface DeviceStreamStatusResponse {
	streamId: string;
	webrtcUrl: string;
	webrtcPort?: number;
	status: "running" | "stopped";
}

// 通用設備介面
export interface Device {
	id: number;
	name: string;
	type_code: DeviceTypeCode;
	model_id: number; // 必填：設備型號 ID
	description?: string;
	/** 設備啟用；停用後略過背景訂閱／佈防／連線探測（預設 true） */
	enabled?: boolean;
	config: DeviceConfig; // JSON 格式儲存，根據 type_code 解析
	created_at?: string;
	updated_at?: string;
	// 關聯資料（從 JOIN 查詢中獲取）
	model_name?: string;
	/** 型號分類（由後端 devices list join device_models 帶出） */
	model_category_code?: string | null;
	type_name?: string;
	/** 單筆查詢（GET /devices/:id）時附帶的型號詳情 */
	model?: {
		id: number;
		name?: string;
		port?: number | null;
		category_code?: string | null;
		config?: SensorDeviceModelConfig | Record<string, unknown>;
	};
}

// 創建設備資料
export interface CreateDeviceData {
	name: string;
	type_code?: DeviceTypeCode;
	model_id: number; // 必填：設備型號 ID
	description?: string;
	enabled?: boolean;
	config: DeviceConfig;
}

// 更新設備資料
export interface UpdateDeviceData {
	name?: string;
	type_code?: DeviceTypeCode;
	model_id?: number; // 可選，但如果提供則必須是有效的 ID（不能為 0 或 null）
	description?: string;
	enabled?: boolean;
	config?: Partial<DeviceConfig>;
}

// 創建設備型號資料
export interface CreateDeviceModelData {
	name: string;
	type_code: DeviceTypeCode;
	category_code?: string | null;
	port?: number | null; // 端口號（選填，留空則不設）
	unit_id?: number | null; // Unit ID（選填，1-255）
	description?: string;
	config?: Record<string, any>;
}

// 更新設備型號資料
export interface UpdateDeviceModelData {
	name?: string;
	type_code?: DeviceTypeCode;
	category_code?: string | null;
	port?: number | null; // 端口號（選填）
	unit_id?: number | null; // Unit ID（選填，1-255）
	description?: string;
	config?: Record<string, any>;
}
