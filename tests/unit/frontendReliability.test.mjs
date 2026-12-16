import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { stripTypeScriptTypes } from "node:module"
import { test } from "node:test"

const source = (app, file) =>
	readFileSync(new URL(`../../../ba-frontend-${app}/app/${file}`, import.meta.url), "utf8")
const ref = (value) => ({ value })
const computed = (get) => ({ get value() { return get() } })

function loadComposable(code, name, deps) {
	const body = stripTypeScriptTypes(code.replace(/^export /gm, ""), { mode: "transform" })
	return new Function(...Object.keys(deps), `${body}\nreturn ${name}`)(...Object.values(deps))
}

for (const app of ["central", "construction"]) {
	test(`${app}: GET deduplication stays within the same app and session`, async () => {
		const code = source(app, "composables/core/useApiBase.ts")
		const fetched = []
		let nuxtApp = {}
		const token = ref("first-session")
		const makeClient = loadComposable(code.slice(code.indexOf("type RequestState")), "useApiBase", {
			useNuxtApp: () => nuxtApp,
			useRuntimeConfig: () => ({ public: {} }),
			useState: () => token,
			isYscpPath: () => false,
			useRequestFetch: () => () => {
				const request = Promise.withResolvers()
				fetched.push(request)
				return request.promise
			},
		})
		const first = makeClient().request("/fixture")
		const shared = makeClient().request("/fixture")
		token.value = "second-session"
		const nextSession = makeClient().request("/fixture")
		nuxtApp = {}
		const nextApp = makeClient().request("/fixture")
		const signaled = makeClient().request("/fixture", { signal: new AbortController().signal })
		assert.equal(fetched.length, 4)
		fetched.forEach(({ resolve }, index) => resolve({ success: true, data: index }))
		assert.deepEqual(await Promise.all([first, shared, nextSession, nextApp, signaled]), [0, 0, 1, 2, 3])
	})

	test(`${app}: a download uses the caller's abort signal and preserves progress`, async () => {
		const code = source(app, "composables/core/useApiBase.ts")
		const controller = new AbortController()
		let signal
		const makeClient = loadComposable(code.slice(code.indexOf("type RequestState")), "useApiBase", {
			useNuxtApp: () => ({}),
			useRuntimeConfig: () => ({ public: {} }),
			useState: () => ref(null),
			useRequestFetch: () => () => {},
			fetch: async (_url, options) => {
				signal = options.signal
				return new Response("fixture", { headers: { "content-length": "7" } })
			},
		})
		const progress = []
		const blob = await makeClient().requestBlob("/fixture", {
			signal: controller.signal,
			onProgress: (...event) => progress.push(event),
		})
		assert.equal(await blob.text(), "fixture")
		assert.deepEqual(progress, [[0, 7], [7, 7]])
		controller.abort()
		assert.equal(signal.aborted, true)
	})

	test(`${app}: a cancellable request still has a deadline`, async () => {
		const code = source(app, "composables/core/useApiBase.ts")
		const caller = new AbortController()
		let expire, cleared = false
		const makeClient = loadComposable(code.slice(code.indexOf("type RequestState")), "useApiBase", {
			useNuxtApp: () => ({}), useRuntimeConfig: () => ({ public: {} }),
			useState: () => ref(null), isYscpPath: () => false,
			setTimeout: (callback, duration) => { assert.equal(duration, 5000); expire = callback; return 1 },
			clearTimeout: () => { cleared = true },
			useRequestFetch: () => (_url, { signal }) => new Promise((resolve) => {
				signal.addEventListener("abort", () => resolve({ success: true, data: signal.reason.message }))
			}),
		})
		const pending = makeClient().request("/fixture", { signal: caller.signal })
		expire()
		assert.equal(await pending, "timeout")
		assert.equal(caller.signal.aborted, false)
		assert.equal(cleared, true)
	})

	test(`${app}: NVR search and download use the same cancel signal, and download keeps its deadline`, async () => {
		const code = source(app, "composables/systems/surveillance/useNvrApi.ts")
		const search = code.slice(code.indexOf("const searchRecordings"), code.indexOf("const startPlayback"))
		const download = code.slice(code.indexOf("const downloadRecording"), code.indexOf("const stopPlayback"))
		const signal = new AbortController().signal
		const { searchRecordings, downloadRecording } = loadComposable(
			search + download,
			"{ searchRecordings, downloadRecording }",
			{ request: async (_path, options) => options, requestBlob: async (_path, options) => options },
		)
		assert.equal((await searchRecordings(1, {}, signal)).signal, signal)
		const options = await downloadRecording(1, {}, { signal })
		assert.equal(options.signal, signal)
		assert.equal(options.timeout, 600_000)
	})

	test(`${app}: license state is refreshed for a new login and rejects stale activation rights`, async () => {
		const code = source(app, "composables/core/useLicense.ts")
		const nuxtApp = {}
		const state = new Map()
		const requests = []
		const user = ref({ id: 1, role: "admin" })
		const useState = (key, initial = () => null) => {
			if (!state.has(key)) state.set(key, ref(initial()))
			return state.get(key)
		}
		useState("auth_token").value = "admin-session"
		const create = loadComposable(code.slice(code.indexOf("const DEFAULT_LICENSE")), "useLicense", {
			computed, readonly: (value) => value, useState, useNuxtApp: () => nuxtApp,
			useAuth: () => ({ user, isAuthenticated: computed(() => Boolean(user.value)) }),
			useApiBase: () => ({ request: (_path, options) => {
				const request = Promise.withResolvers()
				requests.push({ ...request, options })
				return request.promise
			} }),
		})
		const admin = create().fetchLicense()
		const sameAdmin = create().fetchLicense()
		assert.equal(requests.length, 1)
		user.value = { id: 2, role: "user" }
		useState("auth_token").value = "user-session"
		const regularUser = create()
		const pending = regularUser.fetchLicense()
		assert.equal(regularUser.isLoaded.value, false)
		assert.equal(requests.length, 2)
		requests[1].resolve({ features: [], canActivate: false })
		await pending
		requests[0].resolve({ features: ["fixture"], canActivate: true })
		await Promise.all([admin, sameAdmin])
		assert.equal(regularUser.isLoaded.value, true)
		assert.equal(regularUser.license.value.canActivate, false)

		// A forced read after a setting change starts a new request and owns the result.
		user.value = { id: 3, role: "admin" }
		useState("auth_token").value = "third-session"
		const ordinary = regularUser.fetchLicense()
		const forced = regularUser.fetchLicense({ force: true })
		const secondForced = regularUser.fetchLicense({ force: true })
		assert.equal(requests.length, 5)
		assert.deepEqual(requests[3].options, { cache: "no-store" })
		requests[4].resolve({ features: ["current"], canActivate: true })
		await secondForced
		requests[3].resolve({ features: ["stale-forced"], canActivate: true })
		requests[2].resolve({ features: ["stale"], canActivate: true })
		await Promise.all([ordinary, forced])
		assert.deepEqual(regularUser.license.value.features, ["current"])
	})

	test(`${app}: stale REST does not replace a WebSocket update or revive a removed device`, async () => {
		const code = source(app, "composables/systems/devices/useDeviceConnectivity.ts")
		const request = Promise.withResolvers()
		const create = loadComposable(code.slice(code.indexOf("type DeviceConnectivitySnapshotItem")), "useDeviceConnectivity", {
			ref, computed, onScopeDispose: () => {},
			DEVICE_CONNECTIVITY_DEBOUNCE_MS: 0,
			useDeviceApi: () => ({ getDeviceConnectivity: () => request.promise }),
		})
		const state = create()
		const refreshed = state.refresh([1, 2, 3])
		state.applyWsStatus(1, "online")
		state.removeDevice(2)
		request.resolve({ items: [{ device_id: 1, status: "offline" }, { device_id: 2, status: "online" }] })
		await refreshed
		assert.equal(state.getStatus(1), "online")
		assert.equal(state.getStatus(2), "unknown")
		assert.equal(state.getStatus(3), "unknown")
		assert.equal(state.isLoading(3), false)
	})

	test(`${app}: vehicle refresh keeps both locations and recognizes a whole-site event`, () => {
		const code = source(app, "utils/vehicleAccessPassageStats.ts")
		const merge = loadComposable(code.slice(code.indexOf("export const parseVehicleAccessEventLocationIds")),
			"mergeVehicleAccessEventLocations", {})
		const initial = merge(undefined, { locationId: 1 })
		assert.deepEqual(merge(initial, { locationId: 2 }), { locationIds: [1, 2] })
		assert.equal(merge(initial, {}), null)
		assert.equal(merge(null, { locationId: 3 }), null)
	})

	test(`${app}: leaving the settings page flushes a changed value and blocks a failed save`, async () => {
		const code = source(app, "composables/core/useRuntimeConfigPage.ts")
		let mount, leave, changed, scheduled
		let fail = true
		const saved = []
		const create = loadComposable(code.slice(code.indexOf("type RuntimeConfigResponse")), "useRuntimeConfigPage", {
			ref, computed, reactive: (value) => value, nextTick: (fn) => fn(),
			watch: (_target, fn) => { changed ??= fn },
			onMounted: (fn) => { mount = fn }, onBeforeUnmount: () => {},
			onBeforeRouteLeave: (fn) => { leave = fn },
			setTimeout: (fn) => { scheduled = fn; return 1 }, clearTimeout: () => { scheduled = undefined },
			useAdminOnly: () => ref(true), useToast: () => ({}), useErrorHandler: () => ({ handleError() {} }),
			mergeRuntimeFormValues: (_schema, values) => values, decorateRuntimeFormExtras: () => ({}),
			validateRuntimeConfigForSave: () => null, buildRuntimePayloadForSave: (_schema, form) => ({ ...form }),
			useApiBase: () => ({ request: async (_path, options) => {
				if (options.method !== "PUT") {
					assert.equal(options.cache, "no-store")
					return { schema: {}, values: { setting: saved.at(-1) ?? "old" } }
				}
				if (fail) throw new Error("fixture")
				saved.push(options.body.values.setting)
				return { applied: true }
			} }),
		})
		const page = create()
		mount()
		await Promise.resolve()
		page.form.setting = "new"
		changed()
		assert.equal(typeof scheduled, "function")
		assert.equal(await leave(), false)
		assert.equal(page.hasUnsavedChanges.value, true)
		fail = false
		assert.equal(await leave(), true)
		assert.deepEqual(saved, ["new"])
		assert.equal(page.hasUnsavedChanges.value, false)
		assert.equal(scheduled, undefined)
	})
}

test("YSOP snapshot reconnect registers the listener before a single calibration", () => {
	const code = source("central", "composables/monitoring/useMonitoringSnapshotWebSocket.ts")
	const connected = ref(true)
	let notify, subscribed = false, calibrations = 0
	const create = loadComposable(code.slice(code.indexOf("type MonitoringSnapshotWebSocketOptions")),
		"useMonitoringSnapshotWebSocket", {
			ref,
			getCurrentScope: () => undefined,
			useWebSocket: () => ({
				isConnected: connected,
				on: () => { subscribed = true },
				off: () => { subscribed = false },
			}),
			watch: (_sources, callback) => { notify = callback; callback(); return () => {} },
		})
	const sync = create({
		onSnapshotUpdated() {},
		onReconnect() { assert.equal(subscribed, true); calibrations++ },
	})
	sync.start()
	assert.equal(calibrations, 0)
	connected.value = false
	notify()
	connected.value = true
	notify()
	notify()
	assert.equal(calibrations, 1)
	sync.stop()
	assert.equal(subscribed, false)
})

test("YSOP reconnect refresh survives a failed load, coalesces, and cancels on view change", async () => {
	const code = source("central", "composables/monitoring/modbus/useStatusSnapshotRaceChannel.ts")
	const create = loadComposable(code.slice(code.indexOf("export type SnapshotRaceContext")),
		"createStatusSnapshotRaceChannel", {})
	const race = create()
	const first = Promise.withResolvers()
	let refreshes = 0
	const recover = async () => { refreshes++ }
	const active = race.runSnapshotLoad(undefined, () => first.promise)
	const queued = race.runSnapshotLoad(undefined, recover, true)
	assert.equal(race.runSnapshotLoad(undefined, recover, true), queued)
	first.reject(new Error("fixture"))
	await assert.rejects(active, /fixture/)
	await queued
	assert.equal(refreshes, 1)

	const old = Promise.withResolvers()
	const oldLoad = race.runSnapshotLoad(undefined, async ({ isStale }) => {
		await old.promise
		assert.equal(isStale(), true)
	})
	await Promise.resolve()
	const abandoned = race.runSnapshotLoad(undefined, recover, true)
	race.invalidate()
	old.resolve()
	await Promise.all([abandoned, oldLoad])
	assert.equal(refreshes, 1)
})

test("YSOP wall does not start timers when initialization finishes after unmount", async () => {
	const code = source("central", "composables/systems/multimedia/useMultimediaWallDashboard.ts")
	const start = code.indexOf("let clockTimer")
	const end = code.indexOf("\n\treturn {", start)
	const pending = Promise.withResolvers()
	let mount, unmount, started = 0
	const pager = { start() { started++ }, stop() {} }
	loadComposable("let active = false\n" + code.slice(start, end), "undefined", {
		api: { getSettings: () => pending.promise }, settings: ref({}), gateError: ref(null),
		loadEnvSnapshot: async () => {}, WALL_ENV_REFRESH_MS: 1000, announcementPager: pager, schedulePager: pager,
		usePolling: () => ({ start() { started++ }, stop() {} }),
		onMounted: (fn) => { mount = fn }, onBeforeUnmount: (fn) => { unmount = fn },
		setInterval: () => { started++; return 1 }, clearInterval: () => {},
	})
	const mounted = mount()
	unmount()
	pending.resolve({ settings: {} })
	await mounted
	assert.equal(started, 0)
})

for (const app of ["central", "construction"]) {
	test(`${app}: useWsReconnectSync syncs once per reconnect, not on first connect`, () => {
		const code = source(app, "composables/monitoring/useWsReconnectSync.ts")
		const load = (isConnected, active) => {
			let onChange
			let calls = 0
			const useWsReconnectSync = loadComposable(
				code.slice(code.indexOf("type UseWsReconnectSyncOptions")),
				"useWsReconnectSync",
				{
					useWebSocket: () => ({ isConnected }),
					watch: (_source, handler) => ((onChange = handler), () => {}),
					onScopeDispose: () => {},
					toValue: (v) => (v && typeof v === "object" && "value" in v ? v.value : v),
				},
			)
			useWsReconnectSync({ callback: () => { calls++ }, active })
			return { change: (now, before) => onChange(now, before), calls: () => calls }
		}

		const first = load(ref(false), true)
		first.change(true, false)
		assert.equal(first.calls(), 0)
		first.change(false, true)
		first.change(true, false)
		assert.equal(first.calls(), 1)

		const gated = load(ref(true), ref(false))
		gated.change(false, true)
		gated.change(true, false)
		assert.equal(gated.calls(), 0)
	})
}
