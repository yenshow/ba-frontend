<template>
	<div class="video-player-container relative h-full w-full overflow-hidden">
		<video
			v-show="webrtcUrl && !showFailureUi"
			ref="videoRef"
			autoplay
			playsinline
			muted
			class="webrtc-frame h-full w-full object-contain"
			aria-label="攝影機串流播放中"
		/>
		<div
			v-if="streamStatus === 'loading' && !showFailureUi && !webrtcUrl"
			class="flex h-full w-full items-center justify-center text-white/70"
		>
			<p class="text-sm 2xl:text-base">連線中…</p>
		</div>
		<div
			v-else-if="!webrtcUrl && streamStatus !== 'loading' && !showFailureUi"
			class="flex h-full w-full items-center justify-center text-white/70"
		>
			<p class="text-sm 2xl:text-base">無串流</p>
		</div>

		<div
			v-if="showFailureUi"
			class="absolute inset-0 z-10 flex flex-col items-center justify-center gap-3 bg-black/80 p-4"
			role="alert"
		>
			<p class="text-center text-sm text-red-400 2xl:text-base">{{ failureMessage }}</p>
			<button
				v-if="showReload"
				type="button"
				class="rounded-lg border-2 border-white/30 bg-white/10 px-4 py-2 text-sm font-medium text-white backdrop-blur-sm transition-all hover:border-white/40 hover:bg-white/15 2xl:text-base"
				aria-label="重新載入串流"
				@click="emit('reload')"
			>
				重新載入
			</button>
		</div>
	</div>
</template>

<script setup lang="ts">
import { useApiBase } from "~/composables/core/useApiBase"

interface Props {
	webrtcUrl?: string
	webrtcPort?: number
	streamStatus?: "running" | "stopped" | "loading" | "error"
	/** 父層啟動串流失敗訊息（與內部 WebRTC 錯誤合併顯示） */
	externalError?: string
	showReload?: boolean
	paused?: boolean
}

const props = withDefaults(defineProps<Props>(), {
	webrtcUrl: "",
	webrtcPort: undefined,
	streamStatus: "stopped",
	externalError: "",
	showReload: true,
	paused: false,
})

const emit = defineEmits<{
	reload: []
	needPlay: []
}>()

const videoRef = ref<HTMLVideoElement | null>(null)
const error = ref("")
const { request } = useApiBase()
type WhepConnection = { peer: RTCPeerConnection; controller: AbortController; sessionUrl?: string }
let playing: WhepConnection | null = null
let stopFrameWait: (() => void) | undefined

const showFailureUi = computed(
	() => props.streamStatus === "error" || Boolean(error.value) || Boolean(props.externalError)
)

const failureMessage = computed(
	() =>
		String(props.externalError || "").trim() ||
		String(error.value || "").trim() ||
		"串流失敗"
)

let sampleCanvas: HTMLCanvasElement | null = null

const sampleIsPainted = (el: HTMLVideoElement) => {
	if (el.videoWidth <= 0) return false
	try {
		if (!sampleCanvas) sampleCanvas = document.createElement("canvas")
		sampleCanvas.width = 32
		sampleCanvas.height = 18
		const ctx = sampleCanvas.getContext("2d", { willReadFrequently: true })
		if (!ctx) return false
		ctx.drawImage(el, 0, 0, 32, 18)
		const data = ctx.getImageData(0, 0, 32, 18).data
		for (let i = 0; i < data.length; i += 4) {
			if (data[i] + data[i + 1] + data[i + 2] > 24) return true
		}
		return false
	} catch {
		return el.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA && el.videoWidth > 0
	}
}

const holdFirstFrame = (el: HTMLVideoElement) => {
	if (sampleIsPainted(el)) {
		el.pause()
		return
	}
	const finish = (painted: boolean) => {
		if (stopFrameWait !== cancel) return
		cancel()
		if (painted) {
			if (props.paused) el.pause()
			return
		}
		emit("needPlay")
	}
	el.play().catch(() => {})
	const deadline = window.setTimeout(() => finish(sampleIsPainted(el)), 6000)
	let frame: number | undefined
	let interval: number | undefined
	const cancel = () => {
		window.clearTimeout(deadline)
		if (frame !== undefined) el.cancelVideoFrameCallback(frame)
		if (interval !== undefined) window.clearInterval(interval)
		stopFrameWait = undefined
	}
	stopFrameWait = cancel
	if (typeof el.requestVideoFrameCallback === "function") {
		const onFrame = () => {
			if (sampleIsPainted(el)) finish(true)
			else frame = el.requestVideoFrameCallback(onFrame)
		}
		frame = el.requestVideoFrameCallback(onFrame)
	} else {
		interval = window.setInterval(() => {
			if (sampleIsPainted(el)) finish(true)
		}, 250)
	}
}

const syncPauseState = () => {
	stopFrameWait?.()
	const el = videoRef.value
	if (!el) return
	if (typeof document !== "undefined" && document.hidden) {
		el.pause()
		return
	}
	if (props.paused) {
		holdFirstFrame(el)
		return
	}
	el.play().catch(() => {})
}

const closeConnection = (connection: WhepConnection | null) => {
	if (!connection) return
	connection.controller.abort()
	connection.peer.ontrack = null
	connection.peer.close()
	if (connection.sessionUrl) {
		void fetch(connection.sessionUrl, { method: "DELETE", keepalive: true }).catch(() => {})
		connection.sessionUrl = undefined
	}
}

const connectWhep = async (url: string, connection: WhepConnection) => {
	const { peer, controller: { signal } } = connection
	const whepUrl = new URL(resolveWebrtcWhepUrl(url), window.location.origin)
	const mediaPath = whepUrl.origin === window.location.origin
		? /^\/mediamtx\/([a-z0-9-]+)\/whep$/.exec(whepUrl.pathname)?.[1]
		: undefined
	const headers: Record<string, string> = { "Content-Type": "application/sdp" }
	if (mediaPath) {
		const { token } = await request<{ token: string }>("/media/whep-token", {
			method: "POST",
			body: { path: mediaPath },
			signal,
		})
		headers.Authorization = "Bearer " + token
	}

	signal.throwIfAborted()
	peer.addTransceiver("video", { direction: "recvonly" })
	peer.addTransceiver("audio", { direction: "recvonly" })
	const offer = await peer.createOffer()
	await peer.setLocalDescription(offer)
	const response = await fetch(whepUrl, { method: "POST", headers, body: offer.sdp, signal, redirect: "error" })
	if (!response.ok) {
		const hint = response.status === 400
			? "（請確認串流使用 H.264。火災檢測相機可改用 Channels/102 子碼流）"
			: ""
		throw new Error(`WHEP 連線失敗（HTTP ${response.status}）${hint}`)
	}
	const location = response.headers.get("Location")
	if (location) {
		const session = new URL(location, whepUrl)
		if (mediaPath && session.origin === whepUrl.origin && session.pathname.startsWith("/" + mediaPath + "/whep/")) {
			session.pathname = "/mediamtx" + session.pathname
		}
		if (session.origin === whepUrl.origin && session.pathname.startsWith(whepUrl.pathname + "/")) {
			connection.sessionUrl = session.href
		}
	}
	const answerSdp = await response.text()
	signal.throwIfAborted()
	await peer.setRemoteDescription({ type: "answer", sdp: answerSdp })
}

watch(
	() => [props.webrtcUrl, props.webrtcPort] as const,
	async ([url], _previous, onCleanup) => {
		error.value = ""
		if (!url) {
			closeConnection(playing)
			playing = null
			if (videoRef.value) videoRef.value.srcObject = null
			return
		}

		const controller = new AbortController()
		let connection: WhepConnection | null = null
		onCleanup(() => {
			controller.abort()
			if (connection !== playing) closeConnection(connection)
		})
		await nextTick()
		if (!videoRef.value || controller.signal.aborted) return

		try {
			const peer = new RTCPeerConnection()
			connection = { controller, peer }
			peer.ontrack = ({ streams }) => {
				if (playing === connection || controller.signal.aborted || !videoRef.value || !streams[0]) return
				closeConnection(playing)
				playing = connection
				videoRef.value.srcObject = streams[0]
				void nextTick(syncPauseState)
			}
			await connectWhep(url, connection)
		} catch (cause) {
			if (!controller.signal.aborted) {
				error.value = cause instanceof Error ? cause.message : "WebRTC 連線失敗，請檢查 MediaMTX"
			}
			if (playing === connection) playing = null
			closeConnection(connection)
		}
	},
	{ immediate: true }
)

watch(
	() => props.paused,
	() => {
		syncPauseState()
	}
)

onMounted(() => {
	if (typeof document === "undefined") return
	document.addEventListener("visibilitychange", syncPauseState)
	syncPauseState()
})

onBeforeUnmount(() => {
	stopFrameWait?.()
	if (typeof document !== "undefined") {
		document.removeEventListener("visibilitychange", syncPauseState)
	}
	closeConnection(playing)
	playing = null
})
</script>

<style scoped>
.video-player-container {
	transform: translateZ(0);
	will-change: transform;
}
.webrtc-frame {
	transform: translateZ(0);
	backface-visibility: hidden;
}
</style>
