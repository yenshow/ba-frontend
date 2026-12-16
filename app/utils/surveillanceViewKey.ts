/** 監看格子主鍵：一般攝影機（含火災熱成像）或 NVR 虛擬通道 */

export type CameraStreamVariant = "visible" | "thermal"

export const cameraViewKey = (
	deviceId: number,
	variant: CameraStreamVariant = "visible",
): string => (variant === "thermal" ? `cam:${deviceId}:thermal` : `cam:${deviceId}`)

export const nvrChannelViewKey = (nvrId: number, proxyChannelId: number): string =>
	`nvr:${nvrId}:${proxyChannelId}`

export const parseSurveillanceViewKey = (
	viewKey: string,
):
	| { kind: "camera"; deviceId: number; variant: CameraStreamVariant }
	| { kind: "nvr"; nvrId: number; proxyChannelId: number }
	| null => {
	const raw = String(viewKey || "").trim()
	const camThermal = /^cam:(\d+):thermal$/.exec(raw)
	if (camThermal) {
		return {
			kind: "camera",
			deviceId: Number(camThermal[1]),
			variant: "thermal",
		}
	}
	const cam = /^cam:(\d+)$/.exec(raw)
	if (cam) {
		return { kind: "camera", deviceId: Number(cam[1]), variant: "visible" }
	}
	const nvr = /^nvr:(\d+):(\d+)$/.exec(raw)
	if (nvr) {
		return {
			kind: "nvr",
			nvrId: Number(nvr[1]),
			proxyChannelId: Number(nvr[2]),
		}
	}
	return null
}

export const isNvrViewKey = (viewKey: string): boolean =>
	parseSurveillanceViewKey(viewKey)?.kind === "nvr"
