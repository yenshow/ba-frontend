import { TOAST } from "~/config/toastCatalog"
import type { Device } from "~/types/device"
import type {
	Person,
	PersonCardFormItem,
	PersonFingerprintFormItem,
	PersonLicensePlateFormItem,
	PersonnelPersonValidationError,
} from "~/types/personnel"
import {
	createEmptyFingerprintFormItem,
	fingerprintItemsToPayload,
	fingerprintsJsonForSnapshot,
	mapAccessControlFingerprintsToForm,
	validateFingerprintFormItems,
} from "~/utils/fingerprintFormUtils"
import {
	MAX_PERSON_CARDS,
	cardItemsToPayload,
	cardsJsonForSnapshot,
	createEmptyCardFormItem,
	mapAccessControlCardsToForm,
	validateCardFormItems,
} from "~/utils/cardFormUtils"
import {
	createEmptyLicensePlateFormItem,
	licensePlateItemsToPayload,
	mapPersonLicensePlatesToForm,
	validateLicensePlateFormItems,
} from "~/utils/licensePlateFormUtils"
import type { PersonnelApi, PersonnelHandleApiError } from "~/composables/systems/personnel/usePersonnelApi"
import { PERSONNEL_API_ERROR_OPTS } from "~/composables/systems/personnel/usePersonnelApi"
import type { useDeviceApi } from "~/composables/systems/devices/useDeviceApi"
import type { useAccessControlApi } from "~/composables/systems/accessControl/useAccessControlApi"
import { base64ToFile } from "~/utils/imageUtils"
import {
	getAccessControlConfigSummary,
	isPersonSaveRequestTimeout,
	PERSON_SAVE_TIMEOUT_MESSAGE,
	revokeObjectUrl,
	todayDateOnly,
	toValidityBeginTime,
	toValidityEndTime,
	updatePersonInList as updatePersonInListHelper,
} from "~/utils/personnelUtils"
import { parsePersonGroupIdFromForm } from "~/utils/personnelGroups"
import { resolveFormApiError } from "~/utils/apiError"
import { useConfirmDialog } from "~/composables/core/useConfirmDialog"
import { FORM_UNSAVED_CLOSE_CONFIRM } from "~/utils/formDialog"
import type { Ref } from "vue"
import {
	emptyCustomFieldValues,
	getPersonCustomFieldValue,
	type PersonnelProfileField,
} from "~/utils/personnelProfileFields"

/** 人員大頭照大小上限（與後端 PERSONNEL_FACE_MAX_BYTES 一致） */
export const PERSONNEL_FACE_MAX_BYTES = 200 * 1024

/** zip 匯入原始圖上限（與後端 PERSONNEL_FACE_IMPORT_SOURCE_MAX_BYTES 一致） */
export const PERSONNEL_FACE_IMPORT_SOURCE_MAX_BYTES = 512 * 1024

/** 與後端 FACE_OUTPUT_SIZE 一致 */
export const PERSONNEL_FACE_OUTPUT_SIZE = 320

/** 人員大頭照裁切 Dialog（PersonnelPersonsTab + ImageCropDialog） */
export const PERSONNEL_FACE_CROP_DIALOG_PROPS = {
	title: "上傳大頭照",
	description: "請上傳單人正臉、五官清晰的照片（≤ 200KB），用於門禁人臉比對。",
	canvasWidth: 520,
	canvasHeight: 520,
	mask: "rect" as const,
	guideOverlay: "face" as const,
	cropHint: "拖曳與縮放調整構圖；藍框為儲存範圍，輪廓線僅供人臉大小參考，留白處儲存為白底。",
	initialFit: "cover" as const,
	maxOutputBytes: PERSONNEL_FACE_MAX_BYTES,
	outputMaxLongEdge: PERSONNEL_FACE_OUTPUT_SIZE,
}

export type PersonDialogSnapshot = {
	employeeNo: string
	fullName: string
	status: "active" | "inactive"
	faceUrl: string
	personGroupId: string
	licensePlateItemsJson: string
	password: string
	isLongTerm: boolean
	validBeginDate: string
	validEndDate: string
	cardItemsJson: string
	fingerPrintItemsJson: string
	hasPendingFace: boolean
	customFieldsJson: string
}

export type PersonnelPersonDialogSection =
	| "form"
	| "password"
	| "card"
	| "fingerprint"
	| "licensePlate"

export type PersonnelPersonDialogMainTab = "profile" | "entitlements"

type DeviceApi = ReturnType<typeof useDeviceApi>
type AccessControlApi = ReturnType<typeof useAccessControlApi>

const normalizeLicensePlatesForSnapshot = (items: PersonLicensePlateFormItem[]) =>
	items
		.filter((i) => i.plateNumber.trim())
		.map((i) => ({
			plateNumber: i.plateNumber.trim(),
			listType: i.listType,
			effectiveBegin: i.effectiveBegin,
			effectiveEnd: i.effectiveEnd,
		}))

/** 人員新增／編輯 Dialog 表單狀態與儲存流程 */
export const usePersonnelPersonForm = (params: {
	personnelApi: PersonnelApi
	deviceApi: DeviceApi
	accessControlApi: AccessControlApi
	toast: {
		success: (msg: string) => void
		error: (msg: string) => void
	}
	handleApiError: PersonnelHandleApiError
	persons: Ref<Person[]>
	personsOffset: Ref<number>
	loadPersons: () => Promise<void>
	getFaceImageSrc: (url: string | null | undefined) => string | null
	profileFields: Ref<PersonnelProfileField[]>
}) => {
	const {
		personnelApi,
		deviceApi,
		accessControlApi,
		toast,
		handleApiError,
		persons,
		personsOffset,
		loadPersons,
		getFaceImageSrc,
		profileFields,
	} = params

	const showPersonDialog = ref(false)
	const personDialogSection = ref<PersonnelPersonDialogSection>("form")
	const personDialogMainTab = ref<PersonnelPersonDialogMainTab>("profile")
	const editingPerson = ref<Person | null>(null)
	const isSubmitting = ref(false)
	const errorMessage = ref<string | null>(null)
	const validationError = ref<PersonnelPersonValidationError | null>(null)

	const personForm = reactive<{
		employeeNo: string
		fullName: string
		status: "active" | "inactive"
		faceUrl: string
		personGroupId: string
		licensePlateItems: PersonLicensePlateFormItem[]
		customFields: Record<string, string>
	}>({
		employeeNo: "",
		fullName: "",
		status: "active",
		faceUrl: "",
		personGroupId: "",
		licensePlateItems: [],
		customFields: {},
	})

	const pendingFaceFile = ref<File | null>(null)
	const facePreviewObjectUrl = ref<string | null>(null)
	const showFaceCropDialog = ref(false)
	const faceCropSourceFile = ref<File | null>(null)

	const accessControlDevices = ref<Device[]>([])
	const captureDeviceId = ref<number | null>(null)
	const isCapturingFace = ref(false)
	const captureErrorMessage = ref<string | null>(null)

	const cardDeviceId = ref<number | null>(null)
	const isCapturingCard = ref(false)
	const cardErrorMessage = ref<string | null>(null)
	const cardItems = ref<PersonCardFormItem[]>([createEmptyCardFormItem()])
	const isGeneratingVirtualCard = ref(false)

	const fingerDeviceId = ref<number | null>(null)
	const fingerPrintItems = ref<PersonFingerprintFormItem[]>([createEmptyFingerprintFormItem()])
	const isCapturingFingerPrint = ref(false)
	const fingerPrintErrorMessage = ref<string | null>(null)

	const isLongTerm = ref<boolean>(true)
	const validBeginDate = ref<string>("")
	const validEndDate = ref<string>("")
	const personPassword = ref<string>("")

	const personDialogSnapshot = ref<PersonDialogSnapshot | null>(null)
	const personCloseConfirm = useConfirmDialog()

	const buildPersonDialogSnapshot = (): PersonDialogSnapshot => ({
		employeeNo: personForm.employeeNo.trim(),
		fullName: personForm.fullName.trim(),
		status: personForm.status,
		faceUrl: personForm.faceUrl.trim(),
		personGroupId: personForm.personGroupId,
		licensePlateItemsJson: JSON.stringify(
			normalizeLicensePlatesForSnapshot(personForm.licensePlateItems),
		),
		password: personPassword.value.trim(),
		isLongTerm: isLongTerm.value,
		validBeginDate: validBeginDate.value,
		validEndDate: validEndDate.value,
		cardItemsJson: cardsJsonForSnapshot(cardItems.value),
		fingerPrintItemsJson: fingerprintsJsonForSnapshot(fingerPrintItems.value),
		hasPendingFace: pendingFaceFile.value != null || facePreviewObjectUrl.value != null,
		customFieldsJson: JSON.stringify(personForm.customFields),
	})

	const createdInDialog = ref(false)

	const markPersonFieldsSaved = (fields: Partial<PersonDialogSnapshot>) => {
		const snapshot = personDialogSnapshot.value
		if (snapshot) personDialogSnapshot.value = { ...snapshot, ...fields }
	}

	const capturePersonDialogSnapshot = () => {
		personDialogSnapshot.value = buildPersonDialogSnapshot()
	}

	const personChangedFieldsList = computed(() => {
		const snap = personDialogSnapshot.value
		if (!snap) return []
		const cur = buildPersonDialogSnapshot()
		const fields: string[] = []
		if (cur.fullName !== snap.fullName) fields.push("姓名")
		if (cur.employeeNo !== snap.employeeNo) fields.push("ID")
		if (cur.status !== snap.status) fields.push("狀態")
		if (cur.personGroupId !== snap.personGroupId) fields.push("群組")
		if (cur.faceUrl !== snap.faceUrl || cur.hasPendingFace !== snap.hasPendingFace) {
			fields.push("大頭照")
		}
		if (cur.password !== snap.password) fields.push("密碼設定")
		if (
			cur.isLongTerm !== snap.isLongTerm ||
			cur.validBeginDate !== snap.validBeginDate ||
			cur.validEndDate !== snap.validEndDate
		) {
			fields.push("有效期限")
		}
		if (cur.cardItemsJson !== snap.cardItemsJson) fields.push("卡號")
		if (cur.fingerPrintItemsJson !== snap.fingerPrintItemsJson) fields.push("指紋")
		if (cur.licensePlateItemsJson !== snap.licensePlateItemsJson) fields.push("車牌設定")
		if (cur.customFieldsJson !== snap.customFieldsJson) {
			const prev = JSON.parse(snap.customFieldsJson || "{}") as Record<string, string>
			const next = JSON.parse(cur.customFieldsJson || "{}") as Record<string, string>
			for (const field of profileFields.value) {
				if ((prev[field.key] || "") !== (next[field.key] || "")) fields.push(field.label)
			}
		}
		return fields
	})

	const isAccessControlSectionDirty = computed(() =>
		personChangedFieldsList.value.some((f) =>
			["密碼設定", "有效期限", "卡號", "指紋"].includes(f),
		),
	)

	const hasUnsavedPersonChanges = computed(() => personChangedFieldsList.value.length > 0)

	const closePersonDialog = () => {
		showPersonDialog.value = false
	}

	const requestClosePersonDialog = () => {
		if (isSubmitting.value) return
		if (hasUnsavedPersonChanges.value) {
			personCloseConfirm.show(FORM_UNSAVED_CLOSE_CONFIRM)
			return
		}
		closePersonDialog()
	}

	const confirmPersonDialogDismiss = () => {
		closePersonDialog()
	}

	const updatePersonInList = (next: Person) => {
		editingPerson.value = updatePersonInListHelper({
			people: persons.value,
			next,
			editingPerson: editingPerson.value,
		})
	}

	const loadAccessControlDevices = async () => {
		try {
			const res = await deviceApi.getDevices({ type_code: "access_control", limit: 200, offset: 0 })
			accessControlDevices.value = Array.isArray(res?.devices) ? res.devices : []
		} catch (err) {
			handleApiError(err, "載入門禁設備失敗")
			accessControlDevices.value = []
		}
	}

	const personFormFacePreview = computed(() => {
		if (facePreviewObjectUrl.value) return facePreviewObjectUrl.value
		const u = personForm.faceUrl?.trim()
		if (!u) return null
		if (u.startsWith("data:")) return u
		return getFaceImageSrc(u)
	})

	const revokeFacePreviewUrl = () => {
		revokeObjectUrl(facePreviewObjectUrl.value)
		facePreviewObjectUrl.value = null
	}

	const openFaceCrop = (file: File) => {
		faceCropSourceFile.value = file
		showFaceCropDialog.value = true
	}

	const applyCroppedFace = async (file: File) => {
		if (!file) return
		pendingFaceFile.value = file
		revokeFacePreviewUrl()
		facePreviewObjectUrl.value = URL.createObjectURL(file)
	}

	const clearFaceUrl = async () => {
		personForm.faceUrl = ""
		pendingFaceFile.value = null
		faceCropSourceFile.value = null
		showFaceCropDialog.value = false
		revokeFacePreviewUrl()
	}

	const handleFaceFileChange = async (file: File) => {
		if (!file) return

		const mimeType = String(file.type || "").toLowerCase()
		if (!mimeType.startsWith("image/")) {
			toast.error(TOAST.PERSONNEL_IMAGE_REQUIRED)
			return
		}
		openFaceCrop(file)
	}

	const resetPersonDialogState = () => {
		pendingFaceFile.value = null
		captureDeviceId.value = null
		captureErrorMessage.value = null
		cardDeviceId.value = null
		cardErrorMessage.value = null
		cardItems.value = [createEmptyCardFormItem()]
		isGeneratingVirtualCard.value = false
		fingerDeviceId.value = null
		fingerPrintItems.value = [createEmptyFingerprintFormItem()]
		fingerPrintErrorMessage.value = null
		isLongTerm.value = true
		validBeginDate.value = ""
		validEndDate.value = ""
		personPassword.value = ""
		revokeFacePreviewUrl()
		errorMessage.value = null
	}

	const resetCaptureState = () => {
		captureDeviceId.value = null
		captureErrorMessage.value = null
		cardDeviceId.value = null
		cardErrorMessage.value = null
		fingerDeviceId.value = null
		fingerPrintErrorMessage.value = null
		isCapturingFace.value = false
		isCapturingCard.value = false
		isCapturingFingerPrint.value = false
	}

	const openPersonCreate = (section: PersonnelPersonDialogSection = "form") => {
		editingPerson.value = null
		personDialogSection.value = section
		personDialogMainTab.value = "profile"
		personForm.employeeNo = ""
		personForm.fullName = ""
		personForm.status = "active"
		personForm.faceUrl = ""
		personForm.personGroupId = ""
		personForm.licensePlateItems = [createEmptyLicensePlateFormItem()]
		personForm.customFields = emptyCustomFieldValues(profileFields.value)
		resetPersonDialogState()
		void loadAccessControlDevices()
		capturePersonDialogSnapshot()
		showPersonDialog.value = true
	}

	const applyPersonToEditForm = (p: Person) => {
		editingPerson.value = p
		personForm.employeeNo = p.employee_no
		personForm.fullName = p.full_name ?? ""
		personForm.status = p.status === "active" ? "active" : "inactive"
		personForm.faceUrl = p.face_url ?? ""
		personForm.personGroupId =
			p.person_group_id != null && Number.isFinite(Number(p.person_group_id))
				? String(Math.trunc(Number(p.person_group_id)))
				: ""
		resetCaptureState()
		const plates = mapPersonLicensePlatesToForm(p)
		personForm.licensePlateItems = plates.length > 0 ? plates : [createEmptyLicensePlateFormItem()]
		personForm.customFields = Object.fromEntries(
			profileFields.value.map((field) => [field.key, getPersonCustomFieldValue(p, field.key)]),
		)
		const ac = getAccessControlConfigSummary(p)
		cardItems.value = mapAccessControlCardsToForm(p)
		fingerPrintItems.value = mapAccessControlFingerprintsToForm(p)
		isLongTerm.value = ac.isLongTerm
		validBeginDate.value = ac.validBeginDate
		validEndDate.value = ac.validEndDate
		personPassword.value = ac.password
	}

	const editPerson = async (p: Person, section: PersonnelPersonDialogSection = "form") => {
		let full: Person
		try {
			full = await personnelApi.getPersonById(p.id)
		} catch (err) {
			handleApiError(err, "載入人員資料失敗", PERSONNEL_API_ERROR_OPTS)
			return
		}
		personDialogSection.value = section
		personDialogMainTab.value = "profile"
		applyPersonToEditForm(full)
		void loadAccessControlDevices()
		capturePersonDialogSnapshot()
		showPersonDialog.value = true
	}

	const handleCaptureFace = async () => {
		captureErrorMessage.value = null
		const deviceId = captureDeviceId.value
		if (!deviceId) {
			captureErrorMessage.value = "請先選擇來源設備"
			return
		}

		isCapturingFace.value = true
		try {
			const result = await accessControlApi.captureFace(deviceId, {
				captureInfrared: true,
				readerID: 1,
			})
			if (result.dataType !== "binary" || !result.base64) throw new Error("設備截圖回傳格式不正確")

			const file = base64ToFile({
				base64: result.base64,
				mimeType: result.contentType || "image/jpeg",
				filename: `capture_${Date.now()}.jpg`,
			})

			await handleFaceFileChange(file)
		} catch (err) {
			captureErrorMessage.value = handleApiError(err, "設備截圖失敗") || "設備截圖失敗"
		} finally {
			isCapturingFace.value = false
		}
	}

	const extractCardNoFromCapture = (raw: unknown): string | null => {
		if (!raw || typeof raw !== "object") return null
		const visited = new Set<unknown>()
		const stack: unknown[] = [raw]
		while (stack.length > 0) {
			const cur = stack.pop()
			if (!cur || typeof cur !== "object") continue
			if (visited.has(cur)) continue
			visited.add(cur)
			// eslint-disable-next-line @typescript-eslint/no-explicit-any
			const obj: any = cur
			const val = obj.cardNo ?? obj.CardNo ?? obj.cardNO
			if (typeof val === "string" && val.trim()) return val.trim()
			if (typeof val === "number" && Number.isFinite(val)) return String(val)
			for (const v of Object.values(obj)) stack.push(v)
		}
		return null
	}

	const resolveTargetTabIndex = (
		itemsLength: number,
		preferredIndex: number | undefined,
		max: number,
	): number | null => {
		if (itemsLength >= max) return null
		if (preferredIndex != null && preferredIndex >= 0 && preferredIndex < itemsLength) {
			return preferredIndex
		}
		return itemsLength > 0 ? itemsLength - 1 : 0
	}

	const handleCaptureCard = async (preferredTabIndex?: number) => {
		cardErrorMessage.value = null
		const deviceId = cardDeviceId.value
		if (!deviceId) {
			cardErrorMessage.value = "請先選擇來源設備"
			return
		}

		isCapturingCard.value = true
		try {
			const raw = await accessControlApi.captureCard(deviceId)
			const extracted = extractCardNoFromCapture(raw)
			if (!extracted) {
				cardErrorMessage.value = "讀卡失敗：找不到卡號"
				return
			}
			let targetIdx = resolveTargetTabIndex(
				cardItems.value.length,
				preferredTabIndex,
				MAX_PERSON_CARDS,
			)
			if (targetIdx == null) {
				cardErrorMessage.value = `卡號最多 ${MAX_PERSON_CARDS} 張`
				return
			}
			if (targetIdx >= cardItems.value.length) {
				cardItems.value.push(createEmptyCardFormItem())
				targetIdx = cardItems.value.length - 1
			}
			cardItems.value[targetIdx] = { cardNo: extracted, source: "captured" }
		} catch (err) {
			cardErrorMessage.value = handleApiError(err, "讀卡失敗") || "讀卡失敗"
		} finally {
			isCapturingCard.value = false
		}
	}

	const handleGenerateVirtualCard = async (preferredTabIndex?: number) => {
		cardErrorMessage.value = null
		isGeneratingVirtualCard.value = true
		try {
			const res = await personnelApi.generateVirtualCard()
			const cardNo = String(res?.cardNo || "").trim()
			if (!cardNo) {
				cardErrorMessage.value = "虛擬卡號產生失敗"
				return
			}
			let targetIdx = resolveTargetTabIndex(
				cardItems.value.length,
				preferredTabIndex,
				MAX_PERSON_CARDS,
			)
			if (targetIdx == null) {
				cardErrorMessage.value = `卡號最多 ${MAX_PERSON_CARDS} 張`
				return
			}
			if (targetIdx >= cardItems.value.length) {
				cardItems.value.push(createEmptyCardFormItem())
				targetIdx = cardItems.value.length - 1
			}
			cardItems.value[targetIdx] = { cardNo, source: "virtual" }
		} catch (err) {
			cardErrorMessage.value = handleApiError(err, "虛擬卡號產生失敗") || "虛擬卡號產生失敗"
		} finally {
			isGeneratingVirtualCard.value = false
		}
	}

	const handleCaptureFingerPrint = async (preferredTabIndex?: number) => {
		fingerPrintErrorMessage.value = null
		const deviceId = fingerDeviceId.value
		if (!deviceId) {
			fingerPrintErrorMessage.value = "請先選擇來源設備"
			return
		}

		isCapturingFingerPrint.value = true
		try {
			const fingerNo =
				(preferredTabIndex != null && preferredTabIndex >= 0
					? preferredTabIndex
					: fingerPrintItems.value.length - 1) + 1
			const res = await accessControlApi.captureFingerPrint(deviceId, { fingerNo })
			const next = String(res?.base64 || "").trim()
			if (!next) {
				fingerPrintErrorMessage.value = "讀取指紋失敗：找不到指紋資料"
				return
			}
			let targetIdx = resolveTargetTabIndex(fingerPrintItems.value.length, preferredTabIndex, 5)
			if (targetIdx == null) {
				fingerPrintErrorMessage.value = "指紋最多 5 筆"
				return
			}
			if (targetIdx >= fingerPrintItems.value.length) {
				fingerPrintItems.value.push(createEmptyFingerprintFormItem())
				targetIdx = fingerPrintItems.value.length - 1
			}
			fingerPrintItems.value[targetIdx] = { fingerData: next, source: "captured" }
		} catch (err) {
			fingerPrintErrorMessage.value = handleApiError(err, "讀取指紋失敗") || "讀取指紋失敗"
		} finally {
			isCapturingFingerPrint.value = false
		}
	}

	const saveAccessControlExtras = async (personId: number) => {
		const validity = isLongTerm.value
			? {
					longTerm: true,
					beginTime: toValidityBeginTime(todayDateOnly()),
					endTime: toValidityEndTime("2037-12-31"),
				}
			: {
					longTerm: false,
					beginTime: toValidityBeginTime(validBeginDate.value),
					endTime: toValidityEndTime(validEndDate.value),
				}

		if (!validity.beginTime || !validity.endTime) throw new Error("請設定有效的起始日與結束日")

		const res = await personnelApi.setPersonAccessControlConfig(personId, {
			validity,
			cards: cardItemsToPayload(cardItems.value),
			fingerprints: fingerprintItemsToPayload(fingerPrintItems.value),
			password: personPassword.value.trim() ? personPassword.value.trim() : null,
		})
		if (res?.person) updatePersonInList(res.person)
	}

	type SavePersonTransactionMode = "create" | "update"

	const validatePersonFormForSave = (input: {
		fullName: string
		employeeNo: string
		mode: SavePersonTransactionMode
		licensePlateItems: PersonLicensePlateFormItem[]
		cardItems: PersonCardFormItem[]
		fingerPrintItems: PersonFingerprintFormItem[]
		personGroupId: string
	}): PersonnelPersonValidationError | null => {
		if (!input.fullName.trim()) return { section: "name", message: "姓名為必填" }
		if (input.mode === "create" && !input.employeeNo.trim()) {
			return { section: "employee-no", message: "ID 為必填" }
		}

		const licensePlateError = validateLicensePlateFormItems(input.licensePlateItems)
		if (licensePlateError) return { section: "license-plate", ...licensePlateError }

		const cardError = validateCardFormItems(input.cardItems)
		if (cardError) return { section: "card", ...cardError }

		const fingerprintError = validateFingerprintFormItems(input.fingerPrintItems)
		if (fingerprintError) return { section: "fingerprint", message: fingerprintError }

		const parsedGroup = parsePersonGroupIdFromForm(input.personGroupId)
		if (!parsedGroup.ok) return { section: "group", message: "群組選擇無效" }

		return null
	}

	const savePersonTransaction = async (mode: SavePersonTransactionMode) => {
		const completed: string[] = []
		const fail = (err: unknown, fallback: string) => {
			const saved = completed.length ? "已儲存：" + completed.join("、") + "。" : ""
			const reason = resolveFormApiError(err, fallback)
			errorMessage.value = saved + reason
			if (completed.length) void loadPersons()
		}

		const formError = validatePersonFormForSave({
			fullName: personForm.fullName,
			employeeNo: personForm.employeeNo,
			mode,
			licensePlateItems: personForm.licensePlateItems,
			cardItems: cardItems.value,
			fingerPrintItems: fingerPrintItems.value,
			personGroupId: personForm.personGroupId,
		})
		validationError.value = formError
		errorMessage.value = null
		if (formError) {
			return { ok: false as const }
		}

		isSubmitting.value = true
		try {
			const parsedGroup = parsePersonGroupIdFromForm(personForm.personGroupId)
			const personGroupId = parsedGroup.ok ? parsedGroup.personGroupId : null
			const snap = personDialogSnapshot.value
			const currentPlatesJson = JSON.stringify(
				normalizeLicensePlatesForSnapshot(personForm.licensePlateItems),
			)
			const licensePlatesDirty =
				mode === "create"
					? licensePlateItemsToPayload(personForm.licensePlateItems).length > 0
					: snap != null && currentPlatesJson !== snap.licensePlateItemsJson

			const draft = buildPersonDialogSnapshot()
			const mainFields = {
				employeeNo: draft.employeeNo,
				fullName: draft.fullName,
				status: draft.status,
				faceUrl: draft.faceUrl,
				personGroupId: draft.personGroupId,
				customFieldsJson: draft.customFieldsJson,
			}
			const mainDirty = !snap || (Object.keys(mainFields) as Array<keyof typeof mainFields>).some((key) => mainFields[key] !== snap[key])
			let saved: Person
			if (mode === "update") {
				const personId = editingPerson.value?.id ?? null
				if (!personId) {
					errorMessage.value = "找不到要更新的人員"
					return { ok: false as const }
				}
				saved = mainDirty ? await personnelApi.updatePerson(personId, {
					fullName: personForm.fullName || null,
					status: personForm.status,
					faceUrl: personForm.faceUrl.trim() || null,
					personGroupId,
					customFields: { ...personForm.customFields },
				}) : editingPerson.value!
			} else {
				saved = await personnelApi.createPerson({
					employeeNo: personForm.employeeNo.trim(),
					fullName: personForm.fullName.trim(),
					status: personForm.status,
					personGroupId,
					customFields: { ...personForm.customFields },
				})
				createdInDialog.value = true
				editingPerson.value = saved
				personForm.employeeNo = saved.employee_no
			}
			if (mode === "create" || mainDirty) {
				markPersonFieldsSaved({ ...mainFields, employeeNo: personForm.employeeNo.trim() })
				completed.push("人員基本資料")
			}

			const effectivePersonId = saved.id

			if (licensePlatesDirty) {
				try {
					await personnelApi.replacePersonLicensePlates(
						effectivePersonId,
						licensePlateItemsToPayload(personForm.licensePlateItems),
					)
					markPersonFieldsSaved({ licensePlateItemsJson: currentPlatesJson })
					completed.push("車牌設定")
				} catch (err) {
					fail(err, "儲存車牌設定失敗")
					return { ok: false as const }
				}
			}

			if (isAccessControlSectionDirty.value) {
				try {
					await saveAccessControlExtras(effectivePersonId)
					const { password, isLongTerm, validBeginDate, validEndDate, cardItemsJson, fingerPrintItemsJson } = draft
					markPersonFieldsSaved({ password, isLongTerm, validBeginDate, validEndDate, cardItemsJson, fingerPrintItemsJson })
					completed.push("門禁設定")
				} catch (err) {
					fail(err, "儲存門禁設定失敗")
					return { ok: false as const }
				}
			}

			if (pendingFaceFile.value) {
				try {
					const uploadRes = await personnelApi.uploadFaceForPerson(
						effectivePersonId,
						pendingFaceFile.value,
					)
					pendingFaceFile.value = null
					revokeFacePreviewUrl()
					if (uploadRes?.faceUrl) personForm.faceUrl = uploadRes.faceUrl
					if (uploadRes?.person) updatePersonInList(uploadRes.person)
					markPersonFieldsSaved({ faceUrl: personForm.faceUrl.trim(), hasPendingFace: false })
				} catch (err) {
					fail(err, "上傳大頭照失敗")
					return { ok: false as const }
				}
			}

			if (createdInDialog.value) personsOffset.value = 0
			const plateHint = licensePlatesDirty ? "車牌已存平台；請至車牌管理同步至攝影機。" : ""
			if (createdInDialog.value) {
				createdInDialog.value = false
				capturePersonDialogSnapshot()
				personDialogMainTab.value = "entitlements"
				toast.success(
					`已新增人員。${plateHint}請於「授權與同步」設定地點授權。`.trim(),
				)
				void loadPersons()
				return { ok: true as const }
			}
			toast.success(
				`已更新人員。${plateHint}可於「授權與同步」調整地點授權並同步設備。`.trim(),
			)
			showPersonDialog.value = false
			void loadPersons()
			return { ok: true as const }
		} catch (err) {
			if (isPersonSaveRequestTimeout(err)) {
				await loadPersons()
				errorMessage.value = PERSON_SAVE_TIMEOUT_MESSAGE
				return { ok: false as const }
			}
			fail(err, "儲存失敗")
			return { ok: false as const }
		} finally {
			isSubmitting.value = false
		}
	}

	const submitPerson = async () => {
		if (isSubmitting.value) return
		if (editingPerson.value) await savePersonTransaction("update")
		else await savePersonTransaction("create")
	}

	watch(showPersonDialog, (v) => {
		if (v) return
		revokeFacePreviewUrl()
		editingPerson.value = null
		createdInDialog.value = false
		errorMessage.value = null
		validationError.value = null
		personDialogSnapshot.value = null
		personDialogSection.value = "form"
		personDialogMainTab.value = "profile"
	})

	return {
		showPersonDialog,
		personDialogSection,
		personDialogMainTab,
		editingPerson,
		personForm,
		accessControlDevices,
		captureDeviceId,
		isCapturingFace,
		captureErrorMessage,
		cardDeviceId,
		isCapturingCard,
		cardErrorMessage,
		cardItems,
		isGeneratingVirtualCard,
		handleGenerateVirtualCard,
		fingerDeviceId,
		fingerPrintItems,
		isLongTerm,
		validBeginDate,
		validEndDate,
		personPassword,
		isCapturingFingerPrint,
		fingerPrintErrorMessage,
		personFormFacePreview,
		showFaceCropDialog,
		faceCropSourceFile,
		faceCropDialogProps: PERSONNEL_FACE_CROP_DIALOG_PROPS,
		isSubmitting,
		errorMessage,
		validationError,
		hasUnsavedPersonChanges,
		personChangedFieldsList,
		requestClosePersonDialog,
		showPersonCloseConfirmDialog: personCloseConfirm.showDialog,
		personCloseConfirmConfig: personCloseConfirm.config,
		confirmPersonDialogDismiss,
		openPersonCreate,
		editPerson,
		submitPerson,
		handleFaceFileChange,
		applyCroppedFace,
		clearFaceUrl,
		handleCaptureFace,
		handleCaptureCard,
		handleCaptureFingerPrint,
	}
}
