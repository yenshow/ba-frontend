<template>
	<div>
		<div v-if="deviceTabItems.length" class="page-shell">
			<div class="flex flex-wrap items-center justify-between gap-4">
				<header class="me-4 flex flex-col gap-1 2xl:gap-2">
					<h1 class="page-title">設備管理</h1>
					<p class="page-subtitle">管理各類型設備配置與配對</p>
				</header>

				<PageTabs
					v-model="activeTabModel"
					:tabs="deviceTabItems"
					:panels="false"
					list-class="me-auto max-w-full overflow-x-auto show-scrollbar"
					aria-label="設備類型"
					id-prefix="device-tab"
				/>
			</div>

			<PageTabs
				v-model="activeTabModel"
				:tabs="deviceTabItems"
				:list="false"
				single-panel
				:panel-transition="false"
				id-prefix="device-tab"
			>
				<section class="section-card">
					<div class="mb-6 flex flex-wrap items-center justify-between gap-4 2xl:gap-6">
						<h2 class="text-xl font-semibold text-white 2xl:text-2xl">
							{{ currentTabName ? `${currentTabName}管理` : "設備管理" }}
						</h2>
						<div class="flex items-center gap-3 2xl:gap-4">
							<button
								v-if="canManageDeviceModels && activeTab"
								type="button"
								class="rounded-xl bg-blue-500/80 px-4 py-2 text-base text-white hover:bg-blue-400 2xl:px-6 2xl:py-3 2xl:text-lg"
								aria-label="型號管理"
								@click="showDeviceModelDialog = true"
							>
								型號管理
							</button>
							<PermissionActionButton
								:allowed="canCreateDevice"
								aria-label="新增設備"
								class="rounded-xl bg-emerald-500/80 px-4 py-2 text-base text-white enabled:hover:bg-emerald-400 2xl:px-6 2xl:py-3 2xl:text-lg"
								@click="openCreateDevice"
								>新增設備</PermissionActionButton
							>
						</div>
					</div>

					<AsyncPanel
						:loading="isLoading"
						:empty="!isLoading && devices.length === 0"
						:error="listLoadError"
						empty-title="尚無設備資料"
						:empty-description="
							canCreateDevice && currentTabName ? `點擊「新增設備」開始建立${currentTabName}` : ''
						"
					>
						<div :key="`devices-${activeTab}-${offset}`" class="table-scroll">
							<table class="w-full min-w-[720px] text-center">
								<thead>
									<tr class="border-b border-white/20">
										<th class="table-th">設備名稱</th>
										<th v-if="activeTab === 'camera'" class="table-th">
											<FilterDropdown
												:model-value="cameraGroupFilter"
												:options="cameraGroupFilterOptions"
												placeholder="全部"
												text-size="text-sm 2xl:text-base"
												@update:model-value="onCameraGroupFilterUpdate"
											/>
										</th>
										<th v-if="activeTab === 'camera'" class="table-th">攝影機群組</th>
										<th class="table-th">設備型號</th>
										<th class="table-th">
											{{ activeTab === "camera" ? "IP 位址" : "配置資訊" }}
										</th>
										<th class="table-th">狀態</th>
										<th v-if="deviceEnableFeature" class="table-th">啟用</th>
										<th class="table-th">
											<FilterDropdown
												:model-value="dateSortOrder"
												:options="dateSortOptions"
												placeholder="更新時間"
												text-size="text-sm 2xl:text-base"
												@update:model-value="onDateSortUpdate"
											/>
										</th>
										<th class="table-th">操作</th>
									</tr>
								</thead>
								<tbody>
									<template v-for="device in devices" :key="device.id">
										<tr
											class="border-b border-white/10 text-base text-white hover:bg-white/5 2xl:text-lg"
											:class="{
												'opacity-60': deviceEnableFeature && device.enabled === false,
											}"
										>
											<td class="table-td">
												<div class="flex items-center justify-center gap-2">
													<button
														v-if="isNvrCamera(device)"
														type="button"
														class="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded border border-white/30 text-white/80 transition-colors hover:bg-white/10"
														:aria-expanded="expandedNvrId === device.id"
														:aria-label="
															expandedNvrId === device.id ? '收合通道' : '展開通道'
														"
														@click="handleToggleNvrChannels(device.id)"
													>
														<span
															class="inline-block transition-transform"
															:class="expandedNvrId === device.id ? 'rotate-90' : ''"
															aria-hidden="true"
															>›</span
														>
													</button>
													<button
														v-else-if="isSoyalLinkDevice(device)"
														type="button"
														class="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded border border-white/30 text-white/80 transition-colors hover:bg-white/10"
														:aria-expanded="expandedSoyalId === device.id"
														:aria-label="
															expandedSoyalId === device.id ? '收合站號' : '展開站號'
														"
														@click="handleToggleSoyalNodes(device.id)"
													>
														<span
															class="inline-block transition-transform"
															:class="expandedSoyalId === device.id ? 'rotate-90' : ''"
															aria-hidden="true"
															>›</span
														>
													</button>
													<span>{{ device.name }}</span>
												</div>
											</td>
											<td v-if="activeTab === 'camera'" class="table-td">
												<span class="text-white/80">{{ getCameraGroup(device) }}</span>
											</td>
											<td v-if="activeTab === 'camera'" class="table-td">
												<span class="text-sm text-white/80 2xl:text-base">{{
													getModelCategoryLabel(device)
												}}</span>
											</td>
											<td class="table-td">
												<span v-if="device.model_name" class="text-white/90">{{
													device.model_name
												}}</span>
												<span v-else class="text-white/50">-</span>
											</td>
											<td class="table-td">
												<span class="text-sm text-white/80 2xl:text-base">{{
													activeTab === "camera"
														? getCameraIp(device)
														: formatDeviceConfig(device.config)
												}}</span>
											</td>
											<td class="table-td">
												<span
													:class="[
														deviceConnectivity.getBadgeClass(
															deviceConnectivity.getStatus(device.id)
														),
														'rounded px-2 py-1 text-sm 2xl:px-3 2xl:py-1.5 2xl:text-base',
													]"
												>
													<span
														v-if="deviceConnectivity.isLoading(device.id)"
														class="inline-flex min-w-[32px] items-center justify-center gap-2"
													>
														<span
															class="h-3 w-3 animate-spin rounded-full border-2 border-white/30 border-t-white/80"
														></span>
													</span>
													<span v-else class="inline-flex flex-col gap-1">
														<span>
															{{ connectivityLabels[deviceConnectivity.getStatus(device.id)] }}
														</span>
														<span
															v-if="formatIoModuleStatus(device.id)"
															class="text-[10px] font-normal leading-tight text-white/60 2xl:text-xs"
														>
															{{ formatIoModuleStatus(device.id) }}
														</span>
													</span>
												</span>
											</td>
											<td v-if="deviceEnableFeature" class="table-td">
												<span
													:class="[
														device.enabled === false
															? 'bg-yellow-500/20 text-yellow-200'
															: 'bg-emerald-500/20 text-emerald-200',
														'rounded px-2 py-1 text-sm 2xl:px-3 2xl:py-1.5 2xl:text-base',
													]"
												>
													{{ device.enabled === false ? "停用" : "啟用" }}
												</span>
											</td>
											<td class="table-td text-white/70">
												{{ formatDate(device.created_at) }}
											</td>
											<td class="table-td">
												<div class="flex flex-wrap justify-center gap-2 2xl:gap-3">
													<PermissionActionButton
														:allowed="canUpdateDevice"
														aria-label="編輯設備"
														class="rounded bg-blue-500/80 px-3 py-1 text-white enabled:hover:bg-blue-400 2xl:px-4 2xl:py-2"
														@click="editDevice(device)"
													>
														編輯
													</PermissionActionButton>
													<PermissionActionButton
														:allowed="canDeleteDevice"
														aria-label="刪除設備"
														class="rounded bg-red-500/80 px-3 py-1 text-white enabled:hover:bg-red-400 2xl:px-4 2xl:py-2"
														@click="confirmDeleteDevice(device)"
														>刪除</PermissionActionButton
													>
												</div>
											</td>
										</tr>
										<tr
											v-if="isNvrCamera(device) && expandedNvrId === device.id"
											class="border-b border-white/10 bg-white/[0.03]"
										>
											<td :colspan="deviceTableColspan" class="px-4 py-3 text-left">
												<p
													v-if="nvrChannelsLoading"
													class="text-sm text-white/60 2xl:text-base"
												>
													載入通道中…
												</p>
												<p
													v-else-if="nvrChannelsError"
													class="text-sm text-red-300 2xl:text-base"
												>
													{{ nvrChannelsError }}
												</p>
												<div
													v-else-if="nvrChannels.length === 0"
													class="text-sm text-white/50 2xl:text-base"
												>
													此 NVR 目前無通道資料
												</div>
												<ul
													v-else
													class="grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 2xl:gap-3"
												>
													<li
														v-for="ch in nvrChannels"
														:key="`${device.id}-${ch.channelId ?? ch.liveTrackId}`"
														class="flex min-h-[4.5rem] flex-col justify-between gap-2 rounded-xl border border-white/15 bg-white/5 px-3 py-2.5 text-left text-base text-white/90 2xl:min-h-[5rem] 2xl:px-4 2xl:py-3 2xl:text-lg"
													>
														<div class="min-w-0">
															<p class="truncate font-medium">{{ ch.name }}</p>
															<p
																v-if="ch.ipAddress"
																class="mt-0.5 truncate text-sm text-white/55 2xl:text-base"
															>
																{{ ch.ipAddress }}
															</p>
														</div>
														<span
															:class="[
																'self-start rounded-full px-2 py-0.5 text-sm 2xl:px-3 2xl:py-1 2xl:text-base',
																ch.online
																	? 'bg-green-500/30 text-green-100'
																	: 'bg-white/15 text-white/60',
															]"
														>
															{{ ch.online ? "線上" : "離線" }}
														</span>
													</li>
												</ul>
											</td>
										</tr>
										<tr
											v-if="isSoyalLinkDevice(device) && expandedSoyalId === device.id"
											class="border-b border-white/10 bg-white/[0.03]"
										>
											<td :colspan="deviceTableColspan" class="px-4 py-3 text-left">
												<p
													v-if="soyalNodesLoading"
													class="text-sm text-white/60 2xl:text-base"
												>
													載入站號中…
												</p>
												<p
													v-else-if="soyalNodesError"
													class="text-sm text-red-300 2xl:text-base"
												>
													{{ soyalNodesError }}
												</p>
												<div
													v-else-if="soyalNodes.length === 0"
													class="text-sm text-white/50 2xl:text-base"
												>
													此 701 主機目前無站號資料
												</div>
												<ul
													v-else
													class="grid grid-cols-1 gap-2 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 2xl:gap-3"
												>
													<li
														v-for="n in soyalNodes"
														:key="`${device.id}-${n.area}-${n.node}`"
														class="flex min-h-[4.5rem] flex-col justify-between gap-2 rounded-xl border border-white/15 bg-white/5 px-3 py-2.5 text-left text-base text-white/90 2xl:min-h-[5rem] 2xl:px-4 2xl:py-3 2xl:text-lg"
													>
														<div class="min-w-0">
															<p class="truncate font-medium">
																Area {{ n.area }}／站號 {{ n.node }}
															</p>
															<p class="mt-0.5 text-sm text-white/55 2xl:text-base">
																Main 門
																{{ n.main?.door == null ? "—" : n.main.door ? "開" : "關" }}
												（繼電器 {{ n.main?.doorRelay == null ? "—" : n.main.doorRelay ? "ON" : "OFF" }}）
																／ WG 門
																{{ n.wg?.door == null ? "—" : n.wg.door ? "開" : "關" }}
												（繼電器 {{ n.wg?.doorRelay == null ? "—" : n.wg.doorRelay ? "ON" : "OFF" }}）
															</p>
														</div>
														<span
															:class="[
																'self-start rounded-full px-2 py-0.5 text-sm 2xl:px-3 2xl:py-1 2xl:text-base',
																n.online
																	? 'bg-green-500/30 text-green-100'
																	: 'bg-white/15 text-white/60',
															]"
														>
															{{ n.online ? "線上" : "離線" }}
														</span>
													</li>
												</ul>
											</td>
										</tr>
									</template>
								</tbody>
							</table>

							<Pagination
								:show="total > limit"
								:total="total"
								:offset="offset"
								:limit="limit"
								:disabled="isLoading"
								@previous="handlePreviousPage"
								@next="handleNextPage"
							/>
						</div>
					</AsyncPanel>
				</section>
			</PageTabs>
		</div>

		<DeviceDialog
			v-if="activeTab"
			v-model="showDialog"
			:editing-device="editingDevice"
			:device-type-code="activeTab"
			:can-write="canWriteDevice"
			:is-submitting="isSubmitting"
			:error-message="errorMessage"
			@submit="handleSubmit"
			@close="closeDialog"
		/>

		<DeviceModelDialog
			v-if="activeTab && canManageDeviceModels"
			v-model="showDeviceModelDialog"
			:device-type-code="activeTab"
			@close="showDeviceModelDialog = false"
			@refresh="handleDeviceModelRefresh"
		/>

		<ConfirmDialog
			v-model="showConfirmDialog"
			:title="confirmDialogConfig.title"
			:message="confirmDialogConfig.message"
			:details="confirmDialogConfig.details"
			:type="confirmDialogConfig.type"
			:confirm-text="confirmDialogConfig.confirmText"
			:cancel-text="confirmDialogConfig.cancelText"
			@confirm="handleConfirmDeleteDevice"
			@cancel="handleCancelDeleteDevice"
		/>
	</div>
</template>

<script setup lang="ts">
import { TOAST } from "~/config/toastCatalog"
import type {
	Device,
	CreateDeviceData,
	UpdateDeviceData,
	DeviceTypeCode,
	DeviceConfig,
	CameraDeviceConfig,
	IoModuleHealth,
} from "~/types/device"
import type { NvrVirtualChannel } from "~/types/surveillance"
import type {
	DeviceCreatedEvent,
	DeviceUpdatedEvent,
	DeviceDeletedEvent,
	MonitoringDeviceStatusEvent,
	MonitoringDeviceStatusBatchEvent,
} from "~/types/websocket"
import { isNvrCamera } from "~/utils/nvrWebUrl"
import { isSoyalLinkDevice } from "~/utils/soyalLinkDevice"
import {
	useSoyalDeviceApi,
	type SoyalVirtualNode,
} from "~/composables/systems/devices/useSoyalDeviceApi"
import { useNvrApi } from "~/composables/systems/surveillance/useNvrApi"
import DeviceModelDialog from "~/components/device/DeviceModelDialog.vue"
import FilterDropdown from "~/components/common/FilterDropdown.vue"
import Pagination from "~/components/common/Pagination.vue"
import ConfirmDialog from "~/components/common/ConfirmDialog.vue"
import PageTabs from "~/components/common/PageTabs.vue"
import AsyncPanel from "~/components/common/AsyncPanel.vue"
import { formatDate } from "~/utils/dateUtils"
import { formatCameraHostPort, formatDeviceHostPort, parseCameraRtspUrl } from "~/utils/cameraRtspUtils"
import { useDataLoader } from "~/composables/monitoring/useDataLoader"
import { useToast } from "~/composables/core/useToast"
import { useErrorHandler } from "~/composables/core/useErrorHandler"
import { useDeviceApi } from "~/composables/systems/devices/useDeviceApi"
import { useDeviceConnectivity } from "~/composables/systems/devices/useDeviceConnectivity"
import { useDeviceWebSocket } from "~/composables/websocket/subscribers/useDeviceWebSocket"
import { useConfirmDialog } from "~/composables/core/useConfirmDialog"
import { applyFormApiErrorToRef } from "~/utils/apiError"
import { getCameraModelCategoryLabel } from "~/utils/cameraModelCategories"
import { useEquipmentRbac } from "~/composables/core/useAccessGate"
import {
	useCanManageDeviceModels,
	useDeviceEnableFeature,
} from "~/composables/core/useAuth"
import PermissionActionButton from "~/components/common/PermissionActionButton.vue"

definePageMeta({
	layout: "default",
})

const { canCreateDevice, canUpdateDevice, canDeleteDevice } = useEquipmentRbac()
const canManageDeviceModels = useCanManageDeviceModels()
const deviceEnableFeature = useDeviceEnableFeature()
const canWriteDevice = computed(() =>
	editingDevice.value ? canUpdateDevice.value : canCreateDevice.value
)
const deviceApi = useDeviceApi()
const nvrApi = useNvrApi()
const soyalApi = useSoyalDeviceApi()
const toast = useToast()
const { handleError: handleApiError } = useErrorHandler()
const { setupDeviceListeners, removeDeviceListeners } = useDeviceWebSocket()

const expandedNvrId = ref<number | null>(null)
const nvrChannels = ref<NvrVirtualChannel[]>([])
const nvrChannelsLoading = ref(false)
const nvrChannelsError = ref<string | null>(null)

const expandedSoyalId = ref<number | null>(null)
const soyalNodes = ref<SoyalVirtualNode[]>([])
const soyalNodesLoading = ref(false)
const soyalNodesError = ref<string | null>(null)

const deviceTableColspan = computed(() => {
	let n = 6 // name, model, config/ip, status, date, ops
	if (activeTab.value === "camera") n += 2 // group filter col + model category
	if (deviceEnableFeature.value) n += 1
	return n
})

const handleToggleNvrChannels = async (nvrId: number) => {
	if (expandedNvrId.value === nvrId) {
		expandedNvrId.value = null
		nvrChannels.value = []
		nvrChannelsError.value = null
		return
	}
	expandedSoyalId.value = null
	soyalNodes.value = []
	expandedNvrId.value = nvrId
	nvrChannelsLoading.value = true
	nvrChannelsError.value = null
	nvrChannels.value = []
	try {
		nvrChannels.value = await nvrApi.listChannels(nvrId)
	} catch (error) {
		nvrChannelsError.value =
			handleApiError(error, "載入 NVR 通道失敗") || "載入 NVR 通道失敗"
	} finally {
		nvrChannelsLoading.value = false
	}
}

const handleToggleSoyalNodes = async (deviceId: number) => {
	if (expandedSoyalId.value === deviceId) {
		expandedSoyalId.value = null
		soyalNodes.value = []
		soyalNodesError.value = null
		return
	}
	expandedNvrId.value = null
	nvrChannels.value = []
	expandedSoyalId.value = deviceId
	soyalNodesLoading.value = true
	soyalNodesError.value = null
	soyalNodes.value = []
	try {
		const result = await soyalApi.listNodes(deviceId)
		soyalNodes.value = result.nodes
		if (result.error) {
			soyalNodesError.value = result.error
		}
	} catch (error) {
		soyalNodesError.value =
			handleApiError(error, "載入 701 站號失敗") || "載入 701 站號失敗"
	} finally {
		soyalNodesLoading.value = false
	}
}

const deviceTabs = [
	{ name: "攝影機", code: "camera" },
	{ name: "感測器", code: "sensor" },
	{ name: "控制器", code: "controller" },
	{ name: "門禁設備", code: "access_control" },
	{ name: "視訊對講", code: "video_intercom" },
] as const

const deviceTabItems = computed(() => deviceTabs.map((tab) => ({ id: tab.code, label: tab.name })))

const activeTab = ref<DeviceTypeCode | null>(null)

const activeTabModel = computed({
	get: () => activeTab.value ?? deviceTabs[0]?.code ?? ("" as DeviceTypeCode),
	set: (code: DeviceTypeCode) => {
		if (!code) return
		switchTab(code)
	},
})
const currentTabName = computed(() => {
	const tab = deviceTabs.find((tab) => tab.code === activeTab.value)
	return tab?.name || ""
})

const showCreateDialog = ref(false)
const showDeviceModelDialog = ref(false)

const showDialog = computed({
	get: () => showCreateDialog.value || !!editingDevice.value,
	set: (val) => {
		if (!val) {
			showCreateDialog.value = false
			editingDevice.value = null
		}
	},
})
const editingDevice = ref<Device | null>(null)
const isSubmitting = ref(false)
const errorMessage = ref<string | null>(null)

const confirmDialog = useConfirmDialog()
const showConfirmDialog = computed({
	get: () => confirmDialog.showDialog.value,
	set: (value: boolean) => {
		confirmDialog.showDialog.value = value
	},
})
const confirmDialogConfig = computed(() => confirmDialog.config.value)
const pendingDeleteDeviceId = ref<number | null>(null)

const limit = 10
const dateSortOrder = ref<"asc" | "desc">("desc")
const cameraGroupFilter = ref<string>("")
const cameraGroups = ref<string[]>([])

const deviceConnectivity = useDeviceConnectivity({ debounceMs: 150 })

const getModelCategoryLabel = (device: Device): string =>
	getCameraModelCategoryLabel(device.model_category_code)

const {
	data: devices,
	total,
	offset,
	isLoading,
	errorMessage: listLoadError,
	load,
	nextPage,
	prevPage,
	resetPage,
} = useDataLoader<
	Device,
	{
		typeCode: DeviceTypeCode
		order: "asc" | "desc"
		limit?: number
		offset?: number
		group?: string
	}
>({
	fetcher: async (params) => {
		if (!activeTab.value) {
			return { items: [], total: 0 }
		}
		const result = await deviceApi.getDevices({
			type_code: params.typeCode,
			limit: params.limit ?? limit,
			offset: params.offset ?? offset.value,
			orderBy: "created_at",
			order: params.order,
			...(params.typeCode === "camera" && params.group ? { group: params.group } : {}),
		})
		return { items: result.devices, total: result.total }
	},
	debounce: 300,
	pageSize: 10,
	onError: (err) => handleApiError(err, "載入設備列表失敗") || "載入設備列表失敗",
})

const deviceIdsInPage = computed(() =>
	(devices.value || []).map((d) => d.id).filter((n) => Number.isFinite(n))
)
deviceConnectivity.bindDeviceIds(deviceIdsInPage)

const connectivityLabels = deviceConnectivity.labels

/**
 * 控制器分頁：僅有副機時顯示模組健康（避免僅「主線上」冗餘）。
 * 例：主線上 · 副1離線
 */
const formatIoModuleStatus = (deviceId: number): string => {
	if (activeTab.value !== "controller") return ""
	const modules = deviceConnectivity.getModules(deviceId)
	const hasSlave = modules.some((m) => m.role === "slave")
	if (!hasSlave) return ""
	return modules
		.map((m) => {
			const label = m.role === "master" ? "主" : `副${m.moduleId}`
			return `${label}${m.status === "online" ? "線上" : "離線"}`
		})
		.join(" · ")
}

const dateSortOptions = [
	{ value: "desc", label: "由新到舊" },
	{ value: "asc", label: "由舊到新" },
]
const cameraGroupFilterOptions = computed(() => [
	{ value: "", label: "全部" },
	...cameraGroups.value.map((g) => ({ value: g, label: g })),
])

const onDateSortUpdate = (value: string) => {
	dateSortOrder.value = value as "asc" | "desc"
	if (activeTab.value) reloadList()
}
const onCameraGroupFilterUpdate = (value: string) => {
	cameraGroupFilter.value = value
	reloadList()
}

const reloadList = () => {
	resetPage()
	load(getLoadParams(), true)
}

const getCameraGroup = (device: Device): string => {
	const config = device.config as CameraDeviceConfig | undefined
	return config?.group?.trim() ?? "-"
}

const getCameraIp = (device: Device): string => {
	const config = device.config as CameraDeviceConfig | undefined
	if (!config) return "-"
	if (config.rtsp_url) {
		const parsed = parseCameraRtspUrl(config.rtsp_url)
		const host = (config.host || parsed.host).trim()
		return formatCameraHostPort(host, config.port ?? parsed.port) || "-"
	}
	if (config.host) return formatCameraHostPort(config.host, config.port) || "-"
	return "-"
}

const formatDeviceConfig = (config: DeviceConfig): string => {
	if (!config) return "-"
	switch (config.type) {
		case "controller":
			return formatDeviceHostPort(config.host, config.port) || "-"
		case "camera": {
			const c = config as CameraDeviceConfig
			if (c.is_nvr && c.host) {
				return formatDeviceHostPort(c.host, c.port) || "-"
			}
			if (c.rtsp_url || c.host) {
				const parsed = c.rtsp_url ? parseCameraRtspUrl(c.rtsp_url) : null
				const host = (c.host || parsed?.host || "").trim()
				return formatCameraHostPort(host, c.port ?? parsed?.port) || (c.rtsp_url ? "RTSP" : "-")
			}
			return "-"
		}
		case "sensor":
			if (config.protocol === "modbus") {
				return formatDeviceHostPort(config.host, config.port) || "-"
			}
			return config.connection_string || config.api_endpoint || "-"
		case "access_control":
			return formatDeviceHostPort(config.host, config.port) || "-"
		case "video_intercom":
			return formatDeviceHostPort(config.host, config.port) || "-"
		default:
			return "-"
	}
}

const getLoadParams = () => ({
	typeCode: activeTab.value!,
	order: dateSortOrder.value,
	...(activeTab.value === "camera" && cameraGroupFilter.value
		? { group: cameraGroupFilter.value }
		: {}),
})

const switchTab = (tabCode: DeviceTypeCode) => {
	if (activeTab.value === tabCode) return

	devices.value.length = 0
	total.value = 0
	deviceConnectivity.reset()
	expandedNvrId.value = null
	nvrChannels.value = []
	nvrChannelsError.value = null
	expandedSoyalId.value = null
	soyalNodes.value = []
	soyalNodesError.value = null

	activeTab.value = tabCode
	resetPage()

	load(getLoadParams(), true)
}

const initDefaultTab = () => {
	if (activeTab.value) return
	const first = deviceTabs[0]
	if (!first) return
	activeTab.value = first.code
}

const openCreateDevice = () => {
	editingDevice.value = null
	showCreateDialog.value = true
}

const editDevice = (device: Device) => {
	editingDevice.value = device
	showCreateDialog.value = true
}

const closeDialog = () => {
	showCreateDialog.value = false
	editingDevice.value = null
	errorMessage.value = null
}

const handleSubmit = async (data: CreateDeviceData | UpdateDeviceData) => {
	if (isSubmitting.value) return
	isSubmitting.value = true
	errorMessage.value = null

	try {
		const result = editingDevice.value
			? await deviceApi.updateDevice(editingDevice.value.id, data as UpdateDeviceData)
			: await deviceApi.createDevice(data as CreateDeviceData)

		if (editingDevice.value) {
			const index = devices.value.findIndex((d) => d.id === editingDevice.value!.id)
			const device = result.device
			if (index > -1 && device?.id && device.model_name?.trim()) {
				devices.value[index] = device
			} else if (index > -1 && device) {
				load(getLoadParams(), true)
			}
		} else {
			if (activeTab.value) {
				resetPage()
				load(getLoadParams(), true)
			} else {
				devices.value.push(result.device)
				total.value += 1
			}
		}

		closeDialog()
		toast.success(result.message || TOAST.DEVICE_OPERATION_SUCCESS)
	} catch (error) {
		applyFormApiErrorToRef(errorMessage, error, "操作失敗")
	} finally {
		isSubmitting.value = false
	}
}

const confirmDeleteDevice = (device: Device) => {
	pendingDeleteDeviceId.value = device.id
	confirmDialog.show({
		title: "確認封存",
		message: `確定要立即封存設備「${device.name}」嗎？`,
		details: "此設備將從作用中清單移除。如需還原，請聯繫平台管理員。",
		type: "danger",
		confirmText: "立即封存",
		cancelText: "取消",
	})
}

const handleConfirmDeleteDevice = async () => {
	const id = pendingDeleteDeviceId.value
	if (id == null) return
	const device = devices.value.find((d) => d.id === id)
	if (!device) {
		pendingDeleteDeviceId.value = null
		return
	}

	try {
		const result = await deviceApi.deleteDevice(device.id)

		devices.value = devices.value.filter((d) => d.id !== device.id)
		total.value = Math.max(0, total.value - 1)

		toast.success(result.message || TOAST.DEVICE_OPERATION_SUCCESS)
	} catch (error) {
		handleApiError(error, "刪除設備失敗")
	} finally {
		pendingDeleteDeviceId.value = null
	}
}

const handleCancelDeleteDevice = () => {
	pendingDeleteDeviceId.value = null
}

const handlePreviousPage = () => {
	if (!activeTab.value) return
	prevPage(getLoadParams())
}

const handleNextPage = () => {
	if (!activeTab.value) return
	nextPage(getLoadParams())
}

const loadCameraGroups = async () => {
	try {
		const res = await deviceApi.getCameraGroups()
		cameraGroups.value = res.groups ?? []
	} catch {
		cameraGroups.value = []
	}
}

const handleDeviceModelRefresh = () => {
	if (activeTab.value) {
		load(getLoadParams(), true)
	}
	deviceApi.invalidateModelsCache()
}

watch(activeTab, (newTab) => {
	if (newTab === "camera") {
		void loadCameraGroups()
	}
})

const updateDeviceConnectivityStatus = (
	deviceId: number,
	status: "online" | "offline",
	modules?: IoModuleHealth[],
) => {
	deviceConnectivity.applyWsStatus(deviceId, status, modules)
}

const handleDeviceCreated = (event: DeviceCreatedEvent) => {
	const { device } = event
	if (device.type_code === activeTab.value) {
		if (offset.value === 0) {
			devices.value = [device, ...devices.value]
			total.value += 1
		} else {
			if (activeTab.value) {
				void load(getLoadParams(), true)
			}
		}
	}
}

const handleDeviceUpdated = (event: DeviceUpdatedEvent) => {
	const { device } = event
	if (device.type_code === activeTab.value) {
		const index = devices.value.findIndex((d) => d.id === device.id)
		if (index !== -1) {
			devices.value[index] = device
		} else {
			if (activeTab.value) {
				void load(getLoadParams(), true)
			}
		}
	}
}

const handleDeviceDeleted = (event: DeviceDeletedEvent) => {
	const index = devices.value.findIndex((d) => d.id === event.deviceId)
	if (index !== -1) {
		devices.value.splice(index, 1)
		total.value = Math.max(0, total.value - 1)
	}
	deviceConnectivity.removeDevice(event.deviceId)
}

const handleMonitoringStatus = (event: MonitoringDeviceStatusEvent) => {
	if (event.system !== "device") return
	const deviceId = event.deviceId || event.sourceId
	updateDeviceConnectivityStatus(deviceId, event.status, event.modules)
}

const handleMonitoringStatusBatch = (event: MonitoringDeviceStatusBatchEvent) => {
	if (event.system !== "device") return
	event.updates.forEach(({ sourceId, deviceId, modules }) => {
		const id = deviceId || sourceId
		updateDeviceConnectivityStatus(id, event.status, modules)
	})
}

onMounted(async () => {
	initDefaultTab()
	if (activeTab.value) {
		load(getLoadParams(), true)
	}

	setupDeviceListeners({
		onDeviceCreated: handleDeviceCreated,
		onDeviceUpdated: handleDeviceUpdated,
		onDeviceDeleted: handleDeviceDeleted,
		onMonitoringStatus: handleMonitoringStatus,
		onMonitoringStatusBatch: handleMonitoringStatusBatch,
	})
})

onUnmounted(() => {
	removeDeviceListeners()
})
</script>
