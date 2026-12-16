import type {
	Device,
	DeviceModel,
	CreateDeviceData,
	UpdateDeviceData,
	CreateDeviceModelData,
	UpdateDeviceModelData,
	DeviceTypeCode,
	DeviceStreamStartResponse,
	DeviceStreamStatusResponse,
	DeviceConnectivitySnapshotResponse
} from "~/types/device";
import { useApiBase } from "~/composables/core/useApiBase";
import { buildPaginationParams, buildPathWithQuery, mergeQueryParams } from "~/utils/apiUtils";

const MODELS_CACHE_TTL_MS = 60_000;

const getModelsCacheKey = (params?: { type_code?: DeviceTypeCode; category_code?: string }) =>
	`${params?.type_code ?? ""}|${params?.category_code ?? ""}`;

export const useDeviceApi = () => {
	const { request } = useApiBase();
	const modelsCacheGeneration = useState("device-models-cache-generation", () => 0);
	const modelsCache = useState<Record<string, { at: number; models: DeviceModel[] }>>(
		"device_models_api_cache",
		() => ({})
	);
	const invalidateModelsCache = () => {
		modelsCacheGeneration.value += 1;
		modelsCache.value = {};
	};

	return {
		modelsCacheGeneration,
		invalidateModelsCache,

		// 建立設備
		createDevice: (data: CreateDeviceData) => {
			return request<{ message: string; device: Device }>("/devices", {
				method: "POST",
				body: JSON.stringify(data)
			});
		},

		// 取得設備列表（支援按類型、群組篩選）
		getDevices: async (params?: {
			type_code?: DeviceTypeCode;
			group?: string;
			enabled?: boolean;
			limit?: number;
			offset?: number;
			orderBy?: string;
			order?: "asc" | "desc";
		}) => {
			// 構建篩選參數
			const filterParams: Record<string, unknown> = {};
			if (params?.type_code) filterParams.type_code = params.type_code;
			if (params?.group != null && params.group !== "") filterParams.group = params.group;
			if (params?.enabled !== undefined) filterParams.enabled = params.enabled;

			// 構建分頁參數
			const paginationParams = buildPaginationParams({
				limit: params?.limit,
				offset: params?.offset,
				orderBy: params?.orderBy,
				order: params?.order
			});

			// 合併參數
			const allParams = mergeQueryParams(filterParams, paginationParams);

			const path = buildPathWithQuery("/devices", allParams);
			return request<{ devices: Device[]; total: number; limit: number; offset: number }>(path);
		},

		// 取得攝影機群組列表（供篩選下拉）
		getCameraGroups: () => {
			return request<{ groups: string[] }>(
				buildPathWithQuery("/devices/groups", { type_code: "camera" })
			);
		},

		// 取得單一設備
		getDevice: (id: number) => {
			return request<{ device: Device }>(`/devices/${id}`);
		},

		// 取得設備連線狀態快照（不落 DB）
		getDeviceConnectivity: (params?: { type_code?: DeviceTypeCode; device_ids?: number[] }) => {
			const filterParams: Record<string, unknown> = {};
			if (params?.type_code) filterParams.type_code = params.type_code;
			if (params?.device_ids && params.device_ids.length > 0) {
				// 固定排序，避免 watch 造成的 URL 抖動/重複請求
				filterParams.device_ids = [...params.device_ids].sort((a, b) => a - b).join(",");
			}
			const path = buildPathWithQuery("/devices/connectivity", filterParams);
			// 連線探測可能需要比一般 API 更久（例如同頁多台設備分批探測）
			return request<DeviceConnectivitySnapshotResponse>(path, { timeout: 20000 });
		},

		// 啟動攝影機串流（MediaMTX path），回傳 webrtcUrl；火災檢測可傳 variant=thermal
		startStream: (id: number, options?: { variant?: "visible" | "thermal" }) => {
			const q =
				options?.variant === "thermal" ? "?variant=thermal" : "";
			return request<DeviceStreamStartResponse>(`/devices/${id}/stream/start${q}`, {
				method: "POST"
			});
		},

		// 停止攝影機串流
		stopStream: (id: number, options?: { variant?: "visible" | "thermal" }) => {
			const q =
				options?.variant === "thermal" ? "?variant=thermal" : "";
			return request<{ message?: string }>(`/devices/${id}/stream/stop${q}`, {
				method: "POST"
			});
		},

		// 查詢攝影機串流狀態
		getStreamStatus: (id: number, options?: { variant?: "visible" | "thermal" }) => {
			const q =
				options?.variant === "thermal" ? "?variant=thermal" : "";
			return request<DeviceStreamStatusResponse>(`/devices/${id}/stream/status${q}`);
		},

		// 更新設備
		updateDevice: (id: number, data: UpdateDeviceData) => {
			return request<{ message: string; device: Device }>(`/devices/${id}`, {
				method: "PUT",
				body: JSON.stringify(data)
			});
		},

		// 刪除設備
		deleteDevice: (id: number) => {
			return request<{ message: string }>(`/devices/${id}`, {
				method: "DELETE"
			});
		},

		// 取得所有設備型號（支援按類型/分類篩選）
		getDeviceModels: async (params?: { type_code?: DeviceTypeCode; category_code?: string; _t?: string }) => {
			const force = Boolean(params?._t);
			const cacheKey = getModelsCacheKey(params);
			if (!force) {
				const hit = modelsCache.value[cacheKey];
				if (hit && Date.now() - hit.at < MODELS_CACHE_TTL_MS) {
					return { device_models: hit.models };
				}
			}

			const filterParams: Record<string, unknown> = {};
			if (params?.type_code) filterParams.type_code = params.type_code;
			if (params?.category_code) filterParams.category_code = params.category_code;
			if (params?._t) filterParams._t = params._t; // 時間戳用於強制刷新

			const path = buildPathWithQuery("/devices/models", filterParams);
			const result = await request<{ device_models: DeviceModel[] }>(path);
			if (!force) {
				modelsCache.value = {
					...modelsCache.value,
					[cacheKey]: { at: Date.now(), models: result.device_models },
				};
			}
			return result;
		},

		// 取得單一設備型號
		getDeviceModel: (id: number) => {
			return request<{ device_model: DeviceModel }>(`/devices/models/${id}`);
		},

		// 建立設備型號（管理員）
		createDeviceModel: (data: CreateDeviceModelData) => {
			return request<{ message: string; device_model: DeviceModel }>("/devices/models", {
				method: "POST",
				body: JSON.stringify(data)
			});
		},

		// 更新設備型號（管理員）
		updateDeviceModel: (id: number, data: UpdateDeviceModelData) => {
			return request<{ message: string; device_model: DeviceModel }>(`/devices/models/${id}`, {
				method: "PUT",
				body: JSON.stringify(data)
			});
		},

		// 刪除設備型號（管理員）
		deleteDeviceModel: (id: number) => {
			return request<{ message: string }>(`/devices/models/${id}`, {
				method: "DELETE"
			});
		}
	};
};
