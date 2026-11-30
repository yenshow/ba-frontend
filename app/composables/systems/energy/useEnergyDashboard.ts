import { useEnergyApi } from "~/composables/systems/energy/useEnergyApi"
import { useWsFallbackPolling } from "~/composables/monitoring/useWsFallbackPolling"
import { useAuth } from "~/composables/core/useAuth"
import { FALLBACK_POLL_MS } from "~/utils/realtimeTiming"
import type {
	EnergyDashboardSummary,
	EnergyMeterRankingItem,
	EnergySystemDistributionItem,
	EnergyTrendPoint,
} from "~/types/energy"
import { PERM } from "~/config/permissionCodes"
import {
	ENERGY_DASHBOARD_USE_MOCK,
	MOCK_ENERGY_DISTRIBUTION,
	MOCK_ENERGY_RANKING,
	MOCK_ENERGY_SUMMARY,
	buildMockTrendSeries,
} from "~/constants/energyDashboard.mock"
import { sameEnergyTrendSeries } from "~/utils/energyTrendSeries"

export type EnergyTrendState = {
	range: string
	bucketType: string
	series: EnergyTrendPoint[]
	compareSeries: EnergyTrendPoint[] | null
	compareLabel: string | null
}

type TrendPayload = {
	bucketType?: string
	series?: EnergyTrendPoint[]
	compareSeries?: EnergyTrendPoint[] | null
	compareLabel?: string | null
}

const emptyTrend = (): EnergyTrendState => ({
	range: "day",
	bucketType: "hour",
	series: [],
	compareSeries: null,
	compareLabel: null,
})

const trendSig = (payload: TrendPayload) =>
	JSON.stringify({
		bucketType: payload.bucketType || "hour",
		series: payload.series || [],
		compareSeries: payload.compareSeries ?? null,
		compareLabel: payload.compareLabel ?? null,
	})

const applyTrendResult = (
	state: Ref<EnergyTrendState>,
	range: string,
	payload: TrendPayload
) => {
	const next = {
		range,
		bucketType: payload.bucketType || "hour",
		series: payload.series || [],
		compareSeries: payload.compareSeries ?? null,
		compareLabel: payload.compareLabel ?? null,
	}
	if (
		state.value.range === next.range &&
		trendSig(state.value) === trendSig(next)
	) {
		return
	}
	state.value = next
}

export const useEnergyDashboard = () => {
	const api = useEnergyApi()
	const { useHasPermission } = useAuth()

	const summary = ref<EnergyDashboardSummary | null>(null)
	const energyTrend = ref<EnergyTrendState>(emptyTrend())
	const waterTrend = ref<EnergyTrendState>(emptyTrend())
	const kpiDaySeries = ref<EnergyTrendPoint[]>([])
	const kpiMonthSeries = ref<EnergyTrendPoint[]>([])
	const distribution = ref<EnergySystemDistributionItem[]>([])
	const distributionTotalKwh = ref(0)
	const ranking = ref<EnergyMeterRankingItem[]>([])
	const loading = ref(false)
	const errorMessage = ref<string | null>(null)
	const hasLoadedOnce = ref(false)

	let refreshSeq = 0
	const trendSeq = { energy: 0, water: 0 }
	const pendingTrends = new Map<string, ReturnType<typeof api.getTrends>>()

	const getTrend = (range: string) => {
		const pending = pendingTrends.get(range)
		if (pending) return pending
		const request = api.getTrends(range).finally(() => pendingTrends.delete(range))
		pendingTrends.set(range, request)
		return request
	}

	const applyKpiSparkSeries = (day: EnergyTrendPoint[], month: EnergyTrendPoint[]) => {
		if (!sameEnergyTrendSeries(kpiDaySeries.value, day)) kpiDaySeries.value = day
		if (!sameEnergyTrendSeries(kpiMonthSeries.value, month)) kpiMonthSeries.value = month
	}

	/** silent：背景／WS 刷新不開 loading，避免整頁閃爍 */
	const refreshAll = async (opts?: { silent?: boolean }) => {
		const silent = opts?.silent === true || (opts?.silent !== false && hasLoadedOnce.value)
		const seq = ++refreshSeq
		const trendVersion = { ...trendSeq }
		const elecRange = energyTrend.value.range
		const waterRange = waterTrend.value.range
		const applyTrends = (electricity: TrendPayload, water: TrendPayload) => {
			if (trendVersion.energy === trendSeq.energy) {
				applyTrendResult(energyTrend, elecRange, electricity)
			}
			if (trendVersion.water === trendSeq.water) {
				applyTrendResult(waterTrend, waterRange, water)
			}
		}
		if (!silent) loading.value = true
		if (!silent) errorMessage.value = null
		try {
			if (ENERGY_DASHBOARD_USE_MOCK) {
				await new Promise((r) => setTimeout(r, 200))
				if (seq !== refreshSeq) return
				summary.value = { ...MOCK_ENERGY_SUMMARY }
				applyTrends(buildMockTrendSeries(elecRange), buildMockTrendSeries(waterRange))
				applyKpiSparkSeries(
					buildMockTrendSeries("day").series,
					buildMockTrendSeries("month").series
				)
				distribution.value = [...MOCK_ENERGY_DISTRIBUTION.items]
				distributionTotalKwh.value = MOCK_ENERGY_DISTRIBUTION.totalEnergyKwh
				ranking.value = [...MOCK_ENERGY_RANKING]
				return
			}

			const [s, d, r, elecT, waterT, dayT, monthT] = await Promise.all([
				api.getSummary(),
				api.getDistribution(),
				api.getRanking(5),
				getTrend(elecRange),
				getTrend(waterRange),
				getTrend("day"),
				getTrend("month"),
			])

			if (seq !== refreshSeq) return

			summary.value = s
			applyTrends(elecT, waterT)
			applyKpiSparkSeries(dayT.series || [], monthT.series || [])

			const distItems = d.items || []
			const distTotal = d.totalEnergyKwh ?? 0
			if (JSON.stringify(distribution.value) !== JSON.stringify(distItems)) {
				distribution.value = distItems
			}
			if (distributionTotalKwh.value !== distTotal) {
				distributionTotalKwh.value = distTotal
			}
			const rankItems = r.items || []
			if (JSON.stringify(ranking.value) !== JSON.stringify(rankItems)) {
				ranking.value = rankItems
			}
		} catch (err: unknown) {
			if (seq !== refreshSeq) return
			errorMessage.value =
				err instanceof Error ? err.message : "載入能源儀表板失敗"
		} finally {
			if (seq === refreshSeq) {
				loading.value = false
				hasLoadedOnce.value = true
			}
		}
	}

	const loadTrend = async (which: "energy" | "water", range: string) => {
		const state = which === "energy" ? energyTrend : waterTrend
		const seq = ++trendSeq[which]
		state.value = { ...state.value, range }
		try {
			const result = ENERGY_DASHBOARD_USE_MOCK ? buildMockTrendSeries(range) : await getTrend(range)
			if (seq === trendSeq[which]) applyTrendResult(state, range, result)
		} catch (err: unknown) {
			if (seq !== trendSeq[which]) return
			errorMessage.value =
				err instanceof Error ? err.message : "載入趨勢失敗"
		}
	}

	const setEnergyTrendRange = (range: string) => loadTrend("energy", range)
	const setWaterTrendRange = (range: string) => loadTrend("water", range)

	useWsFallbackPolling({
		callback: () => refreshAll({ silent: true }),
		interval: FALLBACK_POLL_MS,
	})

	const canReportFull = useHasPermission(PERM.energy.reportFull)

	return {
		summary,
		energyTrend,
		waterTrend,
		kpiDaySeries,
		kpiMonthSeries,
		distribution,
		distributionTotalKwh,
		ranking,
		loading,
		errorMessage,
		refreshAll,
		setEnergyTrendRange,
		setWaterTrendRange,
		canReportFull,
	}
}
