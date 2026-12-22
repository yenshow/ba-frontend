import type { FeatureKey, LicenseState } from "~/types/license";
import { useAuth } from "~/composables/core/useAuth";
import { useApiBase } from "~/composables/core/useApiBase";
import { ApiRequestError, isApiRateLimitError } from "~/utils/apiError";

const DEFAULT_LICENSE: LicenseState = {
	runtimeSync: "pending",
	features: [],
	expired: false,
	canActivate: false,
	quotas: {},
	quotaUnits: {},
	limits: {},
	usage: {},
	serialNumber: null,
	licenseKey: null,
	activationMethod: null,
	deviceFingerprint: null,
	extensionKeys: [],
	licenseEntitlements: []
};

type LicenseFetch = { token: string | null; owner: string | null; promise: Promise<LicenseState> }
const licenseFetches = new WeakMap<ReturnType<typeof useNuxtApp>, LicenseFetch>()

export const useLicense = () => {
	const nuxtApp = useNuxtApp();
	const { isAuthenticated, user } = useAuth();
	const { request } = useApiBase();
	const token = useState<string | null>("auth_token");

	const license = useState<LicenseState>("license_state", () => DEFAULT_LICENSE);
	const isLoading = useState<boolean>("license_is_loading", () => false);
	const lastLoadedAt = useState<number>("license_last_loaded_at", () => 0);
	const loadedFor = useState<string | null>("license_loaded_for", () => null);
	const owner = computed(() => user.value ? `${user.value.id}:${user.value.role}` : null);

	const setLicense = (next: LicenseState) => {
		license.value = next;
		lastLoadedAt.value = Date.now();
		loadedFor.value = owner.value;
	};

	const clearLicense = () => {
		license.value = DEFAULT_LICENSE;
		lastLoadedAt.value = 0;
		isLoading.value = false;
		loadedFor.value = null;
		licenseFetches.delete(nuxtApp);
	};

	const fetchLicense = async (options: { force?: boolean } = {}) => {
		if (!isAuthenticated.value) {
			clearLicense();
			return license.value;
		}
		const force = options.force === true;
		const requestToken = token.value;
		const requestOwner = owner.value;
		const inFlight = licenseFetches.get(nuxtApp);
		if (!force && inFlight && inFlight.token === requestToken && inFlight.owner === requestOwner) {
			return inFlight.promise;
		}
		if (loadedFor.value !== requestOwner) clearLicense();
		if (!force && Date.now() - lastLoadedAt.value < 15_000) return license.value;
		const stillCurrent = () =>
			token.value === requestToken && owner.value === requestOwner &&
			licenseFetches.get(nuxtApp)?.promise === pending;

		const pending: Promise<LicenseState> = (async () => {
			isLoading.value = true;
			try {
				const res = await request<LicenseState>("/license", force ? { cache: "no-store" } : undefined);
				if (stillCurrent()) setLicense(res);
				return license.value;
			} catch (error) {
				if (!stillCurrent() || (isApiRateLimitError(error) && lastLoadedAt.value > 0)) {
					return license.value;
				}
				throw error;
			} finally {
				if (licenseFetches.get(nuxtApp)?.promise === pending) {
					isLoading.value = false;
					licenseFetches.delete(nuxtApp);
				}
			}
		})();

		licenseFetches.set(nuxtApp, { token: requestToken, owner: requestOwner, promise: pending });
		return pending;
	};

	/** 鎖頭、路由守衛、首頁資料載入：一律依 GET /api/license（後端為 SSOT） */
	const isFeatureLicensed = (featureKey: FeatureKey) => {
		if (!isLoaded.value || license.value.expired) return false;
		return license.value.features.includes(featureKey);
	};

	const hasFeature = isFeatureLicensed;
	const canLoadFeature = isFeatureLicensed;

	const isLoaded = computed(() =>
		isAuthenticated.value && lastLoadedAt.value > 0 && loadedFor.value === owner.value
	);

	const mutateLicense = async (
		action: "activate" | "offline-import" | "reset",
		body?: Record<string, unknown>
	) => {
		try {
			return await request<LicenseState>(`/license/${action}`, { method: "POST", body });
		} catch (error) {
			if (error instanceof ApiRequestError && error.backendCode === "LICENSE_LOCAL_COMMIT_FAILED") {
				await fetchLicense({ force: true }).catch(() => {});
			}
			throw error;
		}
	};

	const watchRuntimeSync = () => {
		if (import.meta.server) return;
		watch(
			() => isLoaded.value && license.value.runtimeSync === "pending",
			(pending, _, onCleanup) => {
				if (!pending) return;
				let disposed = false;
				let timer: ReturnType<typeof setTimeout>;

				const poll = async () => {
					await fetchLicense({ force: true }).catch(() => {});
					if (!disposed && isLoaded.value && license.value.runtimeSync === "pending") {
						timer = setTimeout(poll, 10_000);
					}
				};

				timer = setTimeout(poll, 10_000);
				onCleanup(() => {
					disposed = true;
					clearTimeout(timer);
				});
			},
			{ immediate: true }
		);
	};

	return {
		license: computed(() => isLoaded.value ? license.value : DEFAULT_LICENSE),
		isLoading: readonly(isLoading),
		isLoaded,
		fetchLicense,
		mutateLicense,
		watchRuntimeSync,
		hasFeature,
		canLoadFeature,
	};
};
