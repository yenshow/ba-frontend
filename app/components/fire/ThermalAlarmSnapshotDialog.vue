<template>
	<Teleport to="body">
		<div
			v-if="open"
			class="fixed inset-0 z-[2200] flex items-center justify-center bg-[rgba(5,24,40,0.8)] p-4 backdrop-blur-[10px]"
			role="presentation"
			@click.self="emit('close')"
		>
			<div
				class="flex max-h-[92vh] w-[min(88rem,96vw)] flex-col overflow-hidden rounded-3xl border border-white/15 bg-[rgba(5,24,40,0.96)] p-4 2xl:p-6"
				role="dialog"
				aria-label="警報當時截圖"
				tabindex="0"
				@keydown.esc="emit('close')"
			>
				<div class="mb-3 flex items-start justify-between gap-3">
					<div>
						<h2 class="text-lg font-semibold text-white 2xl:text-xl">當時截圖</h2>
						<p class="text-sm text-white/70">事件當下的熱成像與可見光，不是規則連動的即時影像。</p>
					</div>
					<button
						type="button"
						class="rounded px-2 py-1 text-white/80 hover:bg-white/10"
						aria-label="關閉截圖"
						@click="emit('close')"
					>
						關閉
					</button>
				</div>
				<p v-if="error" class="text-sm text-red-300">{{ error }}</p>
				<p v-else-if="loading" class="text-sm text-white/70">載入中…</p>
				<template v-else-if="event">
					<p class="mb-3 text-sm text-white 2xl:text-base">
						現溫 {{ formatTemp(event.currTemperature) }}°C／閾值
						{{ formatTemp(event.ruleTemperature) }}°C
						<span v-if="event.deviceName">・{{ event.deviceName }}</span>
					</p>
					<div class="grid min-h-0 grid-cols-1 gap-3 overflow-auto sm:grid-cols-2">
						<figure class="flex min-w-0 flex-col">
							<img
								v-if="visibleUrl"
								:src="visibleUrl"
								alt="可見光截圖"
								class="max-h-[min(56vh,36rem)] w-full rounded-2xl bg-black object-contain 2xl:max-h-[min(60vh,42rem)]"
							/>
							<figcaption class="mt-2 text-center text-xs text-white/60 2xl:text-sm">可見光</figcaption>
						</figure>
						<figure class="flex min-w-0 flex-col">
							<img
								v-if="thermalUrl"
								:src="thermalUrl"
								alt="熱成像截圖"
								class="max-h-[min(56vh,36rem)] w-full rounded-2xl bg-black object-contain 2xl:max-h-[min(60vh,42rem)]"
							/>
							<figcaption class="mt-2 text-center text-xs text-white/60 2xl:text-sm">熱成像</figcaption>
						</figure>
					</div>
				</template>
			</div>
		</div>
	</Teleport>
</template>

<script setup lang="ts">
import { useAuth } from "~/composables/core/useAuth"
import { useApiBase } from "~/composables/core/useApiBase"
import { resolveProtectedUploadUrl } from "~/utils/apiUtils"

type ThermalEvent = {
	deviceName?: string
	currTemperature?: number | null
	ruleTemperature?: number | null
	pictureThermalPath?: string
	pictureVisiblePath?: string
}

const props = defineProps<{
	open: boolean
	alertId: number | null
}>()

const emit = defineEmits<{
	close: []
}>()

const { request, apiBase } = useApiBase()
const { token } = useAuth()
const loading = ref(false)
const error = ref("")
const event = ref<ThermalEvent | null>(null)

const formatTemp = (value: number | null | undefined) =>
	value == null || Number.isNaN(Number(value)) ? "—" : Number(value).toFixed(1)

const thermalUrl = computed(() =>
	resolveProtectedUploadUrl(event.value?.pictureThermalPath || "", apiBase, token.value),
)
const visibleUrl = computed(() =>
	resolveProtectedUploadUrl(event.value?.pictureVisiblePath || "", apiBase, token.value),
)

const load = async (alertId: number) => {
	loading.value = true
	error.value = ""
	event.value = null
	try {
		const data = await request<{ event: ThermalEvent }>(
			`/fire/thermal-events?alertId=${alertId}`,
		)
		event.value = data.event
	} catch (e) {
		error.value = e instanceof Error ? e.message : "無法載入截圖"
	} finally {
		loading.value = false
	}
}

watch(
	() => [props.open, props.alertId] as const,
	([open, alertId]) => {
		if (!open || alertId == null) return
		void load(alertId)
	},
)
</script>
