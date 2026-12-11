/**
 * 共用表格匯出工具（CSV／Tab TXT；CSV 可對齊後端備份格式）
 */

const escapeCsv = (value: unknown): string => {
	if (value === null || value === undefined) return ""
	const str = String(value)
	if (str.includes(",") || str.includes('"') || str.includes("\n")) {
		return `"${str.replace(/"/g, '""')}"`
	}
	return str
}

/** 與後端備份一致：每格加引號、逗號改分號 */
export const escapeCsvBackup = (value: unknown): string => {
	if (value === null || value === undefined) return '""'
	const str = String(value).replace(/"/g, '""').replace(/,/g, ";")
	return `"${str}"`
}

export const escapeDelimitedCell = (
	value: unknown,
	delimiter: string,
	backupStyle = false,
): string => {
	if (backupStyle) return escapeCsvBackup(value)
	if (delimiter === ",") return escapeCsv(value)
	const cell = String(value ?? "")
	const delimiterChars = [...delimiter]
	return /["\r\n]/.test(cell) || delimiterChars.some((char) => cell.includes(char))
		? `"${cell.replace(/"/g, '""')}"`
		: cell
}

export type ExportCsvOptions = {
	/** 與後端備份檔格式一致（每格加引號、逗號改分號） */
	backupStyle?: boolean
}

export type ExportTabularOptions = ExportCsvOptions & {
	delimiter?: string
	/** 預設：逗號分隔為 true；其餘 false */
	bom?: boolean
	mimeType?: string
}

/** 觸發瀏覽器下載既有 Blob（CSV／xlsx 等） */
export const downloadBlobFile = (blob: Blob, filename: string): void => {
	const url = URL.createObjectURL(blob)
	const link = document.createElement("a")
	link.href = url
	link.download = filename
	document.body.appendChild(link)
	link.click()
	document.body.removeChild(link)
	URL.revokeObjectURL(url)
}

/**
 * 組出單一區塊的分隔文字（標題列 + 資料列）
 */
export const buildDelimitedSection = (
	headers: string[],
	rows: Record<string, string>[],
	options: ExportTabularOptions = {},
): string => {
	const delimiter = options.delimiter ?? ","
	const backupStyle = options.backupStyle === true && delimiter === ","
	const escapeCell = (value: unknown) =>
		escapeDelimitedCell(value, delimiter, backupStyle)
	const headerLine = backupStyle
		? headers.join(delimiter)
		: headers.map((h) => escapeCell(h)).join(delimiter)
	if (rows.length === 0) return headerLine
	return [
		headerLine,
		...rows.map((row) => headers.map((h) => escapeCell(row[h])).join(delimiter)),
	].join("\n")
}

/**
 * 將表格資料匯出為分隔文字並觸發下載
 */
export const exportTabular = (
	headers: string[],
	rows: Record<string, string>[],
	filename: string,
	options: ExportTabularOptions = {},
): void => {
	if (rows.length === 0) return
	const delimiter = options.delimiter ?? ","
	const useBom = options.bom ?? delimiter === ","
	const mimeType =
		options.mimeType ??
		(delimiter === "\t" ? "text/plain;charset=utf-8" : "text/csv;charset=utf-8")
	const content = buildDelimitedSection(headers, rows, { ...options, delimiter })
	const blob = new Blob([useBom ? `\uFEFF${content}` : content], { type: mimeType })
	downloadBlobFile(blob, filename)
}
