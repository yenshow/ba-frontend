<template>
	<section class="section-card">
		<div class="mb-6 flex items-center gap-4 2xl:gap-6">
			<div>
				<span class="text-sm text-theme-muted 2xl:text-base">總計：</span>
				<span class="text-lg font-semibold text-theme-primary 2xl:text-xl">{{ totalAlerts }}</span>
			</div>
			<div>
				<span class="text-sm text-theme-muted 2xl:text-base">未解決：</span>
				<span class="text-lg font-semibold text-yellow-400 2xl:text-xl">{{ unresolvedCount }}</span>
			</div>
		</div>

		<AsyncPanel
			:loading="isLoading"
			:empty="!isLoading && alerts.length === 0"
			:error="error"
			empty-title="目前沒有警示紀錄"
			empty-description="請調整篩選條件或稍後再查看"
		>
			<div class="space-y-4">
				<div
					v-for="alert in alerts"
					:key="`${alert.id}:${alert.dimension_key || 'default'}`"
					:id="`alert-${alert.id}`"
					:class="['rounded-xl border-2 p-4 transition-all 2xl:p-6', getAlertCardClass(alert)]"
				>
					<div class="flex items-center justify-between gap-4">
						<div class="flex-1">
							<div class="mb-2 flex flex-wrap items-center gap-2">
								<span :class="[badgeBaseClass, 'bg-blue-500/80']">{{
									getSourceLabel(alert.source)
								}}</span>
								<span :class="[badgeBaseClass, getSeverityBadgeClass(alert.severity)]">{{
									getSeverityLabel(alert.severity)
								}}</span>
								<span :class="[badgeBaseClass, getTypeBadgeClass(alert.alert_type)]">{{
									getTypeLabel(alert.alert_type)
								}}</span>
								<span v-if="isAlertResolved(alert)" :class="[badgeBaseClass, 'bg-green-500/80']">
									已解決
								</span>
								<span v-if="isAlertIgnored(alert)" :class="[badgeBaseClass, 'bg-gray-500/80']">
									已忽視
								</span>
							</div>

							<p class="mb-4 text-base text-white 2xl:text-lg">{{ alert.message }}</p>

							<div class="alert-meta-panel mb-3 rounded-lg p-3 2xl:p-4">
								<div class="grid grid-cols-4 gap-3 2xl:gap-4">
									<div class="flex items-start gap-2">
										<div class="min-w-0 flex-1">
											<div class="text-sm text-white/60">
												{{ getSourceLabel(alert.source) }}
											</div>
											<div class="mt-0.5 truncate text-base font-semibold text-white">
												<span v-if="alert.zone_name">{{ alert.zone_name }} - </span
												>{{ getSourceDisplayName(alert) }}
											</div>
										</div>
									</div>
									<div v-if="alert.device_type_name" class="flex items-start gap-2">
										<div class="min-w-0 flex-1">
											<div class="text-sm text-white/60">類型</div>
											<div class="mt-0.5 text-base font-medium text-white">
												{{ alert.device_type_name }}
											</div>
										</div>
									</div>
									<div class="flex items-start gap-2">
										<div class="min-w-0 flex-1">
											<div class="text-sm text-white/60">創建時間</div>
											<div class="mt-0.5 text-base text-white">
												{{ formatDateTime(alert.created_at) }}
											</div>
										</div>
									</div>
									<div class="flex items-start gap-2">
										<div class="min-w-0 flex-1">
											<div class="text-sm text-white/60">更新時間</div>
											<div class="mt-0.5 text-base text-white">
												{{ formatDateTime(alert.updated_at) }}
											</div>
										</div>
									</div>
								</div>
							</div>
						</div>

						<div class="flex min-h-[160px] flex-col items-stretch justify-center gap-2">
							<PermissionActionButton
								v-if="canShowThermalSnapshots(alert)"
								:allowed="true"
								aria-label="查看火災檢測當時截圖"
								class="rounded-lg bg-orange-600/80 px-3 py-1.5 text-base text-white enabled:hover:opacity-80 2xl:px-4 2xl:py-2 2xl:text-lg"
								@click="emit('snapshots', alert)"
							>
								當時截圖
							</PermissionActionButton>
							<PermissionActionButton
								v-if="canShowPlayback(alert)"
								:allowed="canPlayback"
								aria-label="回放連動 NVR 錄影"
								class="rounded-lg bg-cyan-600/80 px-3 py-1.5 text-base text-white enabled:hover:opacity-80 2xl:px-4 2xl:py-2 2xl:text-lg"
								@click="emit('playback', alert)"
							>
								回放
							</PermissionActionButton>
							<PermissionActionButton
								v-if="!isAlertIgnored(alert)"
								:allowed="canIgnore"
								:disabled="alert.status !== 'active' || isIgnoring"
								aria-label="忽視警示"
								class="rounded-lg bg-gray-500/80 px-3 py-1.5 text-base text-white enabled:hover:opacity-80 2xl:px-4 2xl:py-2 2xl:text-lg"
								@click="emit('ignore', alert)"
							>
								忽視
							</PermissionActionButton>
							<PermissionActionButton
								v-else
								:allowed="canIgnore"
								:disabled="isIgnoring"
								aria-label="取消忽視"
								class="rounded-lg bg-blue-500/80 px-3 py-1.5 text-base text-white enabled:hover:opacity-80 2xl:px-4 2xl:py-2 2xl:text-lg"
								@click="emit('unignore', alert)"
							>
								取消忽視
							</PermissionActionButton>
						</div>
					</div>
				</div>

				<Pagination
					v-if="totalAlerts > limit"
					:total="totalAlerts"
					:offset="offset"
					:limit="limit"
					:disabled="isLoading"
					@previous="emit('previous')"
					@next="emit('next')"
				/>
			</div>
		</AsyncPanel>
	</section>
</template>

<script setup lang="ts">
import PermissionActionButton from "~/components/common/PermissionActionButton.vue"
import type { Alert } from "~/types/alert"
import AsyncPanel from "~/components/common/AsyncPanel.vue"
import Pagination from "~/components/common/Pagination.vue"
import {
	getSourceLabel,
	getTypeLabel,
	getSeverityLabel,
	getSeverityBadgeClass,
	getTypeBadgeClass,
	isAlertResolved,
	isAlertIgnored,
} from "~/utils/alertUtils"
import { formatDateTime } from "~/utils/dateUtils"
import { useAlertRuleIntegrationsStore } from "~/composables/systems/alerts/useAlertRuleIntegrationsStore"
import { useLicense } from "~/composables/core/useLicense"
import { useAlertLogRbac } from "~/composables/core/useAccessGate"

const props = defineProps<{
	alerts: Alert[]
	totalAlerts: number
	unresolvedCount: number
	offset: number
	limit: number
	isLoading: boolean
	error?: string | null
	isIgnoring: boolean
	canIgnore: boolean
}>()

const emit = defineEmits<{
	(e: "ignore", alert: Alert): void
	(e: "unignore", alert: Alert): void
	(e: "playback", alert: Alert): void
	(e: "snapshots", alert: Alert): void
	(e: "previous"): void
	(e: "next"): void
}>()

const integrationsStore = useAlertRuleIntegrationsStore()
const { hasFeature } = useLicense()
const { canPlayback: canAlertPlayback } = useAlertLogRbac()
const canPlayback = computed(
	() => Boolean(hasFeature("surveillance")) && Boolean(canAlertPlayback.value)
)

const hasNvrTrackForAlert = (alert: Alert) => {
	const ruleId = alert.rule_id != null ? Number(alert.rule_id) : null
	if (!ruleId || !Number.isFinite(ruleId)) return false
	const link = integrationsStore.getCameraLinkage(ruleId)
	if (!link.enabled) return false
	return (link.nvrTrackIds || []).some((t) => Number(t) > 0)
}

const canShowPlayback = (alert: Alert) => canPlayback.value && hasNvrTrackForAlert(alert)

const canShowThermalSnapshots = (alert: Alert) =>
	alert.source === "fire" && String(alert.dimension_key || "").startsWith("tma:")

watch(
	() => props.alerts,
	(list) => {
		const ruleIds = [
			...new Set(
				(list || [])
					.map((a) => (a.rule_id != null ? Number(a.rule_id) : null))
					.filter((n): n is number => n != null && Number.isFinite(n) && n > 0)
			),
		]
		if (ruleIds.length > 0) void integrationsStore.prefetch(ruleIds)
	},
	{ immediate: true }
)

const badgeBaseClass =
	"inline-block rounded-full px-3 py-1 text-base font-semibold text-white 2xl:px-4 2xl:py-1.5"

const getSourceDisplayName = (alert: Alert): string =>
	alert.source_display_name ||
	alert.location_name ||
	alert.source_name ||
	`${getSourceLabel(alert.source)} #${alert.source_id}`

const getAlertCardClass = (alert: Alert) => {
	if (isAlertResolved(alert)) return "border-green-500/30 bg-green-500/5"
	if (isAlertIgnored(alert)) return "border-gray-500/30 bg-gray-500/5"
	const severityClasses: Record<string, string> = {
		warning: "border-yellow-500 bg-yellow-500/30",
		critical: "border-red-500 bg-red-500/30",
	}
	return severityClasses[alert.severity] || "border-white/20 bg-white/5"
}
</script>
