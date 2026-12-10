export type UserFormValidationInput = {
	username: string
	password: string
	isEditing: boolean
}

export type AccountPasswordValidationInput = {
	oldPassword: string
	newPassword: string
	confirmPassword: string
}

/** 用戶管理表單儲存前集中驗證；對齊後端 passwordPolicy */
export const validateUserFormForSave = (input: UserFormValidationInput): string | null => {
	const username = input.username.trim()
	if (!username) return "請輸入帳號"
	if (!input.isEditing && !input.password.trim()) return "請輸入密碼"
	return null
}

/** 變更密碼儲存前集中驗證；對齊後端 passwordPolicy／updatePassword */
export const validateAccountPasswordForSave = (
	input: AccountPasswordValidationInput,
): string | null => {
	const oldPassword = String(input.oldPassword || "").trim()
	const newPassword = String(input.newPassword || "")
	const confirmPassword = String(input.confirmPassword || "")

	if (!oldPassword) return "請輸入舊密碼"
	if (!newPassword.trim()) return "請輸入新密碼"
	if (newPassword !== confirmPassword) return "新密碼與確認密碼不一致"
	return null
}
