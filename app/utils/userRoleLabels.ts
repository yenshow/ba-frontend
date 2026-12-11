/** 與 useAuth.PLATFORM_ADMIN_USERNAME／createAdmin.js 對齊 */
const PLATFORM_ADMIN_USERNAME = "admin"
const PLATFORM_ADMIN_ROLE_LABEL = "最高管理員"

/** UI 層級：最高管理員 → 管理員 → 操作員（DB 仍僅 admin／user） */
export const USER_ROLE_LABELS = {
	admin: "管理員",
	user: "操作員",
} as const

export type UserRoleKey = keyof typeof USER_ROLE_LABELS

export const getUserRoleLabel = (
	role?: string | null,
	username?: string | null,
): string => {
	if (username === PLATFORM_ADMIN_USERNAME) return PLATFORM_ADMIN_ROLE_LABEL
	if (!role) return "—"
	return USER_ROLE_LABELS[role as UserRoleKey] ?? role
}

/** 下拉由高到低：管理員 → 操作員（最高管理員不可由此建立） */
export const getUserRoleFormOptions = (includeAdmin: boolean) => {
	const options: { value: UserRoleKey; label: string }[] = []
	if (includeAdmin) {
		options.push({ value: "admin", label: USER_ROLE_LABELS.admin })
	}
	options.push({ value: "user", label: USER_ROLE_LABELS.user })
	return options
}
