import { readFile } from "node:fs/promises"
import { resolve } from "node:path"
import productVersion from "../../public/ba-version-source.json"

export default defineEventHandler(async (event) => {
	setHeader(event, "Cache-Control", "no-store")
	try {
		const build = JSON.parse(await readFile(resolve("ba-build.json"), "utf8"))
		if (build.productCode === productVersion.productCode && build.version === productVersion.version &&
			typeof build.buildId === "string" && build.buildId) {
			return { ...productVersion, buildId: build.buildId }
		}
	} catch {
		// Standalone deployments have no Windows build descriptor.
	}
	return productVersion
})
