/** 授權控管：對齊後端 `getActiveFeatureKeys()`／FEATURE_KEYS_CENTRAL（gate 全量；與 deployment profile 無關） */
export type FeatureKey =
	| "people_counting"
	| "roll_call"
	| "elevator"
	| "lighting"
	| "hvac"
	| "air_circulation"
	| "drainage"
	| "power"
	| "energy"
	| "fire"
	| "emergency_rescue"
	| "smoke_alarm"
	| "environment"
	| "surveillance"
	| "vehicle_access"
	| "multimedia"
	| "intercom"
	| "security"

export const LICENSE_FEATURE_KEYS: readonly FeatureKey[] = [
	"people_counting",
	"roll_call",
	"elevator",
	"lighting",
	"hvac",
	"air_circulation",
	"drainage",
	"power",
	"energy",
	"fire",
	"emergency_rescue",
	"smoke_alarm",
	"environment",
	"surveillance",
	"vehicle_access",
	"multimedia",
	"intercom",
	"security",
]

/** 授權頁／配額列表顯示名（與 LICENSE_FEATURE_KEYS 對齊） */
export const FEATURE_KEY_LABELS: Record<FeatureKey, string> = {
	people_counting: "門禁管理",
	roll_call: "時段簽到",
	elevator: "電梯管理",
	lighting: "照明系統",
	hvac: "空調系統",
	air_circulation: "空氣循環",
	drainage: "排水系統",
	power: "電力系統",
	energy: "能源管理",
	fire: "消防系統",
	emergency_rescue: "緊急求救",
	smoke_alarm: "煙霧警報",
	environment: "環境品質",
	surveillance: "影像監控",
	vehicle_access: "車輛進出",
	multimedia: "多媒體資訊",
	intercom: "對講系統",
	security: "保全系統",
}

export const getFeatureKeyLabel = (key: FeatureKey | string): string =>
	FEATURE_KEY_LABELS[key as FeatureKey] ?? String(key)

/** 額度單位由後端 `GET /api/license` 的 `quotaUnits` 提供（SSOT：後端 licenseQuotaCatalog） */
export type LicenseQuotaUnit = "devices" | "pool" | "elevator"

export type LicenseQuotaUnits = Partial<Record<FeatureKey, LicenseQuotaUnit>>

export const getFeatureQuotaKind = (
	units: LicenseQuotaUnits | undefined,
	key: FeatureKey | string
): LicenseQuotaUnit => units?.[key as FeatureKey] ?? "devices"

export type LicenseEntitlementRole = "main" | "extension"

/** 共用點數池授予（保留 quota 鍵 points_pool；僅 maxPoints，未設定＝不限） */
export type LicensePointPoolGrant = { maxPoints?: number }

/** quotas 物件：各模組台數上限＋共用點數池授予 */
export type LicenseQuotaMap = Partial<Record<FeatureKey, LicenseQuotaEntry>> & { points_pool?: LicensePointPoolGrant }

export type LicenseQuotaEntry = {
	maxDevices?: number
}

/** 實際生效的上限（含「未設定」預設，例如多媒體為 0）；null＝不限 */
export type LicenseLimitEntry = {
	maxDevices: number | null
}

export type LicenseUsageEntry = {
	usedDevices: number
	usedPoints?: number
}

export type LicenseEntitlementEntry = {
	/** 非 admin 去敏為 null */
	licenseKey: string | null
	role: LicenseEntitlementRole
	features: FeatureKey[]
	quotas?: LicenseQuotaMap
}

export type LicenseState = {
	runtimeSync: "applied" | "pending"
	features: FeatureKey[]
	/** 預留：買斷制目前後端固定 `false` */
	expired: boolean
	canActivate: boolean
	quotas?: LicenseQuotaMap
	quotaUnits?: LicenseQuotaUnits
	limits?: Partial<Record<FeatureKey, LicenseLimitEntry>>
	usage?: Partial<Record<FeatureKey, LicenseUsageEntry>>
	/** 共用點數池：上限（null＝不限）與全域已用點數 */
	pointPool?: { maxPoints: number | null, usedPoints: number }
	serialNumber?: string | null
	licenseKey?: string | null
	activationMethod?: string | null
	deviceFingerprint?: string | null
	extensionKeys?: string[]
	licenseEntitlements?: LicenseEntitlementEntry[]
}
