// https://nuxt.com/docs/api/configuration/nuxt-config
import { existsSync } from "node:fs"
import { createRequire } from "node:module"
import { resolve } from "node:path"
import { pathToFileURL } from "node:url"
import { toLegacyRouteRedirectRules } from "./app/config/legacyRouteRedirects"
import productVersion from "./public/ba-version-source.json"

const requireFromProject = createRequire(import.meta.url)
const requireFromNuxt = createRequire(requireFromProject.resolve("nuxt/package.json"))
const routeBlockPlugin = "vue-router/volar/sfc-route-blocks"

/** 僅 monorepo `nuxt dev`；Vercel／獨立 frontend repo 沒有此檔，略過 */
const socketIoProxyFile = resolve(process.cwd(), "../scripts/nuxtSocketIoUpgradeProxy.mjs")
const {
	attachSocketIoUpgradeProxy = () => false,
	socketIoUpgradeVitePlugin = () => ({ name: "ba-socketio-upgrade-proxy-noop" }),
} = existsSync(socketIoProxyFile)
	? await import(pathToFileURL(socketIoProxyFile).href)
	: {}

export default defineNuxtConfig({
	compatibilityDate: "2025-07-15",
	devtools: { enabled: false },

	modules: [
		"@nuxt/image",
		"@nuxt/scripts",
		"@nuxt/test-utils",
		"@nuxtjs/tailwindcss",
		(_options, nuxt) => {
			// Resolve the Volar plugin from the Vue Router dependency Nuxt uses.
			nuxt.hook("modules:done", () => {
				nuxt.hook("prepare:types", ({ tsConfig }) => {
					const plugins = tsConfig.vueCompilerOptions?.plugins
					if (!plugins) return
					const index = plugins.indexOf(routeBlockPlugin)
					if (index >= 0) plugins[index] = requireFromNuxt.resolve(routeBlockPlugin)
				})
			})
		},
	],

	// 應用程式設定
	app: {
		head: {
			title: "YSOP 中央管理平台",
			meta: [
				{ charset: "utf-8" },
				{ name: "viewport", content: "width=device-width, initial-scale=1" },
				{ name: "description", content: "樓宇自動化監控與管理系統" },
			],
			link: [
				{ rel: "icon", type: "image/x-icon", href: "/favicon.ico" },
				{
					rel: "stylesheet",
					href: "https://fonts.googleapis.com/css2?family=Noto+Serif+TC:wght@400;600;800&display=swap",
				},
			],
			script: [{ src: "/theme-init.js", tagPosition: "head" }],
		},
	},

	// CSS 全域樣式
	css: ["~/assets/css/tailwind.css"],

	// TypeScript 配置
	typescript: {
		strict: false,
		typeCheck: false,
		// Playwright 設定／e2e 不在 Nuxt 預設 node include；納入後才有 node:path／process 型別
		nodeTsConfig: {
			include: ["../playwright.config.ts", "../e2e/**/*.ts"],
		},
	},

	// cardQrUtils 使用 CJS 套件 qrcode；dev 預先 bundle 避免整頁重載
	// Socket.IO：僅 scripts/nuxtSocketIoUpgradeProxy（勿再掛 vite.server.proxy，會搶 upgrade）
	vite: {
		plugins: [socketIoUpgradeVitePlugin()],
		optimizeDeps: {
			include: ["qrcode"],
		},
	},

	hooks: {
		listen(server) {
			attachSocketIoUpgradeProxy(server)
		},
	},

	// 開發伺服器配置 - 開放區域網路存取
	devServer: {
		host: "0.0.0.0", // 監聽所有網路介面，允許區域網路存取
		port: 3000, // 預設端口，可根據需要修改
	},

	// Nuxt Image 配置
	image: {
		// 啟用現代圖片格式（WebP、AVIF）
		format: ["webp", "avif", "jpg", "png"],
		// 圖片品質設定
		quality: 80,
		// 響應式圖片尺寸
		screens: {
			xs: 320,
			sm: 640,
			md: 768,
			lg: 1024,
			xl: 1280,
			xxl: 1536,
		},
		// 預設提供者設定
		providers: {
			// 使用內建提供者處理本地圖片
			ipx: {},
		},
	},

	runtimeConfig: {
		public: {
			// 同機部署：同源 /api，由 Nitro routeRules 代理至後端
			apiBase: "/api",
			websocketUrl: "",
			secureCookie: undefined,
			productCode: "YS One Platform",
			appVersion: productVersion.version,
			deviceModelsLocked: process.env.NODE_ENV === "production" ? "1" : "0",
		},
	},

	nitro: {
		// Nitro timing can inject a missing relative helper into standalone server chunks.
		...(process.env.NODE_ENV === "production" ? { timing: false } : {}),
		routeRules: {
			"/api/**": {
				proxy: "http://127.0.0.1:4000/api/**",
			},
			...toLegacyRouteRedirectRules(),
		},
	},
})
