<template>
	<div class="flex min-h-0 flex-1 flex-col gap-8">
		<!-- 今日統計 -->
		<div class="flex min-h-[220px] shrink-0 items-center justify-center gap-4">
			<div class="flex h-40 w-40 items-center justify-center 2xl:h-48 2xl:w-48">
				<img :src="statusIndicatorSrc" alt="工地狀態" class="h-full w-full object-contain" />
			</div>
			<div class="space-y-2 text-white">
				<div class="flex items-center justify-center gap-4">
					<div class="text-lg font-semibold 2xl:text-2xl">{{ labels.entry }}</div>
					<div class="w-[100px] bg-black/20 text-center text-2xl 2xl:w-[120px] 2xl:text-3xl">
						{{ props.entryCount || 0 }}
					</div>
				</div>

				<div class="flex items-center justify-center gap-4">
					<div class="text-lg font-semibold 2xl:text-2xl">{{ labels.exit }}</div>
					<div class="w-[100px] bg-black/20 text-center text-2xl 2xl:w-[120px] 2xl:text-3xl">
						{{ props.exitCount || 0 }}
					</div>
				</div>

				<div class="flex items-center justify-center gap-4">
					<div class="text-lg font-semibold 2xl:text-2xl">{{ labels.current }}</div>
					<div class="w-[100px] bg-black/20 text-center text-2xl 2xl:w-[120px] 2xl:text-3xl">
						{{ props.currentCount || 0 }}
					</div>
				</div>
			</div>
		</div>
		<!-- 進出場記錄表 -->
		<EntryExitLogTable
			:logs="logs"
			:data-source="dataSource"
			:camera-mode="cameraMode"
			:display-columns="displayColumns"
		/>
		<Pagination
			class="shrink-0"
			:total="logsTotal"
			:offset="logsOffset"
			:limit="logsPageSize"
			:disabled="logsPaginationDisabled"
			:show="logsTotal > logsPageSize"
			@previous="emit('logs-previous')"
			@next="emit('logs-next')"
		/>
	</div>
</template>

<script setup lang="ts">
import { computed } from "vue"
import type { PeopleCountingLog } from "~/types/peopleCounting"
import type { PeopleCountingCameraMode } from "~/utils/peopleCountingCameraMode"
import type { PeopleCountingDataSource } from "~/utils/peopleCountingDataSource"
import EntryExitLogTable from "~/components/people-counting/EntryExitLogTable.vue"
import Pagination from "~/components/common/Pagination.vue"
import { ENTRY_EXIT_DASHBOARD_LOGS_PAGE_SIZE } from "~/utils/entryExitTimeRange"
import {
	normalizePeopleCountingStatLabels,
	type EntryExitStatLabels,
} from "~/utils/statLabels"

interface Props {
	entryCount: number
	exitCount: number
	currentCount: number
	logs: PeopleCountingLog[]
	logsOffset?: number
	logsTotal?: number
	logsPageSize?: number
	logsPaginationDisabled?: boolean
	dataSource?: PeopleCountingDataSource
	cameraMode?: PeopleCountingCameraMode | string | null
	displayColumns?: string[] | null
	statLabels?: Partial<EntryExitStatLabels> | null
}

const props = withDefaults(defineProps<Props>(), {
	logsOffset: 0,
	logsTotal: 0,
	logsPageSize: ENTRY_EXIT_DASHBOARD_LOGS_PAGE_SIZE,
	logsPaginationDisabled: false,
	dataSource: undefined,
	cameraMode: null,
	displayColumns: null,
	statLabels: null,
})

const emit = defineEmits<{
	"logs-previous": []
	"logs-next": []
}>()

const statusIndicatorSrc = "/people-counting/status-indicator-green.svg"
const labels = computed(() => normalizePeopleCountingStatLabels(props.statLabels))
</script>
