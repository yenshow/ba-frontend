<script setup lang="ts">
import type { EnergyUsageAggregatedRow } from "~/types/energy"
import { useEnergyApi } from "~/composables/systems/energy/useEnergyApi"
import { ENERGY_DASHBOARD_USE_MOCK, buildMockTrendSeries } from "~/constants/energyDashboard.mock"
import {
	formatDateInput,
	getTimeRangeUTC,
	TAIPEI_TIME_ZONE,
	TIME_RANGE_PRESETS_FULL_REPORT,
} from "~/utils/dateUtils"
import { exportCsv } from "~/utils/csvExport"
import TimeRangePicker from "~/components/common/TimeRangePicker.vue"

export type EnergyTrendReportMode = "energy" | "water"

type EnergyTrendReportRow = {
	key: string
	時間: string
	時段用量: string
	累計: string
	尖峰?: string
	半尖峰?: string
	離峰?: string
}

type AggBucket = {
	usage: number
	peak: number
	semi: number
	off: number
}

const props = defineProps<{
	mode: EnergyTrendReportMode
}>()

const api = useEnergyApi()
const loading = ref(false)
const errorMessage = ref<string | null>(null)
const tableRows = ref<EnergyTrendReportRow[]>([])
const reportTimeZone = TAIPEI_TIME_ZONE
let reportRequest = 0

const makeTodayRange = () => {
	const { start, end } = getTimeRangeUTC("today", reportTimeZone)
	return {
		startDate: start.toISOString(),
		endDate: end.toISOString(),
		preset: "today",
	}
}

const timeRange = ref(makeTodayRange())
const isEnergy = computed(() => props.mode === "energy")
const periodCol = computed(() => (isEnergy.value ? "時段用量 (kWh)" : "時段用量 (m³)"))
const cumulativeCol = computed(() => (isEnergy.value ? "累計用電量 (kWh)" : "累計用水量 (m³)"))
const detailTitle = computed(() => {
	const p = timeRange.value.preset
	return p === "today" || p === "yesterday" ? "每小時用量（彙總差分）" : "每日用量（彙總差分）"
})

const round2 = (n: number) => Math.round(n * 100) / 100
const formatValue = (n: number) =>
	Number.isInteger(n)
		? n.toLocaleString()
		: n.toLocaleString(undefined, { maximumFractionDigits: 2 })

const formatTimeLabel = (iso: string, bucketType: string) => {
	const d = new Date(iso)
	if (bucketType === "hour") {
		return d.toLocaleString("zh-TW", {
			timeZone: reportTimeZone,
			month: "2-digit",
			day: "2-digit",
			hour: "2-digit",
			minute: "2-digit",
			hourCycle: "h23",
		})
	}
	if (bucketType === "month") {
		return d.toLocaleString("zh-TW", { timeZone: reportTimeZone, year: "numeric", month: "2-digit" })
	}
	return d.toLocaleString("zh-TW", {
		timeZone: reportTimeZone,
		year: "numeric",
		month: "2-digit",
		day: "2-digit",
	})
}

/** TimeRangePicker preset → 彙總 bucket */
const mapPresetToBucket = (preset: string): string => {
	if (preset === "today" || preset === "yesterday") return "hour"
	return "day"
}

/** 真實欄位：時段 delta + running sum；用電另加 TOU 尖／半／離 */
const buildRowsFromUsage = (
	readings: EnergyUsageAggregatedRow[],
	bucketType: string
): EnergyTrendReportRow[] => {
	const byTs = new Map<string, AggBucket>()
	for (const r of readings) {
		const ts = r.timestamp
		const cur = byTs.get(ts) || { usage: 0, peak: 0, semi: 0, off: 0 }
		if (isEnergy.value) {
			cur.usage += Number(r.deltaEnergyKwh) || 0
			cur.peak += Number(r.touPeakKwh) || 0
			cur.semi += Number(r.touSemiPeakKwh) || 0
			cur.off += Number(r.touOffPeakKwh) || 0
		} else {
			cur.usage += Number(r.deltaWaterM3) || 0
		}
		byTs.set(ts, cur)
	}
	let running = 0
	return Array.from(byTs.entries())
		.sort(([a], [b]) => a.localeCompare(b))
		.map(([timestamp, bucket], index) => {
			const period = round2(Math.max(0, bucket.usage))
			running = round2(running + period)
			const row: EnergyTrendReportRow = {
				key: `${timestamp}-${index}`,
				時間: formatTimeLabel(timestamp, bucketType),
				時段用量: formatValue(period),
				累計: formatValue(running),
			}
			if (isEnergy.value) {
				row.尖峰 = formatValue(round2(Math.max(0, bucket.peak)))
				row.半尖峰 = formatValue(round2(Math.max(0, bucket.semi)))
				row.離峰 = formatValue(round2(Math.max(0, bucket.off)))
			}
			return row
		})
}

const loadRows = async () => {
	const request = ++reportRequest
	const { preset, startDate, endDate } = timeRange.value
	loading.value = true
	errorMessage.value = null
	try {
		const bucket = mapPresetToBucket(preset)
		if (ENERGY_DASHBOARD_USE_MOCK) {
			await new Promise((r) => setTimeout(r, 120))
			if (request !== reportRequest) return
			const trendRange =
				bucket === "hour"
					? "day"
					: preset === "last_30_days" || preset === "custom"
						? "month"
						: "week"
			const mock = buildMockTrendSeries(trendRange)
			const fakeReadings: EnergyUsageAggregatedRow[] = mock.series.map((p) => {
				const kwh = p.energyKwh
				const peak = Math.round(kwh * 0.3 * 1000) / 1000
				const semi = Math.round(kwh * 0.4 * 1000) / 1000
				const off = Math.round((kwh - peak - semi) * 1000) / 1000
				return {
					deviceId: 0,
					bucketType: mock.bucketType,
					timestamp: p.timestamp,
					deltaEnergyKwh: kwh,
					deltaWaterM3: p.waterM3,
					touPeakKwh: peak,
					touSemiPeakKwh: semi,
					touOffPeakKwh: Math.max(0, off),
				}
			})
			tableRows.value = buildRowsFromUsage(fakeReadings, mock.bucketType)
			return
		}
		const res = await api.getUsageAggregated({
			startTime: startDate,
			endTime: endDate,
			bucket,
			reportScope: "full",
		})
		if (request === reportRequest) tableRows.value = buildRowsFromUsage(res.readings || [], bucket)
	} catch (err: unknown) {
		if (request !== reportRequest) return
		tableRows.value = []
		errorMessage.value =
			err instanceof Error ? err.message : "載入完整報表失敗"
	} finally {
		if (request === reportRequest) loading.value = false
	}
}

const handleExportCsv = () => {
	if (tableRows.value.length === 0) return
	const headers = isEnergy.value
		? [
				"時間",
				periodCol.value,
				"尖峰 (kWh)",
				"半尖峰 (kWh)",
				"離峰 (kWh)",
				cumulativeCol.value,
			]
		: ["時間", periodCol.value, cumulativeCol.value]
	const rows = tableRows.value.map((r) => {
		if (isEnergy.value) {
			return {
				[headers[0]!]: r.時間,
				[headers[1]!]: r.時段用量,
				[headers[2]!]: r.尖峰 ?? "0",
				[headers[3]!]: r.半尖峰 ?? "0",
				[headers[4]!]: r.離峰 ?? "0",
				[headers[5]!]: r.累計,
			}
		}
		return {
			[headers[0]!]: r.時間,
			[headers[1]!]: r.時段用量,
			[headers[2]!]: r.累計,
		}
	})
	const tag = isEnergy.value ? "用電" : "用水"
	exportCsv(headers, rows, `能源${tag}趨勢報表_${formatDateInput(new Date(), reportTimeZone)}.csv`)
}

watch(
	() => props.mode,
	() => {
		timeRange.value = makeTodayRange()
	},
	{ flush: "sync" }
)
watch(timeRange, loadRows, { immediate: true })
</script>

<template>
	<section class="section-card min-h-[664px]">
		<div class="mb-4 flex flex-wrap items-center justify-between gap-3 2xl:gap-4">
			<p class="text-xs tracking-wider text-white/45 2xl:text-sm">
				資料來源：用量彙總時段差分；累計為區間內加總（非表計累積暫存器）
				<span v-if="isEnergy">；尖／半／離為 TOU 分時加總</span>
			</p>
			<div class="flex flex-wrap items-center gap-3">
				<TimeRangePicker
					v-model="timeRange"
					:presets="TIME_RANGE_PRESETS_FULL_REPORT"
					:time-zone="reportTimeZone"
				/>
				<button
					type="button"
					:disabled="tableRows.length === 0 || loading"
					class="rounded-xl border border-white/20 bg-green-500/80 px-4 py-2 text-sm text-white transition-colors hover:bg-green-400 disabled:cursor-not-allowed disabled:opacity-50 2xl:px-6 2xl:py-3 2xl:text-base"
					aria-label="匯出 CSV"
					@click="handleExportCsv"
				>
					匯出 CSV
				</button>
			</div>
		</div>

		<h3 class="mb-3 w-fit border-b-2 border-white/70 text-lg text-white/90 2xl:text-xl">
			{{ detailTitle }}
		</h3>

		<div
			v-if="loading || errorMessage || tableRows.length === 0"
			class="flex min-h-[120px] items-center justify-center rounded-lg border-2 border-dashed border-white/30 bg-white/5 px-4 text-center text-white/60"
			role="status"
		>
			<span v-if="loading">載入中…</span>
			<span v-else-if="errorMessage" class="text-rose-300/90">{{ errorMessage }}</span>
			<span v-else>尚無詳細資料</span>
		</div>
		<div v-else class="show-scrollbar overflow-x-auto">
			<table class="w-full border-collapse border border-white/20 text-left text-sm 2xl:text-base">
				<thead class="bg-white/20">
					<tr class="text-white/90">
						<th class="whitespace-nowrap border border-white/20 p-2">時間</th>
						<th class="whitespace-nowrap border border-white/20 p-2">
							{{ periodCol }}
						</th>
						<template v-if="isEnergy">
							<th class="whitespace-nowrap border border-white/20 p-2">尖峰 (kWh)</th>
							<th class="whitespace-nowrap border border-white/20 p-2">半尖峰 (kWh)</th>
							<th class="whitespace-nowrap border border-white/20 p-2">離峰 (kWh)</th>
						</template>
						<th class="whitespace-nowrap border border-white/20 p-2">
							{{ cumulativeCol }}
						</th>
					</tr>
				</thead>
				<tbody>
					<tr v-for="row in tableRows" :key="row.key" class="border-b border-white/10 text-white">
						<td class="whitespace-nowrap border border-white/20 p-2">{{ row.時間 }}</td>
						<td class="border border-white/20 p-2 tabular-nums">{{ row.時段用量 }}</td>
						<template v-if="isEnergy">
							<td class="border border-white/20 p-2 tabular-nums">{{ row.尖峰 }}</td>
							<td class="border border-white/20 p-2 tabular-nums">{{ row.半尖峰 }}</td>
							<td class="border border-white/20 p-2 tabular-nums">{{ row.離峰 }}</td>
						</template>
						<td class="border border-white/20 p-2 tabular-nums">{{ row.累計 }}</td>
					</tr>
				</tbody>
			</table>
		</div>
	</section>
</template>
