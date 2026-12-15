<template>
	<Teleport to="body">
		<Transition name="dialog-fade">
			<div
				v-if="modelValue"
				class="fixed inset-0 z-[2000] flex items-center justify-center bg-[rgba(5,24,40,0.8)] backdrop-blur-[10px]"
			>
				<div
					class="dialog-panel-bg flex max-h-[90vh] w-full max-w-lg flex-col gap-4 overflow-hidden rounded-3xl pb-7 pl-7 pr-0 pt-7 2xl:max-w-2xl 2xl:gap-6 2xl:pb-8 2xl:pl-8 2xl:pr-0 2xl:pt-8"
				>
					<header class="flex items-center justify-between pr-7 2xl:pr-8">
						<h3 class="text-xl font-semibold tracking-[4px] text-white 2xl:text-2xl">
							{{ editingRule ? "編輯警報規則" : "新增警報規則" }}
						</h3>
						<button
							type="button"
							class="cursor-pointer border-none bg-transparent text-[1.75rem] leading-none text-white transition-opacity hover:opacity-70"
							aria-label="關閉規則對話框"
							@click="closeGuard?.requestClose()"
						>
							&times;
						</button>
					</header>

					<p v-if="localErrorMessage || errorMessage || integrationsLoadError" class="form-error-text shrink-0 mr-7 2xl:mr-8" role="alert">
						{{ localErrorMessage || errorMessage || integrationsLoadError }}
					</p>

					<form
						:inert="isLoadingIntegrations"
						class="show-scrollbar flex flex-1 flex-col gap-4 overflow-y-auto pb-4 pr-7 2xl:gap-6 2xl:pb-6 2xl:pr-8"
						novalidate
						@submit.prevent="handleSubmit"
						:id="alertRuleFormId"
					>
						<label class="flex flex-col gap-2 text-sm text-white/80 2xl:gap-2.5 2xl:text-base">
							<span>系統<span class="required-mark">*</span></span>
							<FilterDropdown
								v-model="form.source"
								:options="sourceSelectOptions"
								placeholder="請選擇來源系統"
								text-size="text-sm 2xl:text-base"
							/>
						</label>
						<div class="grid grid-cols-1 gap-4 sm:grid-cols-2 sm:gap-4 2xl:gap-6">
							<label class="flex flex-col gap-2 text-sm text-white/80 2xl:gap-2.5 2xl:text-base">
								<span>類型<span class="required-mark">*</span></span>
								<FilterDropdown
									v-model="form.alert_type"
									:options="alertTypeOptions"
									placeholder="請選擇警報類型"
									text-size="text-sm 2xl:text-base"
								/>
							</label>
							<label class="flex flex-col gap-2 text-sm text-white/80 2xl:gap-2.5 2xl:text-base">
								<span>狀態<span class="required-mark">*</span></span>
								<FilterDropdown
									v-model="form.severity"
									:options="severityOptions"
									placeholder="請選擇狀態（異常／警報）"
									text-size="text-sm 2xl:text-base"
								/>
							</label>
						</div>

						<div class="grid grid-cols-1 gap-4 sm:grid-cols-2 sm:gap-4 2xl:gap-6">
							<label class="flex flex-col gap-2 text-sm text-white/80 2xl:gap-2.5 2xl:text-base">
								<span>目標區域 (zone)</span>
								<FilterDropdown
									:model-value="selectedZoneId"
									:options="zoneOptions"
									placeholder="全域（不限定區域）"
									text-size="text-sm 2xl:text-base"
									@update:model-value="
										v => {
											handleSelectZone(v);
										}
									"
								/>
							</label>

							<label class="flex flex-col gap-2 text-sm text-white/80 2xl:gap-2.5 2xl:text-base">
								<span>目標地點 (location)</span>
								<FilterDropdown
									:model-value="selectedLocationId"
									:options="locationOptions"
									:disabled="!selectedZoneId"
									placeholder="先選擇區域"
									text-size="text-sm 2xl:text-base"
									@update:model-value="v => handleSelectLocation(v)"
								/>
							</label>
						</div>

						<div
							v-if="form.alert_type === 'threshold'"
							class="rounded-2xl border border-white/15 bg-white/5 p-4 2xl:p-5"
						>
							<div class="grid grid-cols-1 gap-4 sm:grid-cols-2 sm:gap-4 2xl:gap-6">
								<label class="flex flex-col gap-2 text-sm text-white/80 2xl:gap-2.5 2xl:text-base">
									<span>參數 (parameter)<span class="required-mark">*</span></span>
									<FilterDropdown
										v-model="thresholdConfig.parameter"
										:options="parameterOptions"
										placeholder="請選擇參數"
										text-size="text-sm 2xl:text-base"
									/>
								</label>
								<label class="flex flex-col gap-2 text-sm text-white/80 2xl:gap-2.5 2xl:text-base">
									<span>運算子 (operator)<span class="required-mark">*</span></span>
									<FilterDropdown
										v-model="thresholdConfig.operator"
										:options="thresholdOperatorOptions"
										placeholder="請選擇運算子"
										text-size="text-sm 2xl:text-base"
									/>
								</label>
								<label class="flex flex-col gap-2 text-sm text-white/80 2xl:gap-2.5 2xl:text-base">
									<span>門檻值 (value)<span class="required-mark">*</span></span>
									<input
										v-model.number="thresholdConfig.value"
										type="number"
										step="any"
										required
										class="form-input"
										placeholder="數值"
									/>
								</label>
								<label class="flex flex-col gap-2 text-sm text-white/80 2xl:gap-2.5 2xl:text-base">
									<span>單位 (unit)</span>
									<input
										v-model="thresholdConfig.unit"
										type="text"
										class="form-input"
										placeholder="例如：ug/m³"
									/>
								</label>
							</div>
						</div>

						<div
							v-else-if="form.alert_type === 'offline'"
							class="rounded-2xl border border-white/15 bg-white/5 p-4 2xl:p-5"
						>
							<label class="flex flex-col gap-2 text-sm text-white/80 2xl:gap-2.5 2xl:text-base">
								<span>最小錯誤次數 (min_errors)<span class="required-mark">*</span></span>
								<input
									v-model.number="errorCountConfig.min_errors"
									type="number"
									min="1"
									required
									class="form-input"
									placeholder="例如：5"
								/>
							</label>
						</div>

						<div class="flex flex-col gap-2 text-sm text-white/80 2xl:gap-2.5 2xl:text-base">
							<span>警報訊息</span>
							<p class="rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-sm text-white/70">
								系統自動產生：{{ autoMessageExample }}
							</p>
							<label class="flex flex-col gap-2">
								<span>附加說明（選填）</span>
								<textarea
									v-model="form.message_suffix"
									rows="2"
									class="form-input min-h-[4rem] resize-y"
									placeholder="例如：請值班人員立即到場確認"
									aria-label="附加說明，會接在系統自動訊息後面"
								/>
								<span class="text-xs text-white/50">
									不需填寫變數或完整句子；留空即可。有填會接在上方主訊息後面。
								</span>
							</label>
						</div>

						<!-- Integrations: accordion -->
						<div class="rounded-2xl border border-white/15 bg-white/5 p-4 2xl:p-5">
							<button
								type="button"
								class="flex w-full items-center justify-between text-left text-sm font-medium text-white/90 2xl:text-base"
								@click="expandedSections.linkage = !expandedSections.linkage"
							>
								<span>警報連動</span>
								<span class="text-white/60">{{ expandedSections.linkage ? "收合" : "展開" }}</span>
							</button>

							<div v-if="expandedSections.linkage" class="mt-4 space-y-4">
								<div v-if="canUseCameraLinkage" class="rounded-2xl border border-white/10 bg-white/5 p-4">
									<p class="mb-3 text-sm font-medium text-white/90">攝影機連動</p>
									<label class="flex items-center gap-3 text-sm text-white/80">
										<input v-model="cameraLinkage.enabled" type="checkbox" class="h-4 w-4" />
										<span>啟用攝影機彈窗</span>
									</label>
									<div v-if="cameraLinkage.enabled" class="mt-3">
										<div class="flex items-center justify-between gap-3">
											<p class="text-sm text-white/80">
												攝影機（最多 4 台）<span class="required-mark">*</span>
											</p>
											<button
												type="button"
												class="btn-secondary"
												:disabled="cameraDeviceIdsModel.length >= 4"
												aria-label="新增一台攝影機"
												@click="handleAddCameraDeviceSlot"
											>
												新增
											</button>
										</div>
										<div class="mt-3 space-y-3">
											<div
												v-for="(val, index) in cameraDeviceIdsModel"
												:key="`camera-slot-${index}`"
												class="flex items-end gap-2"
											>
												<label class="flex min-w-0 flex-1 flex-col gap-2 text-sm text-white/80">
													<span>第 {{ index + 1 }} 台</span>
													<FilterDropdown
														:model-value="val ? String(val) : ''"
														:options="cameraDeviceOptions"
														placeholder="請選擇攝影機"
														text-size="text-sm 2xl:text-base"
														@update:model-value="(v: string) => handleUpdateCameraDeviceId(index, v)"
													/>
												</label>
												<label
													v-if="isCameraSlotNvr(index)"
													class="flex min-w-0 flex-1 flex-col gap-2 text-sm text-white/80"
												>
													<span>NVR 通道<span class="required-mark">*</span></span>
													<FilterDropdown
														:model-value="
															cameraLinkage.nvr_track_ids[index]
																? String(cameraLinkage.nvr_track_ids[index])
																: ''
														"
														:options="nvrChannelOptionsForSlot(index)"
														:placeholder="
															nvrChannelsLoading[val || 0] ? '載入通道中…' : '請選擇通道'
														"
														text-size="text-sm 2xl:text-base"
														@update:model-value="(v: string) => handleUpdateNvrTrackId(index, v)"
													/>
												</label>
												<button
													type="button"
													class="btn-secondary shrink-0"
													:disabled="cameraDeviceIdsModel.length <= 1"
													aria-label="移除此攝影機"
													@click="handleRemoveCameraDeviceSlot(index)"
												>
													移除
												</button>
											</div>
											<p class="text-xs text-white/60">
												提示：重複選擇會自動去除；僅會儲存前 4 台；NVR 須指定通道。
											</p>
										</div>
									</div>
								</div>

								<div v-if="canUseAccessDoorLinkage" class="rounded-2xl border border-white/10 bg-white/5 p-4">
									<p class="mb-3 text-sm font-medium text-white/90">門禁連動</p>
									<label class="flex items-center gap-3 text-sm text-white/80">
										<input v-model="accessDoorLinkage.enabled" type="checkbox" class="h-4 w-4" />
										<span>啟用門禁連動</span>
									</label>

									<div v-if="accessDoorLinkage.enabled" class="mt-3 space-y-3">
										<p class="text-sm text-white/80">門禁設備<span class="required-mark">*</span></p>
										<label class="flex items-center gap-3 text-sm text-white/80">
											<input
												type="checkbox"
												class="h-4 w-4"
												:checked="accessDoorLinkage.allDevices"
												@change="handleAccessDoorToggleAll"
											/>
											<span>全部門禁</span>
										</label>
										<div
											v-if="accessDeviceItems.length > 0"
											class="grid grid-cols-3 gap-x-3 gap-y-3"
										>
											<label
												v-for="item in accessDeviceItems"
												:key="item.id"
												class="flex min-w-0 items-center gap-3 text-sm text-white/80"
											>
												<input
													type="checkbox"
													class="h-4 w-4 shrink-0"
													:checked="
														!accessDoorLinkage.allDevices && accessDoorLinkage.device_ids.includes(item.id)
													"
													@change="
														(e: Event) =>
															handleAccessDoorToggleDevice(
																item.id,
																(e.target as HTMLInputElement).checked
															)
													"
												/>
												<span class="truncate">{{ item.label }}</span>
											</label>
										</div>
										<p v-else class="text-sm text-white/60">
											{{ isAccessDevicesLoading ? "設備載入中..." : "尚無門禁設備" }}
										</p>
									</div>
								</div>
							</div>
						</div>

						<div class="rounded-2xl border border-white/15 bg-white/5 p-4 2xl:p-5">
							<button
								type="button"
								class="flex w-full items-center justify-between text-left text-sm font-medium text-white/90 2xl:text-base"
								@click="expandedSections.notify = !expandedSections.notify"
							>
								<span>警報通知</span>
								<span class="text-white/60">{{ expandedSections.notify ? "收合" : "展開" }}</span>
							</button>

							<div v-if="expandedSections.notify" class="mt-4 space-y-3">
								<div class="mt-2 rounded-2xl border border-white/10 bg-white/5 p-4">
									<p class="mb-3 text-sm font-medium text-white/90">Email（SMTP）</p>
									<label class="flex items-center gap-3 text-sm text-white/80">
										<input v-model="email.enabled" type="checkbox" class="h-4 w-4" />
										<span>啟用 Email 通知</span>
									</label>

									<div v-if="email.enabled" class="mt-3 grid grid-cols-1 gap-4 sm:grid-cols-2">
										<label class="flex flex-col gap-2 text-sm text-white/80 md:col-span-2">
											<span>SMTP Host (主機)<span class="required-mark">*</span></span>
											<input
												v-model="email.smtp_host"
												type="text"
												class="form-input"
												placeholder="例如：smtp.example.com"
											/>
										</label>
										<label class="flex flex-col gap-2 text-sm text-white/80">
											<span>SMTP Port (連接埠)<span class="required-mark">*</span></span>
											<input
												v-model.number="email.smtp_port"
												type="number"
												min="1"
												class="form-input"
												placeholder="例如：587"
											/>
										</label>
										<label class="flex flex-col gap-2 text-sm text-white/80">
											<span>連線方式<span class="required-mark">*</span></span>
											<FilterDropdown
												v-model="email.smtp_security"
												:options="smtpSecurityOptions"
												placeholder="請選擇"
												text-size="text-sm 2xl:text-base"
											/>
										</label>
										<label class="flex flex-col gap-2 text-sm text-white/80">
											<span>寄件人 Email<span class="required-mark">*</span></span>
											<input
												v-model="email.smtp_user"
												type="text"
												required
												class="form-input"
												placeholder="例如：noreply@example.com"
											/>
										</label>
										<label class="flex flex-col gap-2 text-sm text-white/80">
											<span>密碼</span>
											<input
												v-model="email.smtp_password"
												type="password"
												class="form-input"
												placeholder="可留空"
												autocomplete="new-password"
											/>
										</label>

										<label class="flex flex-col gap-2 text-sm text-white/80 md:col-span-2">
											<span>收件人 To（每行一個）<span class="required-mark">*</span></span>
											<textarea
												v-model="email.to_emails_text"
												rows="3"
												class="form-input min-h-[5.5rem] resize-y"
												placeholder="a@example.com&#10;b@example.com"
											/>
										</label>

										<div class="flex flex-col gap-2 md:col-span-2">
											<button
												type="button"
												class="btn-secondary w-full md:w-auto"
												:disabled="isEmailSmtpTestLoading || isSubmitting || !props.editingRule?.id"
												aria-label="寄送 SMTP 測試信"
												@click="handleEmailSmtpTestClick"
											>
												{{ isEmailSmtpTestLoading ? "寄送中..." : "寄送測試信" }}
											</button>
											<p v-if="!props.editingRule?.id" class="text-xs text-white/55">
												請先建立並儲存規則（取得規則 ID）後，才能寄送測試信。
											</p>
										</div>
										<label class="flex flex-col gap-2 text-sm text-white/80">
											<span>重複發送間隔（秒）<span class="required-mark">*</span></span>
											<input
												v-model.number="email.repeat_min_interval_seconds"
												type="number"
												min="15"
												class="form-input"
											/>
										</label>
										<label class="flex flex-col gap-2 text-sm text-white/80">
											<span>最大發送次數（含第一封）<span class="required-mark">*</span></span>
											<input
												v-model.number="email.repeat_max_send_count"
												type="number"
												min="1"
												max="10"
												class="form-input"
											/>
										</label>
									</div>
								</div>
							</div>
						</div>

						<label class="flex items-center gap-3 text-sm text-white/80 2xl:gap-4 2xl:text-base">
							<span class="sr-only">規則啟用狀態</span>
							<label class="relative inline-flex cursor-pointer items-center">
								<input v-model="form.enabled" type="checkbox" class="peer sr-only" />
								<div
									class="peer h-6 w-11 rounded-full bg-white/20 after:absolute after:left-[4px] after:top-[2px] after:h-5 after:w-5 after:rounded-full after:bg-white after:transition-all after:content-[''] peer-checked:bg-emerald-500 peer-checked:after:translate-x-full peer-checked:after:border-white peer-focus:outline-none peer-focus-visible:ring-2 peer-focus-visible:ring-white/40 2xl:h-7 2xl:w-14 2xl:after:h-6 2xl:after:w-6"
								></div>
								<span class="ml-3 text-sm 2xl:text-base">{{
									form.enabled ? "警報已啟用" : "警報已停用"
								}}</span>
							</label>
						</label>
						<p
							v-if="smtpTestFeedback.message"
							class="text-sm 2xl:text-base"
							:class="smtpTestFeedback.ok ? 'text-emerald-300' : 'text-amber-200'"
						>
							{{ smtpTestFeedback.message }}
						</p>
					</form>

					<footer class="flex items-center gap-3 border-t border-white/20 pr-7 pt-4 2xl:gap-4 2xl:pr-8">
						<button type="button" class="btn-secondary" @click="closeGuard?.requestClose()">
							取消
						</button>
						<div class="flex-1"></div>
						<button type="submit" :form="alertRuleFormId" class="btn-primary" :disabled="isSubmitting || isLoadingIntegrations || Boolean(integrationsLoadError)">
							{{ isSubmitting ? "處理中..." : editingRule ? "儲存變更" : "建立警報" }}
						</button>
					</footer>
				</div>
			</div>
		</Transition>
	</Teleport>
	<UnsavedRouteGuard ref="closeGuard" :dirty="hasUnsavedChanges" :saving="modelValue && isSubmitting" @close="emit('update:modelValue', false)" />
</template>

<script setup lang="ts">
import UnsavedRouteGuard from "~/components/common/UnsavedRouteGuard.vue"
import { stableStringify } from "~/utils/stableStringify"
import type {
	AlertRule,
	AlertSeverity,
	AlertSource,
	AlertTargetType,
	AlertType,
	AlertRuleIntegrations
} from "~/types/alert";
import type { Device } from "~/types/device";
import FilterDropdown from "~/components/common/FilterDropdown.vue";
import type { UnifiedZone } from "~/types/location";
import { useZonesCache } from "~/composables/location/cache/useZonesCache";
import { useAlertApi } from "~/composables/systems/alerts/useAlertApi";
import { useDeviceApi } from "~/composables/systems/devices/useDeviceApi";
import { useNvrApi } from "~/composables/systems/surveillance/useNvrApi";
import type { NvrVirtualChannel } from "~/types/surveillance";
import { alertSourceToSystemType, isAllowedThresholdOperator } from "~/utils/alertUtils";
import {
	normalizeAlertRuleAccessDeviceIds,
	normalizeAlertRuleCameraDeviceIds,
	parseAlertRuleEmailsFromText,
	validateAlertRuleEmailSubscription,
	validateAlertRuleFormForSave
} from "~/utils/alertRuleFormValidation";
import { useEnvironmentParameterCatalog } from "~/composables/systems/environment/useEnvironmentParameterCatalog";
import { useLicense } from "~/composables/core/useLicense";
import { getParameterUnit } from "~/utils/sensorUtils";

interface OptionItem {
	value: string;
	label: string;
}

interface RuleFormValue {
	source: AlertSource;
	alert_type: AlertType;
	severity: AlertSeverity;
	target_type: AlertTargetType | null;
	target_id: number | null;
	message_suffix: string;
	enabled: boolean;
}

interface Props {
	modelValue: boolean;
	editingRule: AlertRule | null;
	isSubmitting?: boolean;
	errorMessage?: string | null;
	sourceOptions: OptionItem[];
}

interface SubmitPayload {
	source: AlertSource;
	alert_type: AlertType;
	severity: AlertSeverity;
	target_type?: AlertTargetType | null;
	target_id?: number | null;
	condition_type: "threshold" | "error_count";
	condition_config: Record<string, unknown>;
	message_suffix?: string | null;
	enabled: boolean;
}

interface IntegrationsDraft {
	cameraLinkage: null | {
		enabled: boolean;
		camera_device_ids?: number[];
		nvr_track_ids?: number[];
	};
	accessDoorLinkage: null | {
		enabled: boolean;
		device_ids?: number[];
	};
	emailSubscription: null | {
		enabled: boolean;
		smtp_host: string;
		smtp_port: number;
		smtp_user: string | null;
		smtp_password: string | null;
		smtp_security: "none" | "ssl" | "tls";
		to_emails: string[];
		repeat_min_interval_seconds: number;
		repeat_max_send_count: number;
	};
}

const alertRuleFormId = useId()

const props = withDefaults(defineProps<Props>(), {
	isSubmitting: false,
	errorMessage: null
});

/** 與列表篩選共用選項時排除「全部」，僅保留實際來源（對齊必填欄位） */
const sourceSelectOptions = computed(() => props.sourceOptions.filter(o => o.value !== ""));

const alertTypeOptions: OptionItem[] = [
	{ value: "offline", label: "設備狀態警報" },
	{ value: "threshold", label: "環境參數警報" }
];

/** 對使用者說明系統固定主訊息（非讓其編輯模板變數） */
const autoMessageExample = computed(() => {
	if (form.alert_type === "offline") {
		return "（區域 - 地點）連續 N 次無法連接";
	}
	return "（區域 - 地點）參數 超過／低於 門檻（當前值）";
});

const severityOptions: OptionItem[] = [
	{ value: "warning", label: "異常" },
	{ value: "critical", label: "警報" }
];

const thresholdOperatorOptions: OptionItem[] = [
	{ value: ">", label: "超過（>）" },
	{ value: ">=", label: "超過含等於（>=）" },
	{ value: "<", label: "低於（<）" },
	{ value: "<=", label: "低於含等於（<=）" }
];

const emit = defineEmits<{
	(e: "update:modelValue", value: boolean): void;
	(e: "submit", payload: { rule: SubmitPayload; integrations: IntegrationsDraft }): void;
}>();

const form = reactive<RuleFormValue>({
	source: "environment",
	alert_type: "threshold",
	severity: "warning",
	target_type: null,
	target_id: null,
	message_suffix: "",
	enabled: true
});

const thresholdConfig = reactive({
	parameter: "",
	operator: ">",
	value: 0,
	unit: ""
});

const errorCountConfig = reactive({
	min_errors: 5
});

const alertApi = useAlertApi();
const deviceApi = useDeviceApi();

const expandedSections = reactive({ linkage: false, notify: false });

const cameraLinkage = reactive({
	enabled: false,
	/** 內部用 slots 表示（可為 null），送出時再轉成 number[] */
	camera_device_ids: [null] as Array<number | null>,
	nvr_track_ids: [0] as number[]
});

const nvrApi = useNvrApi();
const nvrChannelsByDeviceId = ref<Record<number, NvrVirtualChannel[]>>({});
const nvrChannelsLoading = reactive<Record<number, boolean>>({});

const isNvrDevice = (deviceId: number | null | undefined) => {
	if (deviceId == null || deviceId <= 0) return false;
	const d = devices.value.find(x => Number(x.id) === Number(deviceId));
	return Boolean(d?.config && (d.config as { is_nvr?: boolean }).is_nvr === true);
};

const slotDeviceId = (index: number) => {
	const raw = cameraLinkage.camera_device_ids[index];
	const n = raw == null ? null : Number(raw);
	return n != null && Number.isFinite(n) && n > 0 ? n : null;
};

const isCameraSlotNvr = (index: number) => isNvrDevice(slotDeviceId(index));

const ensureNvrChannelsLoaded = async (deviceId: number) => {
	if (!(deviceId > 0)) return;
	if (nvrChannelsByDeviceId.value[deviceId]) return;
	if (nvrChannelsLoading[deviceId]) return;
	nvrChannelsLoading[deviceId] = true;
	try {
		const channels = await nvrApi.listChannels(deviceId);
		nvrChannelsByDeviceId.value = {
			...nvrChannelsByDeviceId.value,
			[deviceId]: channels.filter(ch => ch.liveTrackId != null && ch.liveTrackId > 0)
		};
	} catch {
		nvrChannelsByDeviceId.value = { ...nvrChannelsByDeviceId.value, [deviceId]: [] };
	} finally {
		nvrChannelsLoading[deviceId] = false;
	}
};

const nvrChannelOptionsForSlot = (index: number): OptionItem[] => {
	const deviceId = slotDeviceId(index);
	const base: OptionItem[] = [
		{
			value: "",
			label: deviceId && nvrChannelsLoading[deviceId] ? "載入通道中…" : "請選擇通道"
		}
	];
	if (!deviceId) return base;
	const channels = nvrChannelsByDeviceId.value[deviceId] || [];
	return base.concat(
		channels.map(ch => ({
			value: String(ch.liveTrackId),
			label: ch.name || `通道 ${ch.channelId ?? ch.liveTrackId}`
		}))
	);
};

const syncNvrTrackIdsLength = () => {
	const len = Math.max(1, cameraLinkage.camera_device_ids.length);
	const next = cameraLinkage.camera_device_ids.map((id, i) => {
		if (!isNvrDevice(id)) return 0;
		const t = Number(cameraLinkage.nvr_track_ids[i]);
		return Number.isInteger(t) && t > 0 ? t : 0;
	});
	while (next.length < len) next.push(0);
	cameraLinkage.nvr_track_ids = next.slice(0, len);
};

/** 依目前 slots 組出送 API／驗證用的 device＋track（去重後） */
const buildCameraLinkageIdsPayload = () => {
	const camera_device_ids = normalizeAlertRuleCameraDeviceIds(
		cameraDeviceIdsModel.value
	).slice(0, 4);
	const slots = cameraDeviceIdsModel.value;
	const nvr_track_ids = camera_device_ids.map(id => {
		if (!isNvrDevice(id)) return 0;
		const idx = slots.findIndex(s => s === id);
		const t = Number(cameraLinkage.nvr_track_ids[idx]);
		return Number.isInteger(t) && t > 0 ? t : 0;
	});
	return { camera_device_ids, nvr_track_ids };
};

const accessDoorLinkage = reactive({
	enabled: false,
	/** true＝全部；false＝device_ids 指定（可多選） */
	allDevices: true,
	device_ids: [] as number[]
});

const smtpSecurityOptions: OptionItem[] = [
	{ value: "none", label: "無" },
	{ value: "ssl", label: "SSL" },
	{ value: "tls", label: "TLS" }
];

const email = reactive({
	enabled: false,
	smtp_host: "",
	smtp_port: 587 as number,
	smtp_user: "",
	smtp_password: "",
	smtp_security: "tls" as "none" | "ssl" | "tls",
	to_emails_text: "",
	repeat_min_interval_seconds: 15 as number,
	repeat_max_send_count: 10 as number
});

const localErrorMessage = ref<string>("");
const isEmailSmtpTestLoading = ref(false);
const smtpTestFeedback = reactive<{ ok: boolean; message: string }>({
	ok: false,
	message: ""
});

const devices = ref<Device[]>([]);
const isDevicesLoading = ref(false);
let devicesLoadPromise: Promise<void> | null = null;

const accessDevices = ref<Device[]>([]);
const isAccessDevicesLoading = ref(false);
let accessDevicesLoadPromise: Promise<void> | null = null;

const cameraDeviceIdsModel = computed<Array<number | null>>({
	get() {
		const raw = Array.isArray(cameraLinkage.camera_device_ids) ? cameraLinkage.camera_device_ids : [];
		const normalized = raw
			.map(v => (v == null ? null : Number(v)))
			.map(n => (Number.isFinite(n as number) ? (n as number) : null));

		// 保留空 slot；但已選擇的 deviceId 需去重（保留第一個）
		const seen = new Set<number>();
		const deduped = normalized.map(v => {
			if (v == null || v <= 0) return null;
			if (seen.has(v)) return null;
			seen.add(v);
			return v;
		});

		const trimmed = deduped.slice(0, 4);
		return trimmed.length > 0 ? trimmed : [null];
	},
	set(next) {
		const raw = Array.isArray(next) ? next : [];
		const normalized = raw
			.map(v => (v == null ? null : Number(v)))
			.map(n => (Number.isFinite(n as number) ? (n as number) : null))
			.map(v => (v != null && v > 0 ? v : null));

		const seen = new Set<number>();
		const deduped = normalized.map(v => {
			if (v == null) return null;
			if (seen.has(v)) return null;
			seen.add(v);
			return v;
		});

		const trimmed = deduped.slice(0, 4);
		cameraLinkage.camera_device_ids = trimmed.length > 0 ? trimmed : [null];
		syncNvrTrackIdsLength();
	}
});

const cameraDeviceOptions = computed(() => {
	const base = [{ value: "", label: isDevicesLoading.value ? "設備載入中..." : "請選擇攝影機" }];
	const items = devices.value
		.filter(
			d => String((d as Device & { type_code?: string }).type_code || "").toLowerCase() === "camera"
		)
		.map(d => ({ value: String(d.id), label: String(d.name || "").trim() || "(未命名)" }));
	return [...base, ...items];
});

const accessDeviceItems = computed(() =>
	accessDevices.value
		.map(d => ({
			id: Number(d.id),
			label: String(d.name || "").trim() || "(未命名)"
		}))
		.filter(d => Number.isFinite(d.id) && d.id > 0)
);

const handleAccessDoorToggleAll = (e: Event) => {
	const checked = (e.target as HTMLInputElement).checked;
	accessDoorLinkage.allDevices = checked;
	if (checked) accessDoorLinkage.device_ids = [];
};

const handleAccessDoorToggleDevice = (id: number, checked: boolean) => {
	accessDoorLinkage.allDevices = false;
	const set = new Set(accessDoorLinkage.device_ids);
	if (checked) set.add(id);
	else set.delete(id);
	accessDoorLinkage.device_ids = [...set];
};

const { hasFeature } = useLicense();
const { thresholdOptions, ensureLoaded: ensureEnvironmentCatalogLoaded } =
	useEnvironmentParameterCatalog();

const canUseCameraLinkage = computed(() => hasFeature("surveillance"));
const canUseAccessDoorLinkage = computed(() => hasFeature("people_counting"));

const loadEnvironmentCatalogIfNeeded = () => {
	if (form.source !== "environment") return;
	void ensureEnvironmentCatalogLoaded();
};

const parameterOptions = computed<OptionItem[]>(() => thresholdOptions.value);

const zonesCache = useZonesCache();
const zones = ref<UnifiedZone[]>([]);
const selectedZoneId = ref<string>("");
const selectedLocationId = ref<string>("");

const zoneOptions = computed<OptionItem[]>(() => {
	const base: OptionItem[] = [{ value: "", label: "全域" }];
	return base.concat(zones.value.map(z => ({ value: String(z.id), label: z.name })));
});

const locationOptions = computed<OptionItem[]>(() => {
	if (!selectedZoneId.value) return [];
	const zone = zones.value.find(z => String(z.id) === String(selectedZoneId.value));
	const locations = zone?.locations || [];
	return locations.map(l => ({ value: String(l.id), label: l.name }));
});

const resetForm = () => {
	form.source = "environment";
	form.alert_type = "threshold";
	form.severity = "warning";
	form.target_type = null;
	form.target_id = null;
	form.message_suffix = "";
	form.enabled = true;

	thresholdConfig.parameter = "";
	thresholdConfig.operator = ">";
	thresholdConfig.value = 0;
	thresholdConfig.unit = "";
	errorCountConfig.min_errors = 5;
	selectedZoneId.value = "";
	selectedLocationId.value = "";

	cameraLinkage.enabled = false;
	cameraLinkage.camera_device_ids = [null];
	cameraLinkage.nvr_track_ids = [0];

	accessDoorLinkage.enabled = false;
	accessDoorLinkage.allDevices = true;
	accessDoorLinkage.device_ids = [];

	email.enabled = false;
	email.smtp_host = "";
	email.smtp_port = 587;
	email.smtp_user = "";
	email.smtp_password = "";
	email.smtp_security = "tls";
	email.to_emails_text = "";
	email.repeat_min_interval_seconds = 15;
	email.repeat_max_send_count = 10;

	localErrorMessage.value = "";

	expandedSections.linkage = false;
	expandedSections.notify = false;
};

const handleAddCameraDeviceSlot = () => {
	if (cameraDeviceIdsModel.value.length >= 4) return;
	cameraDeviceIdsModel.value = [...cameraDeviceIdsModel.value, null];
	syncNvrTrackIdsLength();
};

const handleRemoveCameraDeviceSlot = (index: number) => {
	const next = [...cameraDeviceIdsModel.value];
	next.splice(index, 1);
	cameraDeviceIdsModel.value = next.length > 0 ? next : [null];
	const tracks = [...cameraLinkage.nvr_track_ids];
	tracks.splice(index, 1);
	cameraLinkage.nvr_track_ids = tracks.length > 0 ? tracks : [0];
	syncNvrTrackIdsLength();
};

const handleUpdateCameraDeviceId = (index: number, value: string) => {
	const n = Number(value);
	const next = [...cameraDeviceIdsModel.value];
	next[index] = Number.isFinite(n) && n > 0 ? n : null;
	cameraDeviceIdsModel.value = next;
	const tracks = [...cameraLinkage.nvr_track_ids];
	while (tracks.length < next.length) tracks.push(0);
	tracks[index] = 0;
	cameraLinkage.nvr_track_ids = tracks;
	syncNvrTrackIdsLength();
	const deviceId = next[index];
	if (deviceId && isNvrDevice(deviceId)) void ensureNvrChannelsLoaded(deviceId);
};

const handleUpdateNvrTrackId = (index: number, value: string) => {
	const n = Number(value);
	const tracks = [...cameraLinkage.nvr_track_ids];
	while (tracks.length <= index) tracks.push(0);
	tracks[index] = Number.isInteger(n) && n > 0 ? n : 0;
	cameraLinkage.nvr_track_ids = tracks;
};

const handleSelectZone = (zoneId: string) => {
	selectedZoneId.value = zoneId || "";
	selectedLocationId.value = "";
	// 目標映射：若選 location → target_type=location；若只選 zone → target_type=zone；都不選 → global
	if (!selectedZoneId.value) {
		form.target_type = null;
		form.target_id = null;
		return;
	}
	form.target_type = "zone";
	form.target_id = Number(selectedZoneId.value);
};

const handleSelectLocation = (locationId: string) => {
	selectedLocationId.value = locationId || "";
	if (!selectedZoneId.value) {
		form.target_type = null;
		form.target_id = null;
		return;
	}
	if (!selectedLocationId.value) {
		form.target_type = "zone";
		form.target_id = Number(selectedZoneId.value);
		return;
	}
	form.target_type = "location";
	form.target_id = Number(selectedLocationId.value);
};

const loadZones = async () => {
	const systemType = alertSourceToSystemType(form.source);
	if (!systemType) {
		zones.value = [];
		return;
	}
	const z = await zonesCache.getZones(systemType);
	zones.value = z || [];
};

const conditionTypeForPayload = (): SubmitPayload["condition_type"] =>
	form.alert_type === "offline" ? "error_count" : "threshold";

const buildConditionConfig = (): Record<string, unknown> => {
	if (form.alert_type === "threshold") {
		return {
			parameter: thresholdConfig.parameter.trim(),
			operator: thresholdConfig.operator,
			value: Number(thresholdConfig.value),
			unit: thresholdConfig.unit.trim()
		};
	}
	return {
		min_errors: Math.max(1, Number(errorCountConfig.min_errors) || 1)
	};
};

const loadDevices = async () => {
	if (devices.value.length > 0) return;
	if (devicesLoadPromise) {
		await devicesLoadPromise;
		return;
	}
	isDevicesLoading.value = true;
	devicesLoadPromise = (async () => {
		try {
			const res = await deviceApi.getDevices({
				limit: 500,
				offset: 0,
				orderBy: "id",
				order: "desc"
			});
			devices.value = Array.isArray(res.devices) ? res.devices : [];
		} catch {
			devices.value = [];
		} finally {
			isDevicesLoading.value = false;
			devicesLoadPromise = null;
		}
	})();
	await devicesLoadPromise;
};

/** 門禁清單獨立載入（不依連線狀態過濾） */
const loadAccessDevices = async () => {
	if (accessDevices.value.length > 0) return;
	if (accessDevicesLoadPromise) {
		await accessDevicesLoadPromise;
		return;
	}
	isAccessDevicesLoading.value = true;
	accessDevicesLoadPromise = (async () => {
		try {
			const res = await deviceApi.getDevices({
				type_code: "access_control",
				limit: 500,
				offset: 0,
				orderBy: "name",
				order: "asc"
			});
			accessDevices.value = Array.isArray(res.devices) ? res.devices : [];
		} catch {
			accessDevices.value = [];
		} finally {
			isAccessDevicesLoading.value = false;
			accessDevicesLoadPromise = null;
		}
	})();
	await accessDevicesLoadPromise;
};

const preloadLinkageDevices = () => {
	if (canUseCameraLinkage.value && devices.value.length === 0 && !isDevicesLoading.value) {
		void loadDevices();
	}
	if (
		canUseAccessDoorLinkage.value &&
		accessDevices.value.length === 0 &&
		!isAccessDevicesLoading.value
	) {
		void loadAccessDevices();
	}
};

const closeGuard = ref<InstanceType<typeof UnsavedRouteGuard> | null>(null)
const isLoadingIntegrations = ref(false)
const integrationsLoadError = ref("")
const initialRuleDraft = ref<string | null>(null)
const initialIntegrations = ref<string | null>(null)
const ruleSnapshot = () => {
	const { unit: _unit, ...threshold } = thresholdConfig
	return stableStringify([form, threshold, errorCountConfig])
}
const integrationsSnapshot = () => stableStringify([cameraLinkage, accessDoorLinkage, email])
const hasUnsavedChanges = computed(() => props.modelValue && (
	(initialRuleDraft.value !== null && initialRuleDraft.value !== ruleSnapshot()) ||
	(initialIntegrations.value !== null && initialIntegrations.value !== integrationsSnapshot())
))

const loadIntegrationsForRule = async (ruleId: number, isCurrent: () => boolean) => {
	try {
		const res = await alertApi.getAlertRuleIntegrations(ruleId)
		if (!isCurrent()) return
		const c = res?.cameraLinkage;
		cameraLinkage.enabled = Boolean(c?.enabled);
		const idsRaw = (c as any)?.camera_device_ids as unknown;
		const ids = Array.isArray(idsRaw)
			? (idsRaw as unknown[])
					.map(v => Number(v))
					.filter((n): n is number => Number.isFinite(n) && n > 0)
					.slice(0, 4)
			: [];
		const merged = [...new Set(ids)].slice(0, 4);
		cameraLinkage.camera_device_ids = merged.length > 0 ? merged : [null];
		const tracksRaw = Array.isArray(c?.nvr_track_ids) ? c.nvr_track_ids : [];
		const trackByDevice = new Map<number, number>();
		ids.forEach((deviceId, i) => {
			if (trackByDevice.has(deviceId)) return;
			const t = Number(tracksRaw[i]);
			trackByDevice.set(deviceId, Number.isInteger(t) && t > 0 ? t : 0);
		});
		cameraLinkage.nvr_track_ids =
			merged.length > 0 ? merged.map(id => trackByDevice.get(id) || 0) : [0];
		for (const id of merged) {
			if (isNvrDevice(id)) void ensureNvrChannelsLoaded(id);
		}

		accessDoorLinkage.enabled = Boolean(res?.accessDoorLinkage?.enabled);
		const accessMerged = normalizeAlertRuleAccessDeviceIds(
			Array.isArray(res?.accessDoorLinkage?.device_ids) ? res.accessDoorLinkage.device_ids : []
		);
		accessDoorLinkage.allDevices = accessMerged.length === 0;
		accessDoorLinkage.device_ids = accessMerged;

		const es = (res as any)?.emailSubscription;
		email.enabled = Boolean(es?.enabled);
		email.smtp_host = String(es?.smtp_host || "");
		email.smtp_port = Number(es?.smtp_port ?? 587);
		email.smtp_user = String(es?.smtp_user || "");
		email.smtp_password = String(es?.smtp_password || "");
		email.smtp_security = String(es?.smtp_security || "tls") as any as "none" | "ssl" | "tls";
		email.to_emails_text = Array.isArray(es?.to_emails) ? es.to_emails.join("\n") : "";
		email.repeat_min_interval_seconds = Number(es?.repeat_min_interval_seconds ?? 15);
		email.repeat_max_send_count = Number(es?.repeat_max_send_count ?? 10);
	} catch {
		if (isCurrent()) integrationsLoadError.value = "載入警報連動設定失敗，請關閉後重新開啟。"
	} finally {
		if (isCurrent()) {
			initialIntegrations.value = integrationsSnapshot()
			isLoadingIntegrations.value = false
		}
	}
};

watch(
	() => [form.source, form.alert_type] as const,
	async ([nextSource]) => {
		await loadZones();
		// 切換來源後，若原本選的 zone/location 不存在就重置
		const zoneExists = selectedZoneId.value
			? zones.value.some(z => String(z.id) === String(selectedZoneId.value))
			: true;
		if (!zoneExists) {
			handleSelectZone("");
		}

		// 編輯模式：若只帶 locationId，從 zones 反推 zoneId，確保 location 下拉可用
		if (selectedLocationId.value && !selectedZoneId.value) {
			for (const z of zones.value) {
				const exists = (z.locations || []).some(l => String(l.id) === String(selectedLocationId.value));
				if (exists) {
					selectedZoneId.value = String(z.id);
					break;
				}
			}
			if (selectedZoneId.value) {
				form.target_type = "location";
				form.target_id = Number(selectedLocationId.value);
			}
		}
	},
	{ immediate: true }
);

watch(
	[() => props.modelValue, () => props.editingRule],
	([open, rule], _previous, onCleanup) => {
		let current = true
		onCleanup(() => { current = false })
		if (!open) return
		isLoadingIntegrations.value = false
		integrationsLoadError.value = ""
		resetForm()
		initialIntegrations.value = integrationsSnapshot()
		if (!rule) {
			initialRuleDraft.value = ruleSnapshot()
			return
		}
		form.source = rule.source;
		loadEnvironmentCatalogIfNeeded();
		form.alert_type = rule.alert_type;
		// 相容：舊資料若是 error severity，前端顯示成 critical（紅）
		form.severity = rule.severity === "error" ? "critical" : rule.severity;
		form.target_type = ((rule as any).target_type as AlertTargetType) || null;
		form.target_id = (rule as any).target_id != null ? Number((rule as any).target_id) : null;
		form.message_suffix = String((rule as AlertRule).message_suffix || "");
		form.enabled = rule.enabled;

		// 目標反推：location > zone；其餘視為全域
		selectedZoneId.value = "";
		selectedLocationId.value = "";
		if (form.target_type === "location" && form.target_id != null) {
			selectedLocationId.value = String(form.target_id);
			form.target_type = "location";
		} else if (form.target_type === "zone" && form.target_id != null) {
			selectedZoneId.value = String(form.target_id);
			form.target_type = "zone";
		} else {
			form.target_type = null;
			form.target_id = null;
		}

		if (rule.condition_type === "threshold") {
			const config = (rule.condition_config || {}) as Record<string, unknown>;
			thresholdConfig.parameter = String(config.parameter || "");
			const rawOp = String(config.operator || ">");
			thresholdConfig.operator = isAllowedThresholdOperator(rawOp) ? rawOp : ">";
			thresholdConfig.value = Number(config.value ?? 0);
			thresholdConfig.unit = String(config.unit || "");
		} else if (rule.condition_type === "error_count") {
			const config = (rule.condition_config || {}) as Record<string, unknown>;
			errorCountConfig.min_errors = Number(config.min_errors ?? 5);
		}

		initialRuleDraft.value = ruleSnapshot()
		if (import.meta.client) {
			preloadLinkageDevices();
			if (rule.id) {
				isLoadingIntegrations.value = true
				void loadIntegrationsForRule(rule.id, () => current);
			}
		}
	},
	{ immediate: true }
);

watch(
	() => thresholdConfig.parameter,
	next => {
		const unit = getParameterUnit(next);
		if (unit) thresholdConfig.unit = unit;
	}
);

watch(
	() => props.modelValue,
	open => {
		if (!open) return;
		smtpTestFeedback.ok = false;
		smtpTestFeedback.message = "";
		if (!import.meta.client) return;
		loadEnvironmentCatalogIfNeeded();
		preloadLinkageDevices();
	},
	{ immediate: true }
);

const buildAlertRuleValidationInput = () => ({
	target_type: form.target_type || null,
	target_id: form.target_id != null ? Number(form.target_id) : null,
	cameraLinkage: (() => {
		const { camera_device_ids, nvr_track_ids } = buildCameraLinkageIdsPayload();
		return {
			enabled: cameraLinkage.enabled && canUseCameraLinkage.value,
			camera_device_ids,
			nvr_track_ids,
			is_nvr_flags: camera_device_ids.map(id => isNvrDevice(id))
		};
	})(),
	accessDoorLinkage: {
		enabled: accessDoorLinkage.enabled && canUseAccessDoorLinkage.value,
		allDevices: accessDoorLinkage.allDevices,
		device_ids: normalizeAlertRuleAccessDeviceIds(accessDoorLinkage.device_ids)
	},
	email
});

const handleEmailSmtpTestClick = async () => {
	localErrorMessage.value = "";
	smtpTestFeedback.ok = false;
	smtpTestFeedback.message = "";

	const ruleId = props.editingRule?.id;
	if (!ruleId) {
		localErrorMessage.value = "SMTP 測試：請先建立並儲存規則";
		return;
	}

	const err = validateAlertRuleEmailSubscription(email, "SMTP 測試");
	if (err) {
		localErrorMessage.value = err;
		return;
	}

	isEmailSmtpTestLoading.value = true;
	try {
		const res = await alertApi.testAlertRuleSmtpEmail(ruleId, {
			emailSubscription: {
				enabled: Boolean(email.enabled),
				smtp_host: email.smtp_host.trim(),
				smtp_port: Number(email.smtp_port),
				smtp_user: email.smtp_user.trim(),
				smtp_password: email.smtp_password || null,
				smtp_security: email.smtp_security,
				to_emails: parseAlertRuleEmailsFromText(email.to_emails_text)
			}
		});

		smtpTestFeedback.ok = true;
		smtpTestFeedback.message = `SMTP 測試寄送成功（messageId: ${String(res?.messageId || "") || "—"}）`;
	} catch (e: any) {
		smtpTestFeedback.ok = false;
		smtpTestFeedback.message = `SMTP 測試寄送失敗：${String(e?.data?.message || e?.message || e || "未知錯誤")}`;
	} finally {
		isEmailSmtpTestLoading.value = false;
	}
};

const handleSubmit = () => {
	if (props.isSubmitting || isLoadingIntegrations.value || integrationsLoadError.value) return
	localErrorMessage.value = "";
	smtpTestFeedback.ok = false;
	smtpTestFeedback.message = "";

	const submitError = validateAlertRuleFormForSave(buildAlertRuleValidationInput());
	if (submitError) {
		localErrorMessage.value = submitError;
		return;
	}

	const targetType = form.target_type || null;
	const targetId = form.target_id != null ? Number(form.target_id) : null;
	const conditionType = conditionTypeForPayload();
	const conditionConfig = buildConditionConfig();

	const rulePayload: SubmitPayload = {
		source: form.source,
		alert_type: form.alert_type,
		severity: form.severity,
		target_type: targetType,
		target_id: targetId,
		condition_type: conditionType,
		condition_config: conditionConfig,
		message_suffix: form.message_suffix ?? null,
		enabled: form.enabled
	};

	const integrations: IntegrationsDraft = {
		cameraLinkage: cameraLinkage.enabled && canUseCameraLinkage.value
			? { enabled: true, ...buildCameraLinkageIdsPayload() }
			: null,
		accessDoorLinkage: accessDoorLinkage.enabled && canUseAccessDoorLinkage.value
			? {
					enabled: true,
					device_ids: accessDoorLinkage.allDevices
						? []
						: normalizeAlertRuleAccessDeviceIds(accessDoorLinkage.device_ids)
				}
			: null,
		emailSubscription: email.enabled
			? {
					enabled: true,
					smtp_host: email.smtp_host.trim(),
					smtp_port: Number(email.smtp_port),
					smtp_user: email.smtp_user.trim(),
					smtp_password: email.smtp_password || null,
					smtp_security: email.smtp_security,
					to_emails: parseAlertRuleEmailsFromText(email.to_emails_text),
					repeat_min_interval_seconds: Number(email.repeat_min_interval_seconds),
					repeat_max_send_count: Number(email.repeat_max_send_count)
				}
			: null
	};

	emit("submit", { rule: rulePayload, integrations });
};
</script>
