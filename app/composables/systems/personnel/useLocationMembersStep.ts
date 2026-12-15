import { TOAST } from "~/config/toastCatalog"
import { reactive, type ComputedRef, type Ref } from "vue"
import type { Person } from "~/types/personnel"
import type { PersonnelApi } from "~/composables/systems/personnel/usePersonnelApi"
import { fetchAllPersonnelCandidates } from "~/composables/systems/personnel/personnelList"
import { usePageSelectAll } from "~/composables/systems/personnel/usePageSelectAll"
import { resolveFormApiError } from "~/utils/apiError"

type LocationId = number
type MaybeRef<T> = Ref<T> | ComputedRef<T>

export const LOCATION_MEMBERS_PANEL_MIN_HEIGHT = "min-h-[280px]"
/** 雙欄 panel：填滿 dialog 剩餘高度，內部捲動 */
export const LOCATION_MEMBERS_PANEL_HEIGHT = "h-full min-h-[280px]"

/** 地點可進出人員（person_location_access）— Step 1 SSOT，不含設備 sync */
export const useLocationMembersOnly = (params: {
	personnelApi: PersonnelApi
	toast: { success: (msg: string) => void }
	handleApiError: (err: unknown, fallbackMessage: string) => string | void | null
}) => {
	const { personnelApi, toast, handleApiError } = params

	const locationMembersLoading = reactive<Record<LocationId, boolean>>({})
	const locationMembersApplying = reactive<Record<LocationId, boolean>>({})
	const locationMembersError = reactive<Record<LocationId, string | null>>({})
	/** personId → true；O(1) 勾選查詢（避免 500+ 人每次 includes 掃陣列） */
	const savedMembers = reactive<Record<number, Record<number, true>>>({})
	const locationMembersKeptLookup = reactive<Record<LocationId, Record<number, true>>>({})

	const locationCandidatesLoading = reactive<Record<LocationId, boolean>>({})
	const locationCandidatesError = reactive<Record<LocationId, string | null>>({})
	const locationCandidatesItems = reactive<Record<LocationId, Person[]>>({})
	const locationCandidatesQuery = reactive<Record<LocationId, string>>({})

	const ensureKeptLookup = (locationId: number) => {
		if (!locationMembersKeptLookup[locationId]) {
			locationMembersKeptLookup[locationId] = {}
		}
		return locationMembersKeptLookup[locationId]
	}

	const isLocationMembersLoading = (locationId: number) => Boolean(locationMembersLoading[locationId])
	const isLocationCandidatesLoading = (locationId: number) =>
		Boolean(locationCandidatesLoading[locationId])
	const isLocationMembersApplying = (locationId: number) => Boolean(locationMembersApplying[locationId])
	const getLocationMembersError = (locationId: number) =>
		(locationMembersError[locationId] || "").trim() || null
	const getLocationMemberKeptIds = (locationId: number) =>
		Object.keys(locationMembersKeptLookup[locationId] || {})
			.map((k) => Number(k))
			.filter((n) => Number.isFinite(n))
	const hasLocationMemberChanges = (locationId: number) => {
		const saved = savedMembers[locationId]
		if (!saved) return false
		const current = locationMembersKeptLookup[locationId] ?? {}
		return Object.keys(saved).length !== Object.keys(current).length || Object.keys(current).some((id) => !saved[Number(id)])
	}

	const isLocationMemberKept = (locationId: number, personId: number) =>
		locationMembersKeptLookup[locationId]?.[personId] === true

	const toggleManyLocationMembers = (locationId: number, personIds: number[], checked: boolean) => {
		const lookup = ensureKeptLookup(locationId)
		for (const id of personIds || []) {
			const n = Number(id)
			if (!Number.isFinite(n)) continue
			const pid = Math.trunc(n)
			if (checked) lookup[pid] = true
			else delete lookup[pid]
		}
	}

	const toggleKeepLocationMember = (
		locationId: number,
		personId: number,
		checkedOrEvent: boolean | Event,
	) => {
		const checked =
			typeof checkedOrEvent === "boolean"
				? checkedOrEvent
				: ((checkedOrEvent.target as HTMLInputElement | null)?.checked ?? false)
		const lookup = ensureKeptLookup(locationId)
		if (checked) lookup[personId] = true
		else delete lookup[personId]
	}

	const getLocationCandidatesItems = (locationId: number) => locationCandidatesItems[locationId] ?? []
	const getLocationCandidatesQuery = (locationId: number) =>
		(locationCandidatesQuery[locationId] || "").trim()
	const setLocationCandidatesQuery = (locationId: number, next: string) => {
		locationCandidatesQuery[locationId] = String(next || "")
	}

	const loadLocationCandidates = async (locationId: number) => {
		locationCandidatesError[locationId] = null
		locationCandidatesLoading[locationId] = true
		try {
			const all = await fetchAllPersonnelCandidates({
				personnelApi,
				query: getLocationCandidatesQuery(locationId),
			})
			locationCandidatesItems[locationId] = Array.isArray(all) ? all : []
		} catch (err) {
			locationCandidatesItems[locationId] = []
			locationCandidatesError[locationId] =
				err instanceof Error ? err.message : "載入人員清單失敗"
		} finally {
			locationCandidatesLoading[locationId] = false
		}
	}

	const loadAllLocationMembers = async (locationId: number) => {
		locationMembersError[locationId] = null
		locationMembersLoading[locationId] = true
		try {
			const res = await personnelApi.getLocationMemberIds(locationId)
			const ids = Array.isArray(res?.ids) ? res.ids : []
			const lookup: Record<number, true> = {}
			for (const raw of ids) {
				const n = Number(raw)
				if (!Number.isFinite(n)) continue
				lookup[Math.trunc(n)] = true
			}
			locationMembersKeptLookup[locationId] = lookup
			savedMembers[locationId] = { ...lookup }
			locationCandidatesQuery[locationId] = locationCandidatesQuery[locationId] ?? ""
			await loadLocationCandidates(locationId)
		} catch (err) {
			locationMembersKeptLookup[locationId] = {}
			delete savedMembers[locationId]
			locationMembersError[locationId] =
				err instanceof Error ? err.message : "載入地點名單失敗"
		} finally {
			locationMembersLoading[locationId] = false
		}
	}

	const applyLocationMembers = async (
		locationId: number,
		options?: { silentSuccess?: boolean },
	) => {
		locationMembersError[locationId] = null
		locationMembersApplying[locationId] = true
		try {
			const kept = getLocationMemberKeptIds(locationId)
			const next = Array.from(
				new Set((kept || []).map((x) => Number(x)).filter((x) => Number.isFinite(x))),
			).map((x) => Math.trunc(x))
			const res = await personnelApi.replaceLocationMembers(locationId, next)
			if (!options?.silentSuccess) toast.success(TOAST.PERSONNEL_LIST_APPLIED)
			await loadAllLocationMembers(locationId)
			return res
		} catch (err) {
			locationMembersError[locationId] = resolveFormApiError(err, "套用失敗")
			handleApiError(err, "套用失敗")
			return null
		} finally {
			locationMembersApplying[locationId] = false
		}
	}

	return {
		isLocationMembersLoading,
		isLocationCandidatesLoading,
		isLocationMembersApplying,
		getLocationMembersError,
		getLocationMemberKeptIds,
		hasLocationMemberChanges,
		isLocationMemberKept,
		toggleManyLocationMembers,
		toggleKeepLocationMember,
		getLocationCandidatesItems,
		getLocationCandidatesQuery,
		setLocationCandidatesQuery,
		loadLocationCandidates,
		loadAllLocationMembers,
		applyLocationMembers,
	}
}

export type LocationMembersSync = ReturnType<typeof useLocationMembersOnly>

export type LocationMembersPickerSync = Pick<
	LocationMembersSync,
	| "getLocationCandidatesItems"
	| "getLocationCandidatesQuery"
	| "setLocationCandidatesQuery"
	| "isLocationMembersApplying"
	| "isLocationMembersLoading"
	| "isLocationCandidatesLoading"
	| "getLocationMembersError"
	| "hasLocationMemberChanges"
	| "isLocationMemberKept"
	| "toggleKeepLocationMember"
	| "toggleManyLocationMembers"
	| "loadLocationCandidates"
> & {
	applyLocationMembers: (locationId: number) => Promise<unknown | null>
}

/** Step 1 名單勾選 UI（注入 accessSync / plateSync） */
export const useLocationMembersPicker = (params: {
	locationId: MaybeRef<number | null>
	membersSync: MaybeRef<LocationMembersPickerSync | undefined>
}) => {
	const pickerCtx = computed(() => {
		const id = unref(params.locationId)
		const sync = unref(params.membersSync)
		if (id == null || !sync) return null
		return { id, sync }
	})

	const memberCandidates = computed<Person[]>(() => {
		const ctx = pickerCtx.value
		if (!ctx) return []
		return ctx.sync.getLocationCandidatesItems(ctx.id)
	})

	const membersQuery = computed({
		get: () => pickerCtx.value?.sync.getLocationCandidatesQuery(pickerCtx.value.id) ?? "",
		set: (v: string) => {
			const ctx = pickerCtx.value
			if (!ctx) return
			ctx.sync.setLocationCandidatesQuery(ctx.id, v)
		},
	})

	const isApplyingMembers = computed(
		() => pickerCtx.value?.sync.isLocationMembersApplying(pickerCtx.value.id) ?? false,
	)

	const isLoadingMembers = computed(() => {
		const ctx = pickerCtx.value
		if (!ctx) return false
		return (
			ctx.sync.isLocationMembersLoading(ctx.id) ||
			ctx.sync.isLocationCandidatesLoading(ctx.id)
		)
	})

	const membersError = computed(
		() => pickerCtx.value?.sync.getLocationMembersError(pickerCtx.value.id) ?? null,
	)

	const isMemberKept = (personId: number) =>
		pickerCtx.value?.sync.isLocationMemberKept(pickerCtx.value.id, personId) ?? false

	const toggleMember = (personId: number, checkedOrEvent: boolean | Event) => {
		const ctx = pickerCtx.value
		if (!ctx) return
		ctx.sync.toggleKeepLocationMember(ctx.id, personId, checkedOrEvent)
	}

	const pageSelectAll = usePageSelectAll<Person>({
		items: memberCandidates,
		isSelected: (id) => isMemberKept(id),
		setMany: (ids, checked) => {
			const ctx = pickerCtx.value
			if (!ctx) return
			ctx.sync.toggleManyLocationMembers(ctx.id, ids, checked)
		},
	})

	const handleSearchMembers = async () => {
		const ctx = pickerCtx.value
		if (!ctx) return
		await ctx.sync.loadLocationCandidates(ctx.id)
	}

	const applyMembers = async () => {
		const ctx = pickerCtx.value
		if (!ctx) return false
		const res = await ctx.sync.applyLocationMembers(ctx.id)
		return res != null && !ctx.sync.getLocationMembersError(ctx.id)
	}

	return {
		membersQuery,
		isApplyingMembers,
		isLoadingMembers,
		membersError,
		isMemberKept,
		toggleMember,
		isAllMembersPageKept: pageSelectAll.isAllSelectedOnPage,
		handleToggleSelectAllMembersPage: pageSelectAll.toggleSelectAllOnPage,
		handleSearchMembers,
		applyMembers,
	}
}
