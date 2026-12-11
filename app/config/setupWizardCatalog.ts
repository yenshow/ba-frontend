/** YSOP（Central）平台導覽：右上 Header 殼層 → 系統總覽選單（分產品，勿整檔覆蓋 YSOS） */

export const SETUP_WIZARD_SETTINGS_KEY = "setup_wizard"
export const SETUP_WIZARD_VERSION = 2

export type SetupWizardStatus = "pending" | "skipped" | "completed"

export type SetupWizardState = {
	status: SetupWizardStatus
	version: number
	updatedAt?: string
	updatedBy?: number | null
}

export type SetupTourOpenMenu = "overview" | "settings"

export type SetupWizardStep = {
	id: string
	title: string
	description: string
	mobileDescription?: string
	/** 項目的 DOM `data-tour-id`；null 時由 openMenu 決定是否凸顯選單 */
	targetId: string | null
	fallbackTargetId?: string
	openMenu?: SetupTourOpenMenu
}

/** YSOP：右上角 Header 打點；設備／人員在「系統總覽」選單項 */
export const SETUP_WIZARD_TOUR_STEPS: readonly SetupWizardStep[] = [
	{
		id: "tour.intro",
		title: "認識智慧管理平台",
		description: "快速認識常用入口。之後可從「系統設定 → 平台導覽」重看。",
		mobileDescription: "快速認識常用入口。之後可從右上角「導覽選單 → 平台導覽」重看。",
		targetId: null,
	},
	{
		id: "shell.alerts",
		title: "警示紀錄",
		description: "從右上角查看現場警報。",
		mobileDescription: "從右上角「導覽選單 → 警示紀錄」查看現場警報。",
		targetId: "shell.alerts",
		fallbackTargetId: "shell.mobile-menu",
	},
	{
		id: "shell.settings",
		title: "系統設定",
		description: "右上角齒輪可開啟系統設定。",
		mobileDescription: "從右上角「導覽選單 → 系統設定」開啟設定面板。",
		targetId: null,
		openMenu: "settings",
	},
	{
		id: "settings.license",
		title: "授權管理",
		description: "啟用授權，或查看授權期限與可用功能。",
		targetId: "settings.license",
		openMenu: "settings",
	},
	{
		id: "settings.users",
		title: "用戶管理",
		description: "為現場同仁建立登入帳號與設定操作權限。",
		targetId: "settings.users",
		openMenu: "settings",
	},
	{
		id: "shell.overview",
		title: "系統總覽",
		description: "從右上角的系統總覽找到設備、人員與各系統入口。",
		mobileDescription: "從右上角「導覽選單 → 系統總覽」找到設備、人員與各系統入口。",
		targetId: null,
		openMenu: "overview",
	},
	{
		id: "home.devices",
		title: "設備管理",
		description: "新增設備或維護設備資料。",
		targetId: "home.devices",
		openMenu: "overview",
	},
	{
		id: "home.personnel",
		title: "人員管理",
		description: "建立門禁等功能使用的人員資料。",
		targetId: "home.personnel",
		openMenu: "overview",
	},
	{
		id: "tour.finish",
		title: "接下來可以做什麼",
		description: "在首頁查看現場概況，或從「系統總覽」開啟已授權的功能。",
		mobileDescription: "在首頁查看現場概況，或從「導覽選單 → 系統總覽」開啟已授權的功能。",
		targetId: null,
	},
]

export const parseSetupWizardState = (raw: unknown): SetupWizardState => {
	const fallback: SetupWizardState = {
		status: "pending",
		version: SETUP_WIZARD_VERSION,
	}
	if (raw == null) return fallback

	let parsed: unknown = raw
	if (typeof raw === "string") {
		const trimmed = raw.trim()
		if (!trimmed) return fallback
		try {
			parsed = JSON.parse(trimmed)
		} catch {
			return fallback
		}
	}
	if (!parsed || typeof parsed !== "object") return fallback

	const obj = parsed as Record<string, unknown>
	const status = obj.status
	if (status !== "pending" && status !== "skipped" && status !== "completed") {
		return fallback
	}
	const version =
		typeof obj.version === "number" && Number.isFinite(obj.version)
			? obj.version
			: SETUP_WIZARD_VERSION
	const updatedAt = typeof obj.updatedAt === "string" ? obj.updatedAt : undefined
	const updatedBy =
		typeof obj.updatedBy === "number"
			? obj.updatedBy
			: obj.updatedBy === null
				? null
				: undefined

	return { status, version, updatedAt, updatedBy }
}
