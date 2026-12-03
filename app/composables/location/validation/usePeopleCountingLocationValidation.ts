/**
 * 人流統計系統地點驗證 Composable
 * 處理人流統計系統特定的驗證邏輯
 */

import type { PeopleCountingLocation } from "~/types/peopleCounting"
import type { Device } from "~/types/device";
import { isNvrCamera } from "~/utils/nvrWebUrl";
import { useLocationValidation } from "~/composables/location/validation/useBaseValidation"
import { useModuleRegistry } from "~/composables/core/useModuleRegistry"
import {
	resolvePeopleCountingDataSource,
	type PeopleCountingDataSource,
} from "~/utils/peopleCountingDataSource"
import { isFaceRecognitionCameraMode } from "~/utils/peopleCountingCameraMode"

export interface PeopleCountingLocationValidationResult {
	isValid: boolean
	errors: string[]
	warnings: string[]
}

export function usePeopleCountingLocationValidation() {
	const { validateLocationName } = useLocationValidation()
	const { enableYscpPeopleCounting } = useModuleRegistry()

	/**
	 * 驗證 personGroupIds（YSCP 時必填至少一個；門禁設備時選填）
	 */
	const validatePersonGroupIds = (
		personGroupIds: number[] | undefined | null,
		dataSource?: PeopleCountingDataSource
	): string | null => {
		const skipRequiredGroups =
			dataSource === "access_control" ||
			dataSource === "isapi_camera" ||
			dataSource === "soyal"
		// access_control / isapi_camera / soyal：不需要 personGroupIds（允許 undefined / null）
		if (skipRequiredGroups && personGroupIds == null) return null

		if (!Array.isArray(personGroupIds)) {
			return "人員群組格式不正確"
		}

		if (skipRequiredGroups) {
			// 門禁設備/攝影機/701：選填，若有填則驗證格式
			if (personGroupIds.length === 0) return null
		} else {
			// YSCP：至少需要一個
			if (personGroupIds.length === 0) {
				return "請至少選擇一個人員群組"
			}
		}

		for (const id of personGroupIds) {
			if (typeof id !== "number" || id <= 0 || !Number.isInteger(id)) {
				return "人員群組選項無效"
			}
		}
		const uniqueIds = new Set(personGroupIds)
		if (personGroupIds.length !== uniqueIds.size) {
			return "人員群組不可重複選擇"
		}
		return null
	}

	/**
	 * 驗證門禁設備 ID
	 */
	const validateDoorId = (doorId: number | undefined | null, fieldName: string): string | null => {
		if (doorId === undefined || doorId === null) {
			return null // 選填欄位
		}

		if (typeof doorId !== "number") {
			return `${fieldName} 必須是數字`
		}

		if (doorId <= 0 || !Number.isInteger(doorId)) {
			return `${fieldName} 必須是正整數`
		}

		return null
	}

	/**
	 * 驗證完整的地點資料（依 dataSource 分流：YSCP 驗證 personGroupIds/entryDoorId；門禁驗證 entryDeviceId）
	 */
	const validatePeopleCountingLocation = (
		location: PeopleCountingLocation,
		surveillanceCameras: readonly Device[] = []
	): PeopleCountingLocationValidationResult => {
		const errors: string[] = []
		const warnings: string[] = []
		const dataSource = resolvePeopleCountingDataSource(
			location.dataSource,
			enableYscpPeopleCounting.value
		)

		const nameError = validateLocationName(location.name)
		if (nameError) errors.push(nameError)

		const personGroupIdsError = validatePersonGroupIds(location.personGroupIds, dataSource)
		if (personGroupIdsError) errors.push(personGroupIdsError)

		if (dataSource === "access_control") {
			for (const { label, deviceId, trackId } of [
				{ label: "入口", deviceId: location.entryEventCameraDeviceId, trackId: location.entryEventCameraNvrTrackId },
				{ label: "出口", deviceId: location.exitEventCameraDeviceId, trackId: location.exitEventCameraNvrTrackId },
			]) {
				const camera = surveillanceCameras.find((device) => device.id === deviceId)
				if (isNvrCamera(camera) && trackId == null) {
					errors.push(`請選擇${label}調閱的 NVR 通道`)
				}
			}
			const entryIds = Array.isArray(location.entryDeviceIds)
				? location.entryDeviceIds.filter((id) => typeof id === "number" && id > 0 && Number.isInteger(id))
				: []
			const exitIds = Array.isArray(location.exitDeviceIds)
				? location.exitDeviceIds.filter((id) => typeof id === "number" && id > 0 && Number.isInteger(id))
				: []

			if (entryIds.length === 0) {
				errors.push("請選擇入口設備（門禁設備）")
			}
			if (exitIds.length === 0) {
				errors.push("請選擇出口設備（門禁設備）")
			}
			for (const id of [...entryIds, ...exitIds]) {
				const err = validateDoorId(id, "門禁設備")
				if (err) errors.push(err)
			}
			const entrySet = new Set(entryIds)
			for (const id of exitIds) {
				if (entrySet.has(id)) errors.push("入口與出口請勿選擇同一設備")
			}
		} else if (dataSource === "soyal") {
			const hostId = location.entrySoyalDeviceId ?? location.exitSoyalDeviceId
			if (!hostId) errors.push("請選擇 701 主機")
			if (!Number(location.entrySoyalNode) || Number(location.entrySoyalNode) < 1) {
				errors.push("請填寫入口站號")
			}
			if (!Number(location.exitSoyalNode) || Number(location.exitSoyalNode) < 1) {
				errors.push("請填寫出口站號")
			}
			const entryKey = `${hostId}:${location.entrySoyalArea}:${location.entrySoyalNode}:${location.entrySoyalDoor}`
			const exitKey = `${hostId}:${location.exitSoyalArea}:${location.exitSoyalNode}:${location.exitSoyalDoor}`
			if (hostId && entryKey === exitKey) {
				errors.push("入口與出口請選擇不同 Area／站號／門")
			}
		} else if (dataSource === "isapi_camera") {
			if (isFaceRecognitionCameraMode(location.cameraMode)) {
				const entryCam = Array.isArray(location.entryCameraDeviceIds)
					? location.entryCameraDeviceIds.filter(
							(id) => typeof id === "number" && id > 0 && Number.isInteger(id)
						)
					: []
				const exitCam = Array.isArray(location.exitCameraDeviceIds)
					? location.exitCameraDeviceIds.filter(
							(id) => typeof id === "number" && id > 0 && Number.isInteger(id)
						)
					: []
				const legacyCam = Array.isArray(location.cameraDeviceIds)
					? location.cameraDeviceIds.filter(
							(id) => typeof id === "number" && id > 0 && Number.isInteger(id)
						)
					: []
				const effectiveEntry = entryCam.length > 0 ? entryCam : legacyCam
				if (effectiveEntry.length === 0) {
					errors.push("請選擇入口攝影機")
				}
				if (exitCam.length === 0) {
					errors.push("請選擇出口攝影機")
				}
				const entrySet = new Set(effectiveEntry)
				for (const id of exitCam) {
					if (entrySet.has(id)) errors.push("入口與出口請勿選擇同一攝影機")
				}
			} else {
				const cameraDeviceIds = Array.isArray(location.cameraDeviceIds)
					? location.cameraDeviceIds.filter(
							(id) => typeof id === "number" && id > 0 && Number.isInteger(id)
						)
					: []

				if (cameraDeviceIds.length === 0) {
					errors.push("請選擇攝影機設備（ISAPI PeopleCounting）")
				} else {
					for (const id of cameraDeviceIds) {
						const cameraDeviceError = validateDoorId(id, "攝影機設備")
						if (cameraDeviceError) errors.push(cameraDeviceError)
					}
				}
			}
		} else {
			const entryIds = Array.isArray(location.entryDoorIds)
				? location.entryDoorIds.filter((id) => typeof id === "number" && id > 0 && Number.isInteger(id))
				: []
			const exitIds = Array.isArray(location.exitDoorIds)
				? location.exitDoorIds.filter((id) => typeof id === "number" && id > 0 && Number.isInteger(id))
				: []
			if (entryIds.length === 0) errors.push("請選擇入口設備（YSCP）")
			if (exitIds.length === 0) errors.push("請選擇出口設備（YSCP）")
			for (const id of [...entryIds, ...exitIds]) {
				const err = validateDoorId(id, "門設備")
				if (err) errors.push(err)
			}
			const entrySet = new Set(entryIds)
			for (const id of exitIds) {
				if (entrySet.has(id)) errors.push("入口與出口請勿選擇同一設備")
			}
		}

		return {
			isValid: errors.length === 0,
			errors,
			warnings,
		}
	}

	return {
		validatePersonGroupIds,
		validateDoorId,
		validatePeopleCountingLocation,
	}
}
