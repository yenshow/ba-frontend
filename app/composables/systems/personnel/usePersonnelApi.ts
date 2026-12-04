import type {
	PersonGroup,
	Person,
	SyncableLocation,
	ImportResult,
	SyncWarning,
	SyncAllLocationsJob,
	SyncLocationJob,
	SyncLocationJobItemsPage,
	SyncLocationCandidate,
	PersonLicensePlateListType,
	PersonCardPayload,
	PersonFingerprintPayload,
	PersonLicensePlate,
	LocationLicensePlateRow,
	LocationMembersReplaceMeta,
	VehiclePlateSyncResult,
	PersonEntitlements,
	ElevatorCandidateLocation,
	PersonLocationAccessPatchResult,
} from "~/types/personnel"
import type { Paged } from "~/utils/pagingUtils"
import type { PersonnelProfileSchema } from "~/utils/personnelProfileFields"
import type { HandleErrorOptions } from "~/composables/core/useErrorHandler"
import { useApiBase } from "~/composables/core/useApiBase"
import { buildPathWithQuery } from "~/utils/apiUtils"

const PERSONNEL_PREFIX = "/personnel"

/** 新增/更新人員若觸發 ISAPI 車牌同步，可能需對多台設備寫入 */
export const PERSON_WITH_VEHICLE_SYNC_TIMEOUT_MS = 120_000

const personWriteRequestInit = (method: "POST" | "PUT", body: unknown) => ({
	method,
	body: JSON.stringify(body),
	timeout: PERSON_WITH_VEHICLE_SYNC_TIMEOUT_MS,
})

/** GET /personnel/persons 查詢參數 */
export type GetPersonsParams = {
	mainGroupId?: number
	personGroupId?: number
	personGroupIds?: number[]
	/** 僅 person_group_id IS NULL（與群組篩選互斥，由後端處理） */
	ungroupedOnly?: boolean
	status?: string
	employeeNo?: string
	fullName?: string
	q?: string
	sortOrder?: "asc" | "desc"
	limit?: number
	offset?: number
}

const toPersonsQuery = (
	params?: GetPersonsParams,
	options?: { includePaging?: boolean },
): Record<string, string | number> => {
	const query: Record<string, string | number> = {}
	if (params?.mainGroupId != null) query.mainGroupId = params.mainGroupId
	if (params?.personGroupId != null) query.personGroupId = params.personGroupId
	if (params?.personGroupIds?.length) query.personGroupIds = params.personGroupIds.join(",")
	if (params?.ungroupedOnly) query.ungroupedOnly = "true"
	if (params?.status) query.status = params.status
	if (params?.employeeNo) query.employeeNo = params.employeeNo
	if (params?.fullName) query.fullName = params.fullName
	if (params?.q) query.q = params.q
	if (params?.sortOrder) query.sortOrder = params.sortOrder
	if (options?.includePaging) {
		if (params?.limit != null) query.limit = params.limit
		if (params?.offset != null) query.offset = params.offset
	}
	return query
}

export type PersonnelHandleApiError = (
	err: unknown,
	fallbackMessage: string,
	options?: HandleErrorOptions
) => string | void | null

/** 人員主檔 API 錯誤處理選項 */
export const PERSONNEL_API_ERROR_OPTS: HandleErrorOptions = { context: "save" }

export type PersonLicensePlatePayload = {
	plateNumber: string
	listType?: PersonLicensePlateListType
	effectiveBegin?: string
	effectiveEnd?: string
}

export type PersonnelApi = {
	// 人員群組
	getPersonGroups: (params?: {
		name?: string
		tree?: boolean
		parentId?: number
	}) => Promise<PersonGroup[]>
	getPersonGroupById: (id: number) => Promise<PersonGroup>
	createPersonGroup: (body: { name: string; parentId?: number | null }) => Promise<PersonGroup>
	updatePersonGroup: (
		id: number,
		body: { name?: string; parentId?: number | null }
	) => Promise<PersonGroup>
	deletePersonGroup: (id: number) => Promise<{ ok: boolean }>
	getPersonGroupMembers: (
		groupId: number,
		params?: { limit?: number; offset?: number; status?: string; q?: string }
	) => Promise<Paged<Person>>
	getPersonGroupMemberIds: (groupId: number) => Promise<{ ids: number[] }>
	replacePersonGroupMembers: (
		groupId: number,
		memberPersonIds: number[]
	) => Promise<Paged<Person>>
	/** 批次取代多個子群組成員（單 transaction） */
	replacePersonGroupMembersBatch: (
		assignments: Record<number, number[]>
	) => Promise<{ updatedChildIds: number[] }>

	// 人員
	getPersons: (params?: GetPersonsParams) => Promise<Paged<Person>>
	getPersonById: (id: number) => Promise<Person>
	getPersonByEmployeeNo: (employeeNo: string) => Promise<Person>
	createPerson: (body: {
		employeeNo: string
		fullName?: string | null
		status?: "active" | "inactive"
		faceUrl?: string | null
		personGroupId?: number | null
		customFields?: Record<string, string>
	}) => Promise<Person>
	updatePerson: (
		id: number,
		body: Partial<{
			employeeNo: string
			fullName: string | null
			status: "active" | "inactive"
			faceUrl: string | null
			personGroupId: number | null
			customFields: Record<string, string>
		}>
	) => Promise<Person>
	getProfileSchema: () => Promise<PersonnelProfileSchema>
	saveProfileSchema: (body: PersonnelProfileSchema) => Promise<PersonnelProfileSchema>
	uploadFaceForPerson: (
		personId: number,
		file: File
	) => Promise<{ faceUrl: string; person: Person }>
	deletePerson: (id: number) => Promise<{ ok: boolean }>
	replacePersonLicensePlates: (
		personId: number,
		licensePlates: PersonLicensePlatePayload[],
		options?: { syncToDevices?: boolean }
	) => Promise<{ licensePlates: PersonLicensePlate[]; vehicle_plate_sync?: VehiclePlateSyncResult }>

	// 可同步地點與同步
	getSyncableLocations: () => Promise<SyncableLocation[]>
	/** 某地點應同步人員名單（人臉/卡/指紋是否有值） */
	getSyncLocationCandidates: (locationId: number) => Promise<{ persons: SyncLocationCandidate[] }>
	/** 某地點門禁名單（SSOT: person_location_access） */
	getLocationMembers: (
		locationId: number,
		params?: { limit?: number; offset?: number; q?: string; status?: string }
	) => Promise<Paged<Person>>
	getLocationMemberIds: (locationId: number) => Promise<{ ids: number[] }>
	getLocationLicensePlates: (locationId: number) => Promise<{ items: LocationLicensePlateRow[] }>
	syncLocationLicensePlates: (locationId: number) => Promise<{ status: string }>
	replaceLocationMembers: (
		locationId: number,
		memberPersonIds: number[]
	) => Promise<Paged<Person> & LocationMembersReplaceMeta>
	startSyncLocationJob: (locationId: number) => Promise<{ jobId: string }>
	getSyncLocationJob: (
		jobId: string,
		params?: { includeIssues?: boolean; includeTail?: boolean; issuesLimit?: number; tailLimit?: number }
	) => Promise<SyncLocationJob>
	getSyncLocationJobItems: (
		jobId: string,
		params?: { type?: "issues" | "tail"; limit?: number; offset?: number }
	) => Promise<SyncLocationJobItemsPage>
	syncAllLocations: () => Promise<{ jobId: string }>
	getSyncAllLocationsJob: (jobId: string) => Promise<SyncAllLocationsJob>

	// 批次匯入
	importPersons: (form: FormData) => Promise<ImportResult>
	downloadImportTemplate: () => Promise<Blob>
	exportPersons: (params?: GetPersonsParams) => Promise<Blob>
	/** 701 一般卡 CSV（701ClientSQL 匯入） */
	downloadSoyalCardImport: (locationId: number) => Promise<Blob>

	// 人員門禁設定（僅存平台；一次寫入）
	setPersonAccessControlConfig: (
		personId: number,
		body: {
			validity: { longTerm: boolean; beginTime: string; endTime: string }
			cards?: PersonCardPayload[]
			cardNo?: string | null
			fingerprints?: PersonFingerprintPayload[]
			fingerData?: string | null
			password: string | null
		}
	) => Promise<{ person: Person }>

	generateVirtualCard: () => Promise<{ cardNo: string; source: "virtual" }>

	getLicensePlateBindings: (plates: string[]) => Promise<{
		items: Array<{
			plate_normalized: string;
			plate_number: string;
			person_id: number;
			employee_no: string;
			full_name: string | null;
		}>;
	}>

	getPersonEntitlements: (personId: number) => Promise<PersonEntitlements>
	getElevatorCandidateLocations: () => Promise<{ items: ElevatorCandidateLocation[] }>
	patchPersonLocationAccess: (
		personId: number,
		body: {
			grantLocationIds?: number[]
			revokeLocationIds?: number[]
			sync?: boolean
		}
	) => Promise<PersonLocationAccessPatchResult>
	startPersonSyncJob: (
		personId: number,
		body?: {
			locationIds?: number[] | null
			domains?: string[]
			grantLocationIds?: number[]
			revokeLocationIds?: number[]
		}
	) => Promise<{ jobId: string; reused?: boolean }>
	getPersonSyncJob: (
		personId: number,
		jobId: string,
		params?: { includeIssues?: boolean; includeTail?: boolean }
	) => Promise<SyncLocationJob>
	replacePersonLadderCard: (
		personId: number,
		body: {
			floors?: { byLocation: Record<string, number[]> }
			clear?: boolean
			sync?: boolean
		}
	) => Promise<Record<string, unknown>>
}

export const usePersonnelApi = (): PersonnelApi => {
	const { request, requestBlob } = useApiBase()

	return {
		// 人員群組
		getPersonGroups: (params?: { name?: string; tree?: boolean; parentId?: number }) => {
			const path = params
				? buildPathWithQuery(`${PERSONNEL_PREFIX}/groups`, params)
				: `${PERSONNEL_PREFIX}/groups`
			return request<PersonGroup[]>(path)
		},
		getPersonGroupById: (id: number) => request<PersonGroup>(`${PERSONNEL_PREFIX}/groups/${id}`),
		createPersonGroup: (body: { name: string; parentId?: number | null }) =>
			request<PersonGroup>(`${PERSONNEL_PREFIX}/groups`, {
				method: "POST",
				body: JSON.stringify(body),
			}),
		updatePersonGroup: (id: number, body: { name?: string; parentId?: number | null }) =>
			request<PersonGroup>(`${PERSONNEL_PREFIX}/groups/${id}`, {
				method: "PUT",
				body: JSON.stringify(body),
			}),
		deletePersonGroup: (id: number) =>
			request<{ ok: boolean }>(`${PERSONNEL_PREFIX}/groups/${id}`, {
				method: "DELETE",
			}),
		getPersonGroupMembers: (
			groupId: number,
			params?: { limit?: number; offset?: number; status?: string; q?: string }
		) => {
			const query: Record<string, string | number> = {}
			if (params?.limit != null) query.limit = params.limit
			if (params?.offset != null) query.offset = params.offset
			if (params?.q) query.q = params.q
			if (params?.status) query.status = params.status
			const path =
				Object.keys(query).length > 0
					? buildPathWithQuery(`${PERSONNEL_PREFIX}/groups/${groupId}/members`, query)
					: `${PERSONNEL_PREFIX}/groups/${groupId}/members`
			return request<Paged<Person>>(path)
		},
		getPersonGroupMemberIds: (groupId: number) =>
			request<{ ids: number[] }>(`${PERSONNEL_PREFIX}/groups/${groupId}/member-ids`),
		replacePersonGroupMembers: (groupId: number, memberPersonIds: number[]) =>
			request<Paged<Person>>(`${PERSONNEL_PREFIX}/groups/${groupId}/members`, {
				method: "PUT",
				body: JSON.stringify({ memberPersonIds }),
			}),
		replacePersonGroupMembersBatch: (assignments: Record<number, number[]>) =>
			request<{ updatedChildIds: number[] }>(`${PERSONNEL_PREFIX}/groups/members-batch`, {
				method: "PUT",
				body: JSON.stringify({ assignments }),
			}),

		// 人員
		getPersons: (params?: GetPersonsParams) => {
			const query = toPersonsQuery(params, { includePaging: true })
			const path = Object.keys(query).length
				? buildPathWithQuery(`${PERSONNEL_PREFIX}/persons`, query)
				: `${PERSONNEL_PREFIX}/persons`
			return request<Paged<Person>>(path)
		},
		getPersonById: (id: number) => request<Person>(`${PERSONNEL_PREFIX}/persons/${id}`),
		getPersonByEmployeeNo: (employeeNo: string) =>
			request<Person>(
				`${PERSONNEL_PREFIX}/persons/by-employee-no/${encodeURIComponent(employeeNo)}`
			),
		createPerson: (body: {
			employeeNo: string
			fullName?: string | null
			status?: "active" | "inactive"
			faceUrl?: string | null
			personGroupId?: number | null
			customFields?: Record<string, string>
		}) => request<Person>(`${PERSONNEL_PREFIX}/persons`, personWriteRequestInit("POST", body)),
		updatePerson: (
			id: number,
			body: Partial<{
				employeeNo: string
				fullName: string | null
				status: "active" | "inactive"
				faceUrl: string | null
				personGroupId: number | null
				customFields: Record<string, string>
			}>
		) =>
			request<Person>(
				`${PERSONNEL_PREFIX}/persons/${id}`,
				personWriteRequestInit("PUT", body)
			),
		getProfileSchema: () =>
			request<PersonnelProfileSchema>(`${PERSONNEL_PREFIX}/profile-schema`),
		saveProfileSchema: (body: PersonnelProfileSchema) =>
			request<PersonnelProfileSchema>(`${PERSONNEL_PREFIX}/profile-schema`, {
				method: "PUT",
				body: JSON.stringify(body),
			}),
		replacePersonLicensePlates: (
			personId: number,
			licensePlates: PersonLicensePlatePayload[],
			options?: { syncToDevices?: boolean },
		) =>
			request<{
				licensePlates: PersonLicensePlate[]
				vehicle_plate_sync?: VehiclePlateSyncResult
			}>(`${PERSONNEL_PREFIX}/persons/${personId}/license-plates`, {
				method: "PUT",
				body: JSON.stringify({
					licensePlates,
					...(options?.syncToDevices ? { syncToDevices: true } : {}),
				}),
				timeout: options?.syncToDevices
					? PERSON_WITH_VEHICLE_SYNC_TIMEOUT_MS
					: undefined,
			}),
		/** 上傳該人員大頭照（檔名由後端依工號組成，並自動更新 face_url） */
		uploadFaceForPerson: (personId: number, file: File) => {
			const form = new FormData()
			form.append("file", file)
			return request<{ faceUrl: string; person: Person }>(
				`${PERSONNEL_PREFIX}/persons/${personId}/upload-face`,
				{
					method: "POST",
					body: form,
					timeout: 15000,
				}
			)
		},
		deletePerson: (id: number) =>
			request<{ ok: boolean }>(`${PERSONNEL_PREFIX}/persons/${id}`, {
				method: "DELETE",
			}),

		// 可同步地點與同步
		getSyncableLocations: () =>
			request<SyncableLocation[]>(`${PERSONNEL_PREFIX}/syncable-locations`),
		getSyncLocationCandidates: (locationId: number) =>
			request<{ persons: SyncLocationCandidate[] }>(
				`${PERSONNEL_PREFIX}/locations/${locationId}/sync-candidates`
			),
		getLocationMembers: (
			locationId: number,
			params?: { limit?: number; offset?: number; q?: string; status?: string }
		) => {
			const query: Record<string, string | number> = {}
			if (params?.limit != null) query.limit = params.limit
			if (params?.offset != null) query.offset = params.offset
			if (params?.q) query.q = params.q
			if (params?.status) query.status = params.status
			const path =
				Object.keys(query).length > 0
					? buildPathWithQuery(`${PERSONNEL_PREFIX}/locations/${locationId}/members`, query)
					: `${PERSONNEL_PREFIX}/locations/${locationId}/members`
			return request<Paged<Person>>(path)
		},
		getLocationMemberIds: (locationId: number) =>
			request<{ ids: number[] }>(`${PERSONNEL_PREFIX}/locations/${locationId}/member-ids`),
		getLocationLicensePlates: (locationId: number) =>
			request<{ items: LocationLicensePlateRow[] }>(
				`${PERSONNEL_PREFIX}/locations/${locationId}/license-plates`
			),
		syncLocationLicensePlates: (locationId: number) =>
			request<{ status: string }>(
				`${PERSONNEL_PREFIX}/locations/${locationId}/sync-plates`,
				{
					method: "POST",
					timeout: PERSON_WITH_VEHICLE_SYNC_TIMEOUT_MS,
				},
			),
		replaceLocationMembers: (locationId: number, memberPersonIds: number[]) =>
			request<Paged<Person> & LocationMembersReplaceMeta>(
				`${PERSONNEL_PREFIX}/locations/${locationId}/members`,
				{
					method: "PUT",
					body: JSON.stringify({ memberPersonIds }),
				},
			),
		startSyncLocationJob: (locationId: number) =>
			request<{ jobId: string }>(`${PERSONNEL_PREFIX}/sync-location/${locationId}/job`, {
				method: "POST",
				timeout: 15000,
			}),
		getSyncLocationJob: (
			jobId: string,
			params?: { includeIssues?: boolean; includeTail?: boolean; issuesLimit?: number; tailLimit?: number }
		) => {
			const query: Record<string, string | number> = {}
			if (params?.includeIssues) query.includeIssues = 1
			if (params?.includeTail) query.includeTail = 1
			if (params?.issuesLimit != null) query.issuesLimit = params.issuesLimit
			if (params?.tailLimit != null) query.tailLimit = params.tailLimit
			const p =
				Object.keys(query).length > 0
					? buildPathWithQuery(
							`${PERSONNEL_PREFIX}/sync-location/jobs/${encodeURIComponent(jobId)}`,
							query
						)
					: `${PERSONNEL_PREFIX}/sync-location/jobs/${encodeURIComponent(jobId)}`
			return request<SyncLocationJob>(p)
		},
		getSyncLocationJobItems: (
			jobId: string,
			params?: { type?: "issues" | "tail"; limit?: number; offset?: number }
		) => {
			const query: Record<string, string | number> = {}
			if (params?.type) query.type = params.type
			if (params?.limit != null) query.limit = params.limit
			if (params?.offset != null) query.offset = params.offset
			const p = buildPathWithQuery(
				`${PERSONNEL_PREFIX}/sync-location/jobs/${encodeURIComponent(jobId)}/items`,
				query
			)
			return request<SyncLocationJobItemsPage>(p)
		},
		syncAllLocations: () =>
			request<{ jobId: string }>(`${PERSONNEL_PREFIX}/sync-all-locations`, {
				method: "POST",
				timeout: 15000,
			}),
		getSyncAllLocationsJob: (jobId: string) =>
			request<SyncAllLocationsJob>(
				`${PERSONNEL_PREFIX}/sync-all-locations/jobs/${encodeURIComponent(jobId)}`
			),

		// 批次匯入
		importPersons: (form: FormData) =>
			request<ImportResult>(`${PERSONNEL_PREFIX}/import`, {
				method: "POST",
				body: form,
				timeout: 120000,
			}),

		downloadImportTemplate: () => requestBlob(`${PERSONNEL_PREFIX}/import-template`),
		exportPersons: (params?: GetPersonsParams) => {
			const query = toPersonsQuery(params)
			const path = Object.keys(query).length
				? buildPathWithQuery(`${PERSONNEL_PREFIX}/export`, query)
				: `${PERSONNEL_PREFIX}/export`
			return requestBlob(path, { timeout: 120000 })
		},
		downloadSoyalCardImport: (locationId: number) =>
			requestBlob(
				buildPathWithQuery(`${PERSONNEL_PREFIX}/locations/${locationId}/soyal-card-import`, {
					format: "csv",
				}),
				{ timeout: 120000 },
			),

		setPersonAccessControlConfig: (
			personId: number,
			body: {
				validity: { longTerm: boolean; beginTime: string; endTime: string }
				cards?: PersonCardPayload[]
				cardNo?: string | null
				fingerData: string | null
				password: string | null
			}
		) =>
			request<{ person: Person }>(
				`${PERSONNEL_PREFIX}/persons/${personId}/access-control-config`,
				{
					method: "PUT",
					body: JSON.stringify(body),
					timeout: 15000,
				}
			),

		generateVirtualCard: () =>
			request<{ cardNo: string; source: "virtual" }>(
				`${PERSONNEL_PREFIX}/virtual-card/generate`,
				{ method: "POST", timeout: 15000 }
			),
		getLicensePlateBindings: (plates: string[]) => {
			const list = plates.map((p) => String(p).trim()).filter(Boolean)
			if (list.length === 0) return Promise.resolve({ items: [] })
			return request<{
				items: Array<{
					plate_normalized: string
					plate_number: string
					person_id: number
					employee_no: string
					full_name: string | null
				}>
			}>(
				buildPathWithQuery(`${PERSONNEL_PREFIX}/license-plates/bindings`, {
					plates: list.join(","),
				})
			)
		},

		getPersonEntitlements: (personId: number) =>
			request<PersonEntitlements>(`${PERSONNEL_PREFIX}/persons/${personId}/entitlements`),
		getElevatorCandidateLocations: () =>
			request<{ items: ElevatorCandidateLocation[] }>(
				`${PERSONNEL_PREFIX}/elevator-candidate-locations`,
			),
		patchPersonLocationAccess: (personId, body) =>
			request<PersonLocationAccessPatchResult>(
				`${PERSONNEL_PREFIX}/persons/${personId}/location-access`,
				{
					method: "POST",
					body: JSON.stringify(body),
					timeout: PERSON_WITH_VEHICLE_SYNC_TIMEOUT_MS,
				},
			),
		startPersonSyncJob: (personId, body) =>
			request<{ jobId: string; reused?: boolean }>(
				`${PERSONNEL_PREFIX}/persons/${personId}/sync`,
				{
					method: "POST",
					body: JSON.stringify(body || {}),
					timeout: 15000,
				},
			),
		getPersonSyncJob: (personId, jobId, params) => {
			const query: Record<string, string | number> = {}
			if (params?.includeIssues) query.includeIssues = 1
			if (params?.includeTail) query.includeTail = 1
			const p =
				Object.keys(query).length > 0
					? buildPathWithQuery(
							`${PERSONNEL_PREFIX}/persons/${personId}/sync/jobs/${encodeURIComponent(jobId)}`,
							query,
						)
					: `${PERSONNEL_PREFIX}/persons/${personId}/sync/jobs/${encodeURIComponent(jobId)}`
			return request<SyncLocationJob>(p)
		},
		replacePersonLadderCard: (personId, body) =>
			request<Record<string, unknown>>(`${PERSONNEL_PREFIX}/persons/${personId}/ladder-card`, {
				method: "PUT",
				body: JSON.stringify(body),
				timeout: PERSON_WITH_VEHICLE_SYNC_TIMEOUT_MS,
			}),
	}
}
