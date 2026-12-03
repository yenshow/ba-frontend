import type { Device } from "~/types/device"
import { isSoyalLinkDevice } from "~/utils/soyalLinkDevice"

/**
 * 地點表單門禁勾選清單：
 * - 一般啟用中門禁機可選
 * - 停用／701 主機僅在「目前已綁定」時保留，方便取消殘留（不可新勾）
 */
export const filterAccessControlDevicesForLocationSelect = (
	devices: readonly Device[] | null | undefined,
	selectedIds: readonly number[],
	options?: { excludeSoyalLink?: boolean }
): Device[] => {
	const selected = new Set(
		selectedIds
			.map((id) => Number(id))
			.filter((id) => Number.isFinite(id) && id > 0)
	)
	const excludeSoyal = options?.excludeSoyalLink === true
	return (devices || []).filter((device) => {
		const isSelected = device.id != null && selected.has(Number(device.id))
		if (excludeSoyal && isSoyalLinkDevice(device)) return isSelected
		if (device.enabled !== false) return true
		return isSelected
	})
}
