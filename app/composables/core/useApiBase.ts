import { useRequestFetch } from "#app"
import { useAuth } from "~/composables/core/useAuth"
import { useAuthSession } from "~/composables/core/useAuthSession"
import {
	ApiRequestError,
	extractBackendApiErrorText,
	isDeviceApiRequest,
	isDeviceConnectionError,
	resolveFetchHttpStatus,
	USER_FACING_API_UNEXPECTED,
	USER_FACING_CONNECTION_ERROR,
	USER_FACING_REQUEST_TIMEOUT,
	isApiRequestTimeout,
	type ApiErrorCode,
	type ErrorContext,
	resolveUserFacingApiError,
	assertYscpResponseSuccess,
	isYscpPath,
	parseBackendApiFailure,
	unwrapYscpSuccessData,
	YscpApiBusinessError,
} from "~/utils/apiError"
import { markApiRateLimitedFromError } from "~/utils/apiRateLimitGate"

type RequestState = {
	gets: Map<string, Promise<unknown>>
	permissionRefreshes: Map<string | null, Promise<void>>
}
const requestStates = new WeakMap<ReturnType<typeof useNuxtApp>, RequestState>()

type RequestOptions = Omit<RequestInit, "body"> & {
	timeout?: number
	body?: unknown
	/** API 失敗時的操作情境，供錯誤文案 fallback */
	errorContext?: ErrorContext
	onProgress?: (loaded: number, total: number | null) => void
}

function createDeadline(signal: AbortSignal | null | undefined, timeout: number) {
	if (!Number.isFinite(timeout) || timeout <= 0) return { signal, clear: () => {} }
	const controller = new AbortController()
	const timer = setTimeout(() => controller.abort(new Error("timeout")), timeout)
	return {
		signal: signal ? AbortSignal.any([signal, controller.signal]) : controller.signal,
		clear: () => clearTimeout(timer),
	}
}

const toApiErrorCode = (code: string): ApiErrorCode => {
	if (
		code === "HTTP_400" ||
		code === "HTTP_401" ||
		code === "HTTP_403" ||
		code === "HTTP_429" ||
		code === "HTTP_404" ||
		code === "HTTP_500" ||
		code === "HTTP_503" ||
		code === "NETWORK_ERROR" ||
		code === "TIMEOUT" ||
		code === "BACKEND_CODE" ||
		code === "UNKNOWN"
	) {
		return code
	}
	return "UNKNOWN"
}

export const useApiBase = () => {
	const nuxtApp = useNuxtApp()
	const config = useRuntimeConfig()
	const fetcher = useRequestFetch()
	const apiBase = config.public.apiBase || "/api"

	/** SSR 的 `runWithContext` 走 unctx `callAsync`，一律回傳 Promise，必須 await */
	const runWithNuxtContext = async <T>(fn: () => T | Promise<T>): Promise<T> =>
		await nuxtApp.runWithContext(fn)
	const authToken = useState<string | null>("auth_token")
	let requestState = requestStates.get(nuxtApp)
	if (!requestState) {
		requestState = { gets: new Map(), permissionRefreshes: new Map() }
		requestStates.set(nuxtApp, requestState)
	}
	const { gets, permissionRefreshes } = requestState

	const getAuthHeaders = (): HeadersInit => {
		const token = authToken.value

		const headers: HeadersInit = {
			"Content-Type": "application/json",
			Accept: "application/json",
		}
		if (token) {
			headers.Authorization = `Bearer ${token}`
		}
		return headers
	}

	const throwApiRequestError = async (
		error: unknown,
		path: string,
		options: { token: string | null; fallbackStatus?: number; context?: ErrorContext },
	): Promise<never> => {
		const failure = parseBackendApiFailure(error, { path })
		const statusCode = resolveFetchHttpStatus(error) ?? options?.fallbackStatus
		const originalMessage =
			failure.message || extractBackendApiErrorText(error, path) || undefined

		const currentSession = authToken.value === options.token
		if (
			currentSession &&
			statusCode === 403 &&
			failure.backendCode === "PERMISSION_DENIED" &&
			process.client
		) {
			let refresh = permissionRefreshes.get(options.token)
			if (!refresh) {
				refresh = runWithNuxtContext(() => {
					const { fetchUser } = useAuth()
					return fetchUser()
				})
					.catch(() => undefined)
					.finally(() => {
						permissionRefreshes.delete(options.token)
					})
				permissionRefreshes.set(options.token, refresh)
			}
			await refresh
		}

		if (currentSession && statusCode === 401 && path.split("?")[0] !== "/users/login") {
			await runWithNuxtContext(async () => {
				const { handleUnauthorized } = useAuthSession()
				await handleUnauthorized()
			})
		}

		if (statusCode === 429 && process.client) {
			markApiRateLimitedFromError(error)
		}

		if (statusCode !== undefined && statusCode !== null) {
			const resolved = resolveUserFacingApiError({
				statusCode,
				backendCode: failure.backendCode,
				path,
				originalMessage,
				details: failure.details,
				context: options?.context,
			})
			throw new ApiRequestError(resolved.message, {
				statusCode,
				code: toApiErrorCode(resolved.code),
				backendCode: failure.backendCode,
				originalMessage,
				details: failure.details,
				isGenericMessage: resolved.isGeneric,
			})
		}

		const errorMessage =
			error instanceof Error ? error.message : String((error as { message?: string })?.message ?? "")

		if (isApiRequestTimeout({ message: errorMessage, originalMessage })) {
			throw new ApiRequestError(USER_FACING_REQUEST_TIMEOUT, {
				code: "TIMEOUT",
				backendCode: failure.backendCode,
				originalMessage: originalMessage || errorMessage,
				details: failure.details,
			})
		}

		const isDeviceRequest = isDeviceApiRequest(path)

		const isNetworkError =
			errorMessage.includes("ERR_ADDRESS_UNREACHABLE") ||
			errorMessage.includes("ERR_CONNECTION_REFUSED") ||
			errorMessage.includes("ERR_NETWORK") ||
			errorMessage.includes("Failed to fetch") ||
			errorMessage.includes("NetworkError") ||
			errorMessage.includes("ECONNREFUSED") ||
			errorMessage.includes("ENOTFOUND") ||
			(error as { code?: string })?.code === "ECONNREFUSED" ||
			(error as { code?: string })?.code === "ENOTFOUND" ||
			((error as { statusCode?: number }).statusCode === undefined &&
				(error as { status?: number }).status === undefined &&
				errorMessage.includes("<no response>"))

		if (isDeviceRequest) {
			const isDeviceConn =
				isDeviceConnectionError(error) ||
				(errorMessage.includes("無法連接到後端伺服器") && !isNetworkError)

			if (isDeviceConn) {
				throw new ApiRequestError(USER_FACING_CONNECTION_ERROR, {
					code: "NETWORK_ERROR",
					backendCode: failure.backendCode,
					originalMessage: originalMessage || errorMessage,
					details: failure.details,
				})
			}
		}

		if (isNetworkError) {
			throw new ApiRequestError(USER_FACING_CONNECTION_ERROR, {
				code: "NETWORK_ERROR",
				backendCode: failure.backendCode,
				originalMessage: originalMessage || errorMessage,
				details: failure.details,
			})
		}

		if (
			errorMessage.includes("CORS") ||
			errorMessage.includes("cross-origin") ||
			errorMessage.includes("Access-Control") ||
			((error as { statusCode?: number }).statusCode === 0 && !isNetworkError)
		) {
			throw new ApiRequestError(USER_FACING_CONNECTION_ERROR, {
				code: "NETWORK_ERROR",
				backendCode: failure.backendCode,
				originalMessage: originalMessage || errorMessage,
				details: failure.details,
			})
		}

		if (error instanceof YscpApiBusinessError) {
			const resolved = resolveUserFacingApiError({
				backendCode: failure.backendCode,
				path,
				originalMessage,
				details: failure.details,
				context: options?.context,
			})
			throw new ApiRequestError(resolved.message, {
				code: toApiErrorCode(resolved.code),
				backendCode: failure.backendCode,
				originalMessage,
				details: failure.details,
				isGenericMessage: resolved.isGeneric,
			})
		}

		if (error instanceof Error) {
			const resolved = resolveUserFacingApiError({
				backendCode: failure.backendCode,
				path,
				originalMessage,
				details: failure.details,
				context: options?.context,
			})
			throw new ApiRequestError(resolved.message || USER_FACING_API_UNEXPECTED, {
				code: toApiErrorCode(resolved.code),
				backendCode: failure.backendCode,
				originalMessage: originalMessage || errorMessage,
				details: failure.details,
				isGenericMessage: resolved.isGeneric,
			})
		}

		throw error
	}

	const unwrapSuccessResponse = <T>(response: unknown, path: string): T => {
		if (isYscpPath(path)) {
			assertYscpResponseSuccess(response, path)
			return unwrapYscpSuccessData<T>(response)
		}

		if (response && typeof response === "object") {
			if ("success" in response && "data" in response && (response as { success: boolean }).success === true) {
				return (response as { data: T }).data
			}
			const obj = response as Record<string, unknown>
			// 勿剝除業務 payload 的 timestamp（例如 multimedia env-readings snapshot）
			// - snapshot 可能是 `{ timestamp, data, devices }` 或 `{ snapshot: { ... } }`
			const hasDevicesArray = Array.isArray(obj.devices)
			const hasSnapshotWrapper = !!obj.snapshot && typeof obj.snapshot === "object"
			if ("timestamp" in obj && !hasDevicesArray && !hasSnapshotWrapper) {
				const { timestamp: _ts, ...data } = obj
				return data as T
			}
		}

		return response as T
	}

	const buildRequestInit = (path: string, options: RequestOptions = {}) => {
		const url = `${apiBase}${path}`
		const method = String(options.method || "GET").toUpperCase()
		const isFormData = options.body instanceof FormData
		const headers = new Headers(getAuthHeaders())
		if (isFormData) headers.delete("Content-Type")
		headers.set("Cache-Control", "no-cache, no-store, must-revalidate")
		headers.set("Pragma", "no-cache")
		new Headers(options.headers).forEach((value, name) => headers.set(name, value))
		const timeout = options.timeout ?? 5000
		const { timeout: _timeout, onProgress: _onProgress, ...fetcherOptions } = options
		const contentType = headers.get("Content-Type") ?? ""
		const shouldStringifyJsonBody =
			!isFormData &&
			fetcherOptions.body != null &&
			typeof fetcherOptions.body === "object" &&
			contentType.includes("application/json")
		const finalBody = shouldStringifyJsonBody
			? JSON.stringify(fetcherOptions.body)
			: fetcherOptions.body

		return { url, method, headers, timeout, fetcherOptions, finalBody }
	}

	const request = async <T>(path: string, options: RequestOptions = {}) => {
		const { url, method, headers, timeout, fetcherOptions, finalBody } = buildRequestInit(path, options)

		const token = authToken.value
		// 自訂標頭、取消訊號或其他個別條件的 GET 需獨立執行。
		const key = method === "GET" &&
			Object.keys(options).every((option) => option === "method" || option === "timeout")
			? JSON.stringify([url, token, timeout])
			: null
		const existing = key == null ? undefined : gets.get(key) as Promise<T> | undefined
		if (existing) return await existing

		const execute = async (): Promise<T> => {
			// ofetch 僅在未傳 signal 時自行設定逾時。
			const deadline = options.signal ? createDeadline(options.signal, timeout) : undefined
			try {
				const response = await fetcher<T>(
					url,
					{
						...fetcherOptions,
						signal: deadline?.signal,
						body: finalBody as BodyInit | null | undefined,
						headers,
						credentials: "include",
						timeout,
					} as never
				)
				return unwrapSuccessResponse<T>(response, path)
			} catch (error: unknown) {
				return await throwApiRequestError(error, path, { token, context: options.errorContext })
			} finally {
				deadline?.clear()
			}
		}

		const promise = execute()
		if (key != null) gets.set(key, promise)
		try {
			return await promise
		} finally {
			if (key != null) gets.delete(key)
		}
	}

	const requestBlob = async (path: string, options: RequestOptions = {}): Promise<Blob> => {
		const token = authToken.value
		const { url, method, headers, fetcherOptions, finalBody } = buildRequestInit(path, options)
		const { body: _body, ...fetcherOptionsWithoutBody } = fetcherOptions
		// 僅在呼叫端明確傳 timeout 時中止；避免套用 request() 的預設 5s 打斷大檔下載
		const deadline = createDeadline(options.signal, Number(options.timeout))

		try {
			const response = await fetch(url, {
				...fetcherOptionsWithoutBody,
				method,
				headers,
				body: finalBody as BodyInit | null | undefined,
				credentials: "include",
				signal: deadline.signal,
			})

			if (!response.ok) {
				const text = await response.text()
				let errorData: unknown = { message: text }
				const contentType = response.headers.get("content-type") || ""
				if (contentType.includes("application/json")) {
					try {
						errorData = JSON.parse(text)
					} catch {
						// 保留非 JSON 的錯誤文字。
					}
				}
				const fetchError = Object.assign(new Error(`HTTP ${response.status}`), {
					statusCode: response.status,
					data: errorData,
				})
				await throwApiRequestError(fetchError, path, { token, fallbackStatus: response.status })
			}

			if (!options.onProgress || !response.body) {
				return await response.blob()
			}
			const totalHeader = Number(response.headers.get("content-length") || "")
			const total = Number.isFinite(totalHeader) && totalHeader > 0 ? totalHeader : null
			const reader = response.body.getReader()
			const chunks: BlobPart[] = []
			let loaded = 0
			try {
				options.onProgress(0, total)
				while (true) {
					const { done, value } = await reader.read()
					if (done) break
					chunks.push(value as Uint8Array<ArrayBuffer>)
					loaded += value.byteLength
					options.onProgress(loaded, total)
				}
			} catch (error) {
				await reader.cancel(error).catch(() => undefined)
				throw error
			} finally {
				reader.releaseLock()
			}
			return new Blob(chunks, { type: response.headers.get("content-type") || "video/mp4" })
		} catch (error: unknown) {
			if (error instanceof ApiRequestError) throw error
			return await throwApiRequestError(error, path, { token })
		} finally {
			deadline.clear()
		}
	}

	return {
		apiBase,
		request,
		requestBlob,
	}
}
