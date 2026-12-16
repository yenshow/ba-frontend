<template>
	<!-- 勿包 Transition：Teleport 離開動畫易觸發 parentNode null -->
	<Teleport to="body">
		<div
			v-if="open"
			class="fixed inset-0 z-[2100] flex items-center justify-center bg-[rgba(5,24,40,0.8)] p-4 backdrop-blur-[10px]"
			role="dialog"
			aria-modal="true"
			aria-label="火災檢測即時影像"
			@click.self="emit('close')"
		>
			<div
				class="dialog-panel-bg mx-auto flex max-h-[92vh] w-full max-w-[min(88rem,94vw)] flex-col overflow-hidden rounded-3xl border border-white/15 p-4 2xl:p-6"
			>
				<header class="mb-3 flex items-start justify-between gap-3">
					<div class="min-w-0 flex flex-col gap-1">
						<h3 class="truncate text-lg font-semibold tracking-[2px] text-white 2xl:text-xl">
							{{ titleText }}
						</h3>
						<p v-if="placeLabel" class="truncate text-xs text-white/70 2xl:text-sm">
							{{ placeLabel }}
						</p>
					</div>
					<button
						type="button"
						class="shrink-0 cursor-pointer border-none bg-transparent text-[1.75rem] leading-none text-white transition-opacity hover:opacity-70"
						aria-label="關閉火災檢測即時影像"
						@click="emit('close')"
					>
						&times;
					</button>
				</header>

				<p class="mb-3 text-sm text-white 2xl:text-base">{{ message }}</p>

				<div
					v-if="canOpenLive"
					class="grid min-h-0 flex-1 grid-cols-1 gap-3 overflow-hidden sm:grid-cols-2 lg:min-h-[420px] 2xl:min-h-[520px]"
				>
					<figure class="flex min-h-0 min-w-0 flex-col">
						<div
							class="relative min-h-[min(40vh,22rem)] w-full flex-1 overflow-hidden rounded-2xl border border-white/10 bg-black 2xl:min-h-[min(48vh,28rem)]"
							aria-label="可見光即時串流"
						>
							<VideoPlayer
								:webrtc-url="visibleWebrtcUrl"
								:stream-status="visibleStreamStatus"
								:external-error="visibleStreamError"
								:show-reload="true"
								@reload="emit('reload-visible')"
							/>
						</div>
						<figcaption class="mt-2 text-center text-xs text-white/60 2xl:text-sm">
							可見光
						</figcaption>
					</figure>
					<figure class="flex min-h-0 min-w-0 flex-col">
						<div
							class="relative min-h-[min(40vh,22rem)] w-full flex-1 overflow-hidden rounded-2xl border border-white/10 bg-black 2xl:min-h-[min(48vh,28rem)]"
							aria-label="熱成像即時串流"
						>
							<VideoPlayer
								:webrtc-url="thermalWebrtcUrl"
								:stream-status="thermalStreamStatus"
								:external-error="thermalStreamError"
								:show-reload="true"
								@reload="emit('reload-thermal')"
							/>
						</div>
						<figcaption class="mt-2 text-center text-xs text-white/60 2xl:text-sm">
							熱成像
						</figcaption>
					</figure>
				</div>
				<div
					v-else
					class="flex min-h-[min(40vh,22rem)] items-center justify-center rounded-2xl border border-white/10 bg-black/60 px-4 text-center text-sm text-white/60"
				>
					未授權影像監控，無法顯示即時串流。事件雙圖請至警示紀錄「當時截圖」查看。
				</div>

				<div class="mt-3 flex justify-end gap-2">
					<button
						type="button"
						class="rounded-lg bg-white/10 px-3 py-1.5 text-sm text-white hover:bg-white/20"
						aria-label="關閉火災檢測即時影像"
						@click="emit('close')"
					>
						關閉
					</button>
				</div>
			</div>
		</div>
	</Teleport>
</template>

<script setup lang="ts">
import VideoPlayer from "~/components/surveillance/VideoPlayer.vue"

const props = defineProps<{
	open: boolean
	deviceName: string
	zoneName: string
	locationName: string
	message: string
	visibleWebrtcUrl: string
	visibleStreamStatus: "stopped" | "loading" | "running" | "error"
	visibleStreamError: string
	thermalWebrtcUrl: string
	thermalStreamStatus: "stopped" | "loading" | "running" | "error"
	thermalStreamError: string
	canOpenLive: boolean
}>()

const emit = defineEmits<{
	close: []
	"reload-visible": []
	"reload-thermal": []
}>()

const placeLabel = computed(() =>
	[props.zoneName, props.locationName].filter(Boolean).join(" "),
)
const titleText = computed(
	() => props.deviceName?.trim() || placeLabel.value || "火災檢測",
)
</script>
