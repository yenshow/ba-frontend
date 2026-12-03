import { useApiBase } from "~/composables/core/useApiBase"

export type SoyalVirtualNode = {
	area: number
	node: number
	online: boolean
	polled?: boolean | null
	stale?: boolean
	ctlCode?: string | null
	netFamily?: string | null
	main?: {
		door?: boolean | null
		doorRelay?: boolean | null
		alarming?: boolean | null
	} | null
	wg?: {
		door?: boolean | null
		doorRelay?: boolean | null
		alarming?: boolean | null
	} | null
	updatedAt?: string | null
}

export type SoyalNodesResponse = {
	device_id: number
	device_name?: string
	host?: {
		quality?: string
		reachable?: boolean
		version?: string | null
		stale?: boolean
		lastError?: string | null
	}
	nodes: SoyalVirtualNode[]
	error?: string
	updated_at?: string | null
}

export const useSoyalDeviceApi = () => {
	const { request } = useApiBase()

	const listNodes = async (deviceId: number): Promise<SoyalNodesResponse> => {
		const data = await request<SoyalNodesResponse>(
			`/devices/${deviceId}/soyal/nodes`
		)
		return {
			...data,
			nodes: Array.isArray(data?.nodes) ? data.nodes : [],
		}
	}

	return { listNodes }
}
