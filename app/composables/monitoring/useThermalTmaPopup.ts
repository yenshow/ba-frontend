import { reactive, ref, computed } from "vue"
import { useWebSocketEventSubscription } from "~/composables/websocket/useWebSocket"
import { useAccessGate } from "~/composables/core/useAccessGate"
import { useLicense } from "~/composables/core/useLicense"
import { useDeviceApi } from "~/composables/systems/devices/useDeviceApi"
import { PERM } from "~/config/permissionCodes"

const THERMAL_EVENT = "thermal:tma:event"

type StreamUi = {
	webrtcUrl: string
	streamStatus: "stopped" | "loading" | "running" | "error"
	streamError: string
}

export type ThermalTmaPopupState = {
	open: boolean
	deviceId: number | null
	deviceName: string
	zoneName: string
	locationName: string
	message: string
	visible: StreamUi
	thermal: StreamUi
}

type ThermalWsPayload = {
	eventState?: string
	deviceId?: number
	deviceName?: string
	zoneName?: string
	locationName?: string
	message?: string
}

const emptyStream = (): StreamUi => ({
	webrtcUrl: "",
	streamStatus: "stopped",
	streamError: "",
})

const state = reactive<ThermalTmaPopupState>({
	open: false,
	deviceId: null,
	deviceName: "",
	zoneName: "",
	locationName: "",
	message: "",
	visible: emptyStream(),
	thermal: emptyStream(),
})

const started = ref(false)
let streamToken = 0

const toPositiveInt = (value: unknown): number | null => {
	const n = Number(value)
	return Number.isFinite(n) && n > 0 ? Math.trunc(n) : null
}

export const useThermalTmaPopup = () => {
	const deviceApi = useDeviceApi()
	const { hasFeature } = useLicense()
	const { useWsModuleGate } = useAccessGate()
	const canSubscribe = useWsModuleGate("fire", {
		permissionCode: PERM.fire.module,
	})
	const canShowPopup = computed(() => started.value && canSubscribe.value)
	const canOpenLive = computed(() => hasFeature("surveillance"))

	const stopStreamUi = () => {
		streamToken += 1
		Object.assign(state.visible, emptyStream())
		Object.assign(state.thermal, emptyStream())
	}

	const handleClose = () => {
		stopStreamUi()
		state.open = false
		state.deviceId = null
	}

	const startOne = async (
		variant: "visible" | "thermal",
		token: number,
		target: StreamUi,
	) => {
		const deviceId = state.deviceId
		if (!deviceId || !canOpenLive.value) {
			if (!canOpenLive.value) {
				target.streamStatus = "error"
				target.streamError = "未授權影像監控"
			}
			return
		}
		target.streamStatus = "loading"
		target.streamError = ""
		target.webrtcUrl = ""
		try {
			const status = await deviceApi.getStreamStatus(deviceId, { variant })
			if (token !== streamToken) return
			if (status.status === "running" && status.webrtcUrl) {
				target.webrtcUrl = status.webrtcUrl
				target.streamStatus = "running"
				return
			}
			const startedRes = await deviceApi.startStream(deviceId, { variant })
			if (token !== streamToken) return
			target.webrtcUrl = startedRes.webrtcUrl || ""
			target.streamStatus = target.webrtcUrl ? "running" : "error"
			if (!target.webrtcUrl) {
				target.streamError =
					variant === "thermal" ? "無法啟動熱成像串流" : "無法啟動可見光串流"
			}
		} catch (error) {
			if (token !== streamToken) return
			target.streamStatus = "error"
			target.streamError =
				error instanceof Error
					? error.message
					: variant === "thermal"
						? "無法啟動熱成像串流"
						: "無法啟動可見光串流"
		}
	}

	const startOrReloadStreams = async () => {
		const token = ++streamToken
		await Promise.all([
			startOne("visible", token, state.visible),
			startOne("thermal", token, state.thermal),
		])
	}

	const reloadVisible = () => {
		const token = ++streamToken
		void startOne("visible", token, state.visible)
	}

	const reloadThermal = () => {
		const token = ++streamToken
		void startOne("thermal", token, state.thermal)
	}

	const showEvent = (payload: ThermalWsPayload) => {
		if (!canShowPopup.value) return
		if (String(payload.eventState || "active").toLowerCase() === "inactive") return
		const deviceId = toPositiveInt(payload.deviceId)
		if (deviceId == null) return

		const sameOpen = state.open && state.deviceId === deviceId
		state.deviceId = deviceId
		state.deviceName = String(payload.deviceName || "").trim()
		state.zoneName = String(payload.zoneName || "").trim()
		state.locationName = String(payload.locationName || "").trim()
		state.message = String(payload.message || "").trim()

		if (sameOpen) return

		state.open = true
		void startOrReloadStreams()
	}

	const start = () => {
		started.value = true
	}

	const stop = () => {
		started.value = false
		handleClose()
	}

	useWebSocketEventSubscription(
		THERMAL_EVENT,
		(...args: unknown[]) => {
			showEvent((args[0] || {}) as ThermalWsPayload)
		},
		{ enabled: canShowPopup },
	)

	return {
		state,
		canOpenLive,
		start,
		stop,
		handleClose,
		startOrReloadStreams,
		reloadVisible,
		reloadThermal,
	}
}
