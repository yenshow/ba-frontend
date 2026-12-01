import type { UnifiedZone, UnifiedLocation, SystemType, LocationSystem, UnifiedLocationInput } from "~/types/location";
import { useApiBase } from "~/composables/core/useApiBase";
import { buildPathWithQuery } from "~/utils/apiUtils";
import type { Device } from "~/types/device";
import type { RollCallZoneWriteMeta } from "~/types/rollCall";

type ZoneMutationResult = {
	merged: boolean;
	message: string;
	zone: UnifiedZone;
	rollCall?: RollCallZoneWriteMeta;
};

/** 區域儲存預設逾時（高於 useApiBase 5s；含設備下發的系統需更長） */
export const ZONE_MUTATION_TIMEOUT_MS: Partial<Record<SystemType, number>> = {
	people_counting: 60_000,
	vehicle_access: 60_000,
};

export const resolveZoneMutationTimeout = (systemType?: SystemType): number =>
	(systemType && ZONE_MUTATION_TIMEOUT_MS[systemType]) ?? 30_000;

/**
 * 統一地點管理 API（多系統架構）
 */
export const useLocationApi = () => {
	const { request } = useApiBase();

	/**
	 * 構建系統類型參數（輔助函數，避免重複邏輯）
	 */
	const buildSystemTypeParams = (systemType?: SystemType): Record<string, unknown> => {
		const params: Record<string, unknown> = {};
		if (systemType) {
			params.locationType = systemType; // 後端仍使用 locationType 參數名
		}
		return params;
	};

	return {
		/**
		 * people_counting（門禁來源）可同步地點 + 入口/出口門禁設備（含名稱）
		 * 用途：人員同步頁/人流統計共用，避免對 /locations/:id 做 N 次請求
		 */
		getPeopleCountingSyncableLocationsWithDevices: () => {
			return request<{
				locations: Array<{
					id: number;
					name: string;
					zone_name: string;
					entry_devices: Array<Pick<Device, "id" | "name">>;
					exit_devices: Array<Pick<Device, "id" | "name">>;
				}>;
			}>("/locations/people-counting/syncable-locations");
		},

		getVehicleAccessSyncableLocationsWithDevices: () => {
			return request<{
				locations: Array<{
					id: number;
					name: string;
					zone_name: string;
					entry_devices: Array<Pick<Device, "id" | "name">>;
					exit_devices: Array<Pick<Device, "id" | "name">>;
				}>;
			}>("/locations/vehicle-access/syncable-locations");
		},

		/**
		 * 取得區域列表
		 * @param systemType 可選：篩選特定系統類型的地點
		 */
		getZones: (systemType?: SystemType) => {
			const params = buildSystemTypeParams(systemType);
			const path = buildPathWithQuery("/locations/zones", params);
			return request<{ zones: UnifiedZone[] }>(path);
		},

		/**
		 * 取得單一區域
		 */
		getZone: (id: string, systemType?: SystemType) => {
			const params = buildSystemTypeParams(systemType);
			const path = buildPathWithQuery(`/locations/zones/${id}`, params);
			return request<{ zone: UnifiedZone }>(path);
		},

		/**
		 * 建立區域
		 */
		createZone: (
			data: {
				name: string;
				buildingId?: number;
				imageUrl?: string;
				description?: string;
				sortOrder?: number;
				locations?: UnifiedLocationInput[];
			},
			systemType?: SystemType,
			options?: { timeout?: number }
		) => {
			const params = buildSystemTypeParams(systemType);
			const path = buildPathWithQuery("/locations/zones", params);
			return request<ZoneMutationResult>(path, {
				method: "POST",
				body: JSON.stringify(data),
				timeout: options?.timeout ?? resolveZoneMutationTimeout(systemType),
			});
		},

		/**
		 * 更新區域
		 */
		updateZone: (
			id: string,
			data: {
				name?: string;
				buildingId?: number;
				imageUrl?: string;
				description?: string;
				sortOrder?: number;
				locations?: (UnifiedLocation | UnifiedLocationInput)[];
			},
			systemType?: SystemType,
			options?: { timeout?: number }
		) => {
			const params = buildSystemTypeParams(systemType);
			const path = buildPathWithQuery(`/locations/zones/${id}`, params);
			return request<ZoneMutationResult>(path, {
				method: "PUT",
				body: JSON.stringify(data),
				timeout: options?.timeout ?? resolveZoneMutationTimeout(systemType),
			});
		},

		/**
		 * 刪除區域（可選 locationType 供系統感知刪除時對齊模組 location.delete 權限）
		 */
		deleteZone: (id: string, systemType?: SystemType) => {
			const params = buildSystemTypeParams(systemType);
			const path = buildPathWithQuery(`/locations/zones/${id}`, params);
			return request<{ message: string }>(path, {
				method: "DELETE",
			});
		},

		/**
		 * 取得單一地點（含所有系統）
		 */
		getLocation: (id: string) => {
			return request<{ location: UnifiedLocation }>(`/locations/${id}`);
		},

		/**
		 * 建立地點（含系統）
		 */
		createLocation: (data: {
			zoneId: string;
			name: string;
			description?: string;
			systems?: Omit<LocationSystem, "id">[];
		}) => {
			return request<{ message: string; location: UnifiedLocation }>("/locations", {
				method: "POST",
				body: JSON.stringify(data)
			});
		},

		/**
		 * 更新地點（含系統）
		 */
		updateLocation: (
			id: string,
			data: {
				name?: string;
				description?: string;
				systems?: (LocationSystem | Omit<LocationSystem, "id">)[];
			},
			systemType?: SystemType
		) => {
			const params = buildSystemTypeParams(systemType);
			const path = buildPathWithQuery(`/locations/${id}`, params);
			return request<{ message: string; location: UnifiedLocation }>(path, {
				method: "PUT",
				body: JSON.stringify(data)
			});
		},

		/**
		 * 刪除地點（可選 locationType 對齊模組 location.delete）
		 */
		deleteLocation: (id: string, systemType?: SystemType) => {
			const params = buildSystemTypeParams(systemType);
			const path = buildPathWithQuery(`/locations/${id}`, params);
			return request<{ message: string }>(path, {
				method: "DELETE"
			});
		}
	};
};

