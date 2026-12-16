<template>
	<div class="bg-ba-gradient min-h-screen">
		<main class="p-4 pb-24 sm:p-6 sm:pb-24 lg:p-8 lg:pb-28 2xl:px-12 2xl:py-16">
			<slot />
		</main>
		<BottomNavigation />
	</div>
</template>

<script setup lang="ts">
import { useAuth } from "~/composables/core/useAuth";
import { useAlertMonitor } from "~/composables/monitoring/useAlertMonitor";
import { useWebSocketLifecycle } from "~/composables/websocket/useWebSocketLifecycle";
import BottomNavigation from "~/components/common/BottomNavigation.vue";

const { user } = useAuth();
const { startMonitoring, stopMonitoring } = useAlertMonitor({ monitor: true });
const { start: startWebSocketLifecycle, stop: stopWebSocketLifecycle } = useWebSocketLifecycle();

startWebSocketLifecycle();

watch(
	() => user.value,
	newUser => {
		if (newUser) {
			startMonitoring();
		} else {
			stopMonitoring();
		}
	},
	{ immediate: true }
);

onBeforeUnmount(() => {
	stopMonitoring();
	stopWebSocketLifecycle();
});
</script>
