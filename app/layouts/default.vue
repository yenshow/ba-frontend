<template>
	<div class="bg-ba-gradient min-h-screen">
		<div
			v-if="safetyBannerEnabled"
			class="absolute left-0 top-0 -translate-x-[48px] overflow-hidden"
			style="width: calc(100% + 48px)"
		>
			<SafetyBanner />
		</div>

		<div :class="safetyBannerEnabled ? 'pt-20 2xl:pt-32' : 'pt-4 2xl:pt-6'">
			<HomeHeader />
		</div>
		<main class="p-4 pb-24 sm:p-6 sm:pb-24 lg:p-8 lg:pb-28 2xl:px-12 2xl:py-8">
			<slot />
		</main>
		<BottomNavigation />
		<ToastContainer />
		<AlertCameraLinkagePopup
			:open="cameraPopup.state.open"
			:items="cameraPopup.state.items"
			:active-index="cameraPopup.state.activeIndex"
			:streams="cameraPopup.state.streams"
			:location-context="cameraPopup.state.locationContext"
			@close="cameraPopup.handleClose"
			@prev="cameraPopup.handlePrev"
			@next="cameraPopup.handleNext"
			@reload-stream="cameraPopup.handleReloadStream"
		/>
		<AccessEventCameraPopup
			:open="accessEventCameraPopup.state.open"
			:item="accessEventCameraPopup.state.item"
			:streams="accessEventCameraPopup.state.streams"
			:auto-close-ms="ACCESS_EVENT_CAMERA_POPUP_MS"
			:auto-close-epoch="accessEventCameraPopup.state.autoCloseEpoch"
			:is-fullscreen="accessEventCameraPopup.state.isFullscreen"
			@close="accessEventCameraPopup.handleClose"
			@reload-stream="accessEventCameraPopup.handleReloadStream"
			@update:fullscreen="accessEventCameraPopup.setFullscreen"
		/>
		<AccessEventCameraPopup
			:open="vehicleBarrierCameraPopup.state.open"
			:item="vehicleBarrierCameraPopup.state.item"
			:streams="vehicleBarrierCameraPopup.state.streams"
			:auto-close-ms="ACCESS_EVENT_CAMERA_POPUP_MS"
			:auto-close-epoch="vehicleBarrierCameraPopup.state.autoCloseEpoch"
			:is-fullscreen="vehicleBarrierCameraPopup.state.isFullscreen"
			title-prefix="車輛調閱"
			navigate-path="/access-control/vehicle-access"
			aria-label="車輛事件調閱，點擊前往車輛管理"
			fallback-place-label="車輛事件"
			@close="vehicleBarrierCameraPopup.handleClose"
			@reload-stream="vehicleBarrierCameraPopup.handleReloadStream"
			@update:fullscreen="vehicleBarrierCameraPopup.setFullscreen"
		/>
	</div>
</template>

<script setup lang="ts">
import ToastContainer from "~/components/common/ToastContainer.vue";
import AlertCameraLinkagePopup from "~/components/alerts/AlertCameraLinkagePopup.vue";
import AccessEventCameraPopup from "~/components/people-counting/AccessEventCameraPopup.vue";
import { useAuth } from "~/composables/core/useAuth";
import { useAlertMonitor } from "~/composables/monitoring/useAlertMonitor";
import { useAlertCameraLinkagePopup } from "~/composables/monitoring/useAlertCameraLinkagePopup";
import { useAccessEventCameraPopup } from "~/composables/monitoring/useAccessEventCameraPopup";
import { useVehicleBarrierCameraPopup } from "~/composables/monitoring/useVehicleBarrierCameraPopup";
import { useWebSocket } from "~/composables/websocket/useWebSocket";
import { useWebSocketLifecycle } from "~/composables/websocket/useWebSocketLifecycle";
import BottomNavigation from "~/components/common/BottomNavigation.vue";
import SafetyBanner from "~/components/home/SafetyBanner.vue";
import HomeHeader from "~/components/home/HomeHeader.vue";
import { ACCESS_EVENT_CAMERA_POPUP_MS } from "~/utils/realtimeTiming";
import { useSafetyBannerEnabled } from "~/composables/core/useSafetyBannerEnabled";

const { user } = useAuth();
const {
	enabled: safetyBannerEnabled,
	isLoaded: safetyBannerLoaded,
	load: loadSafetyBannerEnabled,
} = useSafetyBannerEnabled();

onMounted(() => {
	if (!safetyBannerLoaded.value) void loadSafetyBannerEnabled();
});
const { startMonitoring, stopMonitoring } = useAlertMonitor({ monitor: true });
const { isConnected } = useWebSocket();
const cameraPopup = useAlertCameraLinkagePopup();
const accessEventCameraPopup = useAccessEventCameraPopup();
const vehicleBarrierCameraPopup = useVehicleBarrierCameraPopup();
const { start: startWebSocketLifecycle, stop: stopWebSocketLifecycle } = useWebSocketLifecycle();

startWebSocketLifecycle();

watch(
	[() => user.value, isConnected],
	([newUser, connected]) => {
		if (newUser) {
			startMonitoring();
		} else {
			stopMonitoring();
		}
		if (newUser && connected) {
			cameraPopup.start();
			accessEventCameraPopup.start();
			vehicleBarrierCameraPopup.start();
		} else {
			cameraPopup.stop();
			accessEventCameraPopup.stop();
			vehicleBarrierCameraPopup.stop();
		}
	},
	{ immediate: true }
);

onBeforeUnmount(() => {
	stopMonitoring();
	stopWebSocketLifecycle();
	cameraPopup.stop();
	accessEventCameraPopup.stop();
	vehicleBarrierCameraPopup.stop();
});
</script>
