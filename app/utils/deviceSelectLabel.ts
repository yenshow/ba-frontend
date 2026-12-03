import type { Device } from "~/types/device";

/** 地點／表單設備顯示名（開發環境選單另以 enabled=true 過濾；殘留停用機會標註） */
export const formatDeviceSelectLabel = (
	device: Pick<Device, "id" | "name" | "enabled">,
	fallbackPrefix = "設備",
): string => {
	const base =
		String(device.name || "").trim() || `${fallbackPrefix} ${device.id}`;
	return device.enabled === false ? `${base}（已停用）` : base;
};
