import type { SystemType } from "~/types/location"
import { getSystemTypeLabel } from "~/types/location"

type DeleteConfirm = {
	title: string
	message: string
	details: string
	type: "danger" | "warning"
	confirmText?: string
}

const systemTypeLabel = (systemType?: SystemType): string => {
	if (!systemType) return ""
	return getSystemTypeLabel(systemType)
}

export const buildDeleteLocationConfirmCopy = (args: {
	hasId: boolean
	systemType?: SystemType
	systemCount?: number
	/** 全區點位圖未篩選：只移地圖系統，保留非地圖系統 */
	mapSystemsOnly?: boolean
}): DeleteConfirm => {
	const systemCount = Number.isFinite(args.systemCount) ? Number(args.systemCount) : 0
	const hasSystemType = Boolean(args.systemType)
	const onlyCurrentSystem = !hasSystemType || systemCount <= 1

	if (!args.hasId) {
		return {
			title: "確認刪除",
			message: "確定要刪除此地點嗎？",
			details: "此地點尚未儲存，將直接從清單移除。",
			type: "danger",
		}
	}

	if (args.mapSystemsOnly && !hasSystemType) {
		return {
			title: "確認刪除",
			message: "確定要移除此地點的地圖系統嗎？",
			details: "僅移除地圖系統關聯；環境／人流等非地圖系統不受影響。地點若無其他系統使用，將一併封存。確認後立即套用。",
			type: "danger",
		}
	}

	if (onlyCurrentSystem) {
		return {
			title: "確認刪除",
			message: "確定要刪除此地點嗎？",
			details: "確認後立即套用。若地點沒有其他系統使用，將封存地點。",
			confirmText: "立即移除",
			type: "danger",
		}
	}

	return {
		title: "確認刪除",
		message: "確定要刪除此地點嗎？",
		details: `僅從本系統（${systemTypeLabel(args.systemType)}）移除此地點，其他系統下的此地點不受影響。`,
		type: "danger",
	}
}

export const buildDeleteZoneConfirmCopy = (args: {
	systemType?: SystemType
	mapSystemsOnly?: boolean
}): DeleteConfirm => {
	if (args.mapSystemsOnly && !args.systemType) {
		return {
			title: "確認刪除",
			message: "確定要移除此區域的地圖系統嗎？",
			details:
				"僅移除此區域的地圖系統地點；環境／人流等非地圖系統不受影響。區域若無任何地點，將一併封存。確認後立即套用。",
			type: "danger",
		}
	}

	if (!args.systemType) {
		return {
			title: "確認刪除",
			message: "確定要刪除此區域嗎？",
			details: "確認後立即套用。系統會依地點關聯決定卸除或封存的範圍。",
			confirmText: "立即移除",
			type: "danger",
		}
	}

	return {
		title: "確認刪除",
		message: "確定要刪除此區域嗎？",
		details:
			`此操作可能會「僅移除本系統（${systemTypeLabel(args.systemType)}）」在此區域的地點，` +
			"或在此區域已無其他系統使用時封存整個區域。確認後立即套用。",
		confirmText: "立即移除",
		type: "danger",
	}
}

export const getLocationDeleteSuccessToast = (
	action: "deleted" | "updated",
	systemType?: SystemType,
	mapSystemsOnly?: boolean,
): string => {
	if (action === "updated" && mapSystemsOnly && !systemType) {
		return "已移除此地點的地圖系統關聯"
	}
	if (action === "updated" && systemType) {
		return `已從本系統（${systemTypeLabel(systemType)}）移除此地點`
	}
	return "地點刪除成功"
}

/** 人流統計主畫面「重置統計」確認（不刪進出紀錄） */
export const PEOPLE_COUNTING_RESET_STATS_CONFIRM: DeleteConfirm = {
	title: "確認重置",
	message: "確定要重置此地點的進場、出場與在場統計？",
	details: "進出紀錄不會刪除，完整報表仍可查詢歷史。",
	type: "warning",
}

/** 時段簽到主畫面「重置統計」確認（不刪歷史場次；工地頁） */
export const ROLL_CALL_RESET_STATS_CONFIRM: DeleteConfirm = {
	title: "確認重置",
	message: "確定要重置此地點的應到、實到與未到統計？",
	details: "今日已簽到狀態會清回尚未簽到；完整報表仍可查詢歷史場次。",
	type: "warning",
}

/** 車輛進出停車場模式「重置統計」確認（不刪過車紀錄） */
export const VEHICLE_ACCESS_RESET_STATS_CONFIRM: DeleteConfirm = {
	title: "確認重置",
	message: "確定要重置此停車場的進場、出場與在場統計？",
	details: "過車紀錄不會刪除，完整報表仍可查詢歷史。",
	type: "warning",
}

/** 車牌管理：刪除綁定車牌或臨時車牌 */
export const buildDeletePlateConfirmCopy = (args: {
	plateNumber: string
	displayName?: string
	kind: "bound" | "temporary"
}): DeleteConfirm => ({
	title: "確認刪除",
	message: args.displayName
		? `確定要刪除臨時車牌 ${args.plateNumber}（${args.displayName}）？`
		: `確定要刪除車牌 ${args.plateNumber}？`,
	details: args.kind === "bound"
		? "確認後立即從人員主檔移除此車牌，並觸發設備同步。"
		: "確認後立即從此地點移除臨時車牌，並觸發設備同步。",
	confirmText: "立即移除",
	type: "danger",
})
