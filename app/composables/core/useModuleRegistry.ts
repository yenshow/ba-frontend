import { useApiBase } from "~/composables/core/useApiBase";
import { LICENSE_FEATURE_KEYS, type FeatureKey } from "~/types/license";
import type { SystemModule } from "~/types/system";
import { logger } from "~/utils/logger";

const MODULE_CATEGORY_ORDER = [
	"core",
	"access-control",
	"security",
] as const satisfies readonly SystemModule["category"][];

const CONSTRUCTION_SITE_FEATURE_KEYS = new Set<string>([
	"people_counting",
	"roll_call",
	"environment",
	"surveillance",
	"vehicle_access",
]);

type ModuleRegistryItem = {
	id?: number;
	routePrefix: string;
	featureKey: string | null;
	permissionCode: string | null;
	category: string;
	name?: string;
	icon?: string;
	description?: string;
	enabled?: boolean;
};

type ModuleRegistryServerFeatures = {
	enableYscpPeopleCounting?: boolean;
	enableYscpVehicleAccess?: boolean;
};

type ModuleRegistryPayload = {
	profile: "central" | "construction";
	modules: ModuleRegistryItem[];
	serverFeatures?: ModuleRegistryServerFeatures;
};

const LICENSE_FEATURE_KEY_SET = new Set<string>(LICENSE_FEATURE_KEYS as readonly string[]);
const moduleRegistryLogger = logger.createLogger("module-registry");

const registryFetches = new WeakMap<ReturnType<typeof useNuxtApp>, Promise<ModuleRegistryPayload | null>>()

/** Construction 前端展示名（與 central profileNames 無關；避免後端 profile 錯設時底欄顯示「門禁管理」） */
const CONSTRUCTION_MODULE_DISPLAY_NAMES: Record<string, string> = {
	"/access-control/people-counting": "人流統計",
	"/access-control/roll-call": "時段簽到",
};

const isConstructionVisibleModule = (m: ModuleRegistryItem) => {
	if (m.routePrefix === "/core/area-point-map") return false;
	if (m.category === "core") return true;
	return m.featureKey != null && CONSTRUCTION_SITE_FEATURE_KEYS.has(m.featureKey);
};

const normalizeRegistryForConstructionApp = (payload: ModuleRegistryPayload): ModuleRegistryPayload => {
	const filteredModules = (payload.modules || [])
		.filter(isConstructionVisibleModule)
		.map((m) => {
			const displayName = CONSTRUCTION_MODULE_DISPLAY_NAMES[m.routePrefix];
			return displayName ? { ...m, name: displayName } : m;
		});
	return {
		profile: "construction",
		modules: filteredModules,
		serverFeatures: payload.serverFeatures,
	};
};

const toEntries = (modules: ModuleRegistryItem[]) =>
	modules
		.filter((m) => typeof m.routePrefix === "string" && m.routePrefix !== "")
		.map((m) => ({ ...m, routePrefix: String(m.routePrefix) }))
		.sort((a, b) => b.routePrefix.length - a.routePrefix.length);

const toSystemModule = (m: ModuleRegistryItem): SystemModule => ({
	id: Number(m.id),
	name: String(m.name || ""),
	icon: String(m.icon || ""),
	route: String(m.routePrefix || ""),
	category: m.category as SystemModule["category"],
	description: m.description || undefined,
	enabled: m.enabled,
	permissionCode: m.permissionCode || undefined,
});

export const useModuleRegistry = () => {
	const nuxtApp = useNuxtApp();
	const { request } = useApiBase();

	const registry = useState<ModuleRegistryPayload | null>("module_registry", () => null);
	const isLoading = useState<boolean>("module_registry_loading", () => false);
	const lastLoadedAt = useState<number>("module_registry_last_loaded_at", () => 0);

	const ensureLoaded = async (options: { force?: boolean } = {}) => {
		const force = options.force === true;
		if (!force && registry.value && Date.now() - lastLoadedAt.value < 60_000) return registry.value;
		const inFlight = registryFetches.get(nuxtApp);
		if (inFlight) return inFlight;

		const pending = (async () => {
			isLoading.value = true;
			try {
				const res = await request<ModuleRegistryPayload>("/modules/registry", { method: "GET" });
				registry.value = normalizeRegistryForConstructionApp(res);
				lastLoadedAt.value = Date.now();
				return registry.value;
			} catch {
				return registry.value;
			} finally {
				isLoading.value = false;
				registryFetches.delete(nuxtApp);
			}
		})();

		registryFetches.set(nuxtApp, pending);
		return pending;
	};

	const getModuleByRoute = (routePath: string): ModuleRegistryItem | null => {
		const r = registry.value;
		if (!r?.modules?.length) return null;
		if (!routePath || typeof routePath !== "string") return null;

		for (const m of toEntries(r.modules)) {
			if (routePath === m.routePrefix || routePath.startsWith(m.routePrefix + "/")) return m;
		}
		return null;
	};

	const getPermissionCodeByRoute = (routePath: string): string | null => {
		const m = getModuleByRoute(routePath);
		return m?.permissionCode ?? null;
	};

	const getFeatureKeyByRoute = (routePath: string): FeatureKey | null => {
		const m = getModuleByRoute(routePath);
		const rawKey = m?.featureKey ?? null;
		if (!rawKey) return null;
		if (!LICENSE_FEATURE_KEY_SET.has(rawKey)) {
			moduleRegistryLogger.warn("偵測到未知 feature key（已忽略）", {
				routePath,
				featureKey: rawKey,
				routePrefix: m?.routePrefix
			});
			return null;
		}
		return rawKey as FeatureKey;
	};

	const modules = computed<SystemModule[]>(() => {
		const list = registry.value?.modules ?? [];
		return list
			.map(toSystemModule)
			.filter((m) => !!m.route && !!m.icon && m.enabled !== false);
	});

	const getAllModules = () => modules.value;

	const getModulesByCategory = (category: SystemModule["category"] | "all" = "all") => {
		if (category === "all") return modules.value;
		return modules.value.filter((m) => m.category === category);
	};

	const getUiModuleByRoute = (routePath: string) =>
		modules.value.find((m) => m.route === routePath) ?? undefined;

	const categoryOrder = MODULE_CATEGORY_ORDER;

	const enableYscpPeopleCounting = computed(
		() => registry.value?.serverFeatures?.enableYscpPeopleCounting ?? false
	);

	const enableYscpVehicleAccess = computed(
		() => registry.value?.serverFeatures?.enableYscpVehicleAccess ?? false
	);

	return {
		registry: readonly(registry),
		isLoading: readonly(isLoading),
		enableYscpPeopleCounting: readonly(enableYscpPeopleCounting),
		enableYscpVehicleAccess: readonly(enableYscpVehicleAccess),
		ensureLoaded,
		getPermissionCodeByRoute,
		getFeatureKeyByRoute,
		modules: readonly(modules),
		getAllModules,
		getModulesByCategory,
		getUiModuleByRoute,
		categoryOrder,
	};
};
