import { LICENSE_FEATURE_KEYS, getFeatureQuotaKind, type LicenseState } from "~/types/license"
import {
	formatPoolMaxText,
	formatQuotaMaxText,
	formatQuotaUsedText,
	isPoolFull,
	isPoolOverLimit,
	isQuotaFull,
	isQuotaOverLimit,
} from "~/utils/licenseFormat"

/** 授權總覽「配額詳情」的檢視模型（純函式；YSOP／YSOS 共用同一份邏輯，標籤由呼叫端注入） */

export type QuotaStatusKind = "muted" | "rose" | "amber" | "emerald"

export type QuotaStatus = { text: string; kind: QuotaStatusKind }

export type PoolGrantSource = { id: string; roleLabel: string; maxText: string }

export type PoolSummary = {
	licensed: boolean
	usedPoints: number
	/** null＝不限 */
	maxPoints: number | null
	/** null＝不限（或未授權） */
	remainingPoints: number | null
	/** 0–100；不限或未授權為 null */
	usedPercent: number | null
	usedText: string
	limitText: string
	status: QuotaStatus
	/** 各 LK 授予的池上限（加總即有效上限） */
	grants: PoolGrantSource[]
}

/** 共用點數池成員（用量為點；無個別上限） */
export type PoolMemberRow = {
	key: string
	label: string
	licensed: boolean
	usedPoints: number
	usedText: string
	/** 佔池已用量比例（0–100）；池無用量時為 0 */
	sharePercent: number
	status: QuotaStatus
}

/** 以「台」計的模組（電梯另帶樓層 DI 點，點數計入池） */
export type DeviceQuotaRow = {
	key: string
	label: string
	licensed: boolean
	usedText: string
	maxText: string
	status: QuotaStatus
}

export type LicenseQuotaOverview = {
	pool: PoolSummary
	poolMembers: PoolMemberRow[]
	deviceModules: DeviceQuotaRow[]
}

/** 電梯樓層偵測 DI 點（計入共用池）在池成員表中的列 key */
export const ELEVATOR_FLOOR_DI_ROW_KEY = "elevator_floor_di"

const STATUS_UNLICENSED: QuotaStatus = { text: "未授權", kind: "muted" }
const STATUS_NORMAL: QuotaStatus = { text: "正常", kind: "emerald" }
const STATUS_FULL: QuotaStatus = { text: "已滿", kind: "amber" }
const STATUS_OVER: QuotaStatus = { text: "已超額", kind: "rose" }

const pickStatus = (over: boolean, full: boolean): QuotaStatus => {
	if (over) return STATUS_OVER
	if (full) return STATUS_FULL
	return STATUS_NORMAL
}

const ROLE_LABELS = { main: "主 LK", extension: "副 LK" } as const

const buildPoolGrants = (license: LicenseState): PoolGrantSource[] => {
	let extensionIndex = 0
	const grants: PoolGrantSource[] = []
	;(license.licenseEntitlements ?? []).forEach((entry, index) => {
		const isMain = entry.role === "main"
		if (!isMain) extensionIndex += 1
		const maxPoints = entry.quotas?.points_pool?.maxPoints
		if (maxPoints == null) return
		grants.push({
			id: `${entry.role}-${index}`,
			roleLabel: isMain ? ROLE_LABELS.main : `${ROLE_LABELS.extension} ${extensionIndex}`,
			maxText: formatPoolMaxText(maxPoints),
		})
	})
	return grants
}

const calcPercent = (used: number, total: number) => {
	if (total <= 0) return 0
	return Math.min(100, Math.round((used / total) * 100))
}

export const buildLicenseQuotaOverview = (
	license: LicenseState,
	getLabel: (key: string) => string,
): LicenseQuotaOverview => {
	const limits = license.limits ?? {}
	const usage = license.usage ?? {}
	const enabled = new Set<string>(license.features ?? [])
	const units = license.quotaUnits

	// 只要有任一「點」模組（池成員或電梯）被授權，共用點數池即生效
	const poolLicensed = LICENSE_FEATURE_KEYS.some(
		(key) => enabled.has(key) && getFeatureQuotaKind(units, key) !== "devices",
	)
	const usedPoints = Math.max(0, license.pointPool?.usedPoints ?? 0)
	const maxPoints = license.pointPool?.maxPoints ?? null
	const poolOver = poolLicensed && isPoolOverLimit(usedPoints, maxPoints)
	const poolFull = poolLicensed && isPoolFull(usedPoints, maxPoints)
	const limitedMaxPoints = poolLicensed ? maxPoints : null

	const pool: PoolSummary = {
		licensed: poolLicensed,
		usedPoints,
		maxPoints,
		remainingPoints: limitedMaxPoints == null ? null : Math.max(0, limitedMaxPoints - usedPoints),
		// 上限為 0＝不允許任何點，進度條視為全滿
		usedPercent:
			limitedMaxPoints == null
				? null
				: limitedMaxPoints <= 0
					? 100
					: calcPercent(usedPoints, limitedMaxPoints),
		usedText: `${usedPoints} 點`,
		limitText: poolLicensed ? formatPoolMaxText(maxPoints) : "-",
		status: poolLicensed ? pickStatus(poolOver, poolFull) : STATUS_UNLICENSED,
		grants: buildPoolGrants(license),
	}

	const poolMemberStatus = (licensed: boolean): QuotaStatus =>
		licensed ? pickStatus(poolOver, poolFull) : STATUS_UNLICENSED

	const poolMembers: PoolMemberRow[] = []
	const deviceModules: DeviceQuotaRow[] = []

	for (const key of LICENSE_FEATURE_KEYS) {
		const label = getLabel(key)
		const licensed = enabled.has(key)
		const kind = getFeatureQuotaKind(units, key)
		const usedRaw = usage[key]?.usedDevices ?? 0
		const elevatorPoints = usage[key]?.usedPoints

		if (kind === "pool") {
			const used = Math.max(0, usedRaw)
			poolMembers.push({
				key,
				label,
				licensed,
				usedPoints: used,
				usedText: formatQuotaUsedText(kind, used),
				sharePercent: calcPercent(used, usedPoints),
				status: poolMemberStatus(licensed),
			})
			continue
		}

		const maxDevices = limits[key]?.maxDevices
		const status: QuotaStatus = licensed
			? pickStatus(
					isQuotaOverLimit(kind, usedRaw, maxDevices),
					isQuotaFull(kind, usedRaw, maxDevices),
				)
			: STATUS_UNLICENSED
		deviceModules.push({
			key,
			label,
			licensed,
			usedText: formatQuotaUsedText(kind, usedRaw, elevatorPoints),
			// 未授權時上限無意義（避免顯示成「0 台」誤導）
			maxText: licensed ? formatQuotaMaxText(kind, maxDevices) : "-",
			status,
		})

		if (kind === "elevator") {
			const used = Math.max(0, elevatorPoints ?? 0)
			poolMembers.push({
				key: ELEVATOR_FLOOR_DI_ROW_KEY,
				label: `${label}（樓層偵測 DI）`,
				licensed,
				usedPoints: used,
				usedText: formatQuotaUsedText("pool", used),
				sharePercent: calcPercent(used, usedPoints),
				status: poolMemberStatus(licensed),
			})
		}
	}

	return { pool, poolMembers, deviceModules }
}
