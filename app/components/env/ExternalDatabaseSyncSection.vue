<template>
	<div>
		<AsyncPanel
			:loading="isLoading"
			:error="loadError"
			:empty="configs.length === 0"
			empty-title="尚未設定資料庫對接"
			empty-description="點擊右上角「新增設定」選擇事件類型並建立連線。"
			error-title="載入資料庫對接設定失敗"
			loading-min-height-class="min-h-[180px]"
			empty-min-height-class="min-h-[180px]"
		>
			<div class="min-h-[172px] space-y-3">
				<div
					v-for="cfg in configs"
					:key="cfg.id"
					class="flex flex-col gap-3 rounded-xl border border-white/15 bg-black/20 p-4 sm:flex-row sm:items-center sm:justify-between"
				>
					<div class="flex min-w-0 flex-wrap items-center gap-2 sm:gap-3">
						<p class="text-base font-semibold text-white/90">
							{{ eventTypeLabel(cfg.eventType) }}
						</p>
						<span
							class="rounded-full border border-white/15 bg-white/10 px-2 py-0.5 text-sm text-white/70"
						>
							{{ getDbTypeLabel(cfg.dbType) }}
						</span>
						<span class="text-sm text-white/60">{{
							formatPushScheduleLabel(cfg.pushMode, cfg.pushTime, cfg.pushIntervalSeconds)
						}}</span>
						<span class="text-sm text-white/50">{{ cfg.host }}:{{ cfg.port }}</span>
					</div>

					<div class="flex shrink-0 items-center gap-2 self-end sm:self-auto">
						<button
							type="button"
							class="rounded-xl border border-white/25 bg-white/10 px-3 py-2 text-sm text-white/85 hover:bg-white/15"
							@click="selectedSyncEventType = cfg.eventType"
						>
							同步紀錄
						</button>
						<button
							type="button"
							class="rounded-xl border border-white/25 bg-white/10 px-3 py-2 text-sm text-white/85 hover:bg-white/15 disabled:cursor-not-allowed disabled:opacity-50"
							:disabled="formDisabled"
							aria-label="編輯對接設定"
							@click="() => handleEdit(cfg)"
						>
							編輯
						</button>
						<button
							type="button"
							class="rounded-xl border border-rose-400/40 bg-rose-500/10 px-3 py-2 text-sm text-rose-100 hover:bg-rose-500/15 disabled:cursor-not-allowed disabled:opacity-50"
							:disabled="formDisabled || isDeletingEventType === cfg.eventType"
							aria-label="刪除對接設定"
							@click="() => confirmDeleteConfig(cfg)"
						>
							{{ isDeletingEventType === cfg.eventType ? "刪除中…" : "刪除" }}
						</button>
					</div>
				</div>
			</div>
		</AsyncPanel>
		<ExternalSyncRunsDialog
			v-if="selectedSyncEventType"
			:event-type="selectedSyncEventType"
			:title="eventTypeLabel(selectedSyncEventType)"
			@close="selectedSyncEventType = null"
		/>

		<Teleport to="body">
			<Transition name="dialog-fade">
				<div
					v-if="dialog.open"
					class="fixed inset-0 z-[2000] flex items-center justify-center bg-[rgba(5,24,40,0.8)] p-4 backdrop-blur-[10px]"
				>
					<div
						class="dialog-panel-bg show-scrollbar flex max-h-[90vh] w-full max-w-4xl flex-col gap-4 overflow-y-auto rounded-3xl p-7 2xl:gap-6 2xl:p-8"
					>
						<header class="flex items-center justify-between gap-3">
							<h3
								class="min-w-0 truncate text-xl font-semibold tracking-[4px] text-white 2xl:text-2xl"
							>
								{{ dialog.mode === "create" ? "新增資料庫對接" : "編輯資料庫對接" }}
							</h3>
							<button
								type="button"
								class="cursor-pointer border-none bg-transparent text-[1.75rem] leading-none text-white transition-opacity hover:opacity-70"
								aria-label="關閉"
								@click="requestCloseDialog"
							>
								&times;
							</button>
						</header>

						<p v-if="saveError" ref="saveErrorElement" class="form-error-text" role="alert" tabindex="-1">
							{{ saveError }}
						</p>

						<form class="grid grid-cols-2 gap-4 2xl:gap-6" novalidate @submit.prevent="handleSave">
							<label
								v-if="dialog.mode === 'create'"
								class="flex flex-col gap-2 text-base text-white/80"
							>
								<span>事件類型<span class="required-mark">*</span></span>
								<FilterDropdown
									:disabled="dialogBusy"
									v-model="dialog.form.eventType"
									:options="createEventTypeOptions"
									text-size="text-sm 2xl:text-base"
									@update:model-value="handleDialogEventTypeChanged"
								/>
								<p class="text-xs text-white/50 2xl:text-sm">
									每種事件類型僅能設定一組對接；已設定的類型不在列表中。
								</p>
							</label>

							<div v-else class="flex flex-col gap-2 text-base text-white/80">
								<span>事件類型</span>
								<p class="form-input-small text-white/90">
									{{ eventTypeLabel(dialog.form.eventType) }}
								</p>
							</div>

							<label class="flex flex-col gap-2 text-base text-white/80">
								<span>推播方式<span class="required-mark">*</span></span>
								<FilterDropdown
									:disabled="dialogBusy"
									v-model="dialog.form.pushMode"
									:options="pushModeOptions"
									text-size="text-sm 2xl:text-base"
								/>
							</label>

							<label
								v-if="dialog.form.pushMode === 'fixed'"
								class="flex flex-col gap-2 text-base text-white/80"
							>
								<span>固定推播時間<span class="required-mark">*</span></span>
								<div
									class="flex min-w-0 items-center gap-2"
									:class="{ 'pointer-events-none opacity-50': dialogBusy }"
								>
									<FilterDropdown
										:disabled="dialogBusy"
										v-model="pushTimeHour"
										:options="DAILY_TIME_HOUR_OPTIONS"
										text-size="text-sm 2xl:text-base"
									/>
									<span class="shrink-0 text-white/70" aria-hidden="true">:</span>
									<FilterDropdown
										:disabled="dialogBusy"
										v-model="pushTimeMinute"
										:options="DAILY_TIME_MINUTE_OPTIONS"
										text-size="text-sm 2xl:text-base"
									/>
								</div>
							</label>

							<label
								v-else
								class="flex flex-col gap-2 text-base text-white/80"
							>
								<span>推播間隔<span class="required-mark">*</span></span>
								<div
									class="flex min-w-0 items-center gap-2"
									:class="{ 'pointer-events-none opacity-50': dialogBusy }"
								>
									<input
										v-model="dialog.form.pushIntervalValue"
										type="number"
										class="form-input-small min-w-0 flex-1"
										:min="pushIntervalInputAttrs.min"
										:max="pushIntervalInputAttrs.max"
										step="1"
										inputmode="numeric"
										:disabled="dialogBusy"
										aria-label="推播間隔數值"
										required
									/>
									<div class="w-28 shrink-0">
										<FilterDropdown
											:disabled="dialogBusy"
											v-model="dialog.form.pushIntervalUnit"
											:options="pushIntervalUnitOptions"
											text-size="text-sm 2xl:text-base"
										/>
									</div>
								</div>
								<p class="text-xs text-white/50 2xl:text-sm">
									最短 3 秒，最長 30 分鐘
								</p>
							</label>

							<label class="flex flex-col gap-2 text-base text-white/80">
								<span>資料庫類型<span class="required-mark">*</span></span>
								<FilterDropdown
									:disabled="dialogBusy"
									v-model="dialog.form.dbType"
									:options="DB_SYNC_DB_TYPE_OPTIONS"
									text-size="text-sm 2xl:text-base"
									@update:model-value="handleDbTypeChanged"
								/>
							</label>

							<label class="flex flex-col gap-2 text-base text-white/80">
								<span>資料庫名稱<span class="required-mark">*</span></span>
								<input
									v-model="dialog.form.database"
									type="text"
									class="form-input-small"
									:disabled="dialogBusy"
									aria-label="資料庫名稱"
									required
								/>
							</label>

							<label class="flex flex-col gap-2 text-base text-white/80">
								<span>伺服器 IP/網域<span class="required-mark">*</span></span>
								<input
									v-model="dialog.form.host"
									type="text"
									class="form-input-small"
									:disabled="dialogBusy"
									aria-label="伺服器 IP/網域"
									required
								/>
							</label>

							<label class="flex flex-col gap-2 text-base text-white/80">
								<span>Port<span class="required-mark">*</span></span>
								<input
									v-model="dialog.form.port"
									type="text"
									inputmode="numeric"
									class="form-input-small"
									:disabled="dialogBusy"
									aria-label="Port"
									required
								/>
							</label>

							<label class="flex flex-col gap-2 text-base text-white/80">
								<span>使用者名稱<span class="required-mark">*</span></span>
								<input
									v-model="dialog.form.username"
									type="text"
									class="form-input-small"
									:disabled="dialogBusy"
									aria-label="使用者名稱"
									required
								/>
							</label>

							<label class="flex flex-col gap-2 text-base text-white/80">
								<span>
									密碼<span v-if="dialog.mode === 'create'" class="required-mark">*</span>
								</span>
								<input
									v-model="dialog.form.password"
									type="password"
									autocomplete="off"
									class="form-input-small"
									:disabled="dialogBusy"
									:placeholder="dialog.mode === 'edit' ? '留空表示不變更' : '第三方資料庫密碼'"
									:required="dialog.mode === 'create'"
									aria-label="密碼"
								/>
							</label>

							<div class="col-span-2">
								<button
									type="button"
									class="btn-secondary whitespace-nowrap"
									:disabled="dialogBusy || isTesting"
									aria-label="測試連線"
									@click="handleTestConnection"
								>
									{{ isTesting ? "測試中…" : "測試連線" }}
								</button>
							</div>

							<label
								v-if="exportMode"
								class="col-span-2 flex flex-col gap-2 text-base text-white/80"
							>
								<span>匯出粒度</span>
								<FilterDropdown
									:disabled="dialogBusy"
									v-model="dialog.form.grain"
									:options="exportMode.options"
									text-size="text-sm 2xl:text-base"
								/>
							</label>

							<div class="col-span-2 flex flex-col gap-2">
								<p class="text-sm font-medium text-white/85 2xl:text-base">欄位映射</p>
								<p class="text-xs text-white/50 2xl:text-sm">
									勾選要輸出的欄位；「空白欄」無資料、值為 -，請把第三方欄位名改成預留欄名稱。拖曳左側握把可調整輸出順序。
								</p>
								<div class="w-full overflow-hidden rounded-xl border border-white/10">
									<div
										class="export-mapping-grid export-mapping-grid-header border-b border-white/10 bg-white/5 px-3 py-2 text-xs font-medium text-white/55"
										aria-hidden="true"
									>
										<span>順序</span>
										<span>選</span>
										<span>平台欄位</span>
										<span>第三方欄位名</span>
										<span>格式</span>
									</div>

									<div class="export-mapping-grid border-b border-white/10 px-3 py-2.5">
										<span class="text-sm text-white/25" aria-hidden="true">—</span>
										<span class="text-sm text-white/25" aria-hidden="true">—</span>
										<span class="text-sm text-white/85">
											目標資料表<span class="required-mark">*</span>
										</span>
										<input
											v-model="dialog.form.targetTable"
											type="text"
											class="form-input-small w-full"
											:disabled="dialogBusy"
											placeholder="例：access_log"
											aria-label="第三方資料庫表格名稱"
											required
										/>
										<span class="text-sm text-white/25" aria-hidden="true">—</span>
									</div>

									<div
										v-for="field in orderedFields"
										:key="field.key"
										class="export-mapping-grid border-b border-white/10 px-3 py-2.5 last:border-b-0"
										:class="{
											'opacity-55': !dialog.form.mappings[field.key]?.enabled,
											'export-mapping-row--dragging': draggingFieldKey === field.key,
											'export-mapping-row--drag-over': dragOverFieldKey === field.key,
										}"
										@dragover="(e) => handleFieldDragOver(e, field.key)"
										@dragleave="handleFieldDragLeave(field.key)"
										@drop="(e) => handleFieldDrop(e, field.key)"
									>
										<button
											type="button"
											class="export-field-drag-handle"
											:class="{ 'export-field-drag-handle--disabled': dialogBusy }"
											:draggable="!dialogBusy"
											:aria-label="`${field.label} 拖曳調整順序`"
											@dragstart="(e) => handleFieldDragStart(e, field.key)"
											@dragend="handleFieldDragEnd"
										>
											<span aria-hidden="true">⋮⋮</span>
										</button>
										<input
											type="checkbox"
											class="h-4 w-4 accent-teal-400"
											:checked="dialog.form.mappings[field.key]?.enabled"
											:disabled="dialogBusy || field.required"
											:aria-label="`輸出 ${field.label}`"
											@change="
												handleToggleField(field, ($event.target as HTMLInputElement).checked)
											"
										/>
										<span class="text-sm text-white/85">
											{{ field.label }}<span v-if="field.required" class="required-mark">*</span>
											<span
												v-if="field.constantEmpty"
												class="ml-1 rounded border border-white/20 px-1 py-0.5 text-[10px] text-white/45"
											>
												空白
											</span>
										</span>
										<input
											v-model="mappingOf(field).targetColumn"
											type="text"
											class="form-input-small w-full"
											:disabled="dialogBusy || !mappingOf(field).enabled"
											:aria-label="`${field.label} 第三方欄位名`"
											:required="Boolean(field.required || mappingOf(field).enabled)"
										/>
										<div
											v-if="field.requiresFormat"
											class="export-mapping-format"
											:class="{
												'pointer-events-none opacity-50':
													dialogBusy || !mappingOf(field).enabled,
											}"
										>
											<FilterDropdown
												:disabled="dialogBusy"
												v-model="mappingOf(field).format"
												:options="getFormatOptionsForField(field)"
												text-size="text-sm 2xl:text-base"
											/>
										</div>
										<span v-else class="text-sm text-white/25" aria-hidden="true">—</span>
									</div>
								</div>
							</div>

							<footer class="col-span-2 mt-2 flex items-center gap-3 2xl:gap-4">
								<button type="button" class="btn-secondary" @click="requestCloseDialog">取消</button>
								<div class="flex-1"></div>
								<button
									type="submit"
									class="btn-primary"
									:disabled="dialogBusy"
								>
									{{ isSaving ? "儲存中…" : "儲存" }}
								</button>
							</footer>
						</form>
					</div>
				</div>
			</Transition>
		</Teleport>

		<ConfirmDialog
			v-model="showConfirmDialog"
			:title="confirmDialogConfig.title"
			:message="confirmDialogConfig.message"
			:details="confirmDialogConfig.details"
			:type="confirmDialogConfig.type"
			:confirm-text="confirmDialogConfig.confirmText"
			:cancel-text="confirmDialogConfig.cancelText"
			@confirm="handleConfirmDialog"
		/>
	</div>
	<UnsavedRouteGuard :dirty="hasUnsavedChanges" :saving="isSaving" />
</template>

<script setup lang="ts">
import AsyncPanel from "~/components/common/AsyncPanel.vue"
import ExternalSyncRunsDialog from "~/components/env/ExternalSyncRunsDialog.vue"
import UnsavedRouteGuard from "~/components/common/UnsavedRouteGuard.vue"
import ConfirmDialog from "~/components/common/ConfirmDialog.vue"
import FilterDropdown from "~/components/common/FilterDropdown.vue"
import { FORM_UNSAVED_CLOSE_CONFIRM } from "~/utils/formDialog"
import { useConfirmDialog } from "~/composables/core/useConfirmDialog"
import {
	DB_SYNC_DB_TYPE_OPTIONS,
	useExternalDatabaseSyncForm,
	type SyncConfig,
} from "~/composables/core/useExternalDatabaseSyncForm"
import {
	DAILY_TIME_HOUR_OPTIONS,
	DAILY_TIME_MINUTE_OPTIONS,
	DB_SYNC_PUSH_INTERVAL_UNIT_OPTIONS,
	DB_SYNC_PUSH_MODE_OPTIONS,
	formatPushScheduleLabel,
	getFormatOptionsForField,
	toDropdownOptions,
} from "~/utils/externalIntegration"

const pushModeOptions = toDropdownOptions(DB_SYNC_PUSH_MODE_OPTIONS)
const pushIntervalUnitOptions = toDropdownOptions(DB_SYNC_PUSH_INTERVAL_UNIT_OPTIONS)

const selectedSyncEventType = ref<SyncConfig["eventType"] | null>(null)
const confirmDialog = useConfirmDialog()
const showConfirmDialog = confirmDialog.showDialog
const confirmDialogConfig = confirmDialog.config
const confirmAction = ref<"delete" | "close">("delete")
const pendingDeleteEventType = ref<string | null>(null)

const {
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
} = useExternalDatabaseSyncForm()

const saveErrorElement = ref<HTMLElement | null>(null)
watch(saveError, (error) => {
	if (error) saveErrorElement.value?.focus()
}, { flush: "post" })

const confirmDeleteConfig = (cfg: SyncConfig) => {
	confirmAction.value = "delete"
	pendingDeleteEventType.value = cfg.eventType
	confirmDialog.show({
		title: "確認封存",
		message: `確定要立即封存「${eventTypeLabel(cfg.eventType)}」的資料庫對接設定嗎？`,
		details: "此設定將停止推播。如需還原，請聯繫平台管理員。",
		type: "danger",
		confirmText: "立即封存",
	})
}

const requestCloseDialog = () => {
	if (isSaving.value || isPreparingDialog.value) return
	if (!hasUnsavedChanges.value) {
		handleCloseDialog()
		return
	}
	confirmAction.value = "close"
	confirmDialog.show({ ...FORM_UNSAVED_CLOSE_CONFIRM, confirmText: "捨棄", cancelText: "繼續編輯" })
}

const handleConfirmDialog = async () => {
	if (confirmAction.value === "close") {
		handleCloseDialog()
		return
	}
	const eventType = pendingDeleteEventType.value
	if (!eventType) return
	pendingDeleteEventType.value = null
	await handleDelete(eventType)
}

const actionDisabled = computed(() => formDisabled.value || !canCreateMore.value)

defineExpose({
	openDialog: handleCreate,
	actionLabel,
	actionDisabled,
})
</script>

