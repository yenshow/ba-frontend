<template>
	<div class="bg-ba-gradient min-h-screen">
		<AppHeader />
		<main class="p-4 pb-4 sm:p-6 lg:p-8 2xl:p-12">
			<slot />
		</main>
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
		<ThermalTmaPopup
			:open="thermalTmaPopup.state.open"
			:device-name="thermalTmaPopup.state.deviceName"
			:zone-name="thermalTmaPopup.state.zoneName"
			:location-name="thermalTmaPopup.state.locationName"
			:message="thermalTmaPopup.state.message"
			:visible-webrtc-url="thermalTmaPopup.state.visible.webrtcUrl"
			:visible-stream-status="thermalTmaPopup.state.visible.streamStatus"
			:visible-stream-error="thermalTmaPopup.state.visible.streamError"
			:thermal-webrtc-url="thermalTmaPopup.state.thermal.webrtcUrl"
			:thermal-stream-status="thermalTmaPopup.state.thermal.streamStatus"
			:thermal-stream-error="thermalTmaPopup.state.thermal.streamError"
			:can-open-live="thermalTmaPopup.canOpenLive.value"
			@close="thermalTmaPopup.handleClose"
			@reload-visible="thermalTmaPopup.reloadVisible"
			@reload-thermal="thermalTmaPopup.reloadThermal"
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
import AppHeader from "~/components/common/AppHeader.vue";
import ToastContainer from "~/components/common/ToastContainer.vue";
import AlertCameraLinkagePopup from "~/components/alerts/AlertCameraLinkagePopup.vue";
import AccessEventCameraPopup from "~/components/people-counting/AccessEventCameraPopup.vue";
import ThermalTmaPopup from "~/components/fire/ThermalTmaPopup.vue";
import { useAuth } from "~/composables/core/useAuth";
import { useAlertMonitor } from "~/composables/monitoring/useAlertMonitor";
import { useAlertCameraLinkagePopup } from "~/composables/monitoring/useAlertCameraLinkagePopup";
import { useAccessEventCameraPopup } from "~/composables/monitoring/useAccessEventCameraPopup";
import { useThermalTmaPopup } from "~/composables/monitoring/useThermalTmaPopup";
import { useVehicleBarrierCameraPopup } from "~/composables/monitoring/useVehicleBarrierCameraPopup";
import { useWebSocket } from "~/composables/websocket/useWebSocket";
import { useWebSocketLifecycle } from "~/composables/websocket/useWebSocketLifecycle";
import { ACCESS_EVENT_CAMERA_POPUP_MS } from "~/utils/realtimeTiming";

const { user } = useAuth();
const { startMonitoring, stopMonitoring } = useAlertMonitor({ monitor: true });
const { isConnected } = useWebSocket();
const cameraPopup = useAlertCameraLinkagePopup();
const accessEventCameraPopup = useAccessEventCameraPopup();
const thermalTmaPopup = useThermalTmaPopup();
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
			thermalTmaPopup.start();
		} else {
			cameraPopup.stop();
			accessEventCameraPopup.stop();
			vehicleBarrierCameraPopup.stop();
			thermalTmaPopup.stop();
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
	thermalTmaPopup.stop();
});
</script>
