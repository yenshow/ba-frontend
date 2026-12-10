/**
 * 人流統計地點（工地位置）
 * 參考 EnvironmentLocation，用於地點管理系統
 *
 * 包含配置信息和業務統計信息
 */
export interface PeopleCountingLocation {
	// 配置信息（來自地點管理系統）
	id?: string
	/** 同區域內地點排序（小者在前） */
	sortOrder?: number
	name: string // 地點名稱（工地名稱）
	locationType?: "people_counting" // 地點類型
	personGroupIds?: number[] // 對應的 person_group.id 列表（YSCP）
	entryDoorIds?: number[] // 入口設備 IDs（YSCP）
	exitDoorIds?: number[] // 出口設備 IDs（YSCP）
	/** 資料來源：yscp（預設）/ access_control / isapi_camera / soyal */
	dataSource?: "yscp" | "access_control" | "isapi_camera" | "soyal"
	/** 本系統門禁設備 IDs（dataSource 為 access_control 時使用） */
	entryDeviceIds?: number[]
	exitDeviceIds?: number[]
	/** access_control：入口進出事件調閱攝影機 */
	entryEventCameraDeviceId?: number | null
	entryEventCameraNvrTrackId?: number | null
	/** access_control：出口進出事件調閱攝影機 */
	exitEventCameraDeviceId?: number | null
	exitEventCameraNvrTrackId?: number | null
	/** 攝影機設備 IDs（dataSource 為 isapi_camera 且人流統計模式） */
	cameraDeviceIds?: number[]
	/** 人臉辨識：進場攝影機 */
	entryCameraDeviceIds?: number[]
	/** 人臉辨識：出場攝影機 */
	exitCameraDeviceIds?: number[]
	/**
	 * isapi_camera 模式：
	 * - people_counting：顯示分區進／出
	 * - face_recognition：顯示人員群組＋名單（進／出攝影機）
	 */
	cameraMode?: "people_counting" | "face_recognition"
	/** 優先使用 RegionList 當作人員群組（true=依區域/單位統計與顯示） */
	preferRegion?: boolean
	/** 進出紀錄表格顯示欄位（順序固定，僅控制顯示與否） */
	logDisplayColumns?: string[]
	/** 主畫面排版（Construction） */
	dashboardLayout?: "events_groups" | "group_cards"
	/** 人臉辨識：比對準確度下限（0–100，預設 50） */
	faceSimilarityThreshold?: number
	/** 進場／出場／在場人數顯示名稱（可選；空白＝系統預設） */
	statLabels?: {
		entry?: string
		exit?: string
		current?: string
	}
	entrySoyalDeviceId?: number | null
	exitSoyalDeviceId?: number | null
	entrySoyalArea?: number
	entrySoyalNode?: number
	entrySoyalDoor?: number
	entrySoyalIoBank?: "Main" | "WG"
	exitSoyalArea?: number
	exitSoyalNode?: number
	exitSoyalDoor?: number
	exitSoyalIoBank?: "Main" | "WG"
	/** @deprecated */
	soyalLink?: {
		enabled?: boolean
		area?: number
		node?: number
		door?: number
		ioBank?: "Main" | "WG"
	}

	// 業務統計信息（來自業務 API）
	locationId?: number // 業務層的地點 ID（數字格式，用於 API 調用）
	/** 區域（如：北部、中部、南部；由 zones.name 推導，供總覽分組） */
	region?: string
	/** 所屬區域／樓層名稱（zones.name，與地點管理一致） */
	zoneName?: string
	status?: "active" | "equipment_anomaly" | "intrusion_detected" // 狀態：正常、設備異常、非名單入侵
	entryCount?: number // 今日進場人數
	exitCount?: number // 今日出場人數
	/** 門禁／YSCP：今日在場人數（後端可能直接回傳） */
	currentCount?: number
	units?: PeopleCountingUnit[] // 關聯的單位
	// 注意：cameras 已移除（不會有攝影機串流功能）
}

/**
 * 人流統計樓層
 * 參考 EnvironmentZone，用於地點管理系統
 */
export interface PeopleCountingZone {
	id?: string
	name: string // 樓層名稱（如：1F、2F）
	/** 區域排序（小者在前） */
	sortOrder?: number
	locations: PeopleCountingLocation[] // 地點列表（工地列表）
}

/**
 * 人員群組
 */
export interface PeopleCountingUnit {
	id: number
	locationId: number
	name: string
	capacity: number
	currentCount?: number
	/** 累計進場（可選；攝影機站點級統計改在 location，非單位） */
	entryCount?: number
	/** 累計出場（可選） */
	exitCount?: number
	/** 允許帶額外欄位（讓完整報表 snapshot 型別可直接復用） */
	[key: string]: unknown
}

/**
 * 人員資訊
 */
export interface PeopleCountingPersonnel {
	id: number
	unitId: number
	employeeId: string // 工號
	name: string
	// 注意：不包含 title（職稱），根據規劃不需要顯示職稱
	photoUrl?: string // 照片 URL（Base64 解碼後）
	// 計算欄位
	lastEntryTime?: string // 最近進場時間（完整格式）
	lastExitTime?: string // 最近出場時間（完整格式）
	lastEntryDate?: string // 最近進場日期（不含時分秒，如：2026/01/19）
	entryTime?: string // 進場時間（時分秒，如：09:30:00）
	exitTime?: string // 離場時間（時分秒，如：17:30:00）
	isPresent?: boolean // 在場狀態
	isTodayEntry?: boolean // 是否為今日進場
}

/**
 * 進出場記錄
 */
export interface PeopleCountingLog {
	id: string | number // 支援字串或數字（實際資料沒有 id，需要生成）
	locationId: number // 改為 locationId（對應 PeopleCountingLocation）
	unitId: number
	personnelId?: number // 如果是名單內人員
	deviceId: number // 攝影機設備 ID
	eventType: "entry" | "exit" | "failed" // 進入 / 離開 / 失敗（未註冊或無法判定）
	/** 事件欄顯示文字（進入/離開/飲酒/醉酒/失敗等） */
	eventLabel?: string
	/** 驗證方式顯示（僅門禁：人臉/卡片/指紋） */
	verifyMethod?: string | null
	/** 口罩：有／無；unknown／缺值為 null（僅門禁 ISAPI） */
	mask?: string | null
	/** 酒精濃度數值（僅門禁 ISAPI alcoholDetectionInfo） */
	alcoholValue?: number | null
	/** 酒精濃度單位：mg/100ml｜mg/L */
	alcoholUnit?: string | null
	/** 人臉比對準確度（0–100，僅人臉辨識模式） */
	similarity?: number | null
	employeeId?: string // 工號（用於非名單人員）
	personName?: string // 姓名
	deviceScreenshotUrl?: string // 設備截圖
	deviceName?: string // 出入口設備名稱（來自 deviceaccess.door dev_name）
	/** 後端可能仍帶此欄；畫面已不顯示「人次」，僅依事件類型判斷進／出 */
	count?: number
	// 注意：不包含 modelingPhotoUrl（建模照片），根據規劃已移除此欄位
	timestamp: string
	// 關聯資料
	unit?: PeopleCountingUnit
	unitName?: string // 人員群組名稱（支援直接提供，避免需要關聯查詢）
	personnel?: PeopleCountingPersonnel
	// 注意：device 已移除（不會有攝影機串流功能）
}
