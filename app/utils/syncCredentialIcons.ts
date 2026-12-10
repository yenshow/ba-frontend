import {
	getAccessControlConfigSummary,
	type SyncPersonRow,
	type SyncStepUiStatus,
} from "~/utils/personnelUtils"
import type { Person, LocationLicensePlateRow } from "~/types/personnel"
import { personHasLadderCard } from "~/utils/ladderCardUtils"
import {
	aggregatePlateSyncUiStatus,
	resolvePersonPlateSyncSources,
} from "~/utils/licensePlateFormUtils"
import type { ElevatorSyncCandidate } from "~/types/elevator"

export type SyncCredentialIndicatorItem = {
	key: string
	label: string
	status: SyncStepUiStatus
	viewBox: string
	path: Record<string, string>
}

export type LocationMemberSyncMode = "access_control" | "isapi_camera" | "soyal"

export const SYNC_CREDENTIAL_ICONS = {
	face: {
		viewBox: "0 0 24 24",
		path: {
			fill: "currentColor",
			d: "M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm0 3c1.66 0 3 1.34 3 3s-1.34 3-3 3-3-1.34-3-3 1.34-3 3-3zm0 14.2c-2.5 0-4.71-1.28-6-3.22.03-1.99 4-3.08 6-3.08 1.99 0 5.97 1.09 6 3.08-1.29 1.94-3.5 3.22-6 3.22z",
		},
	},
	card: {
		viewBox: "0 0 24 24",
		path: {
			fill: "none",
			stroke: "currentColor",
			"stroke-width": "2",
			"stroke-linecap": "round",
			"stroke-linejoin": "round",
			d: "M3 10h18M7 15h1m4 0h1m-7 4h12a3 3 0 003-3V8a3 3 0 00-3-3H6a3 3 0 00-3 3v8a3 3 0 003 3z",
		},
	},
	fingerprint: {
		viewBox: "0 -960 960 960",
		path: {
			fill: "currentColor",
			d: "M481-779q108 0 203.5 46T843-601q3 5 2.5 8t-3.5 6q-3 3-7.5 3t-8.5-5q-59-82-150.5-126T481-759q-103 0-193 44.5T138-589q-4 5-7.5 6t-7.5-1q-4-2-4-6.5t2-8.5q62-86 157-133t203-47Zm0 96q136 0 233.5 90T812-371q0 46-34 78t-82 32q-49 0-84-32t-35-78q0-39-28.5-65T481-462q-39 0-68 26t-29 65q0 104 63 173.5T604-100q6 2 7.5 5t.5 7q-1 5-4 7t-8 0q-103-26-169.5-103T364-371q0-47 34.5-79t82.5-32q48 0 82.5 32t34.5 79q0 38 29.5 64t68.5 26q38 0 66.5-26t28.5-64q0-123-91.5-206T481-660q-127 0-218.5 83T171-371q0 24 5.5 62.5T200-221q2 5 0 7.5t-5 4.5q-4 2-8.5 1t-6.5-6q-13-38-20.5-77.5T152-371q0-129 98-220.5T481-683Zm0-197q65 0 127.5 16T728-819q5 2 5.5 6t-1.5 7q-2 3-5.5 5t-8.5 0q-55-27-115-42.5T481-859q-62 0-121 14.5T247-801q-5 2-7.5.5T235-805q-2-2-2-6t3-6q57-31 119.5-47T481-880Zm0 298q92 0 158.5 61T706-371q0 5-2.5 7.5T696-361q-5 0-8-2.5t-3-7.5q0-81-60.5-136T481-562q-83 0-142.5 55T279-371q0 85 29.5 145T396-106q4 4 3.5 7.5T396-92q-2 2-6.5 3.5T381-92q-58-60-90.5-126T258-371q0-89 65.5-150T481-582Zm-1 200q5 0 7.5 3t2.5 8q0 81 59.5 133.5T687-185q8 0 19-1t24-3q5-1 8 1.5t4 5.5q1 4-.5 7t-6.5 4q-18 5-31.5 5.5t-16.5.5q-88 0-152.5-58.5T470-371q0-5 2.5-8t7.5-3Z",
		},
	},
	ladderCard: {
		viewBox: "0 -960 960 960",
		path: {
			fill: "currentColor",
			d: "M280-230h120v-170h40v-110q0-33-23.5-56.5T360-590h-40q-33 0-56.5 23.5T240-510v110h40v170Zm99.5-410.5Q396-657 396-680t-16.5-39.5Q363-736 340-736t-39.5 16.5Q284-703 284-680t16.5 39.5Q317-624 340-624t39.5-16.5ZM515-530h200L615-690 515-530Zm100 260 100-160H515l100 160ZM180-120q-24 0-42-18t-18-42v-600q0-23 18-41.5t42-18.5h600q23 0 41.5 18.5T840-780v600q0 24-18.5 42T780-120H180Zm0-60h600v-600H180v600Zm0 0v-600 600Z",
		},
	},
	licensePlate: {
		viewBox: "0 -960 960 960",
		path: {
			fill: "currentColor",
			d: "M200-204v54q0 12.75-8.62 21.37Q182.75-120 170-120h-20q-12.75 0-21.37-8.63Q120-137.25 120-150v-324l85-256q5-14 16.5-22t26.5-8h464q15 0 26.5 8t16.5 22l85 256v324q0 12.75-8.62 21.37Q822.75-120 810-120h-21q-13 0-21-8.63-8-8.62-8-21.37v-54H200Zm3-330h554l-55-166H258l-55 166Zm-23 60v210-210Zm105.76 160q23.24 0 38.74-15.75Q340-345.5 340-368q0-23.33-15.75-39.67Q308.5-424 286-424q-23.33 0-39.67 16.26Q230-391.47 230-368.24q0 23.24 16.26 38.74 16.27 15.5 39.5 15.5ZM675-314q23.33 0 39.67-15.75Q731-345.5 731-368q0-23.33-16.26-39.67Q698.47-424 675.24-424q-23.24 0-38.74 16.26-15.5 16.27-15.5 39.5 0 23.24 15.75 38.74Q652.5-314 675-314Zm-495 50h600v-210H180v210Z",
		},
	},
} as const

const PLATFORM_ICON_SIZE = "h-4 w-4 2xl:h-[1.125rem] 2xl:w-[1.125rem]"

/** 人員列表「平台資料」icon（boolean 有無）；path 與 SYNC_CREDENTIAL_ICONS 共用 */
export const PERSONNEL_PLATFORM_ICONS = {
	password: {
		viewBox: "0 0 24 24",
		iconClass: PLATFORM_ICON_SIZE,
		path: {
			fill: "none",
			stroke: "currentColor",
			"stroke-width": "2",
			"stroke-linecap": "round",
			"stroke-linejoin": "round",
			d: "M15 7a2 2 0 012 2m4 0a6 6 0 01-7.743 5.743L11 17H9v2H7v2H4a1 1 0 01-1-1v-2.586a1 1 0 01.293-.707l5.964-5.964A6 6 0 1121 9z",
		},
	},
	card: { ...SYNC_CREDENTIAL_ICONS.card, iconClass: PLATFORM_ICON_SIZE },
	ladderCard: { ...SYNC_CREDENTIAL_ICONS.ladderCard, iconClass: PLATFORM_ICON_SIZE },
	fingerprint: { ...SYNC_CREDENTIAL_ICONS.fingerprint, iconClass: PLATFORM_ICON_SIZE },
	licensePlate: { ...SYNC_CREDENTIAL_ICONS.licensePlate, iconClass: PLATFORM_ICON_SIZE },
} as const

export type PersonnelPlatformIconKey = keyof typeof PERSONNEL_PLATFORM_ICONS

const toIndicator = (
	key: keyof typeof SYNC_CREDENTIAL_ICONS,
	label: string,
	status: SyncStepUiStatus
): SyncCredentialIndicatorItem => ({
	key,
	label,
	status: normalizeCredentialSyncUiStatus(status),
	viewBox: SYNC_CREDENTIAL_ICONS[key].viewBox,
	path: SYNC_CREDENTIAL_ICONS[key].path as Record<string, string>,
})

/** 設備同步狀態統一三色：成功綠／待同步黃／失敗紅（DB SSOT：pending|success|failed，見後端 syncStatusCodes.js） */
export const normalizeCredentialSyncUiStatus = (
	status: SyncStepUiStatus | string | null | undefined
): "pending" | "success" | "failed" => {
	const raw = String(status || "")
		.trim()
		.toLowerCase()
	if (raw === "success" || raw === "synced" || raw === "unchanged") return "success"
	if (raw === "failed") return "failed"
	return "pending"
}

type RememberedCredentialStatuses = Partial<
	Record<"face" | "card" | "fingerprint", "pending" | "success" | "failed">
>

const credentialSyncStorageKey = (locationId: number) =>
	`ba.deviceSyncCredentialStatus.v1.${Math.trunc(locationId)}`

/** 將 sync-candidates 的 last_sync 寫入 sessionStorage（重整後仍可顯示，直到下次 API 覆寫） */
export const rememberLocationCredentialSyncStatuses = (
	locationId: number,
	candidates: Array<{
		employee_no?: string | null
		last_sync?: {
			face?: { status?: string | null } | null
			card?: { status?: string | null } | null
			fingerprint?: { status?: string | null } | null
		} | null
	}>
) => {
	if (!import.meta.client) return
	const id = Number(locationId)
	if (!Number.isFinite(id) || id <= 0) return
	const map: Record<string, RememberedCredentialStatuses> = {}
	for (const c of candidates || []) {
		const emp = String(c.employee_no || "").trim()
		if (!emp) continue
		const next: RememberedCredentialStatuses = {}
		const faceRaw = c.last_sync?.face?.status
		const cardRaw = c.last_sync?.card?.status
		const fpRaw = c.last_sync?.fingerprint?.status
		if (faceRaw && faceRaw !== "no_data") next.face = normalizeCredentialSyncUiStatus(faceRaw)
		if (cardRaw && cardRaw !== "no_data") next.card = normalizeCredentialSyncUiStatus(cardRaw)
		if (fpRaw && fpRaw !== "no_data") next.fingerprint = normalizeCredentialSyncUiStatus(fpRaw)
		if (next.face || next.card || next.fingerprint) map[emp] = next
	}
	try {
		sessionStorage.setItem(credentialSyncStorageKey(id), JSON.stringify(map))
	} catch {
		// ignore quota / private mode
	}
}

export const readRememberedCredentialStepStatus = (
	locationId: number,
	employeeNo: string,
	step: "face" | "card" | "fingerprint"
): "pending" | "success" | "failed" | null => {
	if (!import.meta.client) return null
	const id = Number(locationId)
	const emp = String(employeeNo || "").trim()
	if (!Number.isFinite(id) || id <= 0 || !emp) return null
	try {
		const raw = sessionStorage.getItem(credentialSyncStorageKey(id))
		if (!raw) return null
		const map = JSON.parse(raw) as Record<string, RememberedCredentialStatuses>
		const status = map?.[emp]?.[step]
		if (status === "pending" || status === "success" || status === "failed") return status
		return null
	} catch {
		return null
	}
}

type AccessCredentialStep = "face" | "card" | "fingerprint"

const ACCESS_CREDENTIAL_STEPS: Record<Exclude<LocationMemberSyncMode, "soyal">, AccessCredentialStep[]> = {
	access_control: ["face", "card", "fingerprint"],
	isapi_camera: ["face"],
}

const ACCESS_CREDENTIAL_LABELS: Record<AccessCredentialStep, string> = {
	face: "人臉",
	card: "卡片",
	fingerprint: "指紋",
}

const ELEVATOR_ACCESS_LABELS: Record<AccessCredentialStep, string> = {
	face: "人臉",
	card: "門禁卡",
	fingerprint: "指紋",
}

const resolveAccessCredentialPresence = (person: Person) => {
	const ac = getAccessControlConfigSummary(person)
	return {
		face: Boolean(String(person.face_url || "").trim()),
		card: Boolean(ac.cards?.length || ac.cardNo?.trim()),
		fingerprint: Boolean(ac.fingerPrintItems?.length || ac.fingerPrintData?.trim()),
	}
}

const resolveStepSyncStatus = (
	row: SyncPersonRow | null,
	step: AccessCredentialStep
): SyncStepUiStatus | null => {
	const raw = row?.[step]?.status
	if (!raw || raw === "no_data") return null
	return normalizeCredentialSyncUiStatus(raw)
}

const resolveCandidateStepStatus = (
	candidate:
		| {
				last_sync?: {
					face?: { status?: string | null } | null
					card?: { status?: string | null } | null
					fingerprint?: { status?: string | null } | null
				} | null
		  }
		| null
		| undefined,
	step: AccessCredentialStep
): SyncStepUiStatus | null => {
	const raw = candidate?.last_sync?.[step]?.status
	if (!raw || raw === "no_data") return null
	return normalizeCredentialSyncUiStatus(raw)
}

const buildAccessCredentialSyncIndicators = (params: {
	presence: ReturnType<typeof resolveAccessCredentialPresence>
	steps: AccessCredentialStep[]
	labels: Record<AccessCredentialStep, string>
	resolveStatus: (step: AccessCredentialStep) => SyncStepUiStatus | null
}): SyncCredentialIndicatorItem[] => {
	const items: SyncCredentialIndicatorItem[] = []
	for (const step of params.steps) {
		if (!params.presence[step]) continue
		items.push(toIndicator(step, params.labels[step], params.resolveStatus(step) ?? "pending"))
	}
	return items
}

/** 人流／攝影機地點名單：有憑證即顯示 icon；優先 sync-candidates.last_sync（DB），其次 step row，再次 sessionStorage */
export const buildLocationMemberSyncIndicators = (params: {
	row: SyncPersonRow | null
	mode: LocationMemberSyncMode
	person: Person
	locationId?: number | null
	candidate?: {
		employee_no?: string | null
		has_face?: boolean
		has_card?: boolean
		fingerprint_count?: number
		soyal_card?: { status?: string | null }
		last_sync?: {
			face?: { status?: string | null } | null
			card?: { status?: string | null } | null
			fingerprint?: { status?: string | null } | null
		} | null
	} | null
}): SyncCredentialIndicatorItem[] => {
	const { row, mode, person, locationId, candidate } = params
	if (mode === "soyal") {
		const card = candidate?.soyal_card
		const hasCard = card
			? card.status !== "no_data"
			: candidate?.has_card ?? resolveAccessCredentialPresence(person).card
		if (!hasCard) return []
		const status = normalizeCredentialSyncUiStatus(card?.status ?? candidate?.last_sync?.card?.status)
		return [toIndicator("card", ACCESS_CREDENTIAL_LABELS.card, status)]
	}
	// 有 candidates 時以後端 has_* 為準（已依型號 credentials 過濾）
	const presence = candidate
		? {
				face: Boolean(candidate.has_face),
				card: Boolean(candidate.has_card),
				fingerprint: (candidate.fingerprint_count || 0) > 0,
			}
		: resolveAccessCredentialPresence(person)
	return buildAccessCredentialSyncIndicators({
		presence,
		steps: ACCESS_CREDENTIAL_STEPS[mode],
		labels: ACCESS_CREDENTIAL_LABELS,
		resolveStatus: (step) => {
			const remembered =
				locationId != null
					? readRememberedCredentialStepStatus(locationId, person.employee_no, step)
					: null
			return (
				resolveCandidateStepStatus(candidate, step) ??
				resolveStepSyncStatus(row, step) ??
				remembered
			)
		},
	})
}

export const buildPlateSyncIndicators = (
	status: SyncStepUiStatus
): SyncCredentialIndicatorItem[] => [
	toIndicator("licensePlate", "車牌", normalizeCredentialSyncUiStatus(status)),
]

/** 車牌地點名單：有車牌才顯示 icon（待同步黃／成功綠／失敗紅）；無車牌不顯示，對齊門禁 */
export const buildLocationMemberPlateSyncIndicators = (
	person: Person,
	locationRows: LocationLicensePlateRow[]
): SyncCredentialIndicatorItem[] => {
	const sources = resolvePersonPlateSyncSources(person, locationRows)
	if (sources.length === 0) return []
	return buildPlateSyncIndicators(
		aggregatePlateSyncUiStatus(sources.map((p) => p.isapi_sync_status))
	)
}

export const elevatorAccessStepToUiStatus = (step?: { status?: string } | null): SyncStepUiStatus =>
	normalizeCredentialSyncUiStatus(step?.status)

export const buildElevatorLadderCardIndicator = (
	candidate: ElevatorSyncCandidate | null | undefined,
	person: Person
): SyncCredentialIndicatorItem[] => {
	const hasLadder = candidate?.has_ladder_card ?? personHasLadderCard(person)
	if (!hasLadder) return []
	const status = candidate?.last_sync?.card
		? elevatorAccessStepToUiStatus(candidate.last_sync.card)
		: "pending"
	return [toIndicator("ladderCard", "梯控卡", status)]
}

export const buildElevatorAccessSyncIndicators = (
	candidate: ElevatorSyncCandidate | null | undefined,
	person: Person
): SyncCredentialIndicatorItem[] => {
	const access = candidate?.last_sync?.access
	return buildAccessCredentialSyncIndicators({
		presence: resolveAccessCredentialPresence(person),
		steps: ACCESS_CREDENTIAL_STEPS.access_control,
		labels: ELEVATOR_ACCESS_LABELS,
		resolveStatus: (step) => (access?.[step] ? elevatorAccessStepToUiStatus(access[step]) : null),
	})
}

/** 梯控樓層名單：梯控卡 + 門禁 credential（若有門禁設備） */
export const buildElevatorMemberSyncIndicators = (
	candidate: ElevatorSyncCandidate | null | undefined,
	showAccess: boolean,
	person: Person
): SyncCredentialIndicatorItem[] => {
	const ladder = buildElevatorLadderCardIndicator(candidate, person)
	if (!showAccess) return ladder
	return [...ladder, ...buildElevatorAccessSyncIndicators(candidate, person)]
}
