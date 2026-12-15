<template>
	<Teleport to="body">
		<Transition name="dialog-fade">
			<div
				v-if="modelValue"
				class="fixed inset-0 z-[2000] flex items-center justify-center bg-[rgba(5,24,40,0.8)] backdrop-blur-[10px]"
			>
				<div
					class="dialog-panel-bg flex h-[min(90vh,880px)] max-h-[90vh] min-h-0 w-full max-w-4xl flex-col gap-4 overflow-hidden rounded-3xl p-7 2xl:gap-6 2xl:p-8"
					role="dialog"
					aria-modal="true"
					:aria-label="isEditingPerson ? '編輯人員' : '新增人員'"
				>
					<header class="flex shrink-0 items-center justify-between gap-3">
						<div class="flex min-w-0 flex-wrap items-center gap-3">
							<h3
								class="shrink-0 text-xl font-semibold tracking-[4px] text-white 2xl:text-2xl"
							>
								{{ isEditingPerson ? "編輯人員" : "新增人員" }}
							</h3>
							<nav
								class="flex flex-wrap items-center gap-1.5"
								role="tablist"
								aria-label="人員表單分頁"
							>
								<button
									type="button"
									role="tab"
									:aria-selected="mainTab === 'profile'"
									class="rounded-lg px-3 py-1 text-sm transition-colors 2xl:px-3.5 2xl:py-1.5 2xl:text-base"
									:class="
										mainTab === 'profile'
											? 'bg-cyan-500/80 text-white'
											: 'border border-white/20 bg-white/5 text-white/80 hover:bg-white/10'
									"
									@click="mainTab = 'profile'"
								>
									基本資料
								</button>
								<button
									type="button"
									role="tab"
									:aria-selected="mainTab === 'entitlements'"
									:disabled="!canOpenEntitlementsTab || isSubmitting"
									class="rounded-lg px-3 py-1 text-sm transition-colors 2xl:px-3.5 2xl:py-1.5 2xl:text-base disabled:cursor-not-allowed disabled:opacity-40"
									:class="
										mainTab === 'entitlements'
											? 'bg-cyan-500/80 text-white'
											: 'border border-white/20 bg-white/5 text-white/80 hover:bg-white/10'
									"
									:title="canOpenEntitlementsTab ? undefined : '請先儲存人員'"
									@click="handleSelectEntitlementsTab"
								>
									授權與同步
								</button>
							</nav>
							<FormChangeIndicator
								v-if="state.ui.hasUnsavedChanges.value && mainTab === 'profile'"
								:has-changes="state.ui.hasUnsavedChanges.value"
								:changed-fields="state.ui.changedFieldsList.value"
							/>
						</div>
						<button
							type="button"
							class="cursor-pointer border-none bg-transparent text-[1.75rem] leading-none text-white transition-opacity hover:opacity-70"
							aria-label="關閉"
							@click="handleClose"
						>
							&times;
						</button>
					</header>

					<p v-if="formErrorText && mainTab === 'profile'" class="form-error-text shrink-0" role="alert">
						{{ formErrorText }}
					</p>

					<div class="show-scrollbar min-h-0 flex-1 overflow-y-auto pe-1">
					<form
						v-show="mainTab === 'profile'"
						:inert="isSubmitting"
						class="grid grid-cols-2 gap-4 2xl:gap-6"
						novalidate
						@submit.prevent="handleSubmit"
						@input="clearValidationError"
					>
						<div
							v-if="canCaptureFromDevice && !hasAccessControlDevices"
							class="col-span-2 rounded-lg border border-white/20 bg-white/5 p-3 text-xs text-white/70 2xl:text-sm"
							role="status"
						>
							如需從設備讀取資料，請先在設備管理新增門禁設備。
						</div>

						<div class="flex flex-col gap-2 text-sm text-white/80 2xl:text-base">
							<p>大頭照</p>
							<div class="gap-2 rounded-xl border border-white/10 bg-white/5 p-3">
								<div class="flex items-center gap-4">
									<div
										class="flex h-24 w-24 shrink-0 overflow-hidden rounded-full border border-white/20 bg-white/10 2xl:h-28 2xl:w-28"
									>
										<img
											v-if="resolvedFaceUrl"
											:src="resolvedFaceUrl"
											alt="大頭照預覽"
											class="h-full w-full object-cover"
										/>
										<div
											v-else
											class="flex h-full w-full items-center justify-center text-2xl text-white/40"
											aria-hidden="true"
										>
											?
										</div>
									</div>

									<div class="flex flex-col gap-3">
										<input
											ref="faceFileInputRef"
											type="file"
											accept="image/*"
											class="hidden"
											aria-label="選擇大頭照"
											@change="handleFaceFileChange"
										/>
										<button
											type="button"
											class="w-full rounded-lg bg-white/20 px-3 py-2 text-sm text-white hover:bg-white/30 focus:outline-none focus:ring-2 focus:ring-white/30 md:w-auto"
											@click="triggerFaceFileSelect"
										>
											上傳圖片
										</button>
										<button
											v-if="resolvedFaceUrl"
											type="button"
											class="w-full rounded-lg bg-white/10 px-3 py-2 text-sm text-white/80 hover:bg-white/20 focus:outline-none focus:ring-2 focus:ring-white/20 md:w-auto"
											@click="handleClearFace"
										>
											清除
										</button>
									</div>
								</div>

								<div v-if="canShowCaptureActions" class="flex items-center gap-3 pt-3">
									<div class="w-full md:max-w-[240px]">
										<FilterDropdown
											v-model="localCaptureDeviceIdString"
											:options="accessControlDeviceOptions"
											placeholder="選擇來源設備"
											text-size="text-sm 2xl:text-base"
										/>
									</div>
									<PermissionActionButton
										native-type="button"
										:allowed="canShowCaptureActions"
										:disabled="!localCaptureDeviceIdString || isCapturingFace"
										aria-label="從設備截圖"
										class="whitespace-nowrap rounded-lg bg-cyan-500/80 px-3 py-2 text-sm text-white enabled:hover:bg-cyan-400 focus:outline-none focus:ring-2 focus:ring-cyan-300/50"
										@click="handleCaptureFace"
									>
										{{ isCapturingFace ? "截圖中..." : "截圖" }}
									</PermissionActionButton>
								</div>

								<p
									v-if="captureErrorText"
									class="form-error-text-inline"
									role="alert"
									aria-live="polite"
								>
									{{ captureErrorText }}
								</p>
							</div>
						</div>

						<div class="flex flex-col justify-center gap-3">
							<label class="flex flex-col gap-2 text-base text-white/80">
								<span>姓名<span class="required-mark">*</span></span>
								<input
									v-model="state.form.fullName"
									type="text"
									required
									class="form-input-small"
								/>
								<p
									v-if="visibleValidationError?.section === 'name'"
									ref="validationErrorElement"
									class="form-error-text-inline"
									role="alert"
									tabindex="-1"
								>
									{{ visibleValidationError.message }}
								</p>
							</label>

							<label class="flex flex-col gap-2 text-base text-white/80">
								<span>ID<span class="required-mark">*</span></span>
								<input
									v-model="state.form.employeeNo"
									type="text"
									required
									class="form-input-small"
									:readonly="isEditingPerson"
									:title="isEditingPerson ? '建立後無法修改 ID' : undefined"
								/>
								<p
									v-if="visibleValidationError?.section === 'employee-no'"
									ref="validationErrorElement"
									class="form-error-text-inline"
									role="alert"
									tabindex="-1"
								>
									{{ visibleValidationError.message }}
								</p>
							</label>
						</div>

						<label
							id="personnel-section-password"
							class="flex flex-col gap-2 text-base text-white/80"
						>
							<span>密碼設定</span>
							<input
								:value="localPassword"
								type="text"
								inputmode="numeric"
								pattern="[0-9]*"
								class="form-input-small"
								placeholder="僅數字（4~12 碼）"
								aria-label="門禁密碼"
								@input="handlePasswordInput"
							/>
						</label>

						<label class="flex flex-col gap-2 text-base text-white/80">
							<span>群組</span>
							<FilterDropdown
								v-model="localPersonGroupId"
								:options="childGroupOptions"
								placeholder="未分組"
								text-size="text-sm 2xl:text-base"
							/>
							<p
								v-if="visibleValidationError?.section === 'group'"
								ref="validationErrorElement"
								class="form-error-text-inline"
								role="alert"
								tabindex="-1"
							>
								{{ visibleValidationError.message }}
							</p>
						</label>

						<label
							v-for="field in profileFields"
							:key="field.key"
							class="flex flex-col gap-2 text-base text-white/80"
						>
							<span>{{ field.label }}</span>
							<input
								:value="state.form.customFields[field.key] || ''"
								type="text"
								class="form-input-small"
								:maxlength="valueMax"
								:list="field.preset === 'blood_type' ? bloodTypeListId : undefined"
								:aria-label="field.label"
								@input="handleCustomFieldInput(field.key, ($event.target as HTMLInputElement).value)"
							/>
						</label>
						<datalist v-if="hasBloodTypeField" :id="bloodTypeListId">
							<option v-for="option in bloodTypeSuggestions" :key="option" :value="option" />
						</datalist>

						<div class="col-span-2 flex flex-col gap-2 text-sm text-white/80 2xl:text-base">
							<p>門禁有效期限</p>
							<div class="space-y-3 rounded-xl border border-white/10 bg-white/5 p-3">
								<label class="relative inline-flex cursor-pointer items-center">
									<input
										v-model="localIsLongTerm"
										type="checkbox"
										class="peer sr-only"
										aria-label="永久授權：開啟或關閉"
									/>
									<div
										class="peer h-6 w-11 rounded-full bg-white/20 after:absolute after:left-[4px] after:top-[2px] after:h-5 after:w-5 after:rounded-full after:bg-white after:transition-all after:content-[''] peer-checked:bg-cyan-500 peer-checked:after:translate-x-full peer-focus:outline-none 2xl:h-7 2xl:w-14 2xl:after:h-6 2xl:after:w-6"
									></div>
									<span class="ml-3 text-sm 2xl:text-base">永久授權</span>
								</label>

								<div v-if="!localIsLongTerm" class="grid grid-cols-2 gap-3">
									<label class="flex flex-col gap-2 text-sm text-white/80 2xl:text-base">
										<span>起始日<span class="required-mark">*</span></span>
										<input
											v-model="localValidBeginDate"
											type="date"
											required
											class="form-input-small"
											aria-label="門禁有效期限起始日"
										/>
									</label>
									<label class="flex flex-col gap-2 text-sm text-white/80 2xl:text-base">
										<span>結束日<span class="required-mark">*</span></span>
										<input
											v-model="localValidEndDate"
											type="date"
											required
											class="form-input-small"
											aria-label="門禁有效期限結束日"
										/>
									</label>
								</div>
							</div>
						</div>

						<div id="personnel-section-card" class="flex flex-col gap-2 text-sm text-white/80 2xl:text-base">
							<div class="flex items-center justify-between gap-2">
								<p>卡片設定</p>
								<div class="flex items-center gap-2">
									<PersonnelFormItemTabs
										v-model:active-index="activeCardTab"
										:count="state.accessControl.cardItems.value.length"
										:max="MAX_PERSON_CARDS"
										aria-label="卡號"
										@add="handleAddCardTab"
									/>
									<IconTrashButton
										v-if="state.accessControl.cardItems.value.length > 1 || activeCardItem?.cardNo.trim()"
										size="md"
										button-class="flex-shrink-0"
										title="移除目前卡號"
										:aria-label="`移除第 ${activeCardTab + 1} 張卡號`"
										@click="clearValidationError(); handleRemoveCardTab()"
									/>
								</div>
							</div>
							<div class="rounded-xl border border-white/10 bg-white/5 p-3">
								<div v-if="canShowCaptureActions" class="flex flex-col gap-2 md:flex-row md:items-center md:gap-3">
									<div class="w-full md:max-w-[240px]">
										<FilterDropdown
											v-model="localCardDeviceIdString"
											:options="accessControlDeviceOptions"
											placeholder="選擇來源設備"
											text-size="text-sm 2xl:text-base"
										/>
									</div>
									<PermissionActionButton
										native-type="button"
										:allowed="canShowCaptureActions"
										:disabled="!localCardDeviceIdString || isCapturingCard"
										aria-label="從設備讀取卡號"
										class="whitespace-nowrap rounded-lg bg-cyan-500/80 px-3 py-2 text-sm text-white enabled:hover:bg-cyan-400 md:w-auto"
										@click="handleCaptureCard"
									>
										{{ isCapturingCard ? "讀卡中..." : "讀卡" }}
									</PermissionActionButton>
								</div>

								<div v-if="activeCardItem" class="mt-3 flex items-center gap-2">
									<input
										v-model="activeCardNoInput"
										type="text"
										inputmode="numeric"
										maxlength="10"
										pattern="[0-9]*"
										class="form-input w-full max-w-[320px] border-white/30 bg-white/10 py-1.5 text-sm text-white placeholder:text-white/40 2xl:py-2 2xl:text-base"
										placeholder="10 碼數字卡號"
										:aria-label="`第 ${activeCardTab + 1} 張卡號（10 碼）`"
									/>
									<button
										type="button"
										class="whitespace-nowrap rounded-lg bg-violet-500/80 px-3 py-2 text-sm text-white hover:bg-violet-400 disabled:opacity-50"
										:disabled="isGeneratingVirtualCard"
										aria-label="生成卡號"
										@click="handleGenerateVirtualCard"
									>
										{{ isGeneratingVirtualCard ? "產生中..." : "生成卡號" }}
									</button>
								</div>

								<p
									v-if="visibleValidationError?.section === 'card'"
									ref="validationErrorElement"
									class="form-error-text-inline"
									role="alert"
									tabindex="-1"
								>
									{{ visibleValidationError.message }}
								</p>

								<p
									v-if="cardErrorText"
									class="form-error-text-inline"
									role="alert"
									aria-live="polite"
								>
									{{ cardErrorText }}
								</p>
							</div>
						</div>

						<div
							id="personnel-section-fingerprint"
							class="flex flex-col gap-2 text-sm text-white/80 2xl:text-base"
						>
							<div class="flex items-center justify-between gap-2">
								<p>指紋設定</p>
								<div class="flex items-center gap-2">
									<PersonnelFormItemTabs
										v-model:active-index="activeFingerTab"
										:count="state.accessControl.fingerPrintItems.value.length"
										:max="MAX_PERSON_FINGERPRINTS"
										aria-label="指紋"
										@add="handleAddFingerTab"
									/>
									<IconTrashButton
										v-if="state.accessControl.fingerPrintItems.value.length > 1 || activeFingerItem?.fingerData.trim()"
										size="md"
										button-class="flex-shrink-0"
										title="移除目前指紋"
										:aria-label="`移除第 ${activeFingerTab + 1} 筆指紋`"
										@click="clearValidationError(); handleRemoveFingerTab()"
									/>
								</div>
							</div>
							<div class="rounded-xl border border-white/10 bg-white/5 p-3">
								<div v-if="canShowCaptureActions" class="flex items-center gap-2">
									<div class="w-full md:max-w-[240px]">
										<FilterDropdown
											v-model="localFingerDeviceIdString"
											:options="accessControlDeviceOptions"
											placeholder="選擇來源設備"
											text-size="text-sm 2xl:text-base"
										/>
									</div>
									<PermissionActionButton
										native-type="button"
										:allowed="canShowCaptureActions"
										:disabled="!localFingerDeviceIdString || isCapturingFingerPrint"
										aria-label="讀取指紋模板"
										class="whitespace-nowrap rounded-lg bg-cyan-500/80 px-3 py-2 text-sm text-white enabled:hover:bg-cyan-400"
										@click="handleCaptureFingerPrint"
									>
										{{ isCapturingFingerPrint ? "讀取中..." : "讀取" }}
									</PermissionActionButton>
								</div>
								<div v-if="activeFingerItem" class="mt-3 flex flex-wrap items-center gap-2">
									<input
										v-model="activeFingerItem.fingerData"
										type="text"
										class="form-input w-full border-white/30 bg-white/10 py-1.5 text-sm text-white placeholder:text-white/40 2xl:py-2 2xl:text-base"
										placeholder="指紋模板值"
										:aria-label="`第 ${activeFingerTab + 1} 筆指紋模板值`"
										:readonly="activeFingerItem.source === 'captured'"
									/>
								</div>

								<p
									v-if="visibleValidationError?.section === 'fingerprint'"
									ref="validationErrorElement"
									class="form-error-text-inline"
									role="alert"
									tabindex="-1"
								>
									{{ visibleValidationError.message }}
								</p>

								<p
									v-if="fingerPrintErrorText"
									class="form-error-text-inline"
									role="alert"
									aria-live="polite"
								>
									{{ fingerPrintErrorText }}
								</p>
							</div>
						</div>

						<div
							id="personnel-section-license-plate"
							class="col-span-2 flex flex-col gap-3 text-sm text-white/80 2xl:text-base"
						>
							<div class="flex items-center justify-between gap-2">
								<p>車牌設定</p>
								<div class="flex items-center gap-2">
									<PersonnelFormItemTabs
										v-model:active-index="activePlateTab"
										:count="state.form.licensePlateItems.length"
										:max="MAX_PERSON_LICENSE_PLATES"
										aria-label="車牌"
										@add="handleAddPlateTab"
									/>
									<IconTrashButton
										v-if="state.form.licensePlateItems.length > 1 || activePlateItem?.plateNumber.trim()"
										size="md"
										button-class="flex-shrink-0"
										title="移除目前車牌"
										:aria-label="`移除第 ${activePlateTab + 1} 筆車牌`"
										@click="clearValidationError(); handleRemovePlateTab()"
									/>
								</div>
							</div>

							<div
								v-if="activePlateItem"
								class="space-y-3 rounded-xl border border-white/10 bg-white/5 p-3"
							>
								<div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
									<label class="flex flex-col gap-2">
										<span>車牌</span>
										<input
											v-model="activePlateItem.plateNumber"
											type="text"
											class="form-input-small"
											placeholder="例如 ABC1234"
											:aria-label="`第 ${activePlateTab + 1} 筆車牌`"
										/>
									</label>
									<label class="flex flex-col gap-2">
										<span>名單類型</span>
										<FilterDropdown
											v-model="activePlateItem.listType"
											:options="LICENSE_PLATE_LIST_TYPE_OPTIONS"
											placeholder="請選擇名單類型"
											text-size="text-sm 2xl:text-base"
										/>
									</label>
									<fieldset class="grid min-w-0 grid-cols-1 gap-3 sm:col-span-2 sm:grid-cols-2">
										<legend class="mb-2">車牌有效期間</legend>
										<label class="flex flex-col gap-2">
											<span>開始時間</span>
											<DateTimeLocal24Input
												v-model="activePlateItem.effectiveBegin"
												input-class="form-input-small"
												:aria-label="`第 ${activePlateTab + 1} 筆開始時間`"
											/>
										</label>
										<label class="flex flex-col gap-2">
											<span>結束時間</span>
											<DateTimeLocal24Input
												v-model="activePlateItem.effectiveEnd"
												input-class="form-input-small"
												:aria-label="`第 ${activePlateTab + 1} 筆結束時間`"
											/>
										</label>
									</fieldset>
								</div>
								<p
									v-if="visibleValidationError?.section === 'license-plate'"
									ref="validationErrorElement"
									class="form-error-text-inline"
									role="alert"
									tabindex="-1"
								>
									{{ visibleValidationError.message }}
								</p>
							</div>
						</div>

						<div
							class="col-span-2 flex items-center gap-3 text-sm text-white/80 2xl:gap-4 2xl:text-base"
						>
							<label class="relative inline-flex cursor-pointer items-center">
								<input
									v-model="state.form.status"
									type="checkbox"
									value="active"
									true-value="active"
									false-value="inactive"
									class="peer sr-only"
									aria-label="狀態：已啟用或已停用"
								/>
								<div
									class="peer h-6 w-11 rounded-full bg-white/20 after:absolute after:left-[4px] after:top-[2px] after:h-5 after:w-5 after:rounded-full after:bg-white after:transition-all after:content-[''] peer-checked:bg-emerald-500 peer-checked:after:translate-x-full peer-checked:after:border-white peer-focus:outline-none 2xl:h-7 2xl:w-14 2xl:after:h-6 2xl:after:w-6"
								></div>
								<span class="ml-3 text-sm 2xl:text-base">{{
									state.form.status === "active" ? "已啟用" : "已停用"
								}}</span>
							</label>
						</div>

						<footer class="col-span-2 mt-2 flex gap-3 2xl:gap-4">
							<button type="button" class="btn-secondary" @click="handleClose">取消</button>
							<div class="flex-1"></div>
							<button
								type="submit"
								class="btn-primary"
								:disabled="isSubmitting"
							>
								{{ isSubmitting ? "處理中..." : isEditingPerson ? "更新" : "建立" }}
							</button>
						</footer>
					</form>

					<div v-show="mainTab === 'entitlements'">
						<p
							v-if="editingPersonId == null"
							class="py-8 text-center text-sm text-white/60"
						>
							請先儲存基本資料後再設定授權
						</p>
						<PersonnelEntitlementsPanel
							v-else
							:person-id="editingPersonId"
							:active="modelValue && mainTab === 'entitlements'"
							@applied="emit('entitlements-applied')"
							@leave="handleEntitlementsLeave"
						/>
					</div>
					</div>
				</div>
			</div>
		</Transition>
	</Teleport>
</template>

<script setup lang="ts">
import type { PersonnelPersonDialogState, PersonGroup } from "~/types/personnel"
import {
	PERSONNEL_BLOOD_TYPE_SUGGESTIONS,
	PERSONNEL_PROFILE_VALUE_MAX,
	type PersonnelProfileField,
} from "~/utils/personnelProfileFields"
import DateTimeLocal24Input from "~/components/common/DateTimeLocal24Input.vue"
import FilterDropdown from "~/components/common/FilterDropdown.vue"
import FormChangeIndicator from "~/components/common/FormChangeIndicator.vue"
import IconTrashButton from "~/components/common/IconTrashButton.vue"
import PermissionActionButton from "~/components/common/PermissionActionButton.vue"
import PersonnelFormItemTabs from "~/components/personnel/PersonnelFormItemTabs.vue"
import { buildPersonnelChildGroupOptions } from "~/utils/personnelGroups"
import {
	createEmptyLicensePlateFormItem,
	LICENSE_PLATE_LIST_TYPE_OPTIONS,
	MAX_PERSON_LICENSE_PLATES,
} from "~/utils/licensePlateFormUtils"
import {
	MAX_PERSON_CARDS,
	createEmptyCardFormItem,
	sanitizeCardNoInput,
	reconcileCardSourceAfterManualEdit,
} from "~/utils/cardFormUtils"
import {
	MAX_PERSON_FINGERPRINTS,
	createEmptyFingerprintFormItem,
} from "~/utils/fingerprintFormUtils"
import { createFormItemTabHandlers } from "~/utils/personnelFormTabUtils"
import type {
	PersonnelPersonDialogMainTab,
	PersonnelPersonDialogSection,
} from "~/composables/systems/personnel/usePersonnelPersonForm"
import PersonnelEntitlementsPanel from "~/components/personnel/PersonnelEntitlementsPanel.vue"
import { usePeopleCountingAccessRbac } from "~/composables/core/useAccessGate"

const { canEditAccessMembers: canCaptureFromDevice } = usePeopleCountingAccessRbac()

const props = defineProps<{
	modelValue: boolean
	state: PersonnelPersonDialogState
	groupTree: PersonGroup[]
	activeSection: PersonnelPersonDialogSection
	profileFields?: PersonnelProfileField[]
}>()

const mainTab = defineModel<PersonnelPersonDialogMainTab>("mainTab", {
	default: "profile",
})

const profileFields = computed(() => props.profileFields ?? [])

const valueMax = PERSONNEL_PROFILE_VALUE_MAX
const bloodTypeSuggestions = PERSONNEL_BLOOD_TYPE_SUGGESTIONS
const bloodTypeListId = "personnel-blood-type-suggestions"
const hasBloodTypeField = computed(() =>
	profileFields.value.some((field) => field.preset === "blood_type"),
)

const handleCustomFieldInput = (key: string, value: string) => {
	if (!props.state.form.customFields) props.state.form.customFields = {}
	props.state.form.customFields[key] = value
}

const emit = defineEmits<{
	"update:modelValue": [value: boolean]
	submit: []
	"face-file-change": [file: File]
	"clear-face": []
	"capture-face": []
	"capture-card": [tabIndex: number]
	"generate-virtual-card": [tabIndex: number]
	"capture-fingerprint": [tabIndex: number]
	"entitlements-applied": []
}>()

const isEditingPerson = computed(() => props.state.editingPerson.value != null)
const editingPersonId = computed(() => props.state.editingPerson.value?.id ?? null)
const canOpenEntitlementsTab = computed(() => editingPersonId.value != null)

const handleSelectEntitlementsTab = () => {
	if (!canOpenEntitlementsTab.value) return
	mainTab.value = "entitlements"
}

const handleEntitlementsLeave = async (path: string) => {
	emit("update:modelValue", false)
	await navigateTo(path)
}

const sectionScrollTargetId = (section: PersonnelPersonDialogSection): string | null => {
	switch (section) {
		case "password":
			return "personnel-section-password"
		case "card":
			return "personnel-section-card"
		case "fingerprint":
			return "personnel-section-fingerprint"
		case "licensePlate":
			return "personnel-section-license-plate"
		default:
			return null
	}
}

watch(
	() => props.activeSection,
	(section) => {
		if (section === "form") return
		nextTick(() => {
			const id = sectionScrollTargetId(section)
			if (!id) return
			document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" })
		})
	},
)

const formErrorText = computed(() => (props.state.ui.errorMessage.value || "").trim() || null)

const faceFileInputRef = ref<HTMLInputElement | null>(null)

const activeCardTab = ref(0)
const activeFingerTab = ref(0)
const activePlateTab = ref(0)

const {
	activeItem: activeCardItem,
	handleAdd: handleAddCardTab,
	handleRemove: handleRemoveCardTab,
} = createFormItemTabHandlers(props.state.accessControl.cardItems, activeCardTab, {
	max: MAX_PERSON_CARDS,
	createEmpty: createEmptyCardFormItem,
	onClearLastItem: () => {
		props.state.accessControl.cardItems.value[0] = createEmptyCardFormItem()
	},
})

const activeCardNoInput = computed({
	get: () => activeCardItem.value?.cardNo ?? "",
	set: (raw: string) => {
		const item = activeCardItem.value
		if (!item) return
		const cardNo = sanitizeCardNoInput(raw)
		item.cardNo = cardNo
		item.source = reconcileCardSourceAfterManualEdit(cardNo, item.source)
	},
})

const {
	activeItem: activeFingerItem,
	handleAdd: handleAddFingerTab,
	handleRemove: handleRemoveFingerTab,
} = createFormItemTabHandlers(props.state.accessControl.fingerPrintItems, activeFingerTab, {
	max: MAX_PERSON_FINGERPRINTS,
	createEmpty: createEmptyFingerprintFormItem,
	onClearLastItem: () => {
		props.state.accessControl.fingerPrintItems.value[0] = createEmptyFingerprintFormItem()
	},
})

const licensePlateItems = toRef(props.state.form, "licensePlateItems")

const {
	activeItem: activePlateItem,
	handleAdd: handleAddPlateTab,
	handleRemove: handleRemovePlateTab,
} = createFormItemTabHandlers(licensePlateItems, activePlateTab, {
	max: MAX_PERSON_LICENSE_PLATES,
	createEmpty: createEmptyLicensePlateFormItem,
	onClearLastItem: () => {
		licensePlateItems.value[0] = createEmptyLicensePlateFormItem()
	},
})

watch(
	() => props.modelValue,
	(open) => {
		if (!open) return
		activeCardTab.value = 0
		activeFingerTab.value = 0
		activePlateTab.value = 0
	}
)

const validationError = computed(() => props.state.ui.validationError.value)
const validationErrorElement = ref<HTMLElement | null>(null)
const validationTabs = { card: activeCardTab, fingerprint: activeFingerTab, "license-plate": activePlateTab }

const visibleValidationError = computed(() => {
	const error = validationError.value
	if (!error || error.itemIndex == null) return error
	if (!(error.section in validationTabs)) return null
	const activeTab = validationTabs[error.section as keyof typeof validationTabs]
	return activeTab.value === error.itemIndex ? error : null
})

watch(validationError, async (error) => {
	if (!error) return
	if (error.itemIndex != null && error.section in validationTabs) {
		validationTabs[error.section as keyof typeof validationTabs].value = error.itemIndex
	}
	await nextTick()
	validationErrorElement.value?.focus()
})

const clearValidationError = () => {
	props.state.ui.validationError.value = null
}

const childGroupOptions = computed(() => buildPersonnelChildGroupOptions(props.groupTree || []))

const localPersonGroupId = computed<string>({
	get: () => props.state.form.personGroupId || "",
	set: (v) => {
		props.state.form.personGroupId = v
	},
})

const resolvedFaceUrl = computed(() => {
	const url = props.state.ui.facePreviewUrl.value || props.state.form.faceUrl || null
	if (!url) return null
	const trimmed = String(url).trim()
	return trimmed ? trimmed : null
})

const accessControlDeviceOptions = computed(() => {
	return (props.state.accessControl.accessControlDevices.value || []).map((d) => ({
		value: String(d.id),
		label: d.name,
	}))
})

const hasAccessControlDevices = computed(() => accessControlDeviceOptions.value.length > 0)

const canShowCaptureActions = computed(
	() => canCaptureFromDevice.value && hasAccessControlDevices.value
)

const isCapturingFace = computed(() => Boolean(props.state.capture.isCapturingFace.value))
const isCapturingCard = computed(() => Boolean(props.state.capture.isCapturingCard.value))
const isCapturingFingerPrint = computed(() =>
	Boolean(props.state.capture.isCapturingFingerPrint.value)
)
const isSubmitting = computed(() => Boolean(props.state.ui.isSubmitting.value))

const captureErrorText = computed(
	() => (props.state.capture.captureErrorMessage.value || "").trim() || null
)
const cardErrorText = computed(
	() => (props.state.capture.cardErrorMessage.value || "").trim() || null
)

const bindNullableDeviceId = (deviceId: { value: number | null }) =>
	computed<string>({
		get: () => (deviceId.value == null ? "" : String(deviceId.value)),
		set: (v) => {
			deviceId.value = v ? Number(v) : null
		},
	})

const localCaptureDeviceIdString = bindNullableDeviceId(props.state.capture.captureDeviceId)

const localCardDeviceIdString = bindNullableDeviceId(props.state.capture.cardDeviceId)

const isGeneratingVirtualCard = computed(() => props.state.capture.isGeneratingVirtualCard.value)

const handleCaptureCard = () => {
	emit("capture-card", activeCardTab.value)
}

const handleGenerateVirtualCard = () => {
	emit("generate-virtual-card", activeCardTab.value)
}

const handleCaptureFingerPrint = () => {
	emit("capture-fingerprint", activeFingerTab.value)
}

const localFingerDeviceIdString = bindNullableDeviceId(props.state.capture.fingerDeviceId)

const localPassword = computed<string>({
	get: () => props.state.accessControl.password.value || "",
	set: (v) => (props.state.accessControl.password.value = v),
})

const handlePasswordInput = (e: Event) => {
	const input = e.target as HTMLInputElement | null
	if (!input) return
	const next = String(input.value || "").replace(/\D+/g, "")
	if (next !== input.value) input.value = next
	localPassword.value = next
}

const localIsLongTerm = computed<boolean>({
	get: () => Boolean(props.state.accessControl.isLongTerm.value),
	set: (v) => (props.state.accessControl.isLongTerm.value = Boolean(v)),
})

const localValidBeginDate = computed<string>({
	get: () => props.state.accessControl.validBeginDate.value || "",
	set: (v) => (props.state.accessControl.validBeginDate.value = v),
})

const localValidEndDate = computed<string>({
	get: () => props.state.accessControl.validEndDate.value || "",
	set: (v) => (props.state.accessControl.validEndDate.value = v),
})

const fingerPrintErrorText = computed(
	() => (props.state.capture.fingerPrintErrorMessage.value || "").trim() || null
)

const handleClose = () => props.state.ui.requestClose()
const handleSubmit = () => {
	if (mainTab.value === "profile" && !isSubmitting.value) emit("submit")
}
const triggerFaceFileSelect = () => faceFileInputRef.value?.click()
const handleCaptureFace = () => emit("capture-face")

const handleFaceFileChange = (e: Event) => {
	const input = e.target as HTMLInputElement
	const file = input.files?.[0]
	if (file) emit("face-file-change", file)
	input.value = ""
}

const handleClearFace = () => emit("clear-face")

watch(
	() => props.modelValue,
	(open) => {
		if (open) return
		if (faceFileInputRef.value) faceFileInputRef.value.value = ""
	}
)
</script>
