import type { DeviceTypeCode } from "~/types/device"
import { DEFAULT_CAMERA_RTSP_PORT, DEVICE_IPV4_HOST_PATTERN } from "~/utils/cameraRtspUtils"

export type DeviceFormValidationInput = {
	name: string
	deviceTypeCode: DeviceTypeCode
	modelId: number
	cameraCategoryCode: string
	sensorProtocol?: string
	sensorPort?: number
	sensorUnitId?: number
	isSensorPortInherited: boolean
	isSensorUnitIdInherited: boolean
	/** 所選型號為電表時需填用途系統 */
	isElectricityMeter?: boolean
	energyUsageSystem?: string
	controllerPort?: number
	isControllerPortInherited: boolean
	isHcnetSdkController: boolean
	controllerUsername?: string
	controllerPassword?: string
	/** 編輯時已有密碼可留空沿用 */
	isEditing?: boolean
	passwordAlreadySet?: boolean
	cameraIp: string
	cameraPort?: number
	cameraUsername: string
	cameraPassword: string
	isNvrCamera?: boolean
	nvrHost?: string
	nvrPort?: number
	nvrRtspPort?: number
	nvrUsername?: string
	nvrPassword?: string
	/** 701ServerSQL TCP-Link */
	isSoyalLink?: boolean
	soyalHost?: string
	soyalLoginUser?: string
	soyalPort?: number
}

export type DeviceModelFormValidationInput = {
	name: string
	deviceTypeCode: DeviceTypeCode | null
	categoryCode: string
	cameraRtspTemplateEffective: string
	cameraRtspTemplatePresetKey: string
	cameraRtspTemplateCustom: string
}

const IPV4_RE = new RegExp(DEVICE_IPV4_HOST_PATTERN)

const isValidIpv4Host = (value: string): boolean => IPV4_RE.test(value.trim())

const isValidTcpPort = (port: number | null | undefined): boolean => {
	const n = Number(port)
	return Number.isFinite(n) && n >= 1 && n <= 65535
}

/** 設備表單儲存前集中驗證；回傳第一個錯誤訊息或 null */
export const validateDeviceFormForSave = (input: DeviceFormValidationInput): string | null => {
	if (!input.name.trim()) return "請填寫設備名稱"

	if (input.deviceTypeCode === "camera" && !input.cameraCategoryCode.trim()) {
		return "請選擇型號分類"
	}

	if (!input.modelId || input.modelId === 0) {
		return "請選擇設備型號"
	}

	if (input.deviceTypeCode === "sensor" && input.sensorProtocol === "modbus") {
		const hasPort = input.isSensorPortInherited || (input.sensorPort != null && input.sensorPort > 0)
		const hasUnitId =
			input.isSensorUnitIdInherited || (input.sensorUnitId != null && input.sensorUnitId > 0)
		if (!hasPort) return "請填寫端口，或選擇已設定端口的設備型號"
		if (!hasUnitId) return "請填寫 Unit ID，或選擇已設定 Unit ID 的設備型號"
	}

	if (input.deviceTypeCode === "sensor" && input.isElectricityMeter) {
		if (!String(input.energyUsageSystem || "").trim()) {
			return "請選擇電表用途系統"
		}
	}

	if (input.deviceTypeCode === "controller") {
		const hasPort =
			input.isControllerPortInherited || (input.controllerPort != null && input.controllerPort > 0)
		if (!hasPort) return "請填寫端口，或選擇已設定端口的設備型號"
		if (input.isHcnetSdkController) {
			const pwdOk =
				!!input.controllerPassword?.trim() ||
				(!!input.isEditing && !!input.passwordAlreadySet)
			if (!input.controllerUsername?.trim() || !pwdOk) {
				return "請填寫梯控登入帳號與密碼"
			}
		}
	}

	if (input.deviceTypeCode === "camera" && input.isNvrCamera) {
		const host = String(input.nvrHost || "").trim()
		if (!host) return "請填寫設備 IP"
		if (!isValidIpv4Host(host)) return "設備 IP 須為有效 IPv4"
		if (!isValidTcpPort(input.nvrRtspPort ?? 554)) return "RTSP 埠須為 1–65535"
		const user = String(input.nvrUsername || "").trim() || "admin"
		const pwd = String(input.nvrPassword || "").trim()
		const pwdOk = !!pwd || (!!input.isEditing && !!input.passwordAlreadySet)
		if (!user || !pwdOk) return "請填寫登入帳號與密碼"
	}

	if (input.deviceTypeCode === "camera" && !input.isNvrCamera) {
		const ip = input.cameraIp.trim()
		const user = input.cameraUsername.trim()
		const pwd = input.cameraPassword.trim()
		const pwdOk = !!pwd || (!!input.isEditing && !!input.passwordAlreadySet)
		if (!ip || !user || !pwdOk) return "請填寫設備 IP、登入帳號與密碼"
		if (!isValidIpv4Host(ip)) return "設備 IP 須為有效 IPv4"
		if (!isValidTcpPort(input.cameraPort ?? DEFAULT_CAMERA_RTSP_PORT)) {
			return "RTSP 埠須為 1–65535"
		}
	}

	if (input.deviceTypeCode === "access_control" && input.isSoyalLink) {
		if (!String(input.soyalHost || "").trim()) return "請填寫 701ServerSQL 主機位址"
		if (!String(input.soyalLoginUser || "").trim()) return "請填寫 701ServerSQL 登入帳號"
		if (!isValidTcpPort(input.soyalPort ?? 1631)) return "TCP-Link 埠須為 1–65535"
	}

	return null
}

/** 設備型號表單儲存前集中驗證 */
export const validateDeviceModelFormForSave = (
	input: DeviceModelFormValidationInput,
): string | null => {
	if (!input.name.trim()) return "請填寫型號名稱"

	if (input.deviceTypeCode === "camera" && !input.categoryCode.trim()) {
		return "請選擇型號分類"
	}
	if (input.deviceTypeCode === "camera") {
		const tpl = input.cameraRtspTemplateEffective.trim()
		if (!tpl) return "請選擇 RTSP URL 樣板，或填寫自訂樣板"
		if (input.cameraRtspTemplatePresetKey === "custom" && !input.cameraRtspTemplateCustom.trim()) {
			return "自訂樣板不可為空"
		}
	}
	return null
}
