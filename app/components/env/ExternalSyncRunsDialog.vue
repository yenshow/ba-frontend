<template>
	<Teleport to="body">
		<dialog
			ref="modal"
			aria-labelledby="external-sync-runs-title"
			class="dialog-panel-bg fixed inset-0 m-auto max-h-[90dvh] w-[min(94vw,48rem)] overflow-y-auto overscroll-contain rounded-3xl p-5 text-white backdrop:bg-black/60"
			@close="emit('close')"
		>
			<header class="mb-4 flex items-center justify-between gap-3">
				<h3 id="external-sync-runs-title" class="text-xl font-semibold">{{ title }} · 同步紀錄</h3>
				<button type="button" class="text-2xl leading-none" aria-label="關閉" @click="modal?.close()">×</button>
			</header>

			<div v-if="history?.pendingConfirmation" role="status" class="mb-3 rounded-xl border border-amber-200/40 bg-amber-950/25 p-3 text-sm text-amber-100">
				同步已暫停。請核對批次 #{{ history.pendingConfirmation.id }} 的 {{ history.pendingConfirmation.rowCount }} 筆資料是否已寫入外庫。
			</div>
			<section v-if="history?.lateReview" class="mb-3 rounded-xl border border-amber-200/40 p-3 text-sm text-amber-100">
				<p>已結算日期有 {{ history.lateReview.rowCount }} 筆晚到事件，最早為 {{ history.lateReview.oldestDay }}。</p>
				<form class="mt-2 flex flex-wrap items-end gap-2" @submit.prevent="loadLateDay">
					<label class="flex flex-col gap-1">
						考勤日期
						<input v-model="reviewDay" type="date" class="form-input-small" :disabled="reviewLoading" required>
					</label>
					<button type="submit" class="rounded-xl border border-white/25 px-3 py-2" :disabled="reviewLoading">
						{{ reviewLoading ? "計算中…" : "重新計算首末筆" }}
					</button>
				</form>
				<p v-if="reviewError" role="alert" class="mt-2">{{ reviewError }}</p>
				<div v-if="review?.employees.length" class="mt-3 max-h-52 overflow-auto">
					<table class="w-full text-left">
						<caption class="mb-1 text-left">{{ review.day }} · 重新計算結果</caption>
						<thead><tr><th>工號</th><th>最早</th><th>最晚</th></tr></thead>
						<tbody>
							<tr v-for="person in review.employees" :key="person.employeeId">
								<td>{{ person.employeeId }}</td><td>{{ formatTime(person.firstAt) }}</td><td>{{ formatTime(person.lastAt) }}</td>
							</tr>
						</tbody>
					</table>
				</div>
				<p v-else-if="review" class="mt-3">該日無可對帳的工號紀錄。</p>
			</section>
			<dl v-if="history" class="mb-4 grid gap-x-5 gap-y-2 text-sm sm:grid-cols-2">
				<div>
					<dt class="text-white/65">最近成功</dt>
					<dd v-if="history.lastSuccess">{{ formatTime(history.lastSuccess.finishedAt) }} · 寫入 {{ history.lastSuccess.rowCount }} 筆</dd>
					<dd v-else>尚無成功紀錄</dd>
				</div>
				<div>
					<dt class="text-white/65">已處理至事件時間</dt>
					<dd>{{ history.syncedThrough ? formatTime(history.syncedThrough) : "尚未建立游標" }}</dd>
				</div>
			</dl>
			<div class="mb-2 flex flex-wrap items-center justify-between gap-2">
				<h4 class="text-sm text-white/80">最近 20 筆（台北時間）</h4>
				<button type="button" class="rounded-xl border border-white/25 px-3 py-2 text-sm" :disabled="loading" @click="loadHistory">重新整理</button>
			</div>
			<AsyncPanel :loading="loading && !history" :error="error" :empty="!history?.runs.length" empty-title="尚無同步紀錄">
				<ol class="divide-y divide-white/15 rounded-xl border border-white/15 bg-black/20 px-3">
					<li v-for="run in history?.runs" :key="run.id" class="py-2.5 text-sm">
						<div class="flex flex-wrap items-center justify-between gap-2">
							<span>#{{ run.id }} · 執行於 {{ formatTime(run.startedAt) }}</span>
							<span :class="statusClasses[run.status]">{{ run.status === "success" ? `已寫入 ${run.rowCount} 筆` : statusLabels[run.status] }}</span>
						</div>
						<p v-if="run.errorMessage" class="mt-1 break-words text-white/75">{{ run.errorMessage }}</p>
					</li>
				</ol>
			</AsyncPanel>
		</dialog>
	</Teleport>
</template>

<script setup lang="ts">
import AsyncPanel from "~/components/common/AsyncPanel.vue"
import { useApiBase } from "~/composables/core/useApiBase"
import { resolveFormApiError } from "~/utils/apiError"

const props = defineProps<{ eventType: string; title: string }>()
const emit = defineEmits<{ close: [] }>()
const { request } = useApiBase()
const modal = ref<HTMLDialogElement | null>(null)
const loading = ref(false)
const error = ref("")
const reviewDay = ref("")
const reviewLoading = ref(false)
const reviewError = ref("")
type DayReview = { day: string; employees: { employeeId: string; firstAt: string; lastAt: string }[] }
const review = ref<DayReview | null>(null)
watch(reviewDay, () => {
	review.value = null
	reviewError.value = ""
})

type Status = "success" | "empty" | "failed" | "pending_confirmation" | "running" | "interrupted"
type History = {
	syncedThrough: string | null
	lastSuccess: { finishedAt: string; rowCount: number } | null
	lateReview: { rowCount: number; oldestDay: string } | null
	pendingConfirmation: { id: string; rowCount: number } | null
	runs: { id: string; startedAt: string; status: Status; rowCount: number; errorMessage: string | null }[]
}
const history = ref<History | null>(null)
const statusLabels: Record<Status, string> = {
	success: "寫入成功", empty: "無資料寫入", failed: "同步失敗",
	pending_confirmation: "待確認", running: "同步中", interrupted: "執行中斷",
}
const statusClasses: Partial<Record<Status, string>> = {
	failed: "text-rose-200", pending_confirmation: "text-amber-100", interrupted: "text-amber-100",
}
const dateTime = new Intl.DateTimeFormat("zh-TW", {
	timeZone: "Asia/Taipei", year: "numeric", month: "2-digit", day: "2-digit",
	hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23",
})
const formatTime = (value: string) => dateTime.format(new Date(value))

async function loadHistory() {
	loading.value = true
	error.value = ""
	try {
		history.value = await request<History>(`/external-sync/configs/${encodeURIComponent(props.eventType)}/runs`)
		if (!reviewDay.value && history.value.lateReview) reviewDay.value = history.value.lateReview.oldestDay
	} catch (cause) {
		error.value = resolveFormApiError(cause, "載入同步紀錄失敗")
	} finally {
		loading.value = false
	}
}

async function loadLateDay() {
	if (reviewLoading.value) return
	reviewLoading.value = true
	reviewError.value = ""
	review.value = null
	try {
		review.value = await request<DayReview>(`/external-sync/configs/access_control/late-review?day=${encodeURIComponent(reviewDay.value)}`)
	} catch (cause) {
		reviewError.value = resolveFormApiError(cause, "重新計算首末筆失敗")
	} finally {
		reviewLoading.value = false
	}
}

onMounted(() => {
	modal.value?.showModal()
	void loadHistory()
})
</script>
