import { stableStringify } from "~/utils/stableStringify"
import { resolveFormApiError } from "~/utils/apiError"
import { TOAST } from "~/config/toastCatalog"
import { useApiBase } from "~/composables/core/useApiBase"
import { useAdminOnly } from "~/composables/core/useAuth"
import { useToast } from "~/composables/core/useToast"
import { useErrorHandler } from "~/composables/core/useErrorHandler"
import type { ExportEventTypeInfo, ExportFieldCatalogItem } from "~/utils/externalIntegration"
import {
	buildEventTypeOptions,
	DB_SYNC_DB_TYPE_OPTIONS,
	DB_SYNC_DEFAULT_PUSH_INTERVAL_SECONDS,
	DB_SYNC_DEFAULT_PUSH_TIME,
	DB_SYNC_MAX_PUSH_INTERVAL_SECONDS,
	DB_SYNC_MIN_PUSH_INTERVAL_SECONDS,
	eventTypeLabel,
	getDefaultFormatForField,
	joinPushIntervalSeconds,
	normalizeDailyPushTime,
	normalizeGrainBySchema,
	normalizePushIntervalSeconds,
	normalizePushMode,
	resolveExportMode,
	splitPushInterval,
	type DbSyncPushIntervalUnit,
	type DbSyncPushMode,
} from "~/utils/externalIntegration"
import { useDailyHHmmField } from "~/composables/core/useDailyHHmmField"
import {
	buildCatalogFieldOrder,
	mergeFieldOrder,
	resolveOrderedFields,
} from "~/utils/exportFieldOrder"
import { useExportFieldDragOrder } from "~/composables/core/useExportFieldDragOrder"

export { DB_SYNC_DB_TYPE_OPTIONS }

type SyncMapping = {
	enabled: boolean
	targetColumn: string
	format?: string
}

export type SyncConfig = {
	id: number
	eventType: string
	pushMode?: DbSyncPushMode
	pushTime: string
	pushIntervalSeconds?: number | null
	dbType: "postgres" | "sqlserver" | "mysql"
	host: string
	port: number
	database: string
	username: string
	targetTable: string
	mappings: Record<string, { targetColumn: string; format?: string }>
	options?: { grain?: string; punchMode?: string }
}

type SyncForm = {
	eventType: string
	pushMode: DbSyncPushMode
	pushTime: string
	pushIntervalValue: string
	pushIntervalUnit: DbSyncPushIntervalUnit
	dbType: "postgres" | "sqlserver" | "mysql"
	host: string
	port: string
	database: string
	username: string
	password: string
	targetTable: string
	mappings: Record<string, SyncMapping>
	grain: string
}

const DEFAULT_PORT: Record<string, string> = { postgres: "5432", sqlserver: "1433", mysql: "3306" }

const createEmptyForm = (): SyncForm => ({
	eventType: "access_control",
	pushMode: "fixed",
	pushTime: DB_SYNC_DEFAULT_PUSH_TIME,
	pushIntervalValue: String(DB_SYNC_DEFAULT_PUSH_INTERVAL_SECONDS),
	pushIntervalUnit: "seconds",
	dbType: "postgres",
	host: "",
	port: "5432",
	database: "",
	username: "",
	password: "",
	targetTable: "",
	mappings: {},
	grain: "hourly",
})

type SyncConfigResponse = {
	config?: SyncConfig | null
	configs?: SyncConfig[]
	fields?: Array<ExportFieldCatalogItem>
	eventTypes?: ExportEventTypeInfo[]
}

export const useExternalDatabaseSyncForm = () => {
	const { request } = useApiBase()
	const canAdmin = useAdminOnly()
	const toast = useToast()
	const { handleError } = useErrorHandler()

	const eventTypes = ref<ExportEventTypeInfo[]>([])
	const fields = ref<Array<ExportFieldCatalogItem>>([])
	const fieldOrderKeys = ref<string[]>([])
	const configs = ref<SyncConfig[]>([])
	const isLoading = ref(true)
	const isSaving = ref(false)
	const isPreparingDialog = ref(false)
	const initialDraft = ref<string | null>(null)
	const isTesting = ref(false)
	const isDeletingEventType = ref<string | null>(null)
	const loadError = ref<string | null>(null)
	const saveError = ref<string | null>(null)

	const dialog = reactive<{
		open: boolean
		mode: "create" | "edit"
		form: SyncForm
	}>({
		open: false,
		mode: "create",
		form: createEmptyForm(),
	})

	const formDisabled = computed(() => isLoading.value || !canAdmin.value)
	const dialogBusy = computed(() => !canAdmin.value || isSaving.value || isPreparingDialog.value)
	const draftSnapshot = () => stableStringify([dialog.form, fieldOrderKeys.value])
	const hasUnsavedChanges = computed(() => dialog.open && initialDraft.value !== null && initialDraft.value !== draftSnapshot())
	watch(() => dialog.open, () => { saveError.value = null })
	const actionLabel = "新增設定"

	const createEventTypeOptions = computed(() =>
		buildEventTypeOptions({
			availableTypes: eventTypes.value,
			excludeIds: configs.value.map((c) => c.eventType),
		}),
	)
	const canCreateMore = computed(() => createEventTypeOptions.value.length > 0)
	const orderedFields = computed(() => resolveOrderedFields(fields.value, fieldOrderKeys.value))
	const {
		draggingFieldKey,
		dragOverFieldKey,
		handleFieldDragStart,
		handleFieldDragEnd,
		handleFieldDragOver,
		handleFieldDragLeave,
		handleFieldDrop,
	} = useExportFieldDragOrder(fieldOrderKeys, { disabled: dialogBusy })

	const { hour: pushTimeHour, minute: pushTimeMinute } = useDailyHHmmField(
		() => dialog.form.pushTime,
		(value) => {
			dialog.form.pushTime = value
		},
		DB_SYNC_DEFAULT_PUSH_TIME,
	)

	const ensureFieldMapping = (field: ExportFieldCatalogItem) => {
		if (dialog.form.mappings[field.key]) return
		dialog.form.mappings[field.key] = {
			enabled: Boolean(field.required),
			targetColumn: "",
			format: field.requiresFormat ? getDefaultFormatForField(field) : "",
		}
	}

	/** 供表單 v-model：保證 mappings[key] 存在，避免開啟對話框載入中讀到 undefined */
	const mappingOf = (field: ExportFieldCatalogItem): SyncMapping => {
		ensureFieldMapping(field)
		return dialog.form.mappings[field.key]!
	}

	const initAllFieldMappings = (enabledKeys?: Set<string>) => {
		for (const f of fields.value) {
			ensureFieldMapping(f)
			const m = dialog.form.mappings[f.key]
			m.enabled = Boolean(f.required) || Boolean(enabledKeys?.has(f.key))
			if (m.enabled && f.requiresFormat && !m.format.trim()) {
				m.format = getDefaultFormatForField(f)
			}
		}
	}

	const handleToggleField = (field: ExportFieldCatalogItem, enabled: boolean) => {
		if (field.required) return
		ensureFieldMapping(field)
		const m = dialog.form.mappings[field.key]
		m.enabled = enabled
		if (enabled && field.requiresFormat && !m.format.trim()) {
			m.format = getDefaultFormatForField(field)
		}
	}

	const buildMappingsPayload = (): Record<string, { targetColumn: string; format?: string }> => {
		const out: Record<string, { targetColumn: string; format?: string }> = {}
		for (const f of orderedFields.value) {
			const m = dialog.form.mappings[f.key]
			if (!m?.enabled) continue
			const targetColumn = m.targetColumn.trim()
			if (!targetColumn) continue
			out[f.key] = {
				targetColumn,
				...(f.requiresFormat && m.format?.trim() ? { format: m.format.trim() } : {}),
			}
		}
		return out
	}

	const handleDbTypeChanged = () => {
		if (
			!dialog.form.port ||
			dialog.form.port === DEFAULT_PORT.postgres ||
			dialog.form.port === DEFAULT_PORT.sqlserver ||
			dialog.form.port === DEFAULT_PORT.mysql
		) {
			dialog.form.port = DEFAULT_PORT[dialog.form.dbType] ?? dialog.form.port
		}
	}

	const loadFieldsForEventType = async (eventType: string) => {
		const data = await request<SyncConfigResponse>(
			`/external-sync/configs?eventType=${encodeURIComponent(eventType)}`,
			{ method: "GET" },
		)
		fields.value = data.fields || []
		if (data.eventTypes?.length) eventTypes.value = data.eventTypes
		fieldOrderKeys.value = buildCatalogFieldOrder(fields.value)
		dialog.form.mappings = {}
		initAllFieldMappings()
	}

	const applyConfigToDialog = (cfg: SyncConfig) => {
		const pushMode = normalizePushMode(cfg.pushMode)
		const interval = splitPushInterval(
			normalizePushIntervalSeconds(cfg.pushIntervalSeconds) ??
				DB_SYNC_DEFAULT_PUSH_INTERVAL_SECONDS,
		)
		dialog.form.eventType = cfg.eventType
		dialog.form.pushMode = pushMode
		dialog.form.pushTime =
			normalizeDailyPushTime(cfg.pushTime) ?? DB_SYNC_DEFAULT_PUSH_TIME
		dialog.form.pushIntervalValue = interval.value
		dialog.form.pushIntervalUnit = interval.unit
		dialog.form.dbType = cfg.dbType || "postgres"
		dialog.form.host = cfg.host || ""
		dialog.form.port = String(cfg.port ?? DEFAULT_PORT[cfg.dbType] ?? "5432")
		dialog.form.database = cfg.database || ""
		dialog.form.username = cfg.username || ""
		dialog.form.password = ""
		dialog.form.targetTable = cfg.targetTable || ""
		dialog.form.grain = normalizeGrainBySchema(
			currentFilterSchema.value,
			cfg.options?.grain,
			cfg.options?.punchMode,
		)
		dialog.form.mappings = {}
		const enabledKeys = new Set(Object.keys(cfg.mappings || {}))
		for (const [k, v] of Object.entries(cfg.mappings || {})) {
			dialog.form.mappings[k] = {
				enabled: true,
				targetColumn: String(v.targetColumn ?? ""),
				format: v.format != null ? String(v.format) : "",
			}
		}
		initAllFieldMappings(enabledKeys)
		fieldOrderKeys.value = mergeFieldOrder(
			Object.keys(cfg.mappings || {}),
			buildCatalogFieldOrder(fields.value),
		)
	}

	const fetchConfigs = async () => {
		if (!canAdmin.value) {
			isLoading.value = false
			return
		}
		isLoading.value = true
		loadError.value = null
		try {
			const data = await request<SyncConfigResponse>("/external-sync/configs", { method: "GET" })
			configs.value = data.configs || []
			if (data.eventTypes?.length) eventTypes.value = data.eventTypes
		} catch (e) {
			loadError.value = handleError(e, "載入資料庫對接設定失敗") ?? "載入資料庫對接設定失敗"
		} finally {
			isLoading.value = false
		}
	}

	const resetDialogCatalog = () => {
		fields.value = []
		fieldOrderKeys.value = []
	}

	const handleCreate = async () => {
		if (!canAdmin.value) {
			toast.warning(TOAST.ADMIN_ONLY_EXTERNAL_DB)
			return
		}
		if (!canCreateMore.value) {
			toast.warning("所有事件類型皆已設定對接")
			return
		}
		dialog.mode = "create"
		dialog.form = createEmptyForm()
		dialog.form.eventType = createEventTypeOptions.value[0]?.value ?? "access_control"
		resetDialogCatalog()
		initialDraft.value = null
		isPreparingDialog.value = true
		dialog.open = true
		try {
			await loadFieldsForEventType(dialog.form.eventType)
			dialog.form.grain = normalizeGrainBySchema(currentFilterSchema.value, undefined)
			initialDraft.value = draftSnapshot()
		} finally {
			isPreparingDialog.value = false
		}
	}

	const handleEdit = async (cfg: SyncConfig) => {
		if (!canAdmin.value) {
			toast.warning(TOAST.ADMIN_ONLY_EXTERNAL_DB)
			return
		}
		dialog.mode = "edit"
		dialog.form = createEmptyForm()
		resetDialogCatalog()
		initialDraft.value = null
		isPreparingDialog.value = true
		dialog.open = true
		try {
			await loadFieldsForEventType(cfg.eventType)
			applyConfigToDialog(cfg)
			initialDraft.value = draftSnapshot()
		} finally {
			isPreparingDialog.value = false
		}
	}

	const handleDialogEventTypeChanged = async () => {
		if (dialog.mode !== "create") return
		await loadFieldsForEventType(dialog.form.eventType)
		dialog.form.grain = normalizeGrainBySchema(currentFilterSchema.value, undefined)
	}

	const handleCloseDialog = () => {
		if (isSaving.value || isPreparingDialog.value) return
		dialog.open = false
	}

	const handleTestConnection = async () => {
		isTesting.value = true
		try {
			const targetTable = dialog.form.targetTable.trim()
			const columns = orderedFields.value
				.filter((field) => dialog.form.mappings[field.key]?.enabled)
				.map((field) => dialog.form.mappings[field.key]?.targetColumn.trim() ?? "")
			const result = await request<{ ok: boolean; targetChecked: boolean }>("/external-sync/test-connection", {
				method: "POST",
				body: {
					dbType: dialog.form.dbType,
					host: dialog.form.host,
					port: Number(dialog.form.port),
					database: dialog.form.database,
					username: dialog.form.username,
					password: dialog.form.password,
					eventType: dialog.mode === "edit" ? dialog.form.eventType : undefined,
					targetTable,
					columns,
				},
			})
			toast.success(result.targetChecked ? "連線、目標表與欄位檢查通過" : TOAST.EXTERNAL_DB_CONNECTED)
		} catch (e) {
			toast.error(resolveFormApiError(e, "連線失敗"))
		} finally {
			isTesting.value = false
		}
	}

	const resolveFormPushIntervalSeconds = (): number | null =>
		joinPushIntervalSeconds(dialog.form.pushIntervalValue, dialog.form.pushIntervalUnit)

	const validateDialogForSave = (): string | null => {
		if (!canAdmin.value) return null
		if (dialog.form.pushMode === "realtime") {
			const seconds = resolveFormPushIntervalSeconds()
			if (seconds == null) {
				return `推播間隔須介於 ${DB_SYNC_MIN_PUSH_INTERVAL_SECONDS} 秒～${DB_SYNC_MAX_PUSH_INTERVAL_SECONDS / 60} 分鐘`
			}
		} else if (!normalizeDailyPushTime(dialog.form.pushTime)) {
			return "請設定固定推播時間"
		}
		const mappings = buildMappingsPayload()
		for (const f of fields.value) {
			if (!f.required) continue
			if (!mappings[f.key]) {
				return `請勾選並填寫必填欄位「${f.label}」`
			}
		}
		if (Object.keys(mappings).length === 0) {
			return "請至少勾選一個輸出欄位"
		}
		return null
	}

	const handleSave = async () => {
		if (dialogBusy.value || !dialog.open) return
		saveError.value = validateDialogForSave()
		if (saveError.value) return
		isSaving.value = true
		try {
			const mappings = buildMappingsPayload()
			const pushMode = normalizePushMode(dialog.form.pushMode)
			const body: Record<string, unknown> = {
				eventType: dialog.form.eventType,
				pushMode,
				dbType: dialog.form.dbType,
				host: dialog.form.host,
				port: Number(dialog.form.port),
				database: dialog.form.database,
				username: dialog.form.username,
				password: dialog.form.password,
				targetTable: dialog.form.targetTable,
				mappings,
				options: exportMode.value
					? {
							grain: normalizeGrainBySchema(
								currentFilterSchema.value,
								dialog.form.grain,
							),
						}
					: {},
			}
			if (pushMode === "realtime") {
				body.pushIntervalSeconds = resolveFormPushIntervalSeconds()
			} else {
				body.pushTime = dialog.form.pushTime
			}
			await request<{ id: number }>("/external-sync/configs", {
				method: "PUT",
				body,
			})
			toast.success(TOAST.EXTERNAL_DB_SAVED)
			dialog.open = false
			await fetchConfigs()
		} catch (e) {
			saveError.value = resolveFormApiError(e, "儲存失敗")
		} finally {
			isSaving.value = false
		}
	}

	const handleDelete = async (eventType: string) => {
		if (!canAdmin.value) return
		isDeletingEventType.value = eventType
		try {
			await request(`/external-sync/configs/${encodeURIComponent(eventType)}`, {
				method: "DELETE",
			})
			toast.success(TOAST.EXTERNAL_DB_DELETED)
			await fetchConfigs()
		} catch (e) {
			handleError(e, "刪除失敗")
		} finally {
			isDeletingEventType.value = null
		}
	}

	const getDbTypeLabel = (dbType: string) =>
		DB_SYNC_DB_TYPE_OPTIONS.find((o) => o.value === dbType)?.label ?? dbType
	const currentFilterSchema = computed(
		() => eventTypes.value.find((t) => t.id === dialog.form.eventType)?.filterSchema,
	)
	const exportMode = computed(() => resolveExportMode(currentFilterSchema.value))
	const pushIntervalInputAttrs = computed(() =>
		dialog.form.pushIntervalUnit === "minutes"
			? { min: 1, max: DB_SYNC_MAX_PUSH_INTERVAL_SECONDS / 60 }
			: { min: DB_SYNC_MIN_PUSH_INTERVAL_SECONDS, max: DB_SYNC_MAX_PUSH_INTERVAL_SECONDS },
	)

	onMounted(() => {
		void fetchConfigs()
	})

	return {
		configs,
		orderedFields,
		dialog,
		isLoading,
		isSaving,
		isTesting,
		isDeletingEventType,
		loadError,
		saveError,
		formDisabled,
		dialogBusy,
		actionLabel,
		canCreateMore,
		createEventTypeOptions,
		pushTimeHour,
		pushTimeMinute,
		pushIntervalInputAttrs,
		eventTypeLabel,
		getDbTypeLabel,
		exportMode,
		handleToggleField,
		mappingOf,
		draggingFieldKey,
		dragOverFieldKey,
		handleFieldDragStart,
		handleFieldDragEnd,
		handleFieldDragOver,
		handleFieldDragLeave,
		handleFieldDrop,
		handleDbTypeChanged,
		handleDialogEventTypeChanged,
		handleCreate,
		handleEdit,
		handleCloseDialog,
		hasUnsavedChanges,
		isPreparingDialog,
		handleTestConnection,
		handleSave,
		handleDelete,
	}
}
