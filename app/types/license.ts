/**
 * Construction 導覽／型別子集（僅 UI 使用的 5 鍵）。
 * 後端 Feature Gate 仍為 central 全量 18 鍵；UI 子集 ≠ gate 子集。
 */
export type FeatureKey =
	| "people_counting"
	| "roll_call"
	| "environment"
	| "surveillance"
	| "vehicle_access";

export const LICENSE_FEATURE_KEYS: readonly FeatureKey[] = [
	"people_counting",
	"roll_call",
	"environment",
	"surveillance",
	"vehicle_access"
];

/** 額度單位由後端 `GET /api/license` 的 `quotaUnits` 提供（SSOT：後端 licenseQuotaCatalog） */
export type LicenseQuotaUnit = "devices" | "pool" | "elevator";

export type LicenseQuotaUnits = Partial<Record<FeatureKey, LicenseQuotaUnit>>;

export const getFeatureQuotaKind = (
	units: LicenseQuotaUnits | undefined,
	key: FeatureKey | string
): LicenseQuotaUnit => units?.[key as FeatureKey] ?? "devices";

export type LicenseEntitlementRole = "main" | "extension";

/** 共用點數池授予（保留 quota 鍵 points_pool；僅 maxPoints，未設定＝不限） */
export type LicensePointPoolGrant = { maxPoints?: number };

/** quotas 物件：各模組台數上限＋共用點數池授予 */
export type LicenseQuotaMap = Partial<Record<FeatureKey, LicenseQuotaEntry>> & { points_pool?: LicensePointPoolGrant };

export type LicenseQuotaEntry = {
	maxDevices?: number;
};

/** 實際生效的上限（含「未設定」預設，例如多媒體為 0）；null＝不限 */
export type LicenseLimitEntry = {
	maxDevices: number | null;
};

export type LicenseUsageEntry = {
	usedDevices: number;
	usedPoints?: number;
};

export type LicenseEntitlementEntry = {
	/** 非 admin 去敏為 null */
	licenseKey: string | null;
	role: LicenseEntitlementRole;
	features: FeatureKey[];
	quotas?: LicenseQuotaMap;
};

export type LicenseState = {
	runtimeSync: "applied" | "pending"
	features: FeatureKey[];
	/** 預留：買斷制目前後端固定 `false` */
	expired: boolean;
	canActivate: boolean;
	quotas?: LicenseQuotaMap;
	quotaUnits?: LicenseQuotaUnits;
	limits?: Partial<Record<FeatureKey, LicenseLimitEntry>>;
	usage?: Partial<Record<FeatureKey, LicenseUsageEntry>>;
	/** 共用點數池：上限（null＝不限）與全域已用點數 */
	pointPool?: { maxPoints: number | null, usedPoints: number };
	serialNumber?: string | null;
	licenseKey?: string | null;
	activationMethod?: string | null;
	deviceFingerprint?: string | null;
	extensionKeys?: string[];
	licenseEntitlements?: LicenseEntitlementEntry[];
};
