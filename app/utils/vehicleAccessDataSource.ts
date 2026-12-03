import type { UnifiedLocation } from "~/types/location";
import type { VehicleAccessDataSource } from "~/types/vehicleAccess";

const isYscpStored = (raw: VehicleAccessDataSource | string | undefined) =>
	raw !== "isapi_camera";

export const shouldHideVehicleAccessWhenYscpOff = (
	raw: VehicleAccessDataSource | string | undefined,
	yscpEnabled: boolean
) => !yscpEnabled && isYscpStored(raw);

/** 區域 PUT merge：YSCP 關閉時省略隱藏車輛地點（勿送回後端重驗） */
export const shouldOmitVehicleAccessLocationFromZoneSave = (
	loc: Pick<UnifiedLocation, "systems">,
	yscpEnabled: boolean
): boolean => {
	const va = loc.systems?.find((s) => s.systemType === "vehicle_access");
	if (!va) return false;
	const src = (va.config as { dataSource?: string } | undefined)?.dataSource;
	return shouldHideVehicleAccessWhenYscpOff(src, yscpEnabled);
};

export const isVehicleAccessLocationVisible = (
	raw: VehicleAccessDataSource | string | undefined,
	yscpEnabled: boolean
) => !shouldHideVehicleAccessWhenYscpOff(raw, yscpEnabled);

export const storedVehicleAccessDataSource = (
	raw: VehicleAccessDataSource | string | undefined
): VehicleAccessDataSource => (raw === "isapi_camera" ? "isapi_camera" : "yscp");

export const filterVehicleAccessZoneLocations = <T extends { dataSource?: string }>(
	locations: T[],
	yscpEnabled: boolean
) =>
	locations
		.map((location, locationIndex) => ({ location, locationIndex }))
		.filter(({ location }) => isVehicleAccessLocationVisible(location.dataSource, yscpEnabled));

/** 區域儲存：YSCP 關閉時不送出 yscp 地點（避免觸發後端驗證／覆寫） */
export const filterVehicleAccessLocationsForSave = <T extends { dataSource?: string }>(
	locations: T[],
	yscpEnabled: boolean
): T[] =>
	filterVehicleAccessZoneLocations(locations, yscpEnabled).map(({ location }) => location);

export const resolveVehicleAccessDataSource = (
	raw: VehicleAccessDataSource | string | undefined,
	yscpEnabled: boolean
): VehicleAccessDataSource => {
	if (raw === "yscp" && !yscpEnabled) return "isapi_camera";
	if (raw === "isapi_camera" || raw === "yscp") return raw;
	return yscpEnabled ? "yscp" : "isapi_camera";
};
