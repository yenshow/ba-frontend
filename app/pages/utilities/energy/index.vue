<script setup lang="ts">
import EnergyTrendChart from "~/components/energy/EnergyTrendChart.vue"
import EnergyKpiSparkline from "~/components/energy/EnergyKpiSparkline.vue"
import EnergyDistributionDonut from "~/components/energy/EnergyDistributionDonut.vue"
import EnergyRankingList from "~/components/energy/EnergyRankingList.vue"
import EnergyAlertsPanel from "~/components/energy/EnergyAlertsPanel.vue"
import EnergyAlertsDialog from "~/components/energy/EnergyAlertsDialog.vue"
import EnergySettingsDialog from "~/components/energy/EnergySettingsDialog.vue"
import EnergySystemBreakdownDialog from "~/components/energy/EnergySystemBreakdownDialog.vue"
import EnergyReferenceBillBreakdown from "~/components/energy/EnergyReferenceBillBreakdown.vue"
import EnergySimulation, {
	type EnergyTrendReportMode,
} from "~/components/energy/EnergySimulation.vue"
import SimulationFrame from "~/components/common/SimulationFrame.vue"
import PageTabs from "~/components/common/PageTabs.vue"
import PermissionActionButton from "~/components/common/PermissionActionButton.vue"
import { useEnergyDashboard } from "~/composables/systems/energy/useEnergyDashboard"
import { useEnergyNotifications } from "~/composables/systems/energy/useEnergyNotifications"
import { useAuth } from "~/composables/core/useAuth"
import { useAccessGate } from "~/composables/core/useAccessGate"
import { setupDebouncedRefetchListeners } from "~/composables/websocket/useWebSocket"
import { PERM } from "~/config/permissionCodes"
import { EVENT_COALESCE_MS } from "~/utils/realtimeTiming"

const {
	summary,
	energyTrend,
	waterTrend,
	kpiDaySeries,
	kpiMonthSeries,
	distribution,
	distributionTotalKwh,
	ranking,
	errorMessage,
	refreshAll,
	setEnergyTrendRange,
	setWaterTrendRange,
	canReportFull,
} = useEnergyDashboard()

const { useHasPermission } = useAuth()
const canManageEnergySettings = useHasPermission(PERM.energy.settingsUpdate)
const { useWsModuleGate } = useAccessGate()
const canSubscribeEnergy = useWsModuleGate("energy", {
	permissionCode: PERM.energy.module,
})

const {
	items: energyAlerts,
	totalIncidents: energyIncidentCount,
	totalInsights: energyInsightCount,
	refreshNotifications,
} = useEnergyNotifications()
const showSettings = ref(false)

const openEnergySettings = () => {
	showSettings.value = true
}
const showBreakdown = ref(false)
const showBillBreakdown = ref(false)
const showTrendReport = ref(false)
const trendReportMode = ref<EnergyTrendReportMode>("energy")
const showAlertsDialog = ref(false)

const rangeTabs = [
	{ id: "day", label: "日" },
	{ id: "week", label: "週" },
	{ id: "month", label: "月" },
	{ id: "year", label: "年" },
] as const

const kpiValueClass =
	"min-w-[4.5rem] rounded-lg bg-black/10 px-2 py-1 text-2xl text-white 2xl:text-3xl dark:bg-black/30"

type KpiSpark = {
	values: Array<number | null>
	tone: "energy" | "water" | "cost"
	ariaLabel: string
}

const kpiCards = computed(() => {
	const s = summary.value
	const day = kpiDaySeries.value
	const month = kpiMonthSeries.value
	const contractKw = Number(s?.contractCapacityKw) || 0
	const contractUnset = contractKw <= 0
	return [
		{
			key: "today-energy",
			label: "今日用電量",
			sublabel: "時段用量",
			icon: "/energy/today-electricity.png",
			value: (s?.todayEnergyKwh ?? 0).toLocaleString(),
			unit: "kWh",
			unitBefore: false,
			hint: null as string | null,
			warn: false,
			detail: false,
			spark: {
				values: day.map((p) => p.energyKwh),
				tone: "energy",
				ariaLabel: "今日用電趨勢",
			} satisfies KpiSpark,
		},
		{
			key: "today-water",
			label: "今日用水量",
			sublabel: "時段用量",
			icon: "/energy/today-water.png",
			value: (s?.todayWaterM3 ?? 0).toLocaleString(),
			unit: "m³",
			unitBefore: false,
			hint: null as string | null,
			warn: false,
			detail: false,
			spark: {
				values: day.map((p) => p.waterM3),
				tone: "water",
				ariaLabel: "今日用水趨勢",
			} satisfies KpiSpark,
		},
		{
			key: "contract",
			label: "契約容量",
			sublabel: null as string | null,
			icon: "/energy/carbon-emission.png",
			iconClass: "mb-auto mt-1.5",
			value: contractUnset ? "未設定" : contractKw.toLocaleString(),
			unit: contractUnset ? "" : "kW",
			unitBefore: false,
			hint: s?.demandStale
				? "目前需量：資料逾時"
				: s?.currentDemandKw == null
					? "目前需量：尚無有效讀數"
					: `目前需量 ${s.currentDemandKw.toLocaleString()} kW`,
			warn: !contractUnset && Boolean(s?.overContract),
			detail: false,
			spark: null as KpiSpark | null,
		},
		{
			key: "elec-cost",
			label: "本月參考電費",
			sublabel: "非正式帳單",
			icon: "/energy/reference-cost.png",
			value: (s?.monthElectricityCost?.amount ?? 0).toLocaleString(),
			unit: "NT$",
			unitBefore: true,
			hint: null as string | null,
			warn: false,
			detail: true,
			spark: {
				values: month.map((p) => p.energyKwh),
				tone: "cost",
				ariaLabel: "本月用電趨勢（參考電費）",
			} satisfies KpiSpark,
		},
		{
			key: "water-cost",
			label: "本月參考水費",
			sublabel: "非正式帳單",
			icon: "/energy/reference-cost.png",
			value: (s?.monthWaterCost?.amount ?? 0).toLocaleString(),
			unit: "NT$",
			unitBefore: true,
			hint: null as string | null,
			warn: false,
			detail: false,
			spark: {
				values: month.map((p) => p.waterM3),
				tone: "cost",
				ariaLabel: "本月用水趨勢（參考水費）",
			} satisfies KpiSpark,
		},
	]
})

const trendHint = (bucketType: string) =>
	bucketType === "hour"
		? "每小時用量（不含進行中小時）"
		: bucketType === "day"
			? "每日用量"
			: "每月用量"

const trendPanels = computed(() => [
	{
		key: "energy",
		title: "用電趨勢",
		mode: "energy" as const,
		...energyTrend.value,
		setRange: setEnergyTrendRange,
		idPrefix: "energy-trend-range-elec",
		ariaLabel: "用電趨勢時間範圍",
		hint: trendHint(energyTrend.value.bucketType),
	},
	{
		key: "water",
		title: "用水趨勢",
		mode: "water" as const,
		...waterTrend.value,
		setRange: setWaterTrendRange,
		idPrefix: "energy-trend-range-water",
		ariaLabel: "用水趨勢時間範圍",
		hint: trendHint(waterTrend.value.bucketType),
	},
])

const stopWsRefetch = setupDebouncedRefetchListeners(
	() => {
		void refreshAll({ silent: true })
		void refreshNotifications()
	},
	[{ event: "energy:reading:new" }],
	EVENT_COALESCE_MS,
	"energy-dashboard",
	{ enabled: canSubscribeEnergy }
)
onScopeDispose(stopWsRefetch)

const handleOpenMetering = () => {
	void navigateTo("/utilities/energy/metering")
}

const handleOpenTrendReport = (mode: EnergyTrendReportMode) => {
	trendReportMode.value = mode
	showTrendReport.value = true
}

const trendReportTitle = computed(() =>
	trendReportMode.value === "energy" ? "用電趨勢 - 完整報表" : "用水趨勢 - 完整報表"
)

onMounted(async () => {
	await refreshAll()
	await refreshNotifications()
})
</script>

<template>
	<div class="page-shell energy-dashboard">
		<div class="flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
			<header class="flex flex-col gap-1 2xl:gap-2">
				<h1 class="page-title">能源管理</h1>
				<p class="page-subtitle">營運總覽：時段用量、契約需量與參考費用（非正式帳單）</p>
			</header>

			<div class="flex shrink-0 flex-wrap items-center gap-3 2xl:gap-4">
				<PermissionActionButton
					:allowed="canManageEnergySettings"
					aria-label="開啟設定"
					class="btn-monitoring-overlay"
					@click="openEnergySettings"
				>
					參數設定
				</PermissionActionButton>
			</div>
		</div>

		<p
			v-if="errorMessage"
			class="rounded-xl border border-red-400/40 bg-red-500/15 px-4 py-3 text-sm text-red-200 2xl:text-base"
			role="alert"
		>
			{{ errorMessage }}
		</p>

		<!-- KPI -->
		<section class="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-5 2xl:gap-4">
			<article
				v-for="card in kpiCards"
				:key="card.key"
				class="monitoring-panel flex flex-col overflow-hidden rounded-2xl pt-4 text-white"
				:class="card.warn ? 'ring-2 ring-amber-400/70' : ''"
			>
				<div class="flex items-center gap-3 px-4">
					<img
						:src="card.icon"
						alt=""
						class="h-14 w-14 flex-shrink-0 object-contain 2xl:h-16 2xl:w-16"
						:class="card.iconClass"
						width="64"
						height="64"
					/>
					<div class="min-w-0 tracking-[3px]">
						<div class="mb-1 text-base font-medium tracking-widest text-white 2xl:text-lg">
							{{ card.label }}
						</div>
						<p
							v-if="card.sublabel"
							class="mb-1 text-xs tracking-wider text-white/40 2xl:text-sm"
						>
							{{ card.sublabel }}
						</p>
						<div class="flex items-baseline gap-2">
							<span
								v-if="card.unitBefore && card.unit"
								class="text-2xl text-white/80 2xl:text-3xl"
								>{{ card.unit }}</span
							>
							<div :class="kpiValueClass">{{ card.value }}</div>
							<span
								v-if="!card.unitBefore && card.unit"
								class="text-2xl text-white/80 2xl:text-3xl"
								>{{ card.unit }}</span
							>
						</div>
						<p
							v-if="card.hint"
							class="mt-1 text-sm tracking-wider text-white/50 2xl:text-base"
							:class="card.warn ? '!text-amber-300' : ''"
						>
							{{ card.hint }}
							<span v-if="card.warn"> · 超限</span>
						</p>
						<button
							v-if="card.detail"
							type="button"
							class="mt-1 text-xs text-cyan-300/80 transition-colors hover:text-cyan-200 2xl:text-sm"
							aria-label="查看本月參考電費明細"
							@click="showBillBreakdown = true"
						>
							明細
						</button>
					</div>
				</div>
				<EnergyKpiSparkline
					v-if="card.spark"
					class="mt-auto"
					:values="card.spark.values"
					:tone="card.spark.tone"
					:aria-label="card.spark.ariaLabel"
				/>
				<div v-else class="pb-4" aria-hidden="true" />
			</article>
		</section>

		<!-- 趨勢 -->
		<section class="grid grid-cols-1 gap-4 xl:grid-cols-2 2xl:gap-6">
			<div
				v-for="panel in trendPanels"
				:key="panel.key"
				class="monitoring-panel overflow-hidden rounded-2xl p-4 text-white 2xl:p-6"
			>
				<div class="mb-3 flex flex-wrap items-center justify-between gap-2">
					<div>
						<h2 class="text-xl font-semibold tracking-[4px] 2xl:text-2xl">{{ panel.title }}</h2>
						<p v-if="panel.hint" class="mt-1 text-xs tracking-wider text-white/40 2xl:text-sm">
							{{ panel.hint }}
						</p>
					</div>
					<div class="flex flex-wrap items-center gap-3">
						<PageTabs
							:model-value="panel.range"
							:tabs="[...rangeTabs]"
							:panels="false"
							:aria-label="panel.ariaLabel"
							:id-prefix="panel.idPrefix"
							button-class="!px-2.5 !py-1 !text-sm 2xl:!text-base"
							@update:model-value="panel.setRange"
						/>
						<template v-if="canReportFull">
							<button
								v-if="panel.mode === 'energy'"
								type="button"
								class="text-sm text-white/70 transition-colors hover:text-white 2xl:text-base"
								aria-label="開啟電表狀態"
								@click="handleOpenMetering"
							>
								電表狀態
							</button>
							<button
								type="button"
								class="text-sm text-white/70 transition-colors hover:text-white 2xl:text-base"
								:aria-label="
									panel.mode === 'energy' ? '開啟用電完整報表' : '開啟用水完整報表'
								"
								@click="handleOpenTrendReport(panel.mode)"
							>
								完整報表
							</button>
						</template>
					</div>
				</div>
				<EnergyTrendChart
					:mode="panel.mode"
					:series="panel.series"
					:compare-series="panel.compareSeries"
					:compare-label="panel.compareLabel"
					:bucket-type="panel.bucketType"
				/>
			</div>
		</section>

		<!-- 分佈／排行／告警 -->
		<section class="grid grid-cols-1 gap-4 xl:grid-cols-3 2xl:gap-6">
			<div class="monitoring-panel overflow-hidden rounded-2xl p-4 text-white 2xl:p-6">
				<EnergyDistributionDonut
					:items="distribution"
					:total-energy-kwh="distributionTotalKwh"
					@view-more="showBreakdown = true"
				/>
			</div>
			<div class="monitoring-panel overflow-hidden rounded-2xl p-4 text-white 2xl:p-6">
				<EnergyRankingList :items="ranking" @view-more="showBreakdown = true" />
			</div>
			<div class="monitoring-panel overflow-hidden rounded-2xl p-4 text-white 2xl:p-6">
				<EnergyAlertsPanel :alerts="energyAlerts" @show-all="showAlertsDialog = true" />
			</div>
		</section>

		<EnergyAlertsDialog
			v-model="showAlertsDialog"
			:alerts="energyAlerts"
			:total-incidents="energyIncidentCount"
			:total-insights="energyInsightCount"
		/>
		<EnergySettingsDialog
			v-model="showSettings"
			@saved="
				() => {
					void refreshAll({ silent: true })
					void refreshNotifications()
				}
			"
		/>
		<EnergySystemBreakdownDialog v-model="showBreakdown" />
		<Teleport to="body">
			<Transition name="dialog-fade">
				<div
					v-if="showBillBreakdown"
					class="fixed inset-0 z-[2000] flex items-center justify-center bg-[rgba(5,24,40,0.8)] px-4 backdrop-blur-[10px]"
					role="dialog"
					aria-modal="true"
					aria-labelledby="energy-bill-title"
					@click.self="showBillBreakdown = false"
					@keydown.esc="showBillBreakdown = false"
				>
					<div
						class="dialog-panel-bg flex max-h-[90vh] w-full max-w-3xl flex-col gap-4 overflow-hidden rounded-3xl p-6 2xl:p-8"
					>
						<header class="flex items-center justify-between gap-4">
							<h3
								id="energy-bill-title"
								class="text-xl font-semibold tracking-[4px] text-white 2xl:text-2xl"
							>
								本月參考電費明細
							</h3>
							<button
								type="button"
								class="cursor-pointer border-none bg-transparent text-[1.75rem] leading-none text-white/70"
								aria-label="關閉"
								@click="showBillBreakdown = false"
							>
								&times;
							</button>
						</header>
						<div class="show-scrollbar min-h-0 overflow-y-auto">
							<EnergyReferenceBillBreakdown :cost="summary?.monthElectricityCost ?? null" />
						</div>
					</div>
				</div>
			</Transition>
		</Teleport>
		<SimulationFrame v-model="showTrendReport" :title="trendReportTitle">
			<EnergySimulation :mode="trendReportMode" />
		</SimulationFrame>
	</div>
</template>
