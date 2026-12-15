<template>
	<ConfirmDialog v-model="open" v-bind="FORM_UNSAVED_CLOSE_CONFIRM" confirm-text="捨棄"
		cancel-text="繼續編輯" @confirm="finish(true)" @cancel="finish(false)" />
</template>

<script setup lang="ts">
import { onBeforeRouteLeave } from "vue-router"
import ConfirmDialog from "~/components/common/ConfirmDialog.vue"
import { FORM_UNSAVED_CLOSE_CONFIRM } from "~/utils/formDialog"

const props = defineProps<{ dirty: boolean; saving?: boolean }>()
const emit = defineEmits<{ close: [] }>()
const open = ref(false)
let resolveLeave: ((allow: boolean) => void) | undefined
let closingDialog = false

const finish = (allow: boolean) => {
	if (allow && closingDialog) emit("close")
	closingDialog = false
	resolveLeave?.(allow)
	resolveLeave = undefined
	open.value = false
}

const requestClose = () => {
	if (props.saving || open.value) return
	if (!props.dirty) {
		emit("close")
		return
	}
	closingDialog = true
	open.value = true
}

defineExpose({ requestClose })

onBeforeRouteLeave(() => {
	if (props.saving) return false
	if (!props.dirty) return true
	finish(false)
	open.value = true
	return new Promise<boolean>((resolve) => { resolveLeave = resolve })
})

const warnBeforeUnload = (event: BeforeUnloadEvent) => {
	if (!props.dirty && !props.saving) return
	event.preventDefault()
	event.returnValue = true
}

onMounted(() => window.addEventListener("beforeunload", warnBeforeUnload))
onBeforeUnmount(() => {
	finish(false)
	window.removeEventListener("beforeunload", warnBeforeUnload)
})
</script>
