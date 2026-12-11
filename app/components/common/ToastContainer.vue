<template>
	<Teleport to="body">
		<div
			class="fixed right-4 top-[10%] z-[9999] space-y-2 transition-opacity"
			:class="tourUiActive ? 'pointer-events-none opacity-0' : ''"
			:aria-hidden="tourUiActive || undefined"
		>
			<TransitionGroup name="toast" tag="div">
				<div
					v-for="toast in toasts"
					:key="toast.id"
					:class="[
						toastClasses[toast.type],
						{
							'cursor-pointer hover:opacity-100': toast.alertId || toast.alertKey === SUMMARY_TOAST_KEY
						},
						'animate-slide-in flex min-w-[300px] max-w-xl items-start gap-3 rounded-lg border p-4 shadow-lg backdrop-blur-sm transition-opacity'
					]"
					role="alert"
					@click="handleToastClick(toast)"
				>
					<!-- Icon -->
					<div class="mt-0.5 flex-shrink-0">
						<svg v-if="toast.type === 'success'" class="h-5 w-5" fill="currentColor" viewBox="0 0 20 20">
							<path
								fill-rule="evenodd"
								d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z"
								clip-rule="evenodd"
							/>
						</svg>
						<svg
							v-else-if="toast.type === 'error'"
							class="h-5 w-5"
							fill="currentColor"
							viewBox="0 0 20 20"
						>
							<path
								fill-rule="evenodd"
								d="M10 18a8 8 0 100-16 8 8 0 000 16zM8.707 7.293a1 1 0 00-1.414 1.414L8.586 10l-1.293 1.293a1 1 0 101.414 1.414L10 11.414l1.293 1.293a1 1 0 001.414-1.414L11.414 10l1.293-1.293a1 1 0 00-1.414-1.414L10 8.586 8.707 7.293z"
								clip-rule="evenodd"
							/>
						</svg>
						<svg
							v-else-if="toast.type === 'warning'"
							class="h-5 w-5"
							fill="currentColor"
							viewBox="0 0 20 20"
						>
							<path
								fill-rule="evenodd"
								d="M8.257 3.099c.765-1.36 2.722-1.36 3.486 0l5.58 9.92c.75 1.334-.213 2.98-1.742 2.98H4.42c-1.53 0-2.493-1.646-1.743-2.98l5.58-9.92zM11 13a1 1 0 11-2 0 1 1 0 012 0zm-1-8a1 1 0 00-1 1v3a1 1 0 002 0V6a1 1 0 00-1-1z"
								clip-rule="evenodd"
							/>
						</svg>
						<svg v-else class="h-5 w-5" fill="currentColor" viewBox="0 0 20 20">
							<path
								fill-rule="evenodd"
								d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-7-4a1 1 0 11-2 0 1 1 0 012 0zM9 9a1 1 0 000 2v3a1 1 0 001 1h1a1 1 0 100-2v-3a1 1 0 00-1-1H9z"
								clip-rule="evenodd"
							/>
						</svg>
					</div>

					<!-- Message -->
					<div class="flex-1 whitespace-pre-line text-lg">
						<template v-if="toast.alertKey === SUMMARY_TOAST_KEY">
							{{ toast.message }}
							<span class="ml-1 underline underline-offset-2 opacity-80">查看全部 →</span>
						</template>
						<template v-else>
							{{ toast.message }}
						</template>
					</div>

					<!-- Close Button -->
					<button
						@click.stop="removeToast(toast.id)"
						class="flex-shrink-0 rounded-full p-0.5 text-current opacity-60 transition-all toast-close-btn hover:opacity-100"
						aria-label="關閉"
					>
						<svg class="h-4 w-4 2xl:h-6 2xl:w-6" fill="currentColor" viewBox="0 0 20 20">
							<path
								fill-rule="evenodd"
								d="M4.293 4.293a1 1 0 011.414 0L10 8.586l4.293-4.293a1 1 0 111.414 1.414L11.414 10l4.293 4.293a1 1 0 01-1.414 1.414L10 11.414l-4.293 4.293a1 1 0 01-1.414-1.414L8.586 10 4.293 5.707a1 1 0 010-1.414z"
								clip-rule="evenodd"
							/>
						</svg>
					</button>
				</div>
			</TransitionGroup>
		</div>
	</Teleport>
</template>

<script setup lang="ts">
import type { Toast } from "~/composables/core/useToast";
import { useToast } from "~/composables/core/useToast";
import { useSetupTourShell } from "~/composables/core/useSetupTourShell";
import { useAlertMonitor, SUMMARY_TOAST_KEY } from "~/composables/monitoring/useAlertMonitor";
import { navigateConstructionRoute } from "~/utils/constructionNavigationUtils";

const { tourUiActive } = useSetupTourShell();

const route = useRoute();
const { toasts, removeToast } = useToast();
const { removeAlertToast } = useAlertMonitor();

const toastClasses = {
	success: "bg-emerald-500/90 text-white border-emerald-400/50",
	error: "bg-red-500/90 text-white border-red-400/50",
	warning: "bg-yellow-500/90 text-white border-yellow-400/50",
	info: "bg-blue-500/90 text-white border-blue-400/50"
};

const routeToAlertTarget = (path: string) =>
	navigateConstructionRoute(route.path, path, navigateTo);

/**
 * 處理 Toast 點擊事件（導向警報來源系統頁）
 */
const handleToastClick = async (toast: Toast) => {
	if (toast.alertKey === SUMMARY_TOAST_KEY) {
		await routeToAlertTarget("/core/alert-log");
		return;
	}
	if (toast.alertId) {
		if (toast.alertKey) {
			removeAlertToast(toast.alertKey);
		} else {
			removeAlertToast(toast.alertId);
		}
		const targetPath = toast.alertRoute || `/core/alert-log?alertId=${toast.alertId}`;
		await routeToAlertTarget(targetPath);
	}
};
</script>

<style scoped>
.toast-enter-active,
.toast-leave-active {
	transition: all 0.3s ease;
}

.toast-enter-from {
	opacity: 0;
	transform: translateX(100%);
}

.toast-leave-to {
	opacity: 0;
	transform: translateX(100%);
}

@keyframes slide-in {
	from {
		opacity: 0;
		transform: translateX(100%);
	}
	to {
		opacity: 1;
		transform: translateX(0);
	}
}

.animate-slide-in {
	animation: slide-in 0.3s ease;
}
</style>
