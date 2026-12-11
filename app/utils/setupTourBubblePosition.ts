export type TourBubbleRect = {
	top: number
	left: number
	width: number
	height: number
}

type TourBubblePosition = Pick<TourBubbleRect, "top" | "left">

const overlaps = (a: TourBubbleRect, b: TourBubbleRect) =>
	a.left < b.left + b.width &&
	a.left + a.width > b.left &&
	a.top < b.top + b.height &&
	a.top + a.height > b.top

/** 優先避開整個選單，空間不足時優先露出當前項目。 */
export const placeSetupTourBubble = ({
	target,
	focusedItem,
	bubbleW,
	bubbleH,
	vw,
	vh,
}: {
	target: TourBubbleRect | null
	focusedItem: TourBubbleRect | null
	bubbleW: number
	bubbleH: number
	vw: number
	vh: number
}): TourBubblePosition => {
	const margin = 16
	const gap = 14
	const clampToViewport = ({ top, left }: TourBubblePosition) => ({
		top: Math.max(margin, Math.min(top, vh - bubbleH - margin)),
		left: Math.max(margin, Math.min(left, vw - bubbleW - margin)),
	})
	if (!target) return clampToViewport({ top: 96, left: (vw - bubbleW) / 2 })

	const candidatesFor = (box: TourBubbleRect) => {
		const centerX = box.left + box.width / 2
		const centerY = box.top + box.height / 2
		const above = { top: box.top - bubbleH - gap, left: centerX - bubbleW / 2 }
		const below = { top: box.top + box.height + gap, left: centerX - bubbleW / 2 }
		const left = { top: centerY - bubbleH / 2, left: box.left - bubbleW - gap }
		const right = { top: centerY - bubbleH / 2, left: box.left + box.width + gap }
		const vertical = centerY > vh / 2 ? [above, below] : [below, above]
		const horizontal = centerX > vw / 2 ? [left, right] : [right, left]
		return (centerX > vw * 0.55 ? [...horizontal, ...vertical] : [...vertical, ...horizontal])
			.map(clampToViewport)
	}

	const isClear = (pos: TourBubblePosition, box: TourBubbleRect) =>
		!overlaps({ ...pos, width: bubbleW, height: bubbleH }, box)
	const positions = candidatesFor(target)
	const besidePanel = positions.find((pos) => isClear(pos, target))
	if (besidePanel) return besidePanel
	if (focusedItem) {
		const besideItem = candidatesFor(focusedItem).find((pos) => isClear(pos, focusedItem))
		if (besideItem) return besideItem
	}
	return positions[0]!
}
