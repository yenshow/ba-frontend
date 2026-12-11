<template>
	<header
		:class="[
			'w-full border-b-[12px] border-solid 2xl:border-b-[16px]',
		]"
		:style="{ backgroundColor: 'var(--header-bg)', borderBottomColor: headerBorderAccentColor }"
	>
		<div
			class="flex items-end justify-between h-[72px] px-4 pb-3 sm:px-8 lg:h-[88px] lg:px-12 2xl:h-[96px] 2xl:px-16 2xl:pb-4"
		>
			<!-- Logo -->
			<div class="h-[48px] flex-shrink-0 lg:h-[64px] 2xl:h-[72px]">
				<img
					src="/layout/yenshow-logo.svg"
					alt="YENSHOW"
					:class="['h-full object-contain', isDark ? 'logo-svg-dark' : 'logo-svg-light']"
				/>
			</div>

			<!-- System Title（模組名稱 + public/system 圖示） -->
			<div class="flex min-w-0 flex-1 justify-center px-2 lg:px-0">
				<div
					v-if="currentModule"
					class="system-title max-w-full"
					:class="{ 'system-title--dark-ink': systemTitleChrome?.useDarkInk }"
					:style="systemTitleChrome?.style"
				>
					<NuxtImg
						:src="`/system/${currentModule.icon}.png`"
						:alt="currentModule.name"
						class="system-title-module-icon h-8 w-8 flex-shrink-0 object-contain sm:h-10 sm:w-10 2xl:h-11 2xl:w-11"
					/>
					<span
						class="truncate text-lg font-semibold tracking-[4px] sm:text-2xl sm:tracking-[6px] lg:text-3xl lg:tracking-[8px] 2xl:text-4xl 2xl:tracking-[16px]"
					>
						{{ currentModule.name }}
					</span>
				</div>
			</div>

			<!-- Mobile nav toggle -->
			<div class="flex items-center lg:hidden">
				<button
					type="button"
					class="icon-button"
					:aria-expanded="isMobileNavOpen"
					aria-label="開啟導覽選單"
					data-tour-id="shell.mobile-menu"
					@click.stop="toggleMobileNav"
				>
					<svg
						class="h-10 w-10"
						:class="isDark ? 'text-white' : 'text-gray-800'"
						fill="none"
						stroke="currentColor"
						viewBox="0 0 24 24"
						aria-hidden="true"
					>
						<path
							stroke-linecap="round"
							stroke-linejoin="round"
							stroke-width="2"
							d="M4 6h16M4 12h16M4 18h16"
						/>
					</svg>
				</button>
			</div>

			<!-- Right Icons：由左至右 1.警示紀錄 2.系統總覽 | 3.系統設定 4.首頁 -->
			<div class="contents lg:flex lg:items-center lg:space-x-6 2xl:space-x-8">
				<!-- 1. 警示紀錄 -->
				<button
					data-tour-id="shell.alerts"
					:class="['icon-button max-lg:!hidden relative', { 'icon-button-active': isAlertLogActive }]"
				>
					<NuxtLink to="/core/alert-log">
						<NuxtImg
							:src="isDark ? '/layout/alert-logo-white.png' : '/layout/alert-log.png'"
							alt="警示紀錄"
							class="h-12 w-12 2xl:h-14 2xl:w-14"
						/>
						<!-- 未解決警報數量徽章 -->
						<span
							v-if="unresolvedAlertCount > 0"
							class="absolute -right-1 -top-1 flex h-6 w-6 items-center justify-center rounded-full bg-red-500 text-sm font-bold text-white 2xl:h-7 2xl:w-7 2xl:text-base"
						>
							{{ unresolvedAlertCount > 99 ? "99+" : unresolvedAlertCount }}
						</span>
					</NuxtLink>
				</button>
				<!-- 2. 系統總覽 -->
				<div class="contents lg:relative lg:flex lg:items-center" ref="moreMenuRef">
					<button
						data-tour-id="shell.overview"
						@click.stop="toggleMoreMenu"
						:class="['icon-button max-lg:!hidden', { 'icon-button-active': isMoreMenuOpen }]"
						aria-label="系統總覽"
					>
						<img
							src="/layout/more-functions.svg"
							alt="系統總覽"
							:class="['h-12 w-12 2xl:h-14 2xl:w-14', isDark ? 'icon-svg-dark' : 'icon-svg-light']"
						/>
					</button>
					<Transition
						:css="!tourUiActive"
						enter-active-class="transition ease-out duration-100"
						enter-from-class="transform opacity-0 scale-95"
						enter-to-class="transform opacity-100 scale-100"
						leave-active-class="transition ease-in duration-75"
						leave-from-class="transform opacity-100 scale-100"
						leave-to-class="transform opacity-0 scale-95"
					>
						<div
							v-if="isMoreMenuOpen"
							data-tour-id="tour.panel.overview"
							@click.stop
							:class="[
								'absolute right-0 top-full z-50 mt-2 flex max-h-[min(540px,calc(100dvh-7rem))] w-48 flex-col overflow-hidden rounded-lg border border-gray-200 bg-white py-2 max-lg:fixed max-lg:inset-x-4 max-lg:top-20 max-lg:max-h-[min(70vh,540px)] max-lg:w-auto 2xl:max-h-[min(600px,calc(100dvh-8rem))]',
								tourUiActive ? 'shadow-none' : 'shadow-lg',
							]"
						>
							<div class="show-scrollbar flex-1 overflow-y-auto">
								<template
									v-for="categoryGroup in centralOverviewCategoryGroups"
									:key="categoryGroup.category"
								>
									<div>
										<p
											class="px-4 py-2 text-sm font-medium 2xl:text-base opacity-80"
											:style="getMoreMenuCategoryLabelStyle(categoryGroup.category)"
										>
											{{ categoryGroup.label }}
										</p>
										<ul class="space-y-0.5">
											<li v-for="module in categoryGroup.modules" :key="module.id">
												<!-- 有路由且已授權：可點擊導向 -->
												<NuxtLink
													v-if="module.route && !isModuleLocked(module)"
													:to="module.route"
													:data-tour-action="accessGate.canAccessModule(module) ? '' : undefined"
													@click.capture="activateTourLink($event, module.route)"
													:data-tour-id="
														module.route === '/core/device'
															? 'home.devices'
															: module.route === '/core/personnel'
																? 'home.personnel'
																: undefined
													"
													@click="closeMoreMenu"
													class="flex items-center gap-3 px-4 py-2 transition-colors hover:bg-gray-100"
												>
													<div class="flex h-8 w-8 flex-shrink-0 items-center justify-center">
														<NuxtImg
															:src="`/system/${module.icon}.png`"
															:alt="module.name"
															class="icon-dark h-8 w-8 object-contain"
														/>
													</div>
													<span class="text-sm text-gray-700 2xl:text-base">{{ module.name }}</span>
												</NuxtLink>
												<!-- 有路由但未授權：顯示鎖頭、點擊僅 toast -->
												<button
													v-else-if="module.route && isModuleLocked(module)"
													type="button"
													:data-tour-id="
														module.route === '/core/device'
															? 'home.devices'
															: module.route === '/core/personnel'
																? 'home.personnel'
																: undefined
													"
													class="flex w-full cursor-not-allowed items-center gap-3 px-4 py-2 text-left opacity-60 transition-colors hover:bg-gray-50"
													@click="handleModuleClick(module)"
													:aria-label="`${module.name}（未授權）`"
												>
													<div
														class="relative flex h-8 w-8 flex-shrink-0 items-center justify-center"
													>
														<NuxtImg
															:src="`/system/${module.icon}.png`"
															:alt="module.name"
															class="icon-dark h-8 w-8 object-contain"
														/>
														<span
															class="absolute -right-1 -top-1 flex h-4 w-4 items-center justify-center rounded-full bg-gray-300"
														>
															<CommonLicenseLockIcon class="h-3 w-3 text-gray-600" />
														</span>
													</div>
													<span class="text-sm text-gray-500 2xl:text-base">{{ module.name }}</span>
												</button>
											</li>
										</ul>
									</div>
								</template>
							</div>
						</div>
					</Transition>
				</div>
				<!-- 分隔線 -->
				<div class="hidden h-12 w-[2px] lg:block 2xl:h-14" :class="isDark ? 'bg-white/30' : 'bg-black/30'"></div>

				<!-- 3. 系統設定 -->
				<div class="contents lg:relative lg:flex lg:items-center" ref="userMenuRef">
					<button
						data-tour-id="shell.settings"
						@click.stop="toggleUserMenu"
						:class="['icon-button max-lg:!hidden', { 'icon-button-active': isUserMenuOpen }]"
						aria-label="系統設定"
					>
						<img
							src="/layout/setting.svg"
							alt="系統設定"
							:class="['h-12 w-12 2xl:h-14 2xl:w-14', isDark ? 'icon-svg-dark' : 'icon-svg-light']"
						/>
					</button>

					<!-- Dropdown Menu：使用者資訊區、用戶管理、登入登出 -->
					<Transition
						:css="!tourUiActive"
						enter-active-class="transition ease-out duration-100"
						enter-from-class="transform opacity-0 scale-95"
						enter-to-class="transform opacity-100 scale-100"
						leave-active-class="transition ease-in duration-75"
						leave-from-class="transform opacity-100 scale-100"
						leave-to-class="transform opacity-0 scale-95"
					>
						<div
							v-if="isUserMenuOpen"
							data-tour-id="tour.panel.settings"
							@click.stop
							:class="[
								'absolute right-0 top-full z-50 mt-2 max-h-[calc(100dvh-7rem)] w-52 overflow-y-auto rounded-lg border border-gray-200 bg-white py-2 max-lg:fixed max-lg:inset-x-4 max-lg:top-20 max-lg:max-h-[calc(100dvh-6rem)] max-lg:w-auto',
								tourUiActive ? 'shadow-none' : 'shadow-lg',
							]"
						>
							<!-- 使用者資訊區 -->
							<div class="flex justify-around border-b border-gray-100 py-2">
								<p class="text-base font-semibold text-gray-700 2xl:text-lg">
									{{ userInfo.name }}
								</p>
								<p class="text-sm text-gray-500 2xl:text-base">
									{{ userInfo.role }}
								</p>
							</div>

							<div class="py-1">
								<template
									v-for="(group, groupIndex) in systemSettingsSections"
									:key="group.section"
								>
									<p
										v-if="group.section !== 'session' && systemSettingsSectionLabels[group.section]"
										class="px-4 pt-2 text-xs font-medium uppercase tracking-wide text-gray-400 2xl:text-sm"
									>
										{{ systemSettingsSectionLabels[group.section] }}
									</p>
									<template v-for="item in group.items" :key="item.id">
										<NuxtLink
											v-if="item.kind === 'route' && item.route"
											:to="item.route"
											data-tour-action
											@click.capture="activateTourLink($event, item.route)"
											:data-tour-id="
												item.id === 'license'
													? 'settings.license'
													: item.id === 'users'
														? 'settings.users'
														: undefined
											"
											@click="closeUserMenu"
											class="flex items-center gap-3 px-4 py-2 text-sm text-gray-700 transition-colors hover:bg-gray-100 2xl:text-base"
										>
											<svg
												v-if="SYSTEM_SETTINGS_ICON_D[item.id]"
												class="h-8 w-8 flex-shrink-0 text-gray-400"
												fill="none"
												stroke="currentColor"
												viewBox="0 0 24 24"
												aria-hidden="true"
											>
												<path
													stroke-linecap="round"
													stroke-linejoin="round"
													stroke-width="2"
													:d="SYSTEM_SETTINGS_ICON_D[item.id]"
												/>
											</svg>
											{{ item.label }}
										</NuxtLink>
										<button
											v-else-if="item.kind === 'action' && item.id === 'reopen-setup-tour'"
											type="button"
											class="flex w-full items-center gap-3 px-4 py-2 text-left text-sm text-gray-700 transition-colors hover:bg-gray-100 disabled:cursor-not-allowed disabled:opacity-50 2xl:text-base"
											:disabled="isReopeningSetupTour"
											:aria-label="item.label"
											@click="handleReopenSetupTour"
										>
											<svg
												class="h-8 w-8 flex-shrink-0 text-gray-400"
												fill="none"
												stroke="currentColor"
												viewBox="0 0 24 24"
												aria-hidden="true"
											>
												<path
													stroke-linecap="round"
													stroke-linejoin="round"
													stroke-width="2"
													:d="SYSTEM_SETTINGS_ICON_D[item.id]"
												/>
											</svg>
											{{ isReopeningSetupTour ? "開啟中..." : item.label }}
										</button>
										<a
											v-else-if="item.kind === 'theme'"
											href="#"
											@click.prevent="handleMenuItemClick('theme')"
											class="flex items-center gap-3 px-4 py-2 text-sm text-gray-700 transition-colors hover:bg-gray-100 2xl:text-base"
										>
											<svg
												class="h-8 w-8 flex-shrink-0 text-gray-400"
												fill="none"
												stroke="currentColor"
												viewBox="0 0 24 24"
												aria-hidden="true"
											>
												<path
													stroke-linecap="round"
													stroke-linejoin="round"
													stroke-width="2"
													:d="theme === 'light' ? SYSTEM_SETTINGS_ICON_D.moon : SYSTEM_SETTINGS_ICON_D.sun"
												/>
											</svg>
											{{ theme === "light" ? "黑暗模式" : "明亮模式" }}
										</a>
										<a
											v-else-if="item.kind === 'logout'"
											href="#"
											@click.prevent="handleMenuItemClick('logout')"
											:class="[
												'flex items-center gap-3 px-4 py-2 text-sm text-red-600 transition-colors hover:bg-red-50 2xl:text-base',
												groupIndex > 0 ? 'mt-1 border-t border-gray-100' : '',
											]"
										>
											<svg
												class="h-8 w-8 flex-shrink-0 text-red-400"
												fill="none"
												stroke="currentColor"
												viewBox="0 0 24 24"
												aria-hidden="true"
											>
												<path
													stroke-linecap="round"
													stroke-linejoin="round"
													stroke-width="2"
													d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1"
												/>
											</svg>
											{{ item.label }}
										</a>
									</template>
								</template>
							</div>
						</div>
					</Transition>
				</div>

				<!-- 4. 首頁 -->
				<button class="icon-button max-lg:!hidden" aria-label="首頁">
					<NuxtLink to="/">
						<img
							src="/layout/home.svg"
							alt="首頁"
							:class="['h-12 w-12 2xl:h-14 2xl:w-14', isDark ? 'icon-svg-dark' : 'icon-svg-light']"
						/>
					</NuxtLink>
				</button>
			</div>
		</div>

		<!-- Mobile nav drawer -->
		<Transition
			enter-active-class="transition ease-out duration-150"
			enter-from-class="opacity-0 -translate-y-2"
			enter-to-class="opacity-100 translate-y-0"
			leave-active-class="transition ease-in duration-100"
			leave-from-class="opacity-100 translate-y-0"
			leave-to-class="opacity-0 -translate-y-2"
		>
			<div
				v-if="isMobileNavOpen"
				class="border-t border-white/20 bg-white/95 px-4 py-3 shadow-lg backdrop-blur-sm lg:hidden"
				:class="isDark ? 'bg-[#003B45]/95' : 'bg-white/95'"
			>
				<nav class="flex flex-col gap-1" aria-label="行動導覽">
					<NuxtLink
						to="/core/alert-log"
						class="flex items-center gap-3 rounded-lg px-3 py-2.5 text-base text-gray-800 transition-colors hover:bg-black/5"
						:class="isDark ? 'text-white hover:bg-white/10' : ''"
						@click="closeMobileNav"
					>
						<NuxtImg
							:src="isDark ? '/layout/alert-logo-white.png' : '/layout/alert-log.png'"
							alt=""
							class="h-8 w-8"
							aria-hidden="true"
						/>
						<span>警示紀錄</span>
						<span
							v-if="unresolvedAlertCount > 0"
							class="ml-auto rounded-full bg-red-500 px-2 py-0.5 text-xs font-bold text-white"
						>
							{{ unresolvedAlertCount > 99 ? "99+" : unresolvedAlertCount }}
						</span>
					</NuxtLink>
					<button
						type="button"
						class="flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-base transition-colors hover:bg-black/5"
						:class="isDark ? 'text-white hover:bg-white/10' : 'text-gray-800'"
						@click.stop="handleMobileMoreMenu"
					>
						<img
							src="/layout/more-functions.svg"
							alt=""
							class="h-8 w-8"
							:class="isDark ? 'icon-svg-dark' : 'icon-svg-light'"
							aria-hidden="true"
						/>
						<span>系統總覽</span>
					</button>
					<button
						type="button"
						class="flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-base transition-colors hover:bg-black/5"
						:class="isDark ? 'text-white hover:bg-white/10' : 'text-gray-800'"
						@click.stop="handleMobileUserMenu"
					>
						<img
							src="/layout/setting.svg"
							alt=""
							class="h-8 w-8"
							:class="isDark ? 'icon-svg-dark' : 'icon-svg-light'"
							aria-hidden="true"
						/>
						<span>系統設定</span>
					</button>
					<button
						v-if="tourMenuItem"
						type="button"
						class="flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-base transition-colors"
						:class="isDark ? 'text-white hover:bg-white/10' : 'text-gray-800 hover:bg-black/5'"
						:disabled="isReopeningSetupTour"
						@click.stop="handleReopenSetupTour"
					>
						<svg
							class="h-8 w-8 flex-shrink-0 text-gray-400"
							fill="none"
							stroke="currentColor"
							viewBox="0 0 24 24"
							aria-hidden="true"
						>
							<path
								stroke-linecap="round"
								stroke-linejoin="round"
								stroke-width="2"
								:d="SYSTEM_SETTINGS_ICON_D[tourMenuItem.id]"
							/>
						</svg>
						{{ tourMenuItem.label }}
					</button>
					<NuxtLink
						to="/"
						class="flex items-center gap-3 rounded-lg px-3 py-2.5 text-base transition-colors hover:bg-black/5"
						:class="isDark ? 'text-white hover:bg-white/10' : 'text-gray-800'"
						@click="closeMobileNav"
					>
						<img
							src="/layout/home.svg"
							alt=""
							class="h-8 w-8"
							:class="isDark ? 'icon-svg-dark' : 'icon-svg-light'"
							aria-hidden="true"
						/>
						<span>首頁</span>
					</NuxtLink>
				</nav>
			</div>
		</Transition>
	</header>
</template>

<script setup lang="ts">
import { useAlertMonitor } from "~/composables/monitoring/useAlertMonitor"
import { useAuth } from "~/composables/core/useAuth"
import { getUserRoleLabel } from "~/utils/userRoleLabels"
import { useAccessGate } from "~/composables/core/useAccessGate"
import { useToast } from "~/composables/core/useToast"
import { useTheme } from "~/composables/core/useTheme"
import { MSG_PERMISSION_LOCKED } from "~/utils/apiError"
import type { SystemModule } from "~/types/system"
import { useModuleRegistry } from "~/composables/core/useModuleRegistry"
import { useAppShellNavigation } from "~/composables/core/useAppShellNavigation"
import { useSetupTourShell } from "~/composables/core/useSetupTourShell"
import { useSetupWizard } from "~/composables/core/useSetupWizard"
import { resolveCentralShellCategory, type CentralShellCategory } from "~/config/centralModuleShell"
import {
	SYSTEM_SETTINGS_ICON_D,
	SYSTEM_SETTINGS_SECTION_LABELS,
} from "~/utils/appShellNavigationUtils"

const parseHexRgb = (hex: string) => {
	const raw = hex.replace("#", "")
	const full =
		raw.length === 3
			? raw
					.split("")
					.map((c) => c + c)
					.join("")
			: raw
	return {
		r: Number.parseInt(full.slice(0, 2), 16),
		g: Number.parseInt(full.slice(2, 4), 16),
		b: Number.parseInt(full.slice(4, 6), 16),
	}
}

const hexToRgba = (hex: string, alpha: number) => {
	const { r, g, b } = parseHexRgb(hex)
	return `rgba(${r},${g},${b},${alpha})`
}

/** sRGB 相對亮度（WCAG），用於淺／深底對比 */
const hexRelativeLuminance = (hex: string) => {
	const { r, g, b } = parseHexRgb(hex)
	const lin = (c: number) => {
		const x = c / 255
		return x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4)
	}
	return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b)
}

// 用戶選單狀態
const isUserMenuOpen = ref(false)
const userMenuRef = ref<HTMLElement | null>(null)

// 系統總覽選單狀態
const isMoreMenuOpen = ref(false)
const moreMenuRef = ref<HTMLElement | null>(null)

// 行動版導覽
const isMobileNavOpen = ref(false)

const closeMobileNav = () => {
	isMobileNavOpen.value = false
}

const toggleMobileNav = () => {
	isMobileNavOpen.value = !isMobileNavOpen.value
	if (isMobileNavOpen.value) {
		closeUserMenu()
		closeMoreMenu()
	}
}

const handleMobileMoreMenu = () => {
	closeMobileNav()
	toggleMoreMenu()
}

const handleMobileUserMenu = () => {
	closeMobileNav()
	toggleUserMenu()
}

// 認證狀態
const { user, logout: authLogout } = useAuth()
const { centralOverviewCategoryGroups, moduleCategoryAccentHex, systemSettingsSections } =
	useAppShellNavigation()
const tourMenuItem = computed(() =>
	systemSettingsSections.value.flatMap((section) => section.items)
		.find((item) => item.id === "reopen-setup-tour"),
)
const { requestedMenu, tourUiActive } = useSetupTourShell()
const { reopenWizard, navigateFromTour } = useSetupWizard()
const activateTourLink = (event: MouseEvent, path: string) => {
	if (!tourUiActive.value) return
	event.preventDefault()
	event.stopImmediatePropagation()
	void navigateFromTour(path)
}
const isReopeningSetupTour = ref(false)
const systemSettingsSectionLabels = SYSTEM_SETTINGS_SECTION_LABELS
const accessGate = useAccessGate()
const toast = useToast()

const isModuleLocked = (module: SystemModule) => accessGate.isModuleLocked(module)

const handleModuleClick = async (module: SystemModule) => {
	await accessGate.ensureAccessReady()
	if (!accessGate.canAccessModule(module)) {
		toast.warning(MSG_PERMISSION_LOCKED)
		closeMoreMenu()
		return
	}
	closeMoreMenu()
}

const userInfo = computed(() => ({
	name: user.value?.username || "",
	role: user.value?.role
		? getUserRoleLabel(user.value.role, user.value.username)
		: "",
}))

const route = useRoute()
const systemModulesApi = useModuleRegistry()

const currentModule = computed(() => systemModulesApi.getUiModuleByRoute(route.path))

const defaultHeaderBorderAccent = { dark: "#007878", light: "#00BAC2" } as const

const moduleAccentHex = computed(() => {
	const m = currentModule.value
	if (!m) return null
	const shellCategory = resolveCentralShellCategory(m.route, m)
	return moduleCategoryAccentHex[shellCategory]
})

const { theme, isDark, toggleTheme } = useTheme()

const headerBorderAccentColor = computed(
	() =>
		moduleAccentHex.value ??
		(isDark.value ? defaultHeaderBorderAccent.dark : defaultHeaderBorderAccent.light)
)

/** System Title 背景／陰影與淺色底用深字 */
const systemTitleChrome = computed(() => {
	const hex = moduleAccentHex.value
	if (!hex) {
		return null
	}
	return {
		style: {
			background: hexToRgba(hex, 0.88),
			boxShadow: `0 0 22px ${hexToRgba(hex, 0.42)}, inset 0 0 18px rgba(255, 255, 255, 0.08)`,
		},
		useDarkInk: hexRelativeLuminance(hex) > 0.55,
	}
})

const getMoreMenuCategoryLabelStyle = (category: CentralShellCategory) => {
	const hex = moduleCategoryAccentHex[category]
	return {
		backgroundColor: hex,
		color: hexRelativeLuminance(hex) > 0.55 ? "#1a1a1a" : "#ffffff",
	}
}

// Active 狀態判斷
const isAlertLogActive = computed(() => route.path === "/core/alert-log")

// 未解決警報數量（僅消費 useAlertMonitor 的 ref，生命週期由 default.vue 管理）
const { unresolvedAlertCount, loadUnresolvedAlertCount } = useAlertMonitor()

const closeUserMenu = () => {
	isUserMenuOpen.value = false
}

const closeMoreMenu = () => {
	isMoreMenuOpen.value = false
}

// 切換用戶選單
const toggleUserMenu = () => {
	isUserMenuOpen.value = !isUserMenuOpen.value
	if (isUserMenuOpen.value) {
		closeMoreMenu()
	}
}

const toggleMoreMenu = () => {
	isMoreMenuOpen.value = !isMoreMenuOpen.value
	if (isMoreMenuOpen.value) {
		closeUserMenu()
	}
}

const handleReopenSetupTour = async () => {
	if (isReopeningSetupTour.value) return
	isReopeningSetupTour.value = true
	try {
		closeUserMenu()
		closeMoreMenu()
		closeMobileNav()
		await reopenWizard()
	} finally {
		isReopeningSetupTour.value = false
	}
}

// 處理選單項目點擊
const handleMenuItemClick = (action: string) => {
	switch (action) {
		case "theme":
			toggleTheme()
			break
		case "logout":
			handleLogout()
			break
	}
	closeUserMenu()
	closeMoreMenu()
}

// 處理登出
const handleLogout = async () => {
	await authLogout()
	await navigateTo("/login")
}

// 點擊外部關閉選單（平台導覽要求開著選單時不關）
const handleClickOutside = (event: MouseEvent) => {
	if (requestedMenu.value !== "none") return
	const target = event.target as Node
	if (userMenuRef.value && !userMenuRef.value.contains(target)) {
		closeUserMenu()
	}
	if (moreMenuRef.value && !moreMenuRef.value.contains(target)) {
		closeMoreMenu()
	}
	if (isMobileNavOpen.value) {
		const header = (event.target as HTMLElement)?.closest("header")
		if (!header) {
			closeMobileNav()
		}
	}
}

// 監聽點擊事件
onMounted(() => {
	document.addEventListener("click", handleClickOutside)
})

onUnmounted(() => {
	document.removeEventListener("click", handleClickOutside)
})

watch(
	requestedMenu,
	(menu) => {
		if (menu === "none") {
			closeUserMenu()
			closeMoreMenu()
			return
		}
		if (menu === "overview") {
			isMoreMenuOpen.value = true
			isUserMenuOpen.value = false
			isMobileNavOpen.value = false
		} else if (menu === "settings") {
			isUserMenuOpen.value = true
			isMoreMenuOpen.value = false
			isMobileNavOpen.value = false
		}
	},
	{ immediate: true },
)

watch(
	() => route.path,
	() => {
		if (requestedMenu.value === "none") {
			closeUserMenu()
			closeMoreMenu()
			closeMobileNav()
		}
		// 當路由變化到警示紀錄頁面時，更新數量
		if (route.path === "/core/alert-log") {
			void loadUnresolvedAlertCount()
		}
	}
)
</script>

<style scoped>
.system-title {
	position: relative;
	display: inline-flex;
	align-items: center;
	gap: 0.75rem;
	padding: 0.5rem 1.25rem;
	clip-path: polygon(
		22px 0,
		calc(100% - 22px) 0,
		100% 50%,
		calc(100% - 22px) 100%,
		22px 100%,
		0 50%
	);
	overflow: hidden;
	color: #ffffff;
}

@media (min-width: 1024px) {
	.system-title {
		padding: 0.75rem 2.6rem;
	}
}

/* 淺色分類底：深字＋深色圖示 */
.system-title--dark-ink {
	color: #1a1a1a;
}

/* 與選單相同來源之 PNG；深底用反白、淺底用實色 */
.system-title-module-icon {
	filter: brightness(0) invert(1);
}

.system-title--dark-ink .system-title-module-icon {
	filter: brightness(0) opacity(0.88);
}

.system-title::before {
	content: "";
	position: absolute;
	inset: 4px;
	clip-path: inherit;
	opacity: 0.45;
}

.icon-button {
	transition: all 0.2s ease;
	opacity: 0.8;
	border-radius: 8px;
	padding: 4px;
}

.icon-button:hover {
	opacity: 1;
}

.icon-button-active {
	opacity: 1;
	box-shadow:
		0 4px 12px rgba(0, 0, 0, 0.15),
		0 2px 4px rgba(0, 0, 0, 0.1);
}

.icon-dark {
	filter: brightness(0.65);
}

.icon-svg-light {
	filter: none;
}

.icon-svg-dark {
	filter: brightness(0) invert(1);
}

.logo-svg-light {
	filter: none;
}

.logo-svg-dark {
	filter: brightness(0) invert(1);
}
</style>
