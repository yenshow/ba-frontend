<template>
	<div ref="dropdownRef" class="filter-dropdown relative w-full min-w-0">
		<div class="flex min-w-0 items-center gap-2">
			<button
				ref="triggerRef"
				type="button"
				:disabled="disabled"
				:aria-expanded="showDropdown"
				:aria-controls="showDropdown ? menuId : undefined"
				:class="['select-filter flex min-w-0 flex-1 items-center gap-2 disabled:cursor-not-allowed disabled:opacity-50', textSize]"
				@click="toggleDropdown"
				@keydown.down.prevent="openFromKeyboard"
				@keydown.esc="closeFromKeyboard"
			>
				<span class="min-w-0 flex-1 truncate text-center">{{ displayValue }}</span>
				<svg class="h-5 w-5 shrink-0 text-white/70" aria-hidden="true" fill="none" stroke="currentColor" viewBox="0 0 24 24">
					<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 9l-7 7-7-7" />
				</svg>
			</button>
		</div>

		<!-- 下拉選單（使用 Teleport 避免被容器裁剪） -->
		<Teleport to="body">
			<Transition name="fade">
				<div
					v-if="showDropdown"
					ref="dropdownMenuRef"
					:id="menuId"
					@keydown.esc="closeFromKeyboard"
					class="fixed z-[9999] flex flex-col overflow-hidden rounded-lg border border-white/20 bg-slate-800 shadow-lg"
					:style="dropdownStyle"
				>
					<div class="show-scrollbar min-h-0 flex-1 overflow-y-auto p-2">
						<div class="space-y-1">
							<button
								v-for="option in options"
								:key="option.value"
								type="button"
								:aria-current="isSelected(option.value) ? true : undefined"
								@click="selectOption(option.value)"
								:class="[
									'w-full whitespace-nowrap rounded px-3 py-2 text-center text-white transition-colors',
									textSize,
									isSelected(option.value) ? 'bg-blue-500/80 text-white' : 'hover:bg-white/10'
								]"
							>
								{{ option.label }}
							</button>
						</div>
						<slot name="custom-content" />
					</div>
				</div>
			</Transition>
		</Teleport>
	</div>
</template>

<script setup lang="ts">
interface FilterOption {
	value: string;
	label: string;
}

interface Props {
	modelValue: string
	options: FilterOption[]
	placeholder?: string
	textSize?: string
	disabled?: boolean
}

const props = withDefaults(defineProps<Props>(), {
	placeholder: "請選擇",
	textSize: "text-base"
});

const emit = defineEmits<{
	"update:modelValue": [value: string];
}>();

const menuId = useId()
const triggerRef = ref<HTMLButtonElement | null>(null)
const showDropdown = ref(false);
const dropdownRef = ref<HTMLElement | null>(null);
const dropdownMenuRef = ref<HTMLElement | null>(null);
const positionTick = ref(0)

// 計算下拉選單位置
const dropdownStyle = computed(() => {
	positionTick.value
	if (!dropdownRef.value || !showDropdown.value) {
		return {};
	}

	const rect = dropdownRef.value.getBoundingClientRect()
	const gap = 8
	const maxMenu = 240
	const spaceBelow = window.innerHeight - rect.bottom - gap
	const spaceAbove = rect.top - gap
	const openUp = spaceBelow < maxMenu && spaceAbove > spaceBelow
	const available = Math.max(120, Math.min(maxMenu, openUp ? spaceAbove : spaceBelow))

	return {
		top: openUp ? "auto" : `${rect.bottom + gap}px`,
		bottom: openUp ? `${window.innerHeight - rect.top + gap}px` : "auto",
		left: `${rect.left}px`,
		width: `${rect.width}px`,
		maxHeight: `${available}px`,
	}
})

// 切換下拉選單
const openFromKeyboard = async () => {
	if (props.disabled) return
	showDropdown.value = true
	await nextTick()
	const option = dropdownMenuRef.value?.querySelector<HTMLElement>('[aria-current="true"]')
		?? dropdownMenuRef.value?.querySelector<HTMLElement>("button")
	option?.focus()
}

const toggleDropdown = (event: MouseEvent) => {
	if (props.disabled) return
	if (showDropdown.value) showDropdown.value = false
	else if (event.detail === 0) void openFromKeyboard()
	else showDropdown.value = true
}

const closeFromKeyboard = (event: KeyboardEvent) => {
	if (!showDropdown.value) return
	event.stopPropagation()
	showDropdown.value = false
	triggerRef.value?.focus()
}

watch(() => props.disabled, (disabled) => {
	if (disabled) showDropdown.value = false
})

// 檢查選項是否被選中
const isSelected = (value: string): boolean => {
	// 處理空值比較
	if (
		(props.modelValue === "" || props.modelValue === null || props.modelValue === undefined) &&
		(value === "" || value === null || value === undefined)
	) {
		return true;
	}
	return props.modelValue === value;
};

// 計算顯示值
const displayValue = computed(() => {
	const selectedOption = props.options.find(opt => isSelected(opt.value))
	return selectedOption?.label || props.placeholder
})

// 選擇選項
const selectOption = (value: string) => {
	if (props.disabled) return
	emit("update:modelValue", value)
	showDropdown.value = false
	triggerRef.value?.focus()
}

// 點擊外部關閉下拉選單
const handleClickOutside = (event: MouseEvent) => {
	const target = event.target as HTMLElement;
	if (
		showDropdown.value &&
		!dropdownRef.value?.contains(target) &&
		!dropdownMenuRef.value?.contains(target)
	) {
		showDropdown.value = false;
	}
};

// 監聽滾動和調整大小，更新位置
const updatePosition = () => {
	if (showDropdown.value) positionTick.value += 1
}

onMounted(() => {
	document.addEventListener("click", handleClickOutside);
	window.addEventListener("scroll", updatePosition, true);
	window.addEventListener("resize", updatePosition);
});

onBeforeUnmount(() => {
	document.removeEventListener("click", handleClickOutside);
	window.removeEventListener("scroll", updatePosition, true);
	window.removeEventListener("resize", updatePosition);
});
</script>
