<template>
	<span
		class="inline-flex items-center rounded-full px-2.5 py-1 text-xs font-medium ring-1 2xl:text-sm"
		:class="badgeClass"
	>
		{{ status.text }}
	</span>
</template>

<script setup lang="ts">
import type { QuotaStatus, QuotaStatusKind } from "~/utils/licenseQuotaOverview"

const props = defineProps<{ status: QuotaStatus }>()

const BADGE_CLASSES: Record<QuotaStatusKind, string> = {
	muted: "bg-white/10 text-white/60 ring-white/15",
	rose: "bg-rose-500/15 text-rose-100 ring-rose-400/30",
	amber: "bg-amber-500/15 text-amber-100 ring-amber-400/30",
	emerald: "bg-emerald-500/15 text-emerald-100 ring-emerald-400/30",
}

const badgeClass = computed(() => BADGE_CLASSES[props.status.kind])
</script>
