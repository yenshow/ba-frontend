import type { SurveillanceCamera } from "~/types/surveillance"
import {
	CAMERA_MODEL_CATEGORY_FIRE_DETECTION,
	resolveDeviceCategoryCode,
} from "~/utils/cameraModelCategories"
import {
	cameraViewKey,
	type CameraStreamVariant,
} from "~/utils/surveillanceViewKey"

export type SurveillanceSourceItem = {
	key: string
	camera: SurveillanceCamera
	variant: CameraStreamVariant
	displayName: string
	viewKey: string
}

/** 來源列表：一般機一台一列；火災檢測固定展開可見光＋熱成像 */
export const expandSurveillanceCameraSources = (
	cameras: readonly SurveillanceCamera[],
): SurveillanceSourceItem[] => {
	const items: SurveillanceSourceItem[] = []
	for (const camera of cameras) {
		const name = String(camera.name || "").trim() || `設備 ${camera.id}`
		const isFire =
			resolveDeviceCategoryCode(camera) === CAMERA_MODEL_CATEGORY_FIRE_DETECTION
		items.push({
			key: `${camera.id}:visible`,
			camera,
			variant: "visible",
			displayName: isFire ? `${name} · 可見光` : name,
			viewKey: cameraViewKey(camera.id, "visible"),
		})
		if (!isFire) continue
		items.push({
			key: `${camera.id}:thermal`,
			camera,
			variant: "thermal",
			displayName: `${name} · 熱成像`,
			viewKey: cameraViewKey(camera.id, "thermal"),
		})
	}
	return items
}
