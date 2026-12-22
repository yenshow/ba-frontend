/** 同源 WHEP 閘道：僅轉送 WHEP 建立（POST）與結束（DELETE）至本機 MediaMTX；授權由 MediaMTX authHTTP 驗證 */
export default defineEventHandler((event) => {
	const path = (event.path.split("?", 1)[0] ?? "").slice("/mediamtx".length)
	const whep = /^\/[a-z0-9-]+\/whep(?:\/([a-f0-9-]{36}))?$/.exec(path)
	if (!whep || (whep[1] ? event.method !== "DELETE" : event.method !== "POST")) {
		throw createError({ statusCode: 404 })
	}
	const port = Number(process.env.MEDIAMTX_WEBRTC_PORT || 8889)
	return proxyRequest(event, "http://127.0.0.1:" + port + path, {
		fetchOptions: { redirect: "manual" },
	})
})
