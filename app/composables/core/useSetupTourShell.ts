import type { SetupTourOpenMenu } from "~/config/setupWizardCatalog"

export type SetupTourMenuRequest = SetupTourOpenMenu | "none"

/** Header／底欄與 Tour 共用：請殼層打開對應選單；Toast 於導覽中暫隱 */
export const useSetupTourShell = () => {
	const requestedMenu = useState<SetupTourMenuRequest>("setup_tour_menu", () => "none")
	const tourUiActive = useState("setup_tour_ui_active", () => false)

	return {
		requestedMenu: readonly(requestedMenu),
		tourUiActive: readonly(tourUiActive),
		requestOpenMenu: (menu: SetupTourOpenMenu) => {
			requestedMenu.value = menu
		},
		clearMenuRequest: () => {
			requestedMenu.value = "none"
		},
		setTourUiActive: (active: boolean) => {
			tourUiActive.value = active
		},
	}
}
