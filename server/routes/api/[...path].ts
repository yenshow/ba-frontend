/**
 * 同源 `/api` → 後端。埠取 `BA_BACKEND_PORT`（正式：start-nuxt-frontend 由 ba-backend/.env 的 PORT 帶入），預設 4000。
 * 與 `/socket.io` upgrade 代理（scripts/nuxtSocketIoUpgradeProxy.mjs）共用同一個變數。
 */
export default defineEventHandler((event) => {
	const parsed = Number.parseInt(String(process.env.BA_BACKEND_PORT || "4000"), 10)
	const backendPort = Number.isFinite(parsed) && parsed > 0 && parsed <= 65535 ? parsed : 4000
	return proxyRequest(event, `http://127.0.0.1:${backendPort}${event.path}`, {
		headers: {
			"x-forwarded-for": event.node.req.socket.remoteAddress ?? "",
			"x-forwarded-host": getRequestHost(event),
			"x-forwarded-proto": getRequestProtocol(event, { xForwardedProto: false }),
		},
	})
})
