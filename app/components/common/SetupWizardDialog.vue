<template>
	<Teleport to="body">
		<button
			v-if="showResume"
			type="button"
			class="btn-primary fixed right-4 top-28 z-50 min-h-11 shadow-lg sm:right-6 2xl:top-32"
			@click="resumeTour"
		>
			繼續導覽
		</button>
		<dialog
			ref="dialogRef"
			class="tour-dialog"
			:class="{ 'tour-dialog--interactive': actionTarget }"
			aria-labelledby="setup-tour-title"
			:aria-describedby="actionTarget ? 'setup-tour-description setup-tour-action-hint' : 'setup-tour-description'"
			@cancel.prevent="finishTour('skipped')"
		>
			<div v-if="spotlight" class="tour-spotlight absolute" :style="spotlightStyle(spotlight)" aria-hidden="true" />
			<div v-else class="tour-mask absolute inset-0" aria-hidden="true" />
			<div
				v-if="focusedItem"
				class="tour-item-focus pointer-events-none absolute"
				:style="spotlightStyle(focusedItem)"
				aria-hidden="true"
			/>

			<div
				v-if="isDialogOpen"
				ref="bubbleRef"
				class="dialog-panel-bg pointer-events-auto absolute flex flex-col gap-3 overflow-y-auto rounded-2xl p-5 text-white shadow-2xl"
				:style="bubbleStyle"
			>
				<div class="flex items-start justify-between gap-3 text-sm text-white/80">
					<div class="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
						<span>平台導覽</span>
						<span v-if="currentIndex > 0">第 {{ progressLabel }} 步</span>
					</div>
					<button
						type="button"
						class="shrink-0 rounded-lg px-1 py-0.5 text-sm text-white/80 underline-offset-2 hover:text-white hover:underline disabled:opacity-50"
						:disabled="isBusy"
						@click="finishTour('skipped')"
					>
						稍後再看
					</button>
				</div>
				<h2 id="setup-tour-title" ref="titleRef" tabindex="-1" class="text-lg font-semibold outline-none">
					{{ currentStep.title }}
				</h2>
				<p id="setup-tour-description" class="text-sm leading-relaxed text-white/85">
					<template v-if="currentStep.mobileDescription && !licenseActionDescription">
					<span class="lg:hidden">{{ currentStep.mobileDescription }}</span>
					<span class="hidden lg:inline">{{ currentStep.description }}</span>
				</template>
				<template v-else>{{ licenseActionDescription ?? currentStep.description }}</template>
				</p>
				<p v-if="actionTarget" id="setup-tour-action-hint" class="text-sm text-white/75">
					點選內框中的項目可開啟頁面，回到首頁後可繼續導覽。
				</p>
				<p v-if="saveError" role="alert" class="form-error-text text-sm">{{ saveError }}</p>
				<div class="flex flex-wrap items-center justify-end gap-2 pt-1">
					<button
						v-if="currentIndex > 0"
						type="button"
						class="btn-secondary min-h-11"
						:disabled="isBusy"
						@click="goPrev"
					>
						上一步
					</button>
					<button
						type="button"
						:class="licenseActionDescription ? 'btn-secondary' : 'btn-primary'"
						class="min-h-11"
						:disabled="isBusy"
						@click="goNext"
					>
						{{ primaryLabel }}
					</button>
					<button
						v-if="licenseActionDescription"
						type="button"
						class="btn-primary min-h-11"
						:disabled="isBusy"
						@click="completeAndOpenLicense"
					>
						前往授權管理
					</button>
				</div>
			</div>
		</dialog>
	</Teleport>
</template>

<script setup lang="ts">
import { useLicense } from "~/composables/core/useLicense"
import { useSetupWizard } from "~/composables/core/useSetupWizard"
import { useSetupTourShell } from "~/composables/core/useSetupTourShell"
import { placeSetupTourBubble, type TourBubbleRect } from "~/utils/setupTourBubblePosition"
import { allowSetupTourTarget } from "~/utils/setupTourInteraction"

type SpotlightBox = TourBubbleRect & { borderRadius: string }

const {
	adminId,
	loadState,
	currentStep,
	currentIndex,
	progressLabel,
	isDialogOpen,
	isSaving,
	isNavigating,
	isBusy,
	showResume,
	pauseTour,
	resumeTour,
	saveError,
	finishTour,
	completeAndOpenLicense,
	goNext,
	goPrev,
} = useSetupWizard()
const { requestOpenMenu, clearMenuRequest, setTourUiActive } = useSetupTourShell()

const dialogRef = ref<HTMLDialogElement | null>(null)
const titleRef = ref<HTMLElement | null>(null)
const bubbleRef = ref<HTMLElement | null>(null)
const spotlight = ref<SpotlightBox | null>(null)
const focusedItem = ref<SpotlightBox | null>(null)
const actionTarget = shallowRef<HTMLElement | null>(null)
const bubblePos = ref({ top: 16, left: 16 })

const { license, isLoaded: isLicenseLoaded } = useLicense()
const licenseActionDescription = computed(() => {
	if (currentStep.value.id !== "tour.finish" || !isLicenseLoaded.value) return null
	if (license.value.expired) return "站台授權已到期。可前往授權管理查看授權狀態，或留在首頁。"
	if (license.value.features.length > 0) return null
	return "可前往授權管理啟用授權，開通站台功能，也可以先留在首頁。"
})

const primaryLabel = computed(() => {
	if (isSaving.value) return "儲存中…"
	if (isNavigating.value) return "開啟中…"
	if (currentIndex.value === 0) return "開始導覽"
	return currentStep.value.id === "tour.finish" ? "完成導覽" : "下一步"
})

const bubbleStyle = computed(() => ({
	top: `${bubblePos.value.top}px`,
	left: `${bubblePos.value.left}px`,
}))

const spotlightStyle = (box: SpotlightBox) => ({
	top: `${box.top}px`,
	left: `${box.left}px`,
	width: `${box.width}px`,
	height: `${box.height}px`,
	borderRadius: box.borderRadius,
})

const OPEN_MENU_ANCHORS = {
	overview: { trigger: "shell.overview", panel: "tour.panel.overview" },
	settings: { trigger: "shell.settings", panel: "tour.panel.settings" },
} as const

const resolveTarget = (id?: string | null) => {
	if (!id) return null
	const element = document.querySelector<HTMLElement>(`[data-tour-id="${id}"]`)
	if (!element?.getClientRects().length) return null
	const style = getComputedStyle(element)
	return style.visibility === "visible" && style.opacity !== "0" ? element : null
}

const measureSpotlight = (els: HTMLElement[], vw: number, vh: number, clip?: DOMRect) => {
	const rects = els
		.map((el) => el.getBoundingClientRect())
		.filter((rect) => rect.width > 0 && rect.height > 0)
	if (!rects.length) return null
	const left = Math.max(clip?.left ?? 0, 0, Math.floor(Math.min(...rects.map((r) => r.left))))
	const top = Math.max(clip?.top ?? 0, 0, Math.floor(Math.min(...rects.map((r) => r.top))))
	const right = Math.min(clip?.right ?? vw, vw, Math.ceil(Math.max(...rects.map((r) => r.right))))
	const bottom = Math.min(clip?.bottom ?? vh, vh, Math.ceil(Math.max(...rects.map((r) => r.bottom))))
	if (right <= left || bottom <= top) return null
	const radiusSource = els[els.length - 1]!
	return {
		top,
		left,
		width: right - left,
		height: bottom - top,
		borderRadius: getComputedStyle(radiusSource).borderRadius || "8px",
	}
}

const updateLayout = (scrollToTarget = false) => {
	if (!isDialogOpen.value || !bubbleRef.value) return
	const { clientWidth: vw, clientHeight: vh } = document.documentElement
	const step = currentStep.value
	const target = resolveTarget(step.targetId)
	const fallback = resolveTarget(step.fallbackTargetId)
	const anchors = step.openMenu ? OPEN_MENU_ANCHORS[step.openMenu] : null
	const trigger = anchors ? resolveTarget(anchors.trigger) : null
	const panel = anchors ? resolveTarget(anchors.panel) : null
	const targets = [trigger, panel ?? target ?? fallback].filter((el): el is HTMLElement => !!el)

	const scrollAnchor = target ?? trigger ?? fallback ?? panel
	if (scrollToTarget && scrollAnchor) {
		scrollAnchor.scrollIntoView({ block: "nearest", inline: "nearest", behavior: "instant" })
	}
	spotlight.value = measureSpotlight(targets, vw, vh)
	focusedItem.value = panel && target && target !== panel && panel.contains(target)
		? measureSpotlight([target], vw, vh, panel.getBoundingClientRect())
		: null

	actionTarget.value = focusedItem.value && target?.hasAttribute("data-tour-action") ? target : null

	bubblePos.value = placeSetupTourBubble({
		target: spotlight.value,
		focusedItem: focusedItem.value,
		bubbleW: bubbleRef.value.offsetWidth,
		bubbleH: bubbleRef.value.offsetHeight,
		vw,
		vh,
	})
}

const waitForStepTarget = async (step: typeof currentStep.value, signal: { active: boolean }) => {
	const anchor = step.openMenu ? OPEN_MENU_ANCHORS[step.openMenu].panel : step.targetId
	if (!anchor) return
	const deadline = performance.now() + 600
	do {
		await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()))
		if (resolveTarget(anchor) || resolveTarget(step.fallbackTargetId)) return
	} while (signal.active && performance.now() < deadline)
}

const route = useRoute()
watch(() => route.path, (path, previous) => {
	if (previous === "/" && path !== "/") pauseTour()
}, { flush: "sync" })
watch(isDialogOpen, setTourUiActive)

// 原生 modal 會讓對話框外的按鈕失效，可操作步驟改用非模態並限制焦點範圍。
watch([isDialogOpen, actionTarget], ([open, target], _, onCleanup) => {
	const dialog = dialogRef.value
	if (!dialog) return
	if (!open) {
		dialog.close()
		return
	}
	const modal = !target
	if (dialog.open && dialog.matches(":modal") !== modal) dialog.close()
	if (!dialog.open) {
		if (target) dialog.show()
		else dialog.showModal()
	}
	if (target) onCleanup(allowSetupTourTarget(dialog, target, () => void finishTour("skipped")))
	titleRef.value?.focus({ preventScroll: true })
	updateLayout()
}, { flush: "post" })

watch([isDialogOpen, currentStep], async ([open, step], [, previousStep], onCleanup) => {
	if (!open) {
		clearMenuRequest()
		spotlight.value = null
		focusedItem.value = null
		actionTarget.value = null
		return
	}

	const signal = { active: true }
	onCleanup(() => {
		signal.active = false
	})

	focusedItem.value = null
	actionTarget.value = null
	if (!step.openMenu || step.openMenu !== previousStep?.openMenu) spotlight.value = null
	if (step.openMenu) requestOpenMenu(step.openMenu)
	else clearMenuRequest()

	await nextTick()
	if (!signal.active) return
	titleRef.value?.focus({ preventScroll: true })

	// openMenu 步驟等面板進場再量，避免先打到 fallback 再跳到 panel
	await waitForStepTarget(step, signal)
	if (!signal.active) return
	updateLayout(true)

	const panel = step.openMenu && step.targetId
		? resolveTarget(OPEN_MENU_ANCHORS[step.openMenu].panel)
		: null
	if (panel) {
		const observer = new MutationObserver(() => updateLayout())
		observer.observe(panel, { childList: true, subtree: true, attributes: true, attributeFilter: ["data-tour-action"] })
		onCleanup(() => observer.disconnect())
	}
}, { flush: "post" })

const onViewportChange = () => updateLayout()

onMounted(() => {
	watch(adminId, (_, __, onCleanup) => {
		const controller = new AbortController()
		onCleanup(() => controller.abort())
		void loadState(controller.signal)
	}, { immediate: true })

	const observer = new ResizeObserver(onViewportChange)
	watch(bubbleRef, (bubble, _, onCleanup) => {
		if (!bubble) return
		observer.observe(bubble)
		onCleanup(() => observer.unobserve(bubble))
	})

	window.addEventListener("resize", onViewportChange)
	window.addEventListener("scroll", onViewportChange, { capture: true, passive: true })
})

onUnmounted(() => {
	window.removeEventListener("resize", onViewportChange)
	window.removeEventListener("scroll", onViewportChange, true)
	clearMenuRequest()
	setTourUiActive(false)
})
</script>

<style scoped>
.tour-dialog {
	position: fixed;
	inset: 0;
	width: 100%;
	height: 100%;
	max-width: none;
	max-height: none;
	margin: 0;
	padding: 0;
	overflow: hidden;
	background: transparent;
}

.tour-dialog--interactive {
	z-index: 10000;
	pointer-events: none;
}

.tour-dialog::backdrop {
	background: transparent;
}

.dialog-panel-bg {
	width: min(calc(100% - 2rem), 22rem);
	max-height: calc(100% - 2rem);
}

.tour-mask {
	background: rgb(0 0 0 / 0.65);
}

.tour-spotlight {
	box-shadow:
		0 0 0 2px rgb(110 231 183 / 0.95),
		0 0 0 100vmax rgb(0 0 0 / 0.65);
}

.tour-item-focus {
	box-shadow:
		inset 0 0 0 2px #0e7490,
		inset 0 0 0 3px rgb(255 255 255 / 0.9);
}
</style>
