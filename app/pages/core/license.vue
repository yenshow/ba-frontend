<template>
	<div class="page-shell">
		<header class="flex flex-wrap items-end justify-between gap-4 2xl:gap-6">
			<div class="space-y-2 2xl:space-y-4">
				<h1 class="page-title">授權管理</h1>
				<p class="page-subtitle">管理授權啟用、離線匯入與配額使用狀態</p>
			</div>
			<div class="flex flex-wrap items-center justify-end gap-3">
				<div class="section-card section-card--compact text-sm 2xl:text-base">
					<div class="flex flex-wrap items-center gap-x-4 gap-y-1">
						<span class="text-theme-muted">授權狀態</span>
						<span class="font-semibold text-theme-primary">{{
							showLicensePlaceholder ? "載入中..." : licenseStatusText
						}}</span>
						<span class="text-theme-muted">|</span>
						<span class="text-theme-muted">啟用方式</span>
						<span class="font-semibold text-theme-primary">{{
							showLicensePlaceholder ? "載入中..." : activationMethodText
						}}</span>
						<span class="text-theme-muted">|</span>
						<span class="font-semibold text-theme-primary">{{
							showLicensePlaceholder ? "載入中..." : license.serialNumber || "-"
						}}</span>
					</div>
				</div>
				<button
					v-if="canPlatformAdmin && !showLicensePlaceholder"
					type="button"
					class="rounded-xl border border-white/25 bg-white/10 px-4 py-2 text-sm text-white/85 transition-colors hover:bg-white/15 disabled:cursor-not-allowed disabled:opacity-50 2xl:px-6 2xl:py-3 2xl:text-base"
					:disabled="isResettingLicense"
					aria-label="重置本地授權"
					@click="handleRequestResetLicense"
				>
					{{ isResettingLicense ? "重置中..." : "重置授權" }}
				</button>
			</div>
		</header>
		<p v-if="isLoaded && license.runtimeSync === 'pending'" role="status" class="text-sm text-theme-muted">
			背景服務正在套用授權，未完成時會自動重試。
		</p>

		<div class="grid grid-cols-1 gap-6 lg:grid-cols-2 lg:items-start 2xl:gap-8">
			<div
				ref="leftColumnRef"
				class="flex flex-col gap-6 transition-opacity duration-200 2xl:gap-8"
				:class="canAdmin ? '' : 'cursor-not-allowed opacity-50 saturate-[0.85]'"
				:aria-disabled="!canAdmin || undefined"
			>
				<section class="section-card">
					<h2 class="text-xl font-semibold text-theme-primary 2xl:text-2xl">線上啟用（LK）</h2>
					<p v-show="!canAdmin" class="mt-2 text-sm text-white/50 2xl:text-base">
						僅管理員可啟用或匯入授權
					</p>

					<fieldset :disabled="!canAdmin" class="mt-5 min-w-0 border-0 p-0 2xl:mt-6">
						<form class="flex flex-col gap-4 2xl:gap-5" @submit.prevent="handleActivateOnline">
							<label class="flex flex-col gap-2 text-sm text-white/80 2xl:text-base">
								<span>License Key（LK）</span>
								<input
									v-model="licenseKeyInput"
									type="text"
									inputmode="text"
									autocomplete="off"
									placeholder="XXXX-XXXX-XXXX-XXXX"
									class="w-full rounded-xl border border-white/35 bg-white/10 px-3 py-2 text-white outline-none transition-colors focus:border-cyan-300/70 focus:bg-white/15"
									aria-label="License Key 輸入"
								/>
								<span class="text-sm text-white/50">
									<span v-if="showLicensePlaceholder">載入中...</span>
									<span v-else-if="isActivated"
										>已啟用主授權；若要追加功能模組，請輸入副 License Key 並再次啟用。</span
									>
									<span v-else>所有流程以 LK 為主；啟用成功後可回顯 SN 供稽核用。</span>
								</span>
							</label>

							<div class="flex flex-wrap items-center gap-3">
								<button
									type="submit"
									class="rounded-xl bg-emerald-500/85 px-4 py-2 text-sm text-white transition-colors hover:bg-emerald-500 disabled:cursor-not-allowed disabled:opacity-50 2xl:px-6 2xl:py-3 2xl:text-base"
									:disabled="showLicensePlaceholder || isSubmittingOnline || !canSubmitLicenseKey"
									aria-label="立即啟用授權"
								>
									{{ isSubmittingOnline ? "啟用中..." : "立即啟用" }}
								</button>
							</div>
						</form>
					</fieldset>
				</section>

				<section class="section-card flex flex-col">
					<h2 class="text-xl font-semibold text-theme-primary 2xl:text-2xl">離線授權</h2>
					<p v-show="!canAdmin" class="mt-2 text-sm text-white/50 2xl:text-base">
						僅管理員可產生請求檔或匯入回應檔
					</p>

					<fieldset :disabled="!canAdmin" class="mt-5 min-w-0 border-0 p-0">
						<nav class="flex items-center gap-2" aria-label="離線授權步驟切換">
							<button
								type="button"
								class="flex items-center gap-2 rounded-xl border px-3 py-2 text-sm transition-colors 2xl:text-base"
								:class="getPillButtonClass(offlineStep === 1)"
								:aria-current="offlineStep === 1 ? 'step' : undefined"
								@click="offlineStep = 1"
							>
								<span
									class="flex h-6 w-6 items-center justify-center rounded-full text-xs font-semibold ring-1 2xl:h-7 2xl:w-7 2xl:text-sm"
									:class="getStepCircleClass(offlineStep === 1)"
									aria-hidden="true"
								>
									1
								</span>
								<span>產生請求檔</span>
							</button>

							<div class="h-px flex-1 bg-white/10" aria-hidden="true" />

							<button
								type="button"
								class="flex items-center gap-2 rounded-xl border px-3 py-2 text-sm transition-colors 2xl:text-base"
								:class="getPillButtonClass(offlineStep === 2)"
								:aria-current="offlineStep === 2 ? 'step' : undefined"
								@click="offlineStep = 2"
							>
								<span
									class="flex h-6 w-6 items-center justify-center rounded-full text-xs font-semibold ring-1 2xl:h-7 2xl:w-7 2xl:text-sm"
									:class="getStepCircleClass(offlineStep === 2)"
									aria-hidden="true"
								>
									2
								</span>
								<span>匯入回應檔</span>
							</button>
						</nav>

						<div
							v-if="offlineStep === 1"
							class="mt-5 rounded-xl border border-white/15 bg-white/5 p-4 2xl:p-5"
						>
							<div class="space-y-1">
								<h3 class="text-sm font-medium text-white 2xl:text-base">步驟 1：產生請求檔</h3>
							</div>

							<div class="mt-4 flex flex-col gap-2 sm:flex-row sm:items-end sm:gap-3">
								<label class="flex flex-1 flex-col gap-2.5 text-sm text-white/80 2xl:text-base">
									<span>License Key（LK）</span>
									<input
										v-model="requestFileLicenseKeyInput"
										type="text"
										inputmode="text"
										autocomplete="off"
										placeholder="XXXX-XXXX-XXXX-XXXX"
										class="w-full rounded-xl border border-white/35 bg-white/10 px-3 py-2 text-white outline-none transition-colors focus:border-cyan-300/70 focus:bg-white/15"
										aria-label="離線用 License Key"
									/>
								</label>
								<button
									type="button"
									class="rounded-xl border border-white/20 bg-emerald-500/85 px-3 py-2 text-base text-white transition-colors hover:bg-emerald-500 disabled:cursor-not-allowed disabled:opacity-50"
									:disabled="showLicensePlaceholder || isGeneratingRequestFile || !canGenerateRequestFile"
									aria-label="產生並下載 request file"
									@click="handleGenerateRequestFile"
								>
									{{ isGeneratingRequestFile ? "產生中..." : "產生並下載 .txt" }}
								</button>
							</div>
						</div>

						<div v-else class="mt-5 space-y-4 rounded-xl border border-white/15 bg-white/5 p-4 2xl:p-5">
							<div class="space-y-2.5">
								<h3 class="text-sm font-medium text-white 2xl:text-base">步驟 2：匯入回應檔</h3>
								<p class="text-sm text-white/60 2xl:text-base">
									請至
									<a
										href="https://www.yenshow.com/license/activate"
										target="_blank"
										rel="noopener noreferrer"
										class="font-medium text-cyan-300 underline decoration-cyan-400/60 underline-offset-2 transition-colors hover:text-cyan-200"
										aria-label="遠岫離線授權頁面（新分頁開啟）"
									>
										離線授權頁面
									</a>
									上傳請求檔並下載回應檔後，在此點「上傳 JSON」選擇檔案，再按「驗簽並匯入」。
								</p>
							</div>

							<div class="flex flex-wrap items-center gap-2">
								<label
									class="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-white/20 bg-white/10 px-3 py-2 text-base text-white/80 transition-colors hover:bg-white/15"
									tabindex="0"
									aria-label="上傳離線回應檔 JSON"
									@keydown="handleOfflineFileLabelKeyDown"
								>
									<input
										ref="offlineResponseFileInputRef"
										type="file"
										accept="application/json,.json"
										class="hidden"
										@change="handleOfflineResponseFileChange"
									/>
									<span>上傳回應檔</span>
								</label>
								<button
									type="button"
									class="rounded-xl border border-white/20 bg-emerald-500/85 px-3 py-2 text-base text-white transition-colors hover:bg-emerald-500 disabled:cursor-not-allowed disabled:opacity-50"
									:disabled="isSubmittingOffline || !offlineResponsePayload"
									aria-label="驗簽並匯入"
									@click="handleImportOffline"
								>
									{{ isSubmittingOffline ? "匯入中..." : "驗簽並匯入" }}
								</button>
							</div>
							<p v-if="offlineResponseFileName" class="text-xs text-emerald-100/80">
								已選擇：{{ offlineResponseFileName }}
							</p>
						</div>
					</fieldset>
				</section>
			</div>

			<section
				class="section-card flex min-h-0 flex-col"
				:style="rightPanelStyle"
				aria-label="授權總覽"
			>
				<div class="flex min-h-0 flex-1 flex-col">
					<div class="flex flex-wrap items-center justify-between gap-4">
						<h2 class="text-xl font-semibold text-theme-primary 2xl:text-2xl">授權總覽</h2>
						<PageTabs
							v-model="overviewTab"
							:tabs="overviewTabs"
							:panels="false"
							aria-label="授權總覽分頁"
							id-prefix="license-tab"
						/>
					</div>

					<PageTabs
						v-model="overviewTab"
						:tabs="overviewTabs"
						:list="false"
						:panel-transition="false"
						panel-class="show-scrollbar mt-6 min-h-0 flex-1 overflow-y-auto pr-1"
						aria-label="授權總覽分頁"
						id-prefix="license-tab"
					>
						<template #quota>
							<ClientOnly>
								<AsyncPanel
									panel-size="dense"
									min-height-class="min-h-0"
									:loading="showLicensePlaceholder"
									:empty="!showLicensePlaceholder && isQuotaOverviewEmpty"
									empty-title="尚無配額資料"
								>
									<div class="space-y-6">
										<section
											class="rounded-xl border border-white/15 bg-white/5 p-4 2xl:p-5"
											:class="quotaOverview.pool.licensed ? '' : 'opacity-60'"
											aria-label="共用點數池"
										>
											<div class="flex flex-wrap items-center justify-between gap-2">
												<h3 class="text-base font-semibold text-white 2xl:text-lg">共用點數池</h3>
												<QuotaStatusBadge :status="quotaOverview.pool.status" />
											</div>
											<p class="mt-1 text-xs text-white/50 2xl:text-sm">
												基礎設施、環境品質、能源與電梯樓層偵測 DI 點共用同一份點數額度。
											</p>

											<div class="mt-4 flex flex-wrap items-baseline gap-x-6 gap-y-1">
												<p class="text-white">
													<span class="text-3xl font-semibold 2xl:text-4xl">{{ quotaOverview.pool.usedPoints }}</span>
													<span class="ml-1 text-sm text-white/60 2xl:text-base">點已用</span>
												</p>
												<p class="text-sm text-white/70 2xl:text-base">
													上限 {{ quotaOverview.pool.limitText }}
												</p>
												<p v-if="quotaOverview.pool.remainingPoints != null" class="text-sm text-white/70 2xl:text-base">
													剩餘 {{ quotaOverview.pool.remainingPoints }} 點
												</p>
											</div>

											<div
												v-if="quotaOverview.pool.usedPercent != null"
												class="mt-3 h-2 overflow-hidden rounded-full bg-white/10"
												role="progressbar"
												aria-label="共用點數池使用率"
												aria-valuemin="0"
												aria-valuemax="100"
												:aria-valuenow="quotaOverview.pool.usedPercent"
											>
												<div
													class="h-full rounded-full transition-all duration-300"
													:class="getPoolBarClass(quotaOverview.pool.status.kind)"
													:style="{ width: `${quotaOverview.pool.usedPercent}%` }"
												/>
											</div>

											<p
												v-if="quotaOverview.pool.grants.length > 0"
												class="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-white/60 2xl:text-sm"
											>
												<span>授予來源</span>
												<span
													v-for="grant in quotaOverview.pool.grants"
													:key="grant.id"
													class="rounded-full bg-cyan-500/15 px-2.5 py-0.5 text-cyan-100 ring-1 ring-cyan-400/30"
												>
													{{ grant.roleLabel }} {{ grant.maxText }}
												</span>
											</p>
										</section>

										<section v-if="quotaOverview.poolMembers.length > 0" aria-label="點數模組">
											<h3 class="mb-2 text-sm font-semibold text-white/85 2xl:text-base">
												點數模組<span class="ml-2 font-normal text-white/50">計入共用點數池，無個別上限</span>
											</h3>
											<div class="overflow-hidden rounded-xl border border-white/15">
												<table class="w-full border-collapse">
													<thead class="bg-white/5">
														<tr class="text-left text-sm text-white/70 2xl:text-base">
															<th class="px-4 py-3 font-medium">模組</th>
															<th class="px-4 py-3 font-medium">佔用點數</th>
															<th class="px-4 py-3 font-medium">佔池比例</th>
															<th class="px-4 py-3 font-medium">狀態</th>
														</tr>
													</thead>
													<tbody>
														<tr
															v-for="row in quotaOverview.poolMembers"
															:key="row.key"
															class="border-t border-white/10 text-sm text-white/80 2xl:text-base"
															:class="row.licensed ? '' : 'opacity-50'"
														>
															<td class="px-4 py-3">
																<span class="font-medium text-white">{{ row.label }}</span>
															</td>
															<td class="px-4 py-3">{{ row.usedText }}</td>
															<td class="px-4 py-3">{{ row.sharePercent }}%</td>
															<td class="px-4 py-3"><QuotaStatusBadge :status="row.status" /></td>
														</tr>
													</tbody>
												</table>
											</div>
										</section>

										<section v-if="quotaOverview.deviceModules.length > 0" aria-label="台數模組">
											<h3 class="mb-2 text-sm font-semibold text-white/85 2xl:text-base">
												台數模組<span class="ml-2 font-normal text-white/50">依設備台數計額度</span>
											</h3>
											<div class="overflow-hidden rounded-xl border border-white/15">
												<table class="w-full border-collapse">
													<thead class="bg-white/5">
														<tr class="text-left text-sm text-white/70 2xl:text-base">
															<th class="px-4 py-3 font-medium">模組</th>
															<th class="px-4 py-3 font-medium">使用量</th>
															<th class="px-4 py-3 font-medium">上限</th>
															<th class="px-4 py-3 font-medium">狀態</th>
														</tr>
													</thead>
													<tbody>
														<tr
															v-for="row in quotaOverview.deviceModules"
															:key="row.key"
															class="border-t border-white/10 text-sm text-white/80 2xl:text-base"
															:class="row.licensed ? '' : 'opacity-50'"
														>
															<td class="px-4 py-3">
																<span class="font-medium text-white">{{ row.label }}</span>
															</td>
															<td class="px-4 py-3">{{ row.usedText }}</td>
															<td class="px-4 py-3">{{ row.maxText }}</td>
															<td class="px-4 py-3"><QuotaStatusBadge :status="row.status" /></td>
														</tr>
													</tbody>
												</table>
											</div>
										</section>
									</div>
								</AsyncPanel>

								<template #fallback>
									<AsyncPanel loading panel-size="dense" />
								</template>
							</ClientOnly>
						</template>

						<template #keys>
							<ClientOnly>
								<AsyncPanel
									panel-size="dense"
									min-height-class="min-h-0"
									:loading="showLicensePlaceholder"
									:empty="!showLicensePlaceholder && licenseListRows.length === 0"
									empty-title="尚無授權記錄"
									empty-description="無主／副 LK 資料"
									empty-min-height-class="min-h-[360px] 2xl:min-h-[480px]"
									loading-min-height-class="min-h-[360px] 2xl:min-h-[480px]"
								>
									<div class="space-y-4">
										<div
											v-for="entry in licenseListRows"
											:key="entry.id"
											class="rounded-xl border border-white/15 bg-white/5 p-4 2xl:p-5"
										>
											<div class="flex flex-wrap items-center gap-2 gap-y-1">
												<span
													class="rounded-full bg-white/10 px-2.5 py-0.5 text-xs font-medium text-white/85 ring-1 ring-white/15 2xl:text-sm"
												>
													{{ entry.roleLabel }}
												</span>
												<code
													v-if="entry.licenseKey"
													class="break-all text-sm text-cyan-100/95 2xl:text-base"
													>{{ entry.licenseKey }}</code
												>
											</div>
											<div class="mt-3 flex flex-wrap gap-2 2xl:gap-3">
												<span
													v-for="fk in entry.features"
													:key="`${entry.id}-${fk}`"
													class="rounded-full bg-emerald-500/15 px-3 py-1 text-sm text-emerald-100 ring-1 ring-emerald-400/30 2xl:px-4 2xl:py-1.5 2xl:text-base"
												>
													{{ featureLabels[fk] ?? fk }}
													<span class="ml-1 text-white/70">({{ featureQuotaText(entry, fk) }})</span>
												</span>
												<span
													v-if="entryPoolGrantText(entry)"
													class="rounded-full bg-cyan-500/15 px-3 py-1 text-sm text-cyan-100 ring-1 ring-cyan-400/30 2xl:px-4 2xl:py-1.5 2xl:text-base"
												>
													共用點數池
													<span class="ml-1 text-white/70">({{ entryPoolGrantText(entry) }})</span>
												</span>
											</div>
										</div>
									</div>
								</AsyncPanel>

								<template #fallback>
									<AsyncPanel loading panel-size="dense" />
								</template>
							</ClientOnly>
						</template>
					</PageTabs>
				</div>
			</section>
		</div>
	</div>

	<ConfirmDialog
		v-model="showConfirmDialog"
		:title="confirmDialogConfig.title"
		:message="confirmDialogConfig.message"
		:details="confirmDialogConfig.details"
		:type="confirmDialogConfig.type"
		:confirm-text="confirmDialogConfig.confirmText"
		:cancel-text="confirmDialogConfig.cancelText"
		@confirm="handleConfirmDialogConfirm"
		@cancel="handleConfirmDialogCancel"
	/>
</template>

<script setup lang="ts">
import { TOAST } from "~/config/toastCatalog";
import {
	LICENSE_FEATURE_KEYS,
	getFeatureQuotaKind,
	type FeatureKey,
	type LicenseEntitlementRole,
	type LicenseQuotaMap,
	type LicenseState
} from "~/types/license";
import { useApiBase } from "~/composables/core/useApiBase";
import { useAdminOnly, usePlatformAdmin } from "~/composables/core/useAuth";
import { useLicense } from "~/composables/core/useLicense";
import { useToast } from "~/composables/core/useToast";
import { useErrorHandler } from "~/composables/core/useErrorHandler";
import { useConfirmDialog } from "~/composables/core/useConfirmDialog";
import ConfirmDialog from "~/components/common/ConfirmDialog.vue";
import AsyncPanel from "~/components/common/AsyncPanel.vue";
import PageTabs from "~/components/common/PageTabs.vue";
import QuotaStatusBadge from "~/components/license/QuotaStatusBadge.vue";
import { formatPoolMaxText, formatQuotaMaxText } from "~/utils/licenseFormat";
import { buildLicenseQuotaOverview, type QuotaStatusKind } from "~/utils/licenseQuotaOverview";

definePageMeta({
	layout: "auxiliary"
});

const featureLabels: Record<string, string> = {
	people_counting: "人流統計",
	roll_call: "時段簽到",
	environment: "環境品質",
	surveillance: "影像監控",
	vehicle_access: "車輛進出"
};

const canAdmin = useAdminOnly();
const canPlatformAdmin = usePlatformAdmin();

const { request } = useApiBase();
const { license, fetchLicense, isLoaded, mutateLicense, watchRuntimeSync } = useLicense();
watchRuntimeSync();
const toast = useToast();
const { handleError } = useErrorHandler();

const confirmDialog = useConfirmDialog();
const showConfirmDialog = computed({
	get: () => confirmDialog.showDialog.value,
	set: (value: boolean) => {
		confirmDialog.showDialog.value = value;
	}
});
const confirmDialogConfig = computed(() => confirmDialog.config.value);

type ResetConfirmStep = "idle" | "content" | "execute";
const resetConfirmStep = ref<ResetConfirmStep>("idle");

const offlineStep = ref<1 | 2>(1);
const overviewTab = ref<"quota" | "keys">("quota");
const overviewTabs = [
	{ id: "quota" as const, label: "配額詳情" },
	{ id: "keys" as const, label: "授權清單" }
];

const getPillButtonClass = (isActive: boolean) => {
	return isActive
		? "border-white/25 bg-white/10 text-white"
		: "border-white/10 bg-white/5 text-white/80 hover:bg-white/10";
};

const getStepCircleClass = (isActive: boolean) => {
	return isActive
		? "bg-cyan-500/25 text-cyan-100 ring-cyan-400/40"
		: "bg-white/10 text-white/70 ring-white/20";
};

const leftColumnRef = ref<HTMLElement | null>(null);
const rightPanelMaxHeight = ref<number | null>(null);
const isLgUp = ref(false);

const rightPanelStyle = computed<Record<string, string>>(() => {
	if (!isLgUp.value) return {};
	if (!rightPanelMaxHeight.value) return {};
	// 固定高度以維持左右同高；右側內容超出時在卡片內捲動
	return { height: `${rightPanelMaxHeight.value}px` };
});

const licenseKeyInput = ref("");
const requestFileLicenseKeyInput = ref("");
const offlineResponsePayload = ref<Record<string, unknown> | null>(null);
const offlineResponseFileName = ref("");
const offlineResponseFileInputRef = ref<HTMLInputElement | null>(null);

const isSubmittingOnline = ref(false);
const isGeneratingRequestFile = ref(false);
const isSubmittingOffline = ref(false);
const isResettingLicense = ref(false);

const isMounted = ref(false);
const showLicensePlaceholder = computed(() => !isMounted.value || !isLoaded.value);

const canSubmitLicenseKey = computed(() => !!licenseKeyInput.value.trim());
const canGenerateRequestFile = computed(() => !!requestFileLicenseKeyInput.value.trim());

const isActivated = computed(() => (license.value.features?.length ?? 0) > 0);
const licenseStatusText = computed(() => (isActivated.value ? "已啟用" : "未啟用"));

const activationMethodText = computed(() => {
	const raw = String(license.value.activationMethod ?? "").trim();
	if (!raw) return "-";
	if (raw === "online") return "線上";
	if (raw === "offline") return "離線";
	if (raw === "open_all") return "全功能開啟（測試）";
	return raw;
});

const quotaOverview = computed(() =>
	buildLicenseQuotaOverview(license.value, (key) => featureLabels[key] ?? key)
);

const isQuotaOverviewEmpty = computed(
	() => quotaOverview.value.poolMembers.length + quotaOverview.value.deviceModules.length === 0
);

const POOL_BAR_CLASSES: Record<QuotaStatusKind, string> = {
	muted: "bg-white/30",
	rose: "bg-rose-400/80",
	amber: "bg-amber-400/80",
	emerald: "bg-emerald-400/80"
};

const getPoolBarClass = (kind: QuotaStatusKind) => POOL_BAR_CLASSES[kind];

const featureQuotaText = (entry: LicenseListRow, key: FeatureKey) => {
	return formatQuotaMaxText(
		getFeatureQuotaKind(license.value.quotaUnits, key),
		entry.quotas?.[key]?.maxDevices
	);
};

/** 該 LK 授予的共用點數池上限文字；未授予池額度回傳空字串 */
const entryPoolGrantText = (entry: LicenseListRow) => {
	const grant = entry.quotas?.points_pool;
	if (!grant || grant.maxPoints == null) return "";
	return formatPoolMaxText(grant.maxPoints);
};

type LicenseListRow = {
	id: string;
	licenseKey: string;
	roleLabel: string;
	features: FeatureKey[];
	quotas?: LicenseQuotaMap;
};

const ENTITLEMENT_ROLE_LABELS: Record<LicenseEntitlementRole, string> = {
	main: "主 License Key",
	extension: "副 License Key"
};

const licenseListRows = computed<LicenseListRow[]>(() => {
	if (showLicensePlaceholder.value) return [];

	const method = String(license.value.activationMethod ?? "").trim();
	if (method === "open_all") {
		return [
			{
				id: "open-all",
				licenseKey: "",
				roleLabel: "全功能開啟（測試）",
				features: [...LICENSE_FEATURE_KEYS],
				quotas: {}
			}
		];
	}

	return (license.value.licenseEntitlements ?? []).map((e, i) => ({
		id: `${e.licenseKey ?? e.role}-${i}`,
		licenseKey: e.licenseKey ?? "",
		roleLabel: ENTITLEMENT_ROLE_LABELS[e.role] ?? "副 License Key",
		features: [...e.features],
		quotas: e.quotas ?? {}
	}));
});

const refreshLicense = async () => {
	await fetchLicense({ force: true });
};

const reportLicenseCommit = async (result: LicenseState, message: string) => {
	if (result.runtimeSync === "pending") toast.info(`${message}，背景服務同步中`);
	else toast.success(message);

	try {
		await refreshLicense();
	} catch (error) {
		handleError(error, "授權已儲存，重新載入失敗");
	}
};

const clearOfflineResponseSelection = () => {
	offlineResponsePayload.value = null;
	offlineResponseFileName.value = "";
	if (offlineResponseFileInputRef.value) offlineResponseFileInputRef.value.value = "";
};

const handleActivateOnline = async () => {
	if (!canAdmin.value) return;
	if (!canSubmitLicenseKey.value || isSubmittingOnline.value) return;
	isSubmittingOnline.value = true;
	try {
		const lk = licenseKeyInput.value.trim();
		const result = await mutateLicense("activate", { licenseKey: lk });
		await reportLicenseCommit(result, TOAST.LICENSE_ONLINE_ACTIVATED);
	} catch (error) {
		handleError(error, "線上啟用失敗", { context: "save" });
	} finally {
		isSubmittingOnline.value = false;
	}
};

const handleResetLicense = async () => {
	if (!canPlatformAdmin.value || isResettingLicense.value) return;
	isResettingLicense.value = true;
	try {
		const result = await mutateLicense("reset");
		offlineStep.value = 1;
		clearOfflineResponseSelection();
		await reportLicenseCommit(result, TOAST.LICENSE_LOCAL_RESET);
	} catch (error) {
		handleError(error, "重置授權失敗");
	} finally {
		isResettingLicense.value = false;
	}
};

const handleRequestResetLicense = () => {
	if (!canPlatformAdmin.value || showLicensePlaceholder.value || isResettingLicense.value) return;
	resetConfirmStep.value = "content";
	confirmDialog.show({
		type: "warning",
		title: "確認重置內容",
		message: "即將重置本地授權狀態，以下資料會被清除：",
		details:
			"已啟用功能、配額與使用量、序號（SN）、主／副 License Key、離線啟用指紋、副 LK 清單與授權清單（licenseEntitlements）。",
		confirmText: "下一步",
		cancelText: "取消"
	});
};

const handleConfirmDialogConfirm = async () => {
	if (resetConfirmStep.value === "content") {
		resetConfirmStep.value = "execute";
		await nextTick();
		confirmDialog.show({
			type: "danger",
			title: "確認執行重置",
			message: "確定要執行「重置授權」嗎？",
			details: "此動作無法復原；請再次確認已完成備份或已了解影響範圍。",
			confirmText: "確定重置",
			cancelText: "返回"
		});
		return;
	}

	if (resetConfirmStep.value === "execute") {
		if (!canPlatformAdmin.value) {
			resetConfirmStep.value = "idle";
			return;
		}
		resetConfirmStep.value = "idle";
		await handleResetLicense();
	}
};

const handleConfirmDialogCancel = () => {
	resetConfirmStep.value = "idle";
};

const handleGenerateRequestFile = async () => {
	if (!canAdmin.value) return;
	if (!canGenerateRequestFile.value || isGeneratingRequestFile.value) return;
	isGeneratingRequestFile.value = true;
	try {
		const licenseKey = requestFileLicenseKeyInput.value.trim();
		const data = await request<{ requestFileBase64: string }>("/license/offline-request-file", {
			method: "POST",
			body: { licenseKey }
		});
		const b64 = data?.requestFileBase64 ?? "";
		if (!b64) throw new Error("後端未回傳 requestFileBase64");
		const lk = licenseKey.replace(/-/g, "");
		const blob = new Blob([b64], { type: "text/plain;charset=utf-8" });
		const url = URL.createObjectURL(blob);
		const a = document.createElement("a");
		a.href = url;
		a.download = `license-request-${lk}.txt`;
		a.click();
		URL.revokeObjectURL(url);
		toast.success(TOAST.LICENSE_REQUEST_DOWNLOADED);
		clearOfflineResponseSelection();
		offlineStep.value = 2;
	} catch (error) {
		handleError(error, "產生 request file 失敗", { context: "save" });
	} finally {
		isGeneratingRequestFile.value = false;
	}
};

const handleImportOffline = async () => {
	if (!canAdmin.value) return;
	const payload = offlineResponsePayload.value;
	if (!payload || isSubmittingOffline.value) return;
	isSubmittingOffline.value = true;
	try {
		const result = await mutateLicense("offline-import", payload);
		clearOfflineResponseSelection();
		await reportLicenseCommit(result, TOAST.LICENSE_OFFLINE_IMPORTED);
	} catch (error) {
		handleError(error, "離線授權匯入失敗", { context: "save" });
	} finally {
		isSubmittingOffline.value = false;
	}
};

const handleOfflineFileLabelKeyDown = (e: KeyboardEvent) => {
	if (!canAdmin.value) return;
	if (e.key !== "Enter" && e.key !== " ") return;
	e.preventDefault();
	offlineResponseFileInputRef.value?.click();
};

const handleOfflineResponseFileChange = async (e: Event) => {
	if (!canAdmin.value) return;
	const input = e.target as HTMLInputElement | null;
	const file = input?.files?.[0];
	if (!file) return;

	try {
		const text = await file.text();
		const parsed: unknown = JSON.parse(text);
		if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
			throw new Error("格式錯誤");
		}
		offlineResponsePayload.value = parsed as Record<string, unknown>;
		offlineResponseFileName.value = file.name;
		toast.success(TOAST.LICENSE_FILE_LOADED);
	} catch {
		clearOfflineResponseSelection();
		toast.error(TOAST.LICENSE_INVALID_JSON);
	} finally {
		if (input) input.value = "";
	}
};

onMounted(() => {
	isMounted.value = true;
	void refreshLicense();

	const mql = window.matchMedia("(min-width: 1024px)");
	const updateIsLg = () => {
		isLgUp.value = mql.matches;
	};
	updateIsLg();
	mql.addEventListener("change", updateIsLg);

	const updateRightPanelMaxHeight = () => {
		const el = leftColumnRef.value;
		if (!el) return;
		rightPanelMaxHeight.value = Math.max(0, Math.floor(el.getBoundingClientRect().height));
	};

	updateRightPanelMaxHeight();

	if (leftColumnRef.value) {
		const ro = new ResizeObserver(() => updateRightPanelMaxHeight());
		ro.observe(leftColumnRef.value);
		window.addEventListener("resize", updateRightPanelMaxHeight, { passive: true });

		onUnmounted(() => {
			ro.disconnect();
			window.removeEventListener("resize", updateRightPanelMaxHeight);
			mql.removeEventListener("change", updateIsLg);
		});
	}
});

watch(
	() => isActivated.value,
	val => {
		if (!val) return;
		licenseKeyInput.value = "";
		requestFileLicenseKeyInput.value = "";
	}
);
</script>
