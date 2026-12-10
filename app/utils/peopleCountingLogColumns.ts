/**
 * 人流進出紀錄表格欄位（與後端 log_display_columns 一致）
 */

import type { PeopleCountingLog } from "~/types/peopleCounting"
import { formatDateTime } from "~/utils/dateUtils"
import { isFaceRecognitionCameraMode } from "~/utils/peopleCountingCameraMode"
import type { PeopleCountingDataSource } from "~/utils/peopleCountingDataSource"

export const PEOPLE_COUNTING_LOG_COLUMN_KEYS = [
	"screenshot",
	"unit",
	"device_name",
	"name",
	"verify_method",
	"mask",
	"alcohol_value",
	"similarity",
	"event",
	"time",
] as const

export type PeopleCountingLogColumnKey = (typeof PEOPLE_COUNTING_LOG_COLUMN_KEYS)[number]

/** UI 表格欄位（unit 在畫面上為 unit_group） */
export const PEOPLE_COUNTING_RECORD_COLUMN_KEYS = [
	"screenshot",
	"unit_group",
	"name",
	"device_name",
	"verify_method",
	"mask",
	"alcohol_value",
	"similarity",
	"event",
	"time",
] as const

export type PeopleCountingRecordColumnKey =
	(typeof PEOPLE_COUNTING_RECORD_COLUMN_KEYS)[number]

const LOG_COLUMN_TO_RECORD_KEY: Record<
	PeopleCountingLogColumnKey,
	PeopleCountingRecordColumnKey
> = {
	screenshot: "screenshot",
	unit: "unit_group",
	device_name: "device_name",
	name: "name",
	verify_method: "verify_method",
	mask: "mask",
	alcohol_value: "alcohol_value",
	similarity: "similarity",
	event: "event",
	time: "time",
}

export const PEOPLE_COUNTING_LOG_COLUMN_LABELS: Record<PeopleCountingLogColumnKey, string> = {
	screenshot: "設備截圖",
	unit: "人員群組",
	device_name: "出入口名稱",
	name: "姓名",
	verify_method: "方式",
	mask: "口罩",
	alcohol_value: "酒精數值",
	similarity: "準確度",
	event: "事件",
	time: "時間",
}

const REQUIRED_LOG_COLUMN_KEYS: PeopleCountingLogColumnKey[] = ["event", "time"]

/** 預設不顯示酒精數值（需地點勾選） */
export const DEFAULT_LOG_DISPLAY_COLUMNS: PeopleCountingLogColumnKey[] =
	PEOPLE_COUNTING_LOG_COLUMN_KEYS.filter(
		(k): k is PeopleCountingLogColumnKey => k !== "alcohol_value"
	)

/** 非人臉預設不顯示準確度（門禁含口罩、不含酒精數值） */
export const DEFAULT_LOG_COLUMNS_WITHOUT_SIMILARITY = DEFAULT_LOG_DISPLAY_COLUMNS.filter(
	(k): k is PeopleCountingLogColumnKey => k !== "similarity"
)

/** 地點表單可勾選欄位（事件、時間固定顯示，不提供開關） */
export const TOGGLEABLE_LOG_COLUMN_KEYS = PEOPLE_COUNTING_LOG_COLUMN_KEYS.filter(
	(k) => !REQUIRED_LOG_COLUMN_KEYS.includes(k)
)

export const mapLogColumnsToRecordColumns = (
	columns: PeopleCountingLogColumnKey[]
): PeopleCountingRecordColumnKey[] => columns.map((k) => LOG_COLUMN_TO_RECORD_KEY[k])

/** 由 log 欄位設定衍生 UI 表格預設欄位 */
export const DEFAULT_RECORD_COLUMNS = mapLogColumnsToRecordColumns([
	...DEFAULT_LOG_DISPLAY_COLUMNS,
])

export const DEFAULT_RECORD_COLUMNS_WITHOUT_SIMILARITY = mapLogColumnsToRecordColumns([
	...DEFAULT_LOG_COLUMNS_WITHOUT_SIMILARITY,
])

/** 人臉預設：含準確度、無口罩／酒精（僅門禁） */
export const DEFAULT_RECORD_COLUMNS_FACE = DEFAULT_RECORD_COLUMNS.filter(
	(k): k is PeopleCountingRecordColumnKey => k !== "mask" && k !== "alcohol_value"
)

/** YSCP／攝影機分區預設：無口罩、無準確度、無酒精 */
export const DEFAULT_RECORD_COLUMNS_WITHOUT_MASK_AND_SIMILARITY =
	DEFAULT_RECORD_COLUMNS_WITHOUT_SIMILARITY.filter(
		(k): k is PeopleCountingRecordColumnKey => k !== "mask" && k !== "alcohol_value"
	)

export const buildRecordColumnLabels = (
	unitAsRegion: boolean
): Record<PeopleCountingRecordColumnKey, string> => ({
	screenshot: PEOPLE_COUNTING_LOG_COLUMN_LABELS.screenshot,
	unit_group: unitAsRegion ? "分區" : PEOPLE_COUNTING_LOG_COLUMN_LABELS.unit,
	name: PEOPLE_COUNTING_LOG_COLUMN_LABELS.name,
	device_name: PEOPLE_COUNTING_LOG_COLUMN_LABELS.device_name,
	verify_method: PEOPLE_COUNTING_LOG_COLUMN_LABELS.verify_method,
	mask: PEOPLE_COUNTING_LOG_COLUMN_LABELS.mask,
	alcohol_value: PEOPLE_COUNTING_LOG_COLUMN_LABELS.alcohol_value,
	similarity: PEOPLE_COUNTING_LOG_COLUMN_LABELS.similarity,
	event: PEOPLE_COUNTING_LOG_COLUMN_LABELS.event,
	time: PEOPLE_COUNTING_LOG_COLUMN_LABELS.time,
})

export const resolvePeopleCountingRecordColumns = (options: {
	displayColumns?: PeopleCountingLogColumnKey[] | string[] | null
	dataSource?: PeopleCountingDataSource
	cameraMode?: string | null
}): PeopleCountingRecordColumnKey[] => {
	const isFace =
		options.dataSource === "isapi_camera" &&
		isFaceRecognitionCameraMode(options.cameraMode)
	const isCameraRegion = options.dataSource === "isapi_camera" && !isFace
	const isAccessLike =
		options.dataSource === "access_control" || options.dataSource === "soyal"
	const hasCustomDisplay =
		Array.isArray(options.displayColumns) && options.displayColumns.length > 0

	// 攝影機／門禁／SOYAL：有地點勾選時套用
	if ((isFace || isCameraRegion || isAccessLike) && hasCustomDisplay) {
		const mapped = mapLogColumnsToRecordColumns(
			normalizeLogDisplayColumns(options.displayColumns)
		)
		const visible = mapped.filter((k) => k !== "event" && k !== "time")
		if (visible.length === 0) {
			return ["screenshot", "name", "event", "time"]
		}
		return mapped
	}

	if (isFace) return DEFAULT_RECORD_COLUMNS_FACE
	if (isAccessLike) {
		return DEFAULT_RECORD_COLUMNS_WITHOUT_SIMILARITY
	}
	return DEFAULT_RECORD_COLUMNS_WITHOUT_MASK_AND_SIMILARITY
}

export const normalizeLogDisplayColumns = (
	raw: string[] | undefined | null
): PeopleCountingLogColumnKey[] => {
	if (!Array.isArray(raw) || raw.length === 0) {
		return [...DEFAULT_LOG_DISPLAY_COLUMNS]
	}
	const allowed = new Set<string>(PEOPLE_COUNTING_LOG_COLUMN_KEYS)
	const seen = new Set<string>()
	const picked: PeopleCountingLogColumnKey[] = []
	for (const key of raw) {
		const k = String(key).trim()
		if (!allowed.has(k) || seen.has(k)) continue
		seen.add(k)
		picked.push(k as PeopleCountingLogColumnKey)
	}
	if (picked.length === 0) return [...DEFAULT_LOG_DISPLAY_COLUMNS]
	for (const req of REQUIRED_LOG_COLUMN_KEYS) {
		if (!seen.has(req)) picked.push(req)
	}
	return PEOPLE_COUNTING_LOG_COLUMN_KEYS.filter((k) => picked.includes(k))
}

/** 寫入 API／DB：不含固定的 event、time */
export const toStoredLogDisplayColumns = (
	normalized: PeopleCountingLogColumnKey[]
): PeopleCountingLogColumnKey[] =>
	normalized.filter((k) => !REQUIRED_LOG_COLUMN_KEYS.includes(k))

export const formatLogEventLabel = (log: PeopleCountingLog): string => {
	if (log.eventLabel?.trim()) return log.eventLabel.trim()
	if (log.eventType === "entry") return "進入"
	if (log.eventType === "exit") return "離開"
	return "失敗"
}

export const getLogEventBadgeClass = (log: PeopleCountingLog): string => {
	const label = formatLogEventLabel(log)
	if (label === "酒精檢測正常") return "bg-green-500/30 text-green-200"
	if (label === "飲酒" || label === "醉酒") return "bg-amber-500/40 text-amber-100"
	if (label === "陌生") return "bg-amber-400/55 text-white font-semibold ring-1 ring-amber-200/60"
	if (log.eventType === "entry") return "bg-green-500/30 text-green-200"
	if (log.eventType === "exit") return "bg-blue-500/30 text-blue-200"
	return "bg-red-500/70 text-red-200"
}

export const formatLogVerifyMethod = (log: PeopleCountingLog): string => {
	const v = log.verifyMethod?.trim()
	return v || "—"
}

/** 口罩：後端已給有／無；缺值空白（不用 —） */
export const formatLogMask = (log: PeopleCountingLog): string => {
	const v = log.mask?.trim()
	return v === "有" || v === "無" ? v : ""
}

/** 酒精數值：有值顯示「數值 單位」；缺值空白 */
export const formatLogAlcoholValue = (log: PeopleCountingLog): string => {
	const raw: unknown = log.alcoholValue
	if (raw == null || raw === "") return ""
	const n = Number(raw)
	if (!Number.isFinite(n)) return ""
	const unit = log.alcoholUnit != null ? String(log.alcoholUnit).trim() : ""
	return unit ? `${n} ${unit}` : String(n)
}

export const formatLogSimilarity = (log: PeopleCountingLog): string => {
	const s = log.similarity
	if (s == null || !Number.isFinite(Number(s))) return "—"
	return `${Number(s)}%`
}

export const formatLogText = (value: string | null | undefined): string => {
	const s = value != null ? String(value).trim() : ""
	return s || "—"
}

export type PeopleCountingLogDetailRow = Record<string, string> & { key: string }

export const buildLogDetailRow = (
	log: PeopleCountingLog,
	columns: PeopleCountingLogColumnKey[]
): PeopleCountingLogDetailRow => {
	const row: PeopleCountingLogDetailRow = { key: `log-${log.id}` }
	for (const col of columns) {
		switch (col) {
			case "screenshot":
				row[PEOPLE_COUNTING_LOG_COLUMN_LABELS.screenshot] = log.deviceScreenshotUrl?.trim()
					? "有"
					: "—"
				break
			case "unit":
				row[PEOPLE_COUNTING_LOG_COLUMN_LABELS.unit] = formatLogText(
					log.unit?.name ?? log.unitName
				)
				break
			case "name":
				row[PEOPLE_COUNTING_LOG_COLUMN_LABELS.name] = formatLogText(log.personName)
				break
			case "device_name":
				row[PEOPLE_COUNTING_LOG_COLUMN_LABELS.device_name] = formatLogText(log.deviceName)
				break
			case "event":
				row[PEOPLE_COUNTING_LOG_COLUMN_LABELS.event] = formatLogEventLabel(log)
				break
			case "verify_method":
				row[PEOPLE_COUNTING_LOG_COLUMN_LABELS.verify_method] = formatLogVerifyMethod(log)
				break
			case "mask":
				row[PEOPLE_COUNTING_LOG_COLUMN_LABELS.mask] = formatLogMask(log)
				break
			case "alcohol_value":
				row[PEOPLE_COUNTING_LOG_COLUMN_LABELS.alcohol_value] = formatLogAlcoholValue(log)
				break
			case "similarity":
				row[PEOPLE_COUNTING_LOG_COLUMN_LABELS.similarity] = formatLogSimilarity(log)
				break
			case "time":
				row[PEOPLE_COUNTING_LOG_COLUMN_LABELS.time] = log.timestamp
					? formatDateTime(log.timestamp, true)
					: "—"
				break
			default:
				break
		}
	}
	return row
}
