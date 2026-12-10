import { onBeforeRouteLeave } from "vue-router"
import { TOAST } from "~/config/toastCatalog"
import { useApiBase } from "~/composables/core/useApiBase";
import { useAdminOnly } from "~/composables/core/useAuth";
import { useToast } from "~/composables/core/useToast";
import { useErrorHandler } from "~/composables/core/useErrorHandler";
import {
	type RuntimeConfigSchema,
	buildRuntimePayloadForSave,
	decorateRuntimeFormExtras,
	mergeRuntimeFormValues,
	validateRuntimeConfigForSave,
} from "~/utils/runtimeConfigForm";

type RuntimeConfigResponse = {
	schema: RuntimeConfigSchema;
	values: Record<string, string>;
};

type RuntimeConfigSaveResponse = {
	message: string;
	applied: boolean;
};

const AUTO_SAVE_DELAY_MS = 600;

export const useRuntimeConfigPage = () => {
	const { request } = useApiBase();
	const canAdmin = useAdminOnly();
	const toast = useToast();
	const { handleError } = useErrorHandler();

	const schema = ref<RuntimeConfigSchema | null>(null);
	const form = reactive<Record<string, string>>({});
	const isLoading = ref(true);
	const isSaving = ref(false);
	const loadError = ref<string | null>(null);

	const formDisabled = computed(() => isLoading.value || isSaving.value || !canAdmin.value);

	let autoSaveTimer: ReturnType<typeof setTimeout> | null = null
	let pendingSave: Promise<boolean> | null = null
	const savedSnapshot = ref("")

	const formSnapshot = computed(() => JSON.stringify(form))
	const hasUnsavedChanges = computed(() => Boolean(schema.value) && formSnapshot.value !== savedSnapshot.value)

	const applyPayload = (data: RuntimeConfigResponse) => {
		schema.value = data.schema
		Object.assign(form, mergeRuntimeFormValues(data.schema, data.values), decorateRuntimeFormExtras(data.values))
		savedSnapshot.value = formSnapshot.value
	}

	const readRuntimeConfig = () => request<RuntimeConfigResponse>("/runtime-config", { cache: "no-store" })

	const fetchRuntimeConfig = async () => {
		if (!canAdmin.value) return
		try {
			applyPayload(await readRuntimeConfig())
		} catch (error) {
			loadError.value = handleError(error, "載入營運設定失敗") ?? "載入營運設定失敗"
		} finally {
			isLoading.value = false
		}
	}

	const clearAutoSave = () => {
		if (autoSaveTimer) clearTimeout(autoSaveTimer)
		autoSaveTimer = null
	}

	const save = async (silent: boolean) => {
		if (!canAdmin.value) {
			if (!silent) toast.warning(TOAST.ADMIN_ONLY_RUNTIME_CONFIG)
			return false
		}
		if (!schema.value || !hasUnsavedChanges.value) return true

		const payload = buildRuntimePayloadForSave(schema.value, form)
		const validationError = validateRuntimeConfigForSave(form, payload)
		if (validationError) {
			toast.warning(validationError)
			return false
		}

		const snapshot = formSnapshot.value
		isSaving.value = true
		try {
			const data = await request<RuntimeConfigSaveResponse>("/runtime-config", {
				method: "PUT",
				body: { values: payload },
			})
			savedSnapshot.value = snapshot
			if (!silent) toast[data.applied ? "success" : "info"](data.message)
			try {
				const normalized = await readRuntimeConfig()
				if (formSnapshot.value === snapshot) applyPayload(normalized)
			} catch (error) {
				handleError(error, "已儲存，但重新載入營運設定失敗")
			}
			return true
		} catch (error) {
			handleError(error, "儲存失敗")
			return false
		} finally {
			isSaving.value = false
		}
	}

	const handleSave = (saveOptions: { silent?: boolean } = {}): Promise<boolean> => {
		clearAutoSave()
		pendingSave ??= save(saveOptions.silent === true).finally(() => {
			pendingSave = null
		})
		return pendingSave
	}

	const scheduleAutoSave = () => {
		clearAutoSave()
		if (isLoading.value || isSaving.value || !hasUnsavedChanges.value || !canAdmin.value) return
		autoSaveTimer = setTimeout(() => void handleSave({ silent: true }), AUTO_SAVE_DELAY_MS)
	}

	watch(formSnapshot, scheduleAutoSave)

	onBeforeRouteLeave(async () => {
		if (!canAdmin.value) return true
		if (pendingSave && !await pendingSave) return false
		return !hasUnsavedChanges.value || await handleSave({ silent: true })
	})

	const warnBeforeUnload = (event: BeforeUnloadEvent) => {
		if (!hasUnsavedChanges.value || !canAdmin.value) return
		event.preventDefault()
		event.returnValue = true
	}

	watch(hasUnsavedChanges, (dirty) => {
		if (typeof window === "undefined") return
		if (dirty) window.addEventListener("beforeunload", warnBeforeUnload)
		else window.removeEventListener("beforeunload", warnBeforeUnload)
	})

	onMounted(() => void fetchRuntimeConfig())
	onBeforeUnmount(() => {
		clearAutoSave()
		window.removeEventListener("beforeunload", warnBeforeUnload)
	})

	return {
		schema,
		form,
		isLoading,
		isSaving,
		loadError,
		formDisabled,
		hasUnsavedChanges,
		handleSave,
	};
};
