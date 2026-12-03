import type { AccessControlDeviceConfig, Device } from "~/types/device"

export const SOYAL_LINK_CATEGORY = "soyal_701"

/** 是否為 701ServerSQL／SOYAL TCP-Link 主機（虛擬站號；不建子設備） */
export const isSoyalLinkDevice = (
	deviceOrConfig:
		| Pick<AccessControlDeviceConfig, "is_soyal_link">
		| Pick<Device, "model_category_code" | "config">
		| null
		| undefined
): boolean => {
	if (!deviceOrConfig) return false
	if (
		"is_soyal_link" in deviceOrConfig &&
		deviceOrConfig.is_soyal_link === true
	) {
		return true
	}
	const cfg = "config" in deviceOrConfig ? deviceOrConfig.config : null
	if (
		cfg &&
		typeof cfg === "object" &&
		(cfg as AccessControlDeviceConfig).is_soyal_link === true
	) {
		return true
	}
	if ("model_category_code" in deviceOrConfig) {
		return (
			String(deviceOrConfig.model_category_code || "")
				.trim()
				.toLowerCase() === SOYAL_LINK_CATEGORY
		)
	}
	return false
}

export const isSoyalLinkCategory = (categoryCode: string | null | undefined) =>
	String(categoryCode || "")
		.trim()
		.toLowerCase() === SOYAL_LINK_CATEGORY

/** 地點／設備表單：Area 0–15（對齊後端 soyalConfig） */
export const normalizeSoyalArea = (value: unknown, fallback = 0): number => {
	const n = Number(value)
	if (!Number.isFinite(n) || n < 0) return fallback
	return Math.min(15, Math.trunc(n))
}

/** 站號 ≥ 1（缺省／0 回落 1，避免表單載入後驗證失敗） */
export const normalizeSoyalNode = (value: unknown, fallback = 1): number => {
	const n = Number(value)
	if (!Number.isFinite(n) || n < 1) return fallback
	return Math.trunc(n)
}

export const normalizeSoyalDoor = (value: unknown, fallback = 1): number => {
	const n = Number(value)
	if (!Number.isFinite(n) || n < 1) return fallback
	return Math.trunc(n)
}

export const normalizeSoyalIoBank = (value: unknown): "Main" | "WG" =>
	String(value || "Main").toUpperCase() === "WG" ? "WG" : "Main"
