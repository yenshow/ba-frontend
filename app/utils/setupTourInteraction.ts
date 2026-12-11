/** 模態外的導覽步驟僅開放提示卡與當前原生目標。 */
export const allowSetupTourTarget = (
	dialog: HTMLDialogElement,
	target: HTMLElement,
	onEscape: () => void,
) => {
	const activeBranches = new Set<Element>()
	for (const root of [dialog, target]) {
		for (let node: Element | null = root; node && node !== document.body; node = node.parentElement) {
			activeBranches.add(node)
		}
	}
	const inactive: HTMLElement[] = []
	for (const branch of activeBranches) {
		for (const sibling of Array.from(branch.parentElement?.children ?? [])) {
			if (!(sibling instanceof HTMLElement) || activeBranches.has(sibling) || sibling.inert) continue
			sibling.inert = true
			inactive.push(sibling)
		}
	}

	const isAllowed = (node: EventTarget | null) =>
		node instanceof Node &&
		(dialog.contains(node) || (target.hasAttribute("data-tour-action") && target.contains(node)))
	const blockClick = (event: MouseEvent) => {
		const modified = event.ctrlKey || event.metaKey || event.shiftKey || event.altKey
		if (isAllowed(event.target) && event.type === "click" && !modified) return
		event.preventDefault()
		event.stopImmediatePropagation()
	}
	const handleKey = (event: KeyboardEvent) => {
		if (event.key === "Escape") {
			event.preventDefault()
			onEscape()
			return
		}
		if (event.key !== "Tab") return
		const controls = [
			target,
			...dialog.querySelectorAll<HTMLElement>("button:not(:disabled)"),
		].filter((element) => isAllowed(element) && element.getClientRects().length > 0)
		if (!controls.length) return
		const index = controls.findIndex((element) => element === document.activeElement)
		const next = event.shiftKey
			? (index < 1 ? controls.length - 1 : index - 1)
			: (index + 1) % controls.length
		event.preventDefault()
		controls[next]?.focus()
	}

	document.addEventListener("click", blockClick, true)
	document.addEventListener("auxclick", blockClick, true)
	document.addEventListener("keydown", handleKey, true)
	return () => {
		document.removeEventListener("click", blockClick, true)
		document.removeEventListener("auxclick", blockClick, true)
		document.removeEventListener("keydown", handleKey, true)
		for (const element of inactive) element.inert = false
	}
}
