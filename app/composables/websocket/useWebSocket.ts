import { io, Socket } from "socket.io-client";
import { onScopeDispose, watch, type Ref, type ComputedRef } from "vue";
import { useAuth } from "~/composables/core/useAuth";
import { logger } from "~/utils/logger";
import type { WebSocketStatus } from "~/types/websocket";
import {
	EVENT_COALESCE_MS,
	SOCKET_CLIENT_TIMEOUT_MS,
	SOCKET_RANDOMIZATION_FACTOR,
	SOCKET_RECONNECTION_DELAY_MAX_MS,
	SOCKET_RECONNECTION_DELAY_MS,
} from "~/utils/realtimeTiming";

export type WsRefetchBinding = {
	event: string;
	accept?: (payload?: unknown) => boolean;
	enabled?: Ref<boolean> | ComputedRef<boolean> | (() => boolean);
};

export type DebouncedRefetchOptions = {
	refetchOnReconnect?: boolean;
	/** 模組級 gate（與 `useWsModuleGate` 搭配）；未通過時不註冊任何 binding */
	enabled?: Ref<boolean> | ComputedRef<boolean> | (() => boolean);
	/** 自本輪第一筆事件起算；到期強制重拉（避免 trailing debounce 飢餓） */
	maxWaitMs?: number;
	/** 合併連續事件 payload（預設覆寫為最後一筆） */
	mergePayload?: (previous: unknown, next: unknown) => unknown;
};

const wsLogger = logger.createLogger("WebSocket");

const WS_APP = "construction" as const;

/**
 * WebSocket Composable
 * 提供 WebSocket 連接管理和事件監聽功能
 *
 * 注意：使用單例模式，確保整個應用只有一個 WebSocket 連接實例
 */
let globalSocket: Socket | null = null;
let globalStatus = ref<WebSocketStatus>("disconnected");
let globalConnectionError = ref<string | null>(null);
const globalEventListeners = new Map<string, Set<Function>>();

/** 只連當前頁 origin：前端 server 把 `/socket.io` upgrade 轉到後端（見 websocket.md §1）。 */
const resolveWebsocketConnectUrl = (): string =>
	process.client ? window.location.origin : "";

const reattachTrackedListeners = () => {
	if (!globalSocket) return;
	for (const [event, callbacks] of globalEventListeners.entries()) {
		for (const callback of callbacks) {
			globalSocket.off(event, callback as (...args: unknown[]) => void);
			globalSocket.on(event, callback as (...args: unknown[]) => void);
		}
	}
};

const bindInternalSocketHandlers = () => {
	if (!globalSocket) return;

	globalSocket.on("permissions:updated", () => {
		// 後端僅 PUT overrides 後推送，JWT 不變；reconnect 讓伺服器依 DB 重算 perm rooms
		reconnectGlobalWebSocket();
		try {
			const { fetchUser } = useAuth();
			void fetchUser();
		} catch (_e) {
			/* ignore */
		}
	});

	globalSocket.on("connect", () => {
		globalStatus.value = "connected";
		globalConnectionError.value = null;
		wsLogger.debug("連接成功", { socketId: globalSocket?.id });

		try {
			globalSocket?.emit("client:hello", { app: WS_APP });
		} catch (_e) {
			/* ignore */
		}
	});

	globalSocket.on("connect_error", (error: Error) => {
		globalStatus.value = "error";
		globalConnectionError.value = error.message || "連接失敗";
		wsLogger.error("連接失敗", { error });
		// 握手被後端 middleware 拒絕時 Socket.IO 不會自動重連（socket.active=false），改由此處延遲重試
		scheduleHandshakeRetry(globalSocket);
	});

	globalSocket.on("disconnect", (reason: string) => {
		globalStatus.value = "disconnected";
		wsLogger.debug("連接斷開", { reason });

		if (reason === "io client disconnect") {
			globalConnectionError.value = null;
		}
	});

};

let handshakeRetryTimer: ReturnType<typeof setTimeout> | null = null;

const clearHandshakeRetry = () => {
	if (handshakeRetryTimer === null) return;
	clearTimeout(handshakeRetryTimer);
	handshakeRetryTimer = null;
};

const scheduleHandshakeRetry = (socket: Socket | null) => {
	if (!socket || socket.active || handshakeRetryTimer !== null) return;
	handshakeRetryTimer = setTimeout(() => {
		handshakeRetryTimer = null;
		if (socket !== globalSocket || socket.connected) return;
		socket.connect();
	}, SOCKET_RECONNECTION_DELAY_MAX_MS);
};

const destroyGlobalSocket = () => {
	clearHandshakeRetry();
	if (!globalSocket) return;
	globalSocket.removeAllListeners();
	globalSocket.disconnect();
	globalSocket = null;
};

const establishGlobalConnection = (options?: { force?: boolean }) => {
	if (!process.client) return;

	if (options?.force) {
		destroyGlobalSocket();
		globalStatus.value = "disconnected";
		globalConnectionError.value = null;
	} else if (globalSocket?.connected || globalStatus.value === "connecting") {
		wsLogger.debug("連接已存在，跳過重複連接");
		return;
	} else if (globalSocket && !globalSocket.connected) {
		destroyGlobalSocket();
	}

	globalStatus.value = "connecting";
	globalConnectionError.value = null;

	try {
		const authToken = useState<string | null>("auth_token");
		const url = resolveWebsocketConnectUrl();

		if (!url) {
			globalStatus.value = "error";
			globalConnectionError.value = "無法解析 WebSocket 位址";
			wsLogger.error("無法解析 WebSocket 位址（SSR 或未設定）");
			return;
		}

		globalSocket = io(url, {
			transports: ["websocket"],
			// 每次（重）連線都帶最新 token
			auth: (callback) => callback({ token: authToken.value || undefined }),
			reconnection: true,
			reconnectionDelay: SOCKET_RECONNECTION_DELAY_MS,
			reconnectionDelayMax: SOCKET_RECONNECTION_DELAY_MAX_MS,
			reconnectionAttempts: Infinity,
			randomizationFactor: SOCKET_RANDOMIZATION_FACTOR,
			timeout: SOCKET_CLIENT_TIMEOUT_MS,
			withCredentials: true,
		});

		bindInternalSocketHandlers();
		reattachTrackedListeners();
	} catch (error: unknown) {
		globalStatus.value = "error";
		globalConnectionError.value =
			error instanceof Error ? error.message : "建立連接時發生錯誤";
		wsLogger.error("建立連接失敗", { error });
	}
};

/** 供登出等情境中斷 WS，避免與 useAuth 循環引用 */
export const disconnectGlobalWebSocket = () => {
	destroyGlobalSocket();
	globalStatus.value = "disconnected";
	globalConnectionError.value = null;
	globalEventListeners.clear();
};

/** token / 權限變更時以最新 auth 重建連線（保留已註冊的事件 listener） */
export const reconnectGlobalWebSocket = () => {
	if (!process.client) return;
	if (!useState<string | null>("auth_token").value) return;
	establishGlobalConnection({ force: true });
};

export const useWebSocket = () => {
	const websocketUrl = computed(() => resolveWebsocketConnectUrl());

	const on = (event: string, callback: Function) => {
		if (!globalEventListeners.has(event)) {
			globalEventListeners.set(event, new Set());
		}
		globalEventListeners.get(event)?.add(callback);

		if (globalSocket) {
			globalSocket.on(event, callback as (...args: unknown[]) => void);
		}
	};

	const off = (event: string, callback?: Function) => {
		if (callback) {
			globalSocket?.off(event, callback as (...args: unknown[]) => void);
			globalEventListeners.get(event)?.delete(callback);
		} else {
			globalSocket?.off(event);
			globalEventListeners.delete(event);
		}
	};

	const emit = (event: string, ...args: unknown[]) => {
		globalSocket?.emit(event, ...args);
	};

	const cleanup = () => {
		if (globalSocket) {
			for (const [event, callbacks] of globalEventListeners.entries()) {
				for (const callback of callbacks) {
					globalSocket.off(event, callback as (...args: unknown[]) => void);
				}
			}
			globalEventListeners.clear();
		}
	};

	return {
		status: readonly(globalStatus),
		isConnected: computed(() => globalStatus.value === "connected"),
		isConnecting: computed(() => globalStatus.value === "connecting"),
		connectionError: readonly(globalConnectionError),
		websocketUrl: readonly(websocketUrl),

		connect: () => establishGlobalConnection(),
		disconnect: () => disconnectGlobalWebSocket(),
		reconnect: () => reconnectGlobalWebSocket(),

		on,
		off,
		emit,
		cleanup,
	};
};

/**
 * 連線建立後才註冊事件；斷線時移除。on() 亦支援 socket 建立前預先註冊。
 */
export type WebSocketEventSubscriptionOptions = {
	enabled?: Ref<boolean> | ComputedRef<boolean> | (() => boolean);
};

export const useWebSocketEventSubscription = (
	event: string,
	handler: (...args: unknown[]) => void,
	options: WebSocketEventSubscriptionOptions = {},
) => {
	const { isConnected, on, off } = useWebSocket();

	const isEnabled = () => {
		const gate = options.enabled;
		if (!gate) return true;
		return typeof gate === "function" ? gate() : gate.value;
	};

	const syncSubscription = () => {
		off(event, handler);
		if (isConnected.value && isEnabled()) {
			on(event, handler);
		}
	};

	watch(
		() => [isConnected.value, isEnabled()] as const,
		syncSubscription,
		{ immediate: true },
	);
	onScopeDispose(() => off(event, handler));
};

/**
 * 訂閱 WebSocket 事件並防抖重拉（人流／車輛等模組共用）
 */
export const setupDebouncedRefetchListeners = (
	onRefetch: (payload?: unknown) => void | Promise<void>,
	bindings: WsRefetchBinding[],
	debounceMs = EVENT_COALESCE_MS,
	logLabel = "WebSocket",
	options: DebouncedRefetchOptions = {},
) => {
	const log = logger.createLogger(logLabel);
	const { isConnected, on, off } = useWebSocket();
	let debounceTimer: ReturnType<typeof setTimeout> | null = null;
	let maxWaitTimer: ReturnType<typeof setTimeout> | null = null;
	let pendingPayload: unknown;
	let pendingRefetch = false;
	let pendingFullRefresh = false;
	let needsReconnectRefresh = false;
	const isLoading = ref(false);
	const maxWaitMs = Math.max(0, Number(options.maxWaitMs) || 0);

	const resolveEnabled = (enabled?: WsRefetchBinding["enabled"]) => {
		if (!enabled) return true;
		return typeof enabled === "function" ? enabled() : enabled.value;
	};

	const clearScheduleTimers = () => {
		if (debounceTimer) {
			clearTimeout(debounceTimer);
			debounceTimer = null;
		}
		if (maxWaitTimer) {
			clearTimeout(maxWaitTimer);
			maxWaitTimer = null;
		}
	};

	const runRefetch = async () => {
		if (isLoading.value) {
			pendingRefetch = true;
			return;
		}

		clearScheduleTimers();
		const eventPayload = pendingFullRefresh ? undefined : pendingPayload;
		pendingFullRefresh = false;
		pendingPayload = undefined;
		log.debug("觸發資料重新載入（防抖後）");
		isLoading.value = true;

		try {
			await Promise.resolve(onRefetch(eventPayload));
		} catch (error) {
			log.error("資料重新載入失敗", { error });
		} finally {
			isLoading.value = false;
			if (pendingRefetch) {
				pendingRefetch = false;
				void runRefetch();
			}
		}
	};

	const triggerRefetch = (payload?: unknown) => {
		pendingPayload = options.mergePayload
			? options.mergePayload(pendingPayload, payload)
			: payload;
		if (debounceTimer) clearTimeout(debounceTimer);
		debounceTimer = setTimeout(() => {
			debounceTimer = null;
			void runRefetch();
		}, debounceMs);

		if (maxWaitMs > 0 && !maxWaitTimer) {
			maxWaitTimer = setTimeout(() => {
				maxWaitTimer = null;
				void runRefetch();
			}, maxWaitMs);
		}
	};

	const wrappedHandlers = bindings.map((b) => ({
		event: b.event,
		enabled: b.enabled,
		fn: (payload?: unknown) => {
			if (b.accept && !b.accept(payload)) return;
			triggerRefetch(payload);
		},
	}));

	const syncListeners = ([connected]: boolean[], [wasConnected]: boolean[]) => {
		for (const { event, fn } of wrappedHandlers) {
			off(event, fn);
		}
		if (options.refetchOnReconnect && wasConnected && !connected) needsReconnectRefresh = true;
		if (!connected || !resolveEnabled(options.enabled)) {
			clearScheduleTimers();
			pendingFullRefresh = false;
			pendingPayload = undefined;
			pendingRefetch = false;
			return;
		}
		for (const { event, fn, enabled } of wrappedHandlers) {
			if (resolveEnabled(enabled)) on(event, fn);
		}
		if (needsReconnectRefresh) {
			needsReconnectRefresh = false;
			pendingFullRefresh = true;
			void runRefetch();
		}
	};

	const watchSources = [
		isConnected,
		...(options.enabled ? [options.enabled] : []),
		...bindings.flatMap((b) => (b.enabled ? [b.enabled] : [])),
	];
	const stopWatch = watch(watchSources, syncListeners, { immediate: true });

	return () => {
		stopWatch();
		for (const { event, fn } of wrappedHandlers) {
			off(event, fn);
		}
		clearScheduleTimers();
		pendingPayload = undefined;
		pendingRefetch = false;
		pendingFullRefresh = false;
	};
};
