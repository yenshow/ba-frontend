/**
 * 轉存資料區間說明（概略，不計算具體日時）
 * 語意對齊後端 exportSchedule.js
 */
import {
	formatExportIntervalLabel,
	normalizeExportIntervalSeconds,
	normalizeScheduleFreq,
	RECORD_EXPORT_DEFAULT_INTERVAL_SECONDS,
	type ScheduleFreq,
} from "~/utils/externalIntegration"

const DATA_WINDOW_HINT: Record<Exclude<ScheduleFreq, "interval">, string> = {
	daily: "前一日全日",
	weekly: "前一週（上一排程日～本次排程日前）",
	monthly: "前一個月（上一排程日～本次排程日前）",
}

export const formatExportDataWindowHint = (
	scheduleFreq?: unknown,
	exportIntervalSeconds?: unknown,
): string => {
	const freq = normalizeScheduleFreq(scheduleFreq)
	if (freq === "interval") {
		const sec =
			normalizeExportIntervalSeconds(exportIntervalSeconds) ??
			RECORD_EXPORT_DEFAULT_INTERVAL_SECONDS
		return `近 ${formatExportIntervalLabel(sec).slice(2)}`
	}
	return DATA_WINDOW_HINT[freq]
}

/** 列表／表單共用 */
export const formatExportSchedulePreview = (input: {
	scheduleFreq?: unknown
	exportIntervalSeconds?: unknown
}) => ({
	window: formatExportDataWindowHint(input.scheduleFreq, input.exportIntervalSeconds),
})
