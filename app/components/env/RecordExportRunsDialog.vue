<template>
	<Teleport to="body">
		<dialog
			ref="modal"
			aria-labelledby="record-export-runs-title"
			class="dialog-panel-bg fixed inset-0 m-auto max-h-[90dvh] w-[min(94vw,52rem)] overflow-y-auto overscroll-contain rounded-3xl p-5 text-white backdrop:bg-black/60"
			@close="emit('close')"
		>
			<header class="mb-4 flex items-center justify-between gap-3">
				<h3 id="record-export-runs-title" class="text-xl font-semibold">{{ rule.name }} · 執行紀錄</h3>
				<button type="button" class="text-2xl leading-none" aria-label="關閉" @click="modal?.close()">
					×
				</button>
			</header>

			<form class="mb-4" @submit.prevent="submitBackfill">
				<fieldset class="grid min-w-0 items-end gap-3 sm:grid-cols-[1fr_1fr_auto]" :disabled="busy">
					<label class="flex min-w-0 flex-col gap-1 text-sm">
						開始時間
						<input
							v-model="start"
							class="form-input-small min-w-0"
							type="datetime-local"
							step="1"
							required
						/>
					</label>
					<label class="flex min-w-0 flex-col gap-1 text-sm">
						截止時間（不含）
						<input
							v-model="end"
							class="form-input-small min-w-0"
							type="datetime-local"
							step="1"
							required
						/>
					</label>
					<button type="submit" class="rounded-xl border border-white/25 px-3 py-2 text-sm">
						補轉存
					</button>
				</fieldset>
			</form>
			<p v-if="actionError" class="form-error-text mb-3" role="alert">{{ actionError }}</p>
			<p v-if="feedback" class="mb-3 text-sm text-white/90" role="status">{{ feedback }}</p>

			<div class="mb-2 flex flex-wrap items-center justify-between gap-2">
				<h4 class="text-sm text-white/80">最近 20 筆</h4>
				<button
					type="button"
					class="rounded-xl border border-white/25 px-3 py-2 text-sm"
					:disabled="busy"
					@click="loadRuns"
				>
					重新整理
				</button>
			</div>
			<p v-if="exportedThrough" class="mb-2 text-sm text-white/75">
				下次從 {{ formatTime(exportedThrough) }} 接續
			</p>
			<AsyncPanel
				:loading="loading"
				:error="loadError"
				:empty="runs.length === 0"
				empty-title="尚無執行紀錄"
			>
				<ol class="divide-y divide-white/15 rounded-xl border border-white/15 bg-black/20 px-3">
					<li v-for="run in runs" :key="run.id" class="py-2.5 text-sm">
						<div class="flex flex-wrap items-center justify-between gap-2">
							<span
								>{{ kindLabel[run.runKind ?? "legacy"] }} · 執行於 {{ formatTime(run.startedAt) }}</span
							>
							<span v-if="run.success">{{ successLabel(run) }}</span>
							<span v-else-if="run.finishedAt" class="text-rose-200">執行失敗</span>
							<span v-else class="text-amber-100">尚未完成</span>
						</div>
						<p v-if="run.windowStart && run.windowEnd" class="mt-1 text-white/75">
							區間
							{{ dateTime.formatRange(new Date(run.windowStart), new Date(run.windowEnd)) }}（不含截止）
						</p>
						<details v-for="file in run.filePaths" :key="file" class="mt-1 text-white/75">
							<summary class="cursor-pointer break-all">{{ file.split(/[/\\]/).at(-1) }}</summary>
							<p class="mt-1 break-all">{{ file }}</p>
						</details>
						<p v-if="!run.success && run.outputPath" class="mt-1 break-all text-white/75">
							預定輸出 {{ run.outputPath }}
						</p>
						<p
							v-if="run.errorMessage && run.errorMessage !== actionError"
							class="mt-1 break-words text-rose-200"
						>
							{{ run.errorMessage }}
						</p>
						<button
							v-if="run.runKind && !run.success"
							type="button"
							class="mt-2 rounded-lg border border-white/25 px-3 py-1"
							:disabled="busy"
							@click="runAction(`/runs/${run.id}/retry`)"
						>
							重試批次
						</button>
					</li>
				</ol>
			</AsyncPanel>
		</dialog>
	</Teleport>
</template>

<script setup lang="ts">
import AsyncPanel from "~/components/common/AsyncPanel.vue";
import { useApiBase } from "~/composables/core/useApiBase";
import { resolveFormApiError } from "~/utils/apiError";

const props = defineProps<{ rule: { id: number; name: string } }>();
const emit = defineEmits<{ close: [] }>();
const { request } = useApiBase();
const modal = ref<HTMLDialogElement | null>(null);
const start = ref("");
const end = ref("");
const exporting = ref(false);
const loading = ref(false);
const busy = computed(() => loading.value || exporting.value);
const actionError = ref("");
const loadError = ref("");
const feedback = ref("");
const exportedThrough = ref<string | null>(null);
const kindLabel = { interval: "間隔", fixed: "固定", backfill: "補轉存", legacy: "既有紀錄" };

type Run = {
	id: string;
	runKind: "interval" | "fixed" | "backfill" | null;
	windowStart: string | null;
	windowEnd: string | null;
	startedAt: string;
	finishedAt: string | null;
	success: boolean;
	rowCount: number;
	filePaths: string[];
	outputPath: string | null;
	errorMessage: string | null;
};
const runs = ref<Run[]>([]);
const endpoint = `/record-export/rules/${props.rule.id}`;
const dateTime = new Intl.DateTimeFormat("zh-TW", {
	timeZone: "Asia/Taipei",
	year: "numeric",
	month: "2-digit",
	day: "2-digit",
	hour: "2-digit",
	minute: "2-digit",
	second: "2-digit",
	hourCycle: "h23"
});
const formatTime = (value: string) => dateTime.format(new Date(value));
const successLabel = (run: Run) => {
	if (run.rowCount > 0) return `已輸出 ${run.rowCount} 筆`;
	return run.filePaths.length ? "舊版輸出檔" : "無符合資料";
};

async function loadRuns() {
	loading.value = true;
	loadError.value = "";
	try {
		const data = await request<{ runs: Run[]; exportedThrough: string | null }>(`${endpoint}/runs`);
		runs.value = data.runs;
		exportedThrough.value = data.exportedThrough;
	} catch (error) {
		loadError.value = resolveFormApiError(error, "載入轉存執行紀錄失敗");
	} finally {
		loading.value = false;
	}
}

async function runAction(route: string, body?: { start: string; end: string }) {
	if (busy.value) return;
	exporting.value = true;
	actionError.value = "";
	feedback.value = "正在執行轉存…";
	try {
		const result = await request<{ rowCount: number; alreadyCompleted: boolean }>(
			`${endpoint}${route}`,
			{
				method: "POST",
				body,
				timeout: 0
			}
		);
		const resultLabel = result.alreadyCompleted ? "此區間已有輸出" : "已輸出";
		feedback.value = result.rowCount
			? `${resultLabel} ${result.rowCount} 筆`
			: "區間內無符合規則的資料";
	} catch (error) {
		feedback.value = "";
		actionError.value = resolveFormApiError(error, "轉存執行失敗");
	} finally {
		await loadRuns();
		exporting.value = false;
	}
}

function submitBackfill() {
	const range = { start: `${start.value}+08:00`, end: `${end.value}+08:00` };
	if (!(Date.parse(range.start) < Date.parse(range.end))) {
		feedback.value = "";
		actionError.value = "截止時間須晚於開始時間";
		return;
	}
	void runAction("/backfill", range);
}

onMounted(() => {
	modal.value?.showModal();
	void loadRuns();
});
</script>
