/** null／undefined／空字串＝未設定（不限），不可被 Number() 轉成 0 */
const toNonNegativeInt = (value: unknown) => {
	if (value == null || value === "") return null
	const n = Number(value)
	if (!Number.isFinite(n)) return null
	return Math.max(0, Math.floor(n))
}

/** devices＝台；pool＝共用點數池成員（用量為點、無個別上限）；elevator＝台數另計、點數走共用池 */
export type QuotaUnitKind = "devices" | "pool" | "elevator"

export const formatQuotaUsedText = (
	kind: QuotaUnitKind,
	usedRaw: unknown,
	usedPointsRaw?: unknown
) => {
	const used = toNonNegativeInt(usedRaw) ?? 0
	if (kind === "pool") return `${used} 點`
	if (kind === "elevator") {
		const pts = toNonNegativeInt(usedPointsRaw) ?? 0
		return `${used} 台 / ${pts} 點`
	}
	return `${used} 台`
}

export const formatQuotaMaxText = (kind: QuotaUnitKind, maxDevicesRaw: unknown) => {
	if (kind === "pool") return "共用點數池"
	const max = toNonNegativeInt(maxDevicesRaw)
	const devicesText = max == null ? "不限" : `${max} 台`
	return kind === "elevator" ? `${devicesText} / 共用點數池` : devicesText
}

/** 共用點數池上限文字；null＝不限 */
export const formatPoolMaxText = (maxPointsRaw: unknown) => {
	const max = toNonNegativeInt(maxPointsRaw)
	return max == null ? "不限" : `${max} 點`
}

/** 共用點數池剩餘點數；上限 null＝不限（回傳 null），超額時以 0 計 */
const getPoolRemainingPoints = (usedPointsRaw: unknown, maxPointsRaw: unknown) => {
	const max = toNonNegativeInt(maxPointsRaw)
	if (max == null) return null
	return Math.max(0, max - (toNonNegativeInt(usedPointsRaw) ?? 0))
}

/** 共用點數池上限＋剩餘文字，例如「100 點（剩餘 40 點）」；不限時為「不限」 */
export const formatPoolLimitWithRemaining = (usedPointsRaw: unknown, maxPointsRaw: unknown) => {
	const remaining = getPoolRemainingPoints(usedPointsRaw, maxPointsRaw)
	if (remaining == null) return formatPoolMaxText(maxPointsRaw)
	return `${formatPoolMaxText(maxPointsRaw)}（剩餘 ${remaining} 點）`
}

type QuotaCompare = (used: number, max: number) => boolean

const compareLimit = (compare: QuotaCompare, usedRaw: unknown, maxRaw: unknown) => {
	const max = toNonNegativeInt(maxRaw)
	if (max == null) return false
	return compare(toNonNegativeInt(usedRaw) ?? 0, max)
}

const isFull: QuotaCompare = (used, max) => used >= max
const isOver: QuotaCompare = (used, max) => used > max

/** 已滿：用量達到上限（used >= max）；上限為 null＝不限，不會滿。pool 成員無個別上限，狀態請看 isPoolFull */
export const isQuotaFull = (kind: QuotaUnitKind, usedRaw: unknown, maxDevicesRaw: unknown) =>
	kind !== "pool" && compareLimit(isFull, usedRaw, maxDevicesRaw)

/** 已超額：用量大於上限（used > max），例如降額後既有用量高於新上限 */
export const isQuotaOverLimit = (kind: QuotaUnitKind, usedRaw: unknown, maxDevicesRaw: unknown) =>
	kind !== "pool" && compareLimit(isOver, usedRaw, maxDevicesRaw)

export const isPoolFull = (usedPointsRaw: unknown, maxPointsRaw: unknown) =>
	compareLimit(isFull, usedPointsRaw, maxPointsRaw)

export const isPoolOverLimit = (usedPointsRaw: unknown, maxPointsRaw: unknown) =>
	compareLimit(isOver, usedPointsRaw, maxPointsRaw)