<template>
	<DeviceManageDialogShell
		:model-value="modelValue"
		:title="dialogTitleText"
		:title-meta="locationName"
		title-id="pc-access-manage-title"
		:is-ui-locked="isUiLocked"
		:sync-progress="syncOverlayProgress"
		@close="handleClose"
		@open-warnings="openWarningsDialog"
	>
		<div v-if="locationId == null" class="py-12 text-center text-white/60">請先選擇地點</div>

		<LocationMembersGroupPanel
			v-else
			:group-tree="groupTree"
			:selected-child-group-id="selectedChildGroupId"
			:member-count-by-child-id="memberCountByChildId"
			:has-ungrouped-candidates="hasUngroupedCandidates"
			:selected-group-label="selectedGroupLabel"
			:is-group-tree-loading="isGroupTreeLoading"
			:group-tree-error="groupTreeError"
			:members-query="membersQuery"
			search-input-id="people-counting-access-members-search"
			:filtered-candidates="filteredCandidates"
			:has-filtered-candidates="hasFilteredCandidates"
			:can-edit-members="canEditMembers"
			:is-applying-members="isApplyingMembers || isUiLocked"
			:is-loading-members="isLoadingMembersPanel"
			:members-error="membersError"
			:is-all-filtered-kept="isAllFilteredKept"
			:is-member-kept="isMemberKept"
			:memo-token="membersListMemoToken"
			@update:members-query="membersQuery = $event"
			@search="handleSearchMembers"
			@select-child="selectChildGroup"
			@toggle-select-all="handleToggleSelectAllFiltered"
			@toggle-member="toggleMember"
			@apply="handleApplyMembers"
		>
			<template #toolbar>
				<DeviceSyncStep2Toolbar
					:description="panelDescription"
					:warnings-count="syncWarnings.length"
					:can-resync="!isSoyalSource && canDeviceSync"
					:is-resync-disabled="isSyncButtonDisabled"
					:is-resyncing="isCurrentlySyncing"
					:resync-aria-label="resyncAriaLabel"
					@open-warnings="openWarningsDialog"
					@resync="handleSync"
				/>
			</template>
			<template #person-indicators="{ person }">
				<PersonnelSyncCredentialIndicators :items="syncIndicatorsForPerson(person)" />
			</template>
		</LocationMembersGroupPanel>
	</DeviceManageDialogShell>

	<PersonnelSyncWarningsDialog
		v-model="showWarningsDialog"
		:sync-warnings="syncWarnings"
		:sync-warning-type-label="syncWarningTypeLabel"
	/>
	<UnsavedRouteGuard ref="closeGuard" :dirty="modelValue && hasMemberChanges" :saving="modelValue && (isApplyingMembers || isUiLocked)" @close="emit('update:modelValue', false)" />
</template>

<script setup lang="ts">
import UnsavedRouteGuard from "~/components/common/UnsavedRouteGuard.vue"
import { computed, toRef } from "vue"
import type { Person } from "~/types/personnel"
import DeviceManageDialogShell from "~/components/personnel/device-sync/DeviceManageDialogShell.vue"
import DeviceSyncStep2Toolbar from "~/components/personnel/device-sync/DeviceSyncStep2Toolbar.vue"
import LocationMembersGroupPanel from "~/components/personnel/LocationMembersGroupPanel.vue"
import PersonnelSyncCredentialIndicators from "~/components/personnel/PersonnelSyncCredentialIndicators.vue"
import PersonnelSyncWarningsDialog from "~/components/personnel/dialogs/PersonnelSyncWarningsDialog.vue"
import type { useLocationAccessSync } from "~/composables/systems/personnel/useLocationAccessSync"
import { useLocationDeviceManageDialog } from "~/composables/systems/personnel/useLocationDeviceManageDialog"
import { buildLocationMemberSyncIndicators } from "~/utils/syncCredentialIcons"

const props = defineProps<{
	modelValue: boolean
	locationId: number | null
	locationName?: string | null
	dataSource?: "yscp" | "access_control" | "isapi_camera" | string | null
	/** roll_call＝簽到應到名單文案；預設人流進出 */
	purpose?: "people_counting" | "roll_call" | null
	canEditMembers: boolean
	canDeviceSync: boolean
	accessSync: ReturnType<typeof useLocationAccessSync>
}>()

const emit = defineEmits<{
	"update:modelValue": [value: boolean]
	synced: []
	membersUpdated: []
}>()

const isCameraSource = computed(() => props.dataSource === "isapi_camera")
const isSoyalSource = computed(() => props.dataSource === "soyal")
const isRollCallPurpose = computed(() => props.purpose === "roll_call")
const dialogTitleText = computed(() =>
	isRollCallPurpose.value ? "門禁管理（時段簽到）" : "門禁管理",
)
const panelDescription = computed(() => {
	if (isSoyalSource.value) {
		return "套用權限後，平台會同步卡片授權至 701 控制器。右側圖示顯示同步狀態。"
	}
	if (isCameraSource.value) {
		return "勾選允許此地點辨識的人員；套用後名單先寫入平台，再同步人臉至攝影機（撤權須等同步完成）。右側圖示為設備套用狀態。"
	}
	if (isRollCallPurpose.value) {
		return "勾選此地點應到／可簽到人員；套用後名單先寫入平台，再同步至設備（撤權須等設備同步完成才真正失效）。"
	}
	return "勾選允許進出此地點的人員；套用後名單先寫入平台，再同步至設備（撤權須等同步完成）。右側圖示為設備套用狀態。"
})
const resyncAriaLabel = computed(() =>
	isCameraSource.value ? "重新同步此地點至攝影機" : "重新同步此地點至門禁設備",
)

const { syncOneLocation } = props.accessSync

const {
	showWarningsDialog,
	syncWarnings,
	syncWarningTypeLabel,
	openWarningsDialog,
	groupTree,
	isGroupTreeLoading,
	groupTreeError,
	selectedChildGroupId,
	selectedGroupLabel,
	memberCountByChildId,
	hasUngroupedCandidates,
	filteredCandidates,
	hasFilteredCandidates,
	selectChildGroup,
	membersQuery,
	isApplyingMembers,
	membersError,
	isMemberKept,
	toggleMember,
	isAllFilteredKept,
	handleToggleSelectAllFiltered,
	handleSearchMembers,
	applyMembers,
	isUiLocked,
	syncOverlayProgress,
	isCurrentlySyncing,
	isSyncButtonDisabled,
	hasMemberChanges,
	isLoadingMembersPanel,
} = useLocationDeviceManageDialog({
	modelValue: toRef(props, "modelValue"),
	locationId: toRef(props, "locationId"),
	syncEngine: toRef(props, "accessSync"),
})

const closeGuard = ref<InstanceType<typeof UnsavedRouteGuard> | null>(null)
const handleClose = () => closeGuard.value?.requestClose()

const locationSyncRows = computed(() =>
	props.locationId != null ? props.accessSync.getSyncStepRowsForLocation(props.locationId) : [],
)

/** 同步狀態變更時刷新人員卡圖示（配合 v-memo） */
const membersListMemoToken = computed(
	() => `${props.accessSync.syncCandidatesEpoch?.value ?? 0}:${isCurrentlySyncing.value ? 1 : 0}`,
)

const syncIndicatorsForPerson = (person: Person) => {
	if (props.locationId == null) return []
	void locationSyncRows.value
	void props.accessSync.syncCandidatesEpoch?.value
	void isCurrentlySyncing.value
	const row = props.accessSync.getSyncRowByEmployeeNo(props.locationId, person.employee_no)
	const candidate =
		props.accessSync.getSyncCandidateByEmployeeNo?.(props.locationId, person.employee_no) ?? null
	return buildLocationMemberSyncIndicators({
		row,
		candidate,
		locationId: props.locationId,
		mode: isSoyalSource.value ? "soyal" : isCameraSource.value ? "isapi_camera" : "access_control",
		person,
	})
}

const handleApplyMembers = async () => {
	if (!(await applyMembers())) return
	emit("membersUpdated")
	if (props.locationId != null) {
		await props.accessSync.prepareLocationDialog(props.locationId)
	}
}

const handleSync = async () => {
	if (hasMemberChanges.value) return
	if (props.locationId == null) return
	await syncOneLocation(props.locationId)
	if (props.locationId != null) {
		await props.accessSync.prepareLocationDialog(props.locationId)
	}
	emit("synced")
}
</script>
