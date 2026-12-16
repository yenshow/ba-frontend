<template>
	<Teleport to="body">
		<Transition name="dialog-fade">
			<div
				v-if="modelValue"
				class="fixed inset-0 z-[2000] flex items-center justify-center bg-[rgba(5,24,40,0.8)] backdrop-blur-[10px]"
			>
				<div
					class="dialog-panel-bg flex max-h-[90vh] w-full max-w-md flex-col gap-4 overflow-hidden rounded-3xl pb-7 pl-7 pr-0 pt-7 2xl:max-w-lg 2xl:gap-6 2xl:pb-8 2xl:pl-8 2xl:pr-0 2xl:pt-8"
				>
					<header class="flex items-center justify-between pr-7 2xl:pr-8">
						<h3 class="text-xl font-semibold tracking-[4px] text-white 2xl:text-2xl">
							{{ editingDevice ? "編輯設備" : "新增設備" }}
						</h3>
						<div class="flex items-center gap-3">
							<FormChangeIndicator
								v-if="hasUnsavedChanges"
								:has-changes="hasUnsavedChanges"
								:changed-fields="changedFieldsList"
								:message="changeSummary"
							/>
							<button
								type="button"
								class="cursor-pointer border-none bg-transparent text-[1.75rem] leading-none text-white transition-opacity hover:opacity-70"
								aria-label="關閉對話框"
								@click="handleClose"
							>
								&times;
							</button>
						</div>
					</header>

					<p v-if="displayErrorMessage" class="form-error-text shrink-0 mr-7 2xl:mr-8" role="alert">
						{{ displayErrorMessage }}
					</p>

					<form
						novalidate
						@submit.prevent="handleSubmit"
						:id="deviceFormId"
						class="show-scrollbar flex flex-1 flex-col gap-4 overflow-y-auto pb-4 pr-7 2xl:gap-6 2xl:pb-6 2xl:pr-8"
					>
						<fieldset
							:disabled="!canWrite"
							class="flex min-w-0 flex-col gap-4 border-0 p-0 2xl:gap-6"
						>
							<label class="flex flex-col gap-2 text-sm text-white/80 2xl:gap-2.5 2xl:text-base">
								<span>設備名稱<span class="required-mark">*</span></span>
								<input
									v-model="localFormData.name"
									type="text"
									required
									class="form-input"
									placeholder="例如：控制器"
								/>
							</label>
							<label
								v-if="deviceEnableFeature"
								class="flex items-center gap-3 text-sm text-white/80 2xl:gap-4 2xl:text-base"
							>
								<span class="relative inline-flex cursor-pointer items-center">
									<input
										v-model="localFormData.enabled"
										type="checkbox"
										class="peer sr-only"
										aria-label="設備啟用狀態"
									/>
									<div
										class="peer h-6 w-11 rounded-full bg-white/20 after:absolute after:left-[4px] after:top-[2px] after:h-5 after:w-5 after:rounded-full after:bg-white after:transition-all after:content-[''] peer-checked:bg-emerald-500 peer-checked:after:translate-x-full peer-checked:after:border-white peer-focus:outline-none 2xl:h-7 2xl:w-14 2xl:after:h-6 2xl:after:w-6"
									></div>
									<span class="ml-3 text-sm 2xl:text-base">{{
										localFormData.enabled ? "已啟用" : "已停用"
									}}</span>
								</span>
							</label>
							<label
								v-if="deviceTypeCode === 'camera'"
								class="flex flex-col gap-2 text-sm text-white/80 2xl:gap-2.5 2xl:text-base"
							>
								<span>群組</span>
								<input
									v-model="cameraGroup"
									type="text"
									class="form-input"
									placeholder="例如：大門、工地 A 區"
									aria-label="攝影機群組"
								/>
							</label>
							<label
								v-if="deviceTypeCode === 'camera'"
								class="flex flex-col gap-2 text-sm text-white/80 2xl:gap-2.5 2xl:text-base"
							>
								<span>型號分類<span class="required-mark">*</span></span>
								<FilterDropdown
									v-model="cameraCategoryCode"
									:options="cameraCategoryOptions"
									placeholder="請選擇型號分類"
									@update:modelValue="onCameraCategoryChange"
								/>
							</label>
							<label class="flex flex-col gap-2 text-sm text-white/80 2xl:gap-2.5 2xl:text-base">
								<span>設備型號<span class="required-mark">*</span></span>
								<FilterDropdown
									v-model="modelIdString"
									:options="deviceModelOptions"
									:placeholder="cameraModelPlaceholder"
									:disabled="deviceTypeCode === 'camera' && !cameraCategoryCode"
									@update:modelValue="onModelChange"
								/>
								<p
									v-if="filteredDeviceModels.length === 0 && !isLoadingDeviceModels"
									class="mt-1 text-xs text-amber-300"
								>
									{{
										deviceTypeCode === "camera" && !cameraCategoryCode
											? "請先選擇型號分類"
											: canPlatformAdmin
												? "請先在「型號管理」中建立設備型號"
												: "目前無可用型號，請聯繫平台管理員新增"
									}}
								</p>
							</label>

							<template v-if="deviceTypeCode === 'controller'">
								<label class="flex flex-col gap-2 text-sm text-white/80 2xl:gap-2.5 2xl:text-base">
									<span>主機位址<span class="required-mark">*</span></span>
									<input
										v-model="controllerConfig.host"
										type="text"
										required
										:pattern="DEVICE_IPV4_HOST_PATTERN"
										class="form-input"
										placeholder="區網或公網 IP，例如：192.168.2.205"
										aria-label="控制器主機位址"
									/>
								</label>
								<label class="flex flex-col gap-2 text-sm text-white/80 2xl:gap-2.5 2xl:text-base">
									<span>端口<span class="required-mark">*</span></span>
									<input
										v-model.number="controllerConfig.port"
										type="number"
										min="1"
										max="65535"
										required
										class="form-input"
										:placeholder="isHcnetSdkController ? '例如：8000' : '例如：502'"
										:disabled="isControllerPortInherited"
										:aria-label="isHcnetSdkController ? 'SDK 端口' : 'Modbus 端口'"
									/>
									<p class="text-xs text-white/50 2xl:text-sm">
										可填 NAT 對外埠（現場內部仍為 502／8000）
									</p>
								</label>
								<template v-if="isHcnetSdkController">
									<label
										class="flex flex-col gap-2 text-sm text-white/80 2xl:gap-2.5 2xl:text-base"
									>
										<span>帳號<span class="required-mark">*</span></span>
										<input
											v-model="controllerConfig.username"
											type="text"
											required
											class="form-input"
											placeholder="預設 admin，可修改"
											aria-label="梯控登入帳號"
										/>
									</label>
									<label
										class="flex flex-col gap-2 text-sm text-white/80 2xl:gap-2.5 2xl:text-base"
									>
										<span>密碼<span class="required-mark">*</span></span>
										<div class="relative w-full">
											<input
												v-model="controllerConfig.password"
												:type="showControllerPassword ? 'text' : 'password'"
												required
												class="form-input w-full pr-12"
												:placeholder="devicePasswordSet ? '已設定（留空則沿用）' : '請輸入設備登入密碼'"
												:aria-label="
													showControllerPassword ? '梯控密碼（已顯示）' : '梯控密碼（已隱藏）'
												"
											/>
											<button
												type="button"
												class="absolute inset-y-0 right-0 flex w-12 items-center justify-center text-white/50 transition-colors hover:text-white/80 focus:outline-none"
												:aria-label="showControllerPassword ? '隱藏密碼' : '顯示密碼'"
												@click="showControllerPassword = !showControllerPassword"
											>
												<svg
													v-if="!showControllerPassword"
													class="h-5 w-5"
													fill="none"
													stroke="currentColor"
													viewBox="0 0 24 24"
												>
													<path
														stroke-linecap="round"
														stroke-linejoin="round"
														stroke-width="2"
														d="M15 12a3 3 0 11-6 0 3 3 0 016 0z"
													/>
													<path
														stroke-linecap="round"
														stroke-linejoin="round"
														stroke-width="2"
														d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z"
													/>
												</svg>
												<svg
													v-else
													class="h-5 w-5"
													fill="none"
													stroke="currentColor"
													viewBox="0 0 24 24"
												>
													<path
														stroke-linecap="round"
														stroke-linejoin="round"
														stroke-width="2"
														d="M13.875 18.825A10.05 10.05 0 0112 19c-4.478 0-8.268-2.943-9.543-7a9.97 9.97 0 011.563-3.029m5.858.908a3 3 0 114.243 4.243M9.878 9.878l4.242 4.242M9.88 9.88l-3.29-3.29m7.532 7.532l3.29 3.29M3 3l3.59 3.59m0 0A9.953 9.953 0 0112 5c4.478 0 8.268 2.943 9.543 7a10.025 10.025 0 01-4.132 5.411m0 0L21 21"
													/>
												</svg>
											</button>
										</div>
									</label>
								</template>
								<template v-else>
									<div class="flex flex-col gap-3 text-sm text-white/80 2xl:text-base">
										<div class="flex items-center justify-between gap-2">
											<span class="font-medium text-white/90">DI/DO 主／副機</span>
											<button
												type="button"
												class="flex h-8 min-w-8 items-center justify-center rounded-lg border border-dashed border-white/25 bg-white/5 px-2 text-sm text-white/80 transition-colors hover:border-cyan-400/50 hover:bg-white/10 hover:text-white 2xl:h-9 2xl:min-w-9 2xl:text-base"
												aria-label="新增副機"
												@click="handleAddSlaveIoModule"
											>
												+
											</button>
										</div>
										<p class="text-xs text-white/50 2xl:text-sm">
											平台只連主機 IP；副機實體串接。通道 1-based（存檔為 0-based
											位址）；DI／DO 類型在各地點點位設定，不在此區分。
										</p>
										<div
											v-for="(row, idx) in ioModuleRows"
											:key="`${row.role}-${row.moduleId}`"
											class="rounded-lg border border-white/10 bg-white/5 p-3"
										>
											<div class="mb-2 flex items-center justify-between gap-2">
												<span class="text-white/90">
													{{ row.role === "master" ? "主機" : `副機 ID ${row.moduleId}` }}
												</span>
												<button
													v-if="row.role === 'slave'"
													type="button"
													class="text-xs text-red-300 hover:text-red-200"
													:aria-label="`移除副機 ${row.moduleId}`"
													@click="handleRemoveSlaveIoModule(idx)"
												>
													移除
												</button>
											</div>
											<div class="grid grid-cols-1 gap-2 sm:grid-cols-3">
												<label class="flex flex-col gap-1">
													<span class="text-xs text-white/60">序號</span>
													<input
														v-model="row.serial"
														type="text"
														class="form-input"
														placeholder="選填"
														:aria-label="`模組 ${row.moduleId} 序號`"
													/>
												</label>
												<label class="flex flex-col gap-1">
													<span class="text-xs text-white/60">起點（通道）</span>
													<input
														v-model.number="row.channelStart"
														type="number"
														min="1"
														class="form-input"
														:disabled="row.role === 'master'"
														:aria-label="`模組 ${row.moduleId} 起點通道`"
													/>
												</label>
												<label class="flex flex-col gap-1">
													<span class="text-xs text-white/60">迄點（通道）</span>
													<input
														v-model.number="row.channelEnd"
														type="number"
														min="1"
														class="form-input"
														:aria-label="`模組 ${row.moduleId} 迄點通道`"
													/>
												</label>
											</div>
										</div>
									</div>
								</template>
							</template>

							<template v-if="deviceTypeCode === 'camera' && !isNvrCameraCategory">
								<label class="flex flex-col gap-2 text-sm text-white/80 2xl:gap-2.5 2xl:text-base">
									<span>設備 IP 位址<span class="required-mark">*</span></span>
									<input
										v-model="cameraIp"
										type="text"
										required
										:pattern="DEVICE_IPV4_HOST_PATTERN"
										class="form-input"
										placeholder="區網或公網 IP，例如：192.168.2.102"
										aria-label="攝影機設備 IP 位址"
									/>
								</label>
								<label class="flex flex-col gap-2 text-sm text-white/80 2xl:gap-2.5 2xl:text-base">
									<span>RTSP 埠<span class="required-mark">*</span></span>
									<input
										v-model.number="cameraPort"
										type="number"
										min="1"
										max="65535"
										required
										class="form-input"
										placeholder="預設 554；NAT 對外埠如 8554"
										aria-label="攝影機 RTSP 埠"
									/>
								</label>
								<label class="flex flex-col gap-2 text-sm text-white/80 2xl:gap-2.5 2xl:text-base">
									<span>帳號<span class="required-mark">*</span></span>
									<input
										v-model="cameraUsername"
										type="text"
										required
										class="form-input"
										placeholder="預設 admin，可修改"
										aria-label="攝影機登入帳號"
									/>
								</label>
								<label class="flex flex-col gap-2 text-sm text-white/80 2xl:gap-2.5 2xl:text-base">
									<span>密碼<span class="required-mark">*</span></span>
									<div class="relative w-full">
										<input
											v-model="cameraPassword"
											:type="showCameraPassword ? 'text' : 'password'"
											required
											class="form-input w-full pr-12"
											:placeholder="devicePasswordSet ? '已設定（留空則沿用）' : '請輸入設備登入密碼'"
											:aria-label="
												showCameraPassword ? '攝影機密碼（已顯示）' : '攝影機密碼（已隱藏）'
											"
										/>
										<button
											type="button"
											class="absolute inset-y-0 right-0 flex w-12 items-center justify-center text-white/50 transition-colors hover:text-white/80 focus:outline-none"
											:aria-label="showCameraPassword ? '隱藏密碼' : '顯示密碼'"
											@click="showCameraPassword = !showCameraPassword"
										>
											<svg
												v-if="!showCameraPassword"
												class="h-5 w-5"
												fill="none"
												stroke="currentColor"
												viewBox="0 0 24 24"
											>
												<path
													stroke-linecap="round"
													stroke-linejoin="round"
													stroke-width="2"
													d="M15 12a3 3 0 11-6 0 3 3 0 016 0z"
												/>
												<path
													stroke-linecap="round"
													stroke-linejoin="round"
													stroke-width="2"
													d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z"
												/>
											</svg>
											<svg
												v-else
												class="h-5 w-5"
												fill="none"
												stroke="currentColor"
												viewBox="0 0 24 24"
											>
												<path
													stroke-linecap="round"
													stroke-linejoin="round"
													stroke-width="2"
													d="M13.875 18.825A10.05 10.05 0 0112 19c-4.478 0-8.268-2.943-9.543-7a9.97 9.97 0 011.563-3.029m5.858.908a3 3 0 114.243 4.243M9.878 9.878l4.242 4.242M9.88 9.88l-3.29-3.29m7.532 7.532l3.29 3.29M3 3l3.59 3.59m0 0A9.953 9.953 0 0112 5c4.478 0 8.268 2.943 9.543 7a10.025 10.025 0 01-4.132 5.411m0 0L21 21"
												/>
											</svg>
										</button>
									</div>
								</label>
								<fieldset
									v-if="showTpLinkStreamSelector"
									class="flex flex-col gap-2 border-0 p-0 text-sm text-white/80 2xl:gap-2.5 2xl:text-base"
								>
									<legend class="mb-0">串流路徑<span class="required-mark">*</span></legend>
									<div class="flex flex-wrap gap-4">
										<label class="flex cursor-pointer items-center gap-2">
											<input
												v-model="cameraStreamPath"
												type="radio"
												name="camera-stream-path"
												value="stream1"
												class="h-4 w-4 accent-emerald-400"
												aria-label="stream1 主串流"
											/>
											<span>stream1（主串流）</span>
										</label>
										<label class="flex cursor-pointer items-center gap-2">
											<input
												v-model="cameraStreamPath"
												type="radio"
												name="camera-stream-path"
												value="stream2"
												class="h-4 w-4 accent-emerald-400"
												aria-label="stream2 子串流"
											/>
											<span>stream2（子串流）</span>
										</label>
									</div>
								</fieldset>
								<label
									v-if="showTpLinkStreamSelector"
									class="flex flex-col gap-2 text-sm text-white/80 2xl:gap-2.5 2xl:text-base"
								>
									<span>通道參數（Channel）</span>
									<input
										v-model.number="cameraChannel"
										type="number"
										min="1"
										max="64"
										class="form-input"
										placeholder="NVR 多路時填寫，例如：5"
										aria-label="RTSP channel 參數"
									/>
								</label>
								<div class="text-xs text-white/60 2xl:text-sm">
									{{ isFireDetectionCamera ? "可見光 RTSP 預覽：" : "RTSP URL 預覽：" }}
									<span class="break-all">{{ cameraRtspPreview }}</span>
								</div>
								<div
									v-if="isFireDetectionCamera && cameraThermalRtspPreview"
									class="text-xs text-white/60 2xl:text-sm"
								>
									熱成像 RTSP 預覽（Channels/2xx，瀏覽器建議子碼流 H.264）：
									<span class="break-all">{{ cameraThermalRtspPreview }}</span>
								</div>
							</template>

							<template v-if="deviceTypeCode === 'camera' && isNvrCameraCategory">
								<label class="flex flex-col gap-2 text-sm text-white/80 2xl:gap-2.5 2xl:text-base">
									<span>設備 IP 位址<span class="required-mark">*</span></span>
									<input
										v-model="nvrConfig.host"
										type="text"
										required
										:pattern="DEVICE_IPV4_HOST_PATTERN"
										class="form-input"
										placeholder="區網或公網 IP，例如：192.168.2.50"
										aria-label="NVR 設備 IP 位址"
									/>
								</label>
								<label class="flex flex-col gap-2 text-sm text-white/80 2xl:gap-2.5 2xl:text-base">
									<span>RTSP 埠<span class="required-mark">*</span></span>
									<input
										v-model.number="nvrConfig.rtsp_port"
										type="number"
										min="1"
										max="65535"
										required
										class="form-input"
										placeholder="預設 554；NAT 對外埠如 8554"
										aria-label="NVR RTSP 埠"
									/>
								</label>
								<label class="flex flex-col gap-2 text-sm text-white/80 2xl:gap-2.5 2xl:text-base">
									<span>帳號<span class="required-mark">*</span></span>
									<input
										v-model="nvrConfig.username"
										type="text"
										required
										class="form-input"
										placeholder="預設 admin，可修改"
										aria-label="NVR 登入帳號"
									/>
								</label>
								<label class="flex flex-col gap-2 text-sm text-white/80 2xl:gap-2.5 2xl:text-base">
									<span>密碼<span class="required-mark">*</span></span>
									<div class="relative w-full">
										<input
											v-model="nvrConfig.password"
											:type="showNvrPassword ? 'text' : 'password'"
											class="form-input w-full pr-12"
											required
											:placeholder="devicePasswordSet ? '已設定（留空則沿用）' : '請輸入設備登入密碼'"
											:aria-label="showNvrPassword ? 'NVR 密碼（已顯示）' : 'NVR 密碼（已隱藏）'"
										/>
										<button
											type="button"
											class="absolute inset-y-0 right-0 flex w-12 items-center justify-center text-white/50 transition-colors hover:text-white/80 focus:outline-none"
											:aria-label="showNvrPassword ? '隱藏密碼' : '顯示密碼'"
											@click="showNvrPassword = !showNvrPassword"
										>
											<svg
												v-if="!showNvrPassword"
												class="h-5 w-5"
												fill="none"
												stroke="currentColor"
												viewBox="0 0 24 24"
												aria-hidden="true"
											>
												<path
													stroke-linecap="round"
													stroke-linejoin="round"
													stroke-width="2"
													d="M15 12a3 3 0 11-6 0 3 3 0 016 0z"
												/>
												<path
													stroke-linecap="round"
													stroke-linejoin="round"
													stroke-width="2"
													d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z"
												/>
											</svg>
											<svg
												v-else
												class="h-5 w-5"
												fill="none"
												stroke="currentColor"
												viewBox="0 0 24 24"
												aria-hidden="true"
											>
												<path
													stroke-linecap="round"
													stroke-linejoin="round"
													stroke-width="2"
													d="M13.875 18.825A10.05 10.05 0 0112 19c-4.478 0-8.268-2.943-9.543-7a9.97 9.97 0 011.563-3.029m5.858.908a3 3 0 114.243 4.243M9.878 9.878l4.242 4.242M9.88 9.88l-3.29-3.29m7.532 7.532l3.29 3.29M3 3l3.59 3.59m0 0A9.953 9.953 0 0112 5c4.478 0 8.268 2.943 9.543 7a10.025 10.025 0 01-4.132 5.411m0 0L21 21"
												/>
											</svg>
										</button>
									</div>
								</label>
							</template>

							<template v-if="deviceTypeCode === 'sensor'">
								<label class="flex flex-col gap-2 text-sm text-white/80 2xl:gap-2.5 2xl:text-base">
									<span>通訊協定<span class="required-mark">*</span></span>
									<FilterDropdown
										v-model="sensorConfig.protocol"
										:options="sensorProtocolOptions"
										placeholder="請選擇協定"
										text-size="text-sm 2xl:text-base"
									/>
								</label>
								<label
									v-if="isElectricityMeter"
									class="flex flex-col gap-2 text-sm text-white/80 2xl:gap-2.5 2xl:text-base"
								>
									<span>用途系統<span class="required-mark">*</span></span>
									<FilterDropdown
										v-model="energyUsageSystemString"
										:options="energyUsageSystemOptions"
										placeholder="請選擇用途系統"
										text-size="text-sm 2xl:text-base"
									/>
									<p class="mt-1 text-xs text-white/50 2xl:text-sm">
										能源儀表板「電量使用分佈」依此分類加總
									</p>
								</label>
								<template v-if="sensorConfig.protocol === 'modbus'">
									<label
										class="flex flex-col gap-2 text-sm text-white/80 2xl:gap-2.5 2xl:text-base"
									>
										<span>主機位址<span class="required-mark">*</span></span>
										<input
											v-model="sensorConfig.host"
											type="text"
											required
											:pattern="DEVICE_IPV4_HOST_PATTERN"
											class="form-input"
											placeholder="區網或公網 IP，例如：192.168.2.204"
											aria-label="感測器主機位址"
										/>
									</label>
									<label
										class="flex flex-col gap-2 text-sm text-white/80 2xl:gap-2.5 2xl:text-base"
									>
										<span>端口<span class="required-mark">*</span></span>
										<input
											v-model.number="sensorConfig.port"
											type="number"
											min="1"
											max="65535"
											required
											class="form-input"
											placeholder="例如：502"
											:disabled="isSensorPortInherited"
											aria-label="Modbus 端口"
										/>
									</label>
									<label
										class="flex flex-col gap-2 text-sm text-white/80 2xl:gap-2.5 2xl:text-base"
									>
										<span>Unit ID<span class="required-mark">*</span></span>
										<input
											v-model.number="sensorConfig.unitId"
											type="number"
											min="1"
											max="255"
											required
											class="form-input"
											placeholder="例如：1"
											:disabled="isSensorUnitIdInherited"
											aria-label="Modbus Unit ID"
										/>
									</label>
								</template>
								<template v-else-if="sensorConfig.protocol === 'http'">
									<label
										class="flex flex-col gap-2 text-sm text-white/80 2xl:gap-2.5 2xl:text-base"
									>
										<span>API 端點<span class="required-mark">*</span></span>
										<input
											v-model="sensorConfig.api_endpoint"
											type="text"
											required
											class="form-input"
											placeholder="例如：http://192.168.2.204/api/sensor"
										/>
									</label>
								</template>
								<template v-else-if="sensorConfig.protocol === 'mqtt'">
									<label
										class="flex flex-col gap-2 text-sm text-white/80 2xl:gap-2.5 2xl:text-base"
									>
										<span>連線字串<span class="required-mark">*</span></span>
										<input
											v-model="sensorConfig.connection_string"
											type="text"
											required
											class="form-input"
											placeholder="例如：mqtt://192.168.2.204:1883"
										/>
									</label>
								</template>
							</template>

							<template v-if="deviceTypeCode === 'access_control' && isSoyalLinkCategorySelected">
								<label class="flex flex-col gap-2 text-sm text-white/80 2xl:gap-2.5 2xl:text-base">
									<span>TCP-Link 主機<span class="required-mark">*</span></span>
									<input
										v-model="accessControlConfig.host"
										type="text"
										required
										class="form-input"
										placeholder="例如：192.168.1.10"
										aria-label="701ServerSQL 主機位址"
									/>
								</label>
								<label class="flex flex-col gap-2 text-sm text-white/80 2xl:gap-2.5 2xl:text-base">
									<span>端口（預設 1631）</span>
									<input
										v-model.number="accessControlConfig.port"
										type="number"
										min="1"
										max="65535"
										class="form-input"
										placeholder="1631"
										aria-label="701ServerSQL TCP-Link 端口"
									/>
								</label>
								<label class="flex flex-col gap-2 text-sm text-white/80 2xl:gap-2.5 2xl:text-base">
									<span>登入帳號<span class="required-mark">*</span></span>
									<input
										v-model="accessControlConfig.loginUser"
										type="text"
										required
										class="form-input"
										placeholder="701ServerSQL 登入帳號"
										aria-label="701ServerSQL 登入帳號"
									/>
								</label>
								<label class="flex flex-col gap-2 text-sm text-white/80 2xl:gap-2.5 2xl:text-base">
									<span>Area（0–15）</span>
									<input
										v-model.number="accessControlConfig.area"
										type="number"
										min="0"
										max="15"
										class="form-input"
										placeholder="0"
										aria-label="701 輪詢 Area"
									/>
								</label>
								<div class="grid grid-cols-2 gap-3">
									<label class="flex flex-col gap-2 text-sm text-white/80 2xl:gap-2.5 2xl:text-base">
										<span>站號起</span>
										<input
											v-model.number="accessControlConfig.nodeStart"
											type="number"
											min="1"
											max="254"
											class="form-input"
											placeholder="1"
											aria-label="701 站號起"
										/>
									</label>
									<label class="flex flex-col gap-2 text-sm text-white/80 2xl:gap-2.5 2xl:text-base">
										<span>站號迄</span>
										<input
											v-model.number="accessControlConfig.nodeEnd"
											type="number"
											min="1"
											max="254"
											class="form-input"
											placeholder="1"
											aria-label="701 站號迄"
										/>
									</label>
								</div>
								<p class="text-xs text-white/50 2xl:text-sm">
									站號／門點為虛擬節點（對齊 NVR 通道），不另建子設備。
								</p>
							</template>

							<template v-else-if="deviceTypeCode === 'access_control'">
								<label class="flex flex-col gap-2 text-sm text-white/80 2xl:gap-2.5 2xl:text-base">
									<span>主機位址<span class="required-mark">*</span></span>
									<input
										v-model="accessControlConfig.host"
										type="text"
										required
										class="form-input"
										placeholder="區網或公網 IP，例如：192.168.2.34"
										aria-label="門禁主機位址"
									/>
								</label>
								<label class="flex flex-col gap-2 text-sm text-white/80 2xl:gap-2.5 2xl:text-base">
									<span>端口（選填，預設 80）</span>
									<input
										v-model.number="accessControlConfig.port"
										type="number"
										min="1"
										max="65535"
										class="form-input"
										placeholder="80；NAT 可填對外埠"
										aria-label="門禁 ISAPI 端口"
									/>
									<p class="text-xs text-white/50 2xl:text-sm">
										可填 NAT 對外埠（現場內部仍為 80）
									</p>
								</label>
								<label class="flex flex-col gap-2 text-sm text-white/80 2xl:gap-2.5 2xl:text-base">
									<span>密碼<span class="required-mark">*</span></span>
									<div class="relative w-full">
										<input
											v-model="accessControlConfig.password"
											:type="showAccessControlPassword ? 'text' : 'password'"
											required
											class="form-input w-full pr-12"
											:placeholder="devicePasswordSet ? '已設定（留空則沿用）' : '設備登入密碼'"
											:aria-label="
												showAccessControlPassword ? '門禁密碼（已顯示）' : '門禁密碼（已隱藏）'
											"
										/>
										<button
											type="button"
											class="absolute inset-y-0 right-0 flex w-12 items-center justify-center text-white/50 transition-colors hover:text-white/80 focus:outline-none"
											:aria-label="showAccessControlPassword ? '隱藏密碼' : '顯示密碼'"
											@click="showAccessControlPassword = !showAccessControlPassword"
										>
											<svg
												v-if="!showAccessControlPassword"
												class="h-5 w-5"
												fill="none"
												stroke="currentColor"
												viewBox="0 0 24 24"
											>
												<path
													stroke-linecap="round"
													stroke-linejoin="round"
													stroke-width="2"
													d="M15 12a3 3 0 11-6 0 3 3 0 016 0z"
												/>
												<path
													stroke-linecap="round"
													stroke-linejoin="round"
													stroke-width="2"
													d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z"
												/>
											</svg>
											<svg
												v-else
												class="h-5 w-5"
												fill="none"
												stroke="currentColor"
												viewBox="0 0 24 24"
											>
												<path
													stroke-linecap="round"
													stroke-linejoin="round"
													stroke-width="2"
													d="M13.875 18.825A10.05 10.05 0 0112 19c-4.478 0-8.268-2.943-9.543-7a9.97 9.97 0 011.563-3.029m5.858.908a3 3 0 114.243 4.243M9.878 9.878l4.242 4.242M9.88 9.88l-3.29-3.29m7.532 7.532l3.29 3.29M3 3l3.59 3.59m0 0A9.953 9.953 0 0112 5c4.478 0 8.268 2.943 9.543 7a10.025 10.025 0 01-4.132 5.411m0 0L21 21"
												/>
											</svg>
										</button>
									</div>
								</label>
							</template>

							<template v-if="deviceTypeCode === 'video_intercom'">
								<label class="flex flex-col gap-2 text-sm text-white/80 2xl:gap-2.5 2xl:text-base">
									<span>主機位址<span class="required-mark">*</span></span>
									<input
										v-model="videoIntercomConfig.host"
										type="text"
										required
										class="form-input"
										placeholder="區網或公網 IP，例如：192.168.2.78"
										aria-label="視訊對講主機位址"
									/>
								</label>
								<label class="flex flex-col gap-2 text-sm text-white/80 2xl:gap-2.5 2xl:text-base">
									<span>SDK／ISAPI 端口（選填，預設 8000）</span>
									<input
										v-model.number="videoIntercomConfig.port"
										type="number"
										min="1"
										max="65535"
										class="form-input"
										placeholder="8000；NAT 可填對外埠"
										aria-label="視訊對講 SDK 端口"
									/>
									<p class="text-xs text-white/50 2xl:text-sm">
										管理面可填 NAT 對外埠；SIP／RTP 跨 NAT 不在本產品範圍
									</p>
								</label>
								<label class="flex flex-col gap-2 text-sm text-white/80 2xl:gap-2.5 2xl:text-base">
									<span>密碼<span class="required-mark">*</span></span>
									<div class="relative w-full">
										<input
											v-model="videoIntercomConfig.password"
											:type="showVideoIntercomPassword ? 'text' : 'password'"
											required
											class="form-input w-full pr-12"
											:placeholder="devicePasswordSet ? '已設定（留空則沿用）' : '設備登入密碼'"
											:aria-label="
												showVideoIntercomPassword ? '對講密碼（已顯示）' : '對講密碼（已隱藏）'
											"
										/>
										<button
											type="button"
											class="absolute inset-y-0 right-0 flex w-12 items-center justify-center text-white/50 transition-colors hover:text-white/80 focus:outline-none"
											:aria-label="showVideoIntercomPassword ? '隱藏密碼' : '顯示密碼'"
											@click="showVideoIntercomPassword = !showVideoIntercomPassword"
										>
											<svg
												v-if="!showVideoIntercomPassword"
												class="h-5 w-5"
												fill="none"
												stroke="currentColor"
												viewBox="0 0 24 24"
												aria-hidden="true"
											>
												<path
													stroke-linecap="round"
													stroke-linejoin="round"
													stroke-width="2"
													d="M15 12a3 3 0 11-6 0 3 3 0 016 0z"
												/>
												<path
													stroke-linecap="round"
													stroke-linejoin="round"
													stroke-width="2"
													d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z"
												/>
											</svg>
											<svg
												v-else
												class="h-5 w-5"
												fill="none"
												stroke="currentColor"
												viewBox="0 0 24 24"
												aria-hidden="true"
											>
												<path
													stroke-linecap="round"
													stroke-linejoin="round"
													stroke-width="2"
													d="M13.875 18.825A10.05 10.05 0 0112 19c-4.478 0-8.268-2.943-9.543-7a9.97 9.97 0 011.563-3.029m5.858.908a3 3 0 114.243 4.243M9.878 9.878l4.242 4.242M9.88 9.88l-3.29-3.29m7.532 7.532l3.29 3.29M3 3l3.59 3.59m0 0A9.953 9.953 0 0112 5c4.478 0 8.268 2.943 9.543 7a10.025 10.025 0 01-4.132 5.411m0 0L21 21"
												/>
											</svg>
										</button>
									</div>
								</label>
								<template v-if="isVideoIntercomIndoorModel">
									<label
										class="flex flex-col gap-2 text-sm text-white/80 2xl:gap-2.5 2xl:text-base"
									>
										<span>VoIP 號碼<span class="required-mark">*</span></span>
										<input
											v-model="videoIntercomConfig.voipNumber"
											type="text"
											required
											class="form-input"
											placeholder="例如：1001"
											aria-label="室內機 VoIP 號碼"
										/>
									</label>
									<label
										class="flex flex-col gap-2 text-sm text-white/80 2xl:gap-2.5 2xl:text-base"
									>
										<span>SIP 端口（選填，預設 5060）</span>
										<input
											v-model.number="videoIntercomConfig.sipPort"
											type="number"
											min="1"
											max="65535"
											class="form-input"
											placeholder="5060"
											aria-label="室內機 SIP 端口"
										/>
									</label>
								</template>
							</template>
						</fieldset>
					</form>

					<footer
						class="flex items-center gap-3 border-t border-white/20 pr-7 pt-4 2xl:gap-4 2xl:pr-8"
					>
						<button type="button" class="btn-secondary" @click="handleClose">取消</button>
						<div class="flex-1"></div>
						<button
							type="submit" :form="deviceFormId"
							class="btn-primary"
							:class="{ 'cursor-not-allowed opacity-50': editingDevice && !hasUnsavedChanges }"
							:disabled="!canWrite || isSubmitting || (editingDevice && !hasUnsavedChanges)"
						>
							{{ isSubmitting ? "處理中..." : editingDevice ? "儲存變更" : "建立" }}
						</button>
					</footer>
				</div>
			</div>
		</Transition>
	</Teleport>

	<ConfirmDialog
		v-model="showConfirmDialog"
		:title="confirmDialogConfig.title"
		:message="confirmDialogConfig.message"
		:details="confirmDialogConfig.details"
		:type="confirmDialogConfig.type"
		@confirm="closeDialog"
	/>
</template>

<script setup lang="ts">
import { useDeviceApi } from "~/composables/systems/devices/useDeviceApi"
import { usePlatformAdmin, useDeviceEnableFeature } from "~/composables/core/useAuth"
import FilterDropdown from "~/components/common/FilterDropdown.vue"
import ConfirmDialog from "~/components/common/ConfirmDialog.vue"
import FormChangeIndicator from "~/components/common/FormChangeIndicator.vue"
import { useConfirmDialog } from "~/composables/core/useConfirmDialog"
import { FORM_UNSAVED_CLOSE_CONFIRM } from "~/utils/formDialog"
import { computed } from "vue"
import {
	isHcnetSdkDeviceModel,
	type Device,
	type CreateDeviceData,
	type UpdateDeviceData,
	type DeviceModel,
	type DeviceTypeCode,
	type DeviceConfig,
	type ControllerDeviceConfig,
	type CameraDeviceConfig,
	type SensorDeviceConfig,
	type AccessControlDeviceConfig,
	type VideoIntercomDeviceConfig,
	type VideoIntercomUnitType,
} from "~/types/device"
import {
	DEFAULT_CAMERA_RTSP_TEMPLATE,
	DEFAULT_CAMERA_RTSP_PORT,
	DEVICE_IPV4_HOST_PATTERN,
	buildCameraRtspUrl,
	previewCameraRtspTemplate,
	deriveThermalRtspUrl,
	parseCameraRtspUrl,
	normalizeCameraRtspPort,
	isTpLinkStyleTemplate,
	resolveTpLinkRtspTemplate,
	detectTpLinkStreamPath,
	detectRtspChannelQuery,
	type TpLinkStreamPath,
} from "~/utils/cameraRtspUtils"
import {
	CAMERA_MODEL_CATEGORY_FIRE_DETECTION,
	CAMERA_MODEL_CATEGORY_NVR,
	CAMERA_MODEL_CATEGORY_OPTIONS,
} from "~/utils/cameraModelCategories"
import { isSoyalLinkCategory } from "~/utils/soyalLinkDevice"
import { validateDeviceFormForSave } from "~/utils/deviceFormValidation"
import {
	ENERGY_USAGE_SYSTEM_OPTIONS,
	type EnergyUsageSystemKey,
} from "~/constants/energyUsageSystems"
import {
	defaultMasterIoModule,
	formRowsToIoModules,
	ioModulesToFormRows,
	nextSlaveFormRow,
	validateIoModuleFormRows,
	type IoModuleFormRow,
} from "~/utils/modbusIoModules"

interface Props {
	modelValue: boolean
	editingDevice: Device | null
	deviceTypeCode: DeviceTypeCode
	canWrite: boolean
	isSubmitting?: boolean
	errorMessage?: string | null
}

interface Emits {
	(e: "update:modelValue", value: boolean): void
	(e: "submit", data: CreateDeviceData | UpdateDeviceData): void
	(e: "close"): void
}

const deviceFormId = useId()

const props = withDefaults(defineProps<Props>(), {
	canWrite: false,
	isSubmitting: false,
	errorMessage: null,
})

const emit = defineEmits<Emits>()

const deviceApi = useDeviceApi()
const canPlatformAdmin = usePlatformAdmin()
const deviceEnableFeature = useDeviceEnableFeature()
const deviceModels = ref<DeviceModel[]>([])
const isLoadingDeviceModels = ref(false)
const localErrorMessage = ref<string | null>(null)

// 設備型號 ID 字串（用於 FilterDropdown）
const modelIdString = ref("")

const localFormData = reactive({
	name: "",
	model_id: 0,
	enabled: true,
})

const controllerConfig = reactive<ControllerDeviceConfig>({
	type: "controller",
	host: "",
	port: undefined,
	unitId: undefined,
	username: "admin",
	password: "",
})
const showControllerPassword = ref(false)
const ioModuleRows = ref<IoModuleFormRow[]>(ioModulesToFormRows([defaultMasterIoModule()]))

const handleAddSlaveIoModule = () => {
	ioModuleRows.value = [...ioModuleRows.value, nextSlaveFormRow(ioModuleRows.value)]
}

const handleRemoveSlaveIoModule = (index: number) => {
	const row = ioModuleRows.value[index]
	if (!row || row.role === "master") return
	ioModuleRows.value = ioModuleRows.value.filter((_, i) => i !== index)
}

const cameraConfig = reactive<CameraDeviceConfig>({
	type: "camera",
	rtsp_url: "",
})

const cameraIp = ref<string>("")
const cameraPort = ref<number>(DEFAULT_CAMERA_RTSP_PORT)
const cameraUsername = ref<string>("admin")
const cameraPassword = ref<string>("")
const cameraStreamPath = ref<TpLinkStreamPath>("stream1")
const cameraChannel = ref<number | undefined>(undefined)
const cameraGroup = ref<string>("")
const cameraCategoryCode = ref("")
const isNvrCameraCategory = computed(
	() =>
		props.deviceTypeCode === "camera" &&
		cameraCategoryCode.value === CAMERA_MODEL_CATEGORY_NVR,
)
const isFireDetectionCamera = computed(
	() =>
		props.deviceTypeCode === "camera" &&
		cameraCategoryCode.value === CAMERA_MODEL_CATEGORY_FIRE_DETECTION,
)
const isSoyalLinkCategorySelected = computed(() => {
	if (props.deviceTypeCode !== "access_control") return false
	const fromModel = selectedDeviceModel.value?.category_code
	if (isSoyalLinkCategory(fromModel)) return true
	if (accessControlConfig.is_soyal_link === true) return true
	return isSoyalLinkCategory(props.editingDevice?.model_category_code)
})
const showCameraPassword = ref(false)

const cameraCategoryOptions = computed(() => [
	{ value: "", label: "請選擇型號分類" },
	...CAMERA_MODEL_CATEGORY_OPTIONS,
])

const filteredDeviceModels = computed(() => {
	if (props.deviceTypeCode !== "camera") return deviceModels.value
	if (!cameraCategoryCode.value) return []
	return deviceModels.value.filter(
		(m) => String(m.category_code || "") === cameraCategoryCode.value
	)
})

const cameraModelPlaceholder = computed(() => {
	if (isLoadingDeviceModels.value) return "載入中..."
	if (props.deviceTypeCode === "camera" && !cameraCategoryCode.value) return "請先選擇型號分類"
	return "請選擇設備型號"
})
const showAccessControlPassword = ref(false)

const selectedCameraRtspTemplate = computed(() => {
	const config = selectedDeviceModel.value?.config as Record<string, unknown> | undefined
	const tpl = config?.rtsp_url_template
	return typeof tpl === "string" && tpl.trim() ? tpl.trim() : DEFAULT_CAMERA_RTSP_TEMPLATE
})

const showTpLinkStreamSelector = computed(() =>
	isTpLinkStyleTemplate(selectedCameraRtspTemplate.value)
)

const effectiveCameraRtspTemplate = computed(() => {
	const base = selectedCameraRtspTemplate.value
	if (!showTpLinkStreamSelector.value) return base
	return resolveTpLinkRtspTemplate(base, cameraStreamPath.value)
})

const cameraRtspPreview = computed(() =>
	previewCameraRtspTemplate(
		effectiveCameraRtspTemplate.value,
		cameraIp.value,
		cameraUsername.value,
		cameraPassword.value,
		cameraChannel.value,
		cameraPort.value
	)
)
const cameraThermalRtspPreview = computed(() =>
	isFireDetectionCamera.value ? deriveThermalRtspUrl(cameraRtspPreview.value) : "",
)

const sensorProtocolOptions = [
	{ value: "modbus", label: "Modbus / TCP" },
	{ value: "http", label: "HTTP" },
	{ value: "mqtt", label: "MQTT" },
]

const sensorConfig = reactive<SensorDeviceConfig>({
	type: "sensor",
	protocol: "modbus",
	host: "",
	port: undefined,
	unitId: undefined,
	connection_string: "",
	api_endpoint: "",
	energy_usage_system: undefined,
})

const accessControlConfig = reactive<AccessControlDeviceConfig>({
	type: "access_control",
	host: "",
	port: 80,
	username: "",
	password: "",
	is_soyal_link: false,
	loginUser: "",
	area: 0,
	nodeStart: 1,
	nodeEnd: 1,
})

const videoIntercomConfig = reactive<Omit<VideoIntercomDeviceConfig, "unitType">>({
	type: "video_intercom",
	host: "",
	port: 8000,
	username: "",
	password: "",
	sipPort: 5060,
	voipNumber: "",
})

const showVideoIntercomPassword = ref(false)

const nvrConfig = reactive({
	host: "",
	/** ISAPI HTTP 埠：表單不顯示，固定預設 80 */
	port: 80,
	rtsp_port: 554,
	username: "admin",
	password: "",
})
const showNvrPassword = ref(false)

/** 編輯時後端僅回 password_set；留空密碼＝沿用 */
const devicePasswordSet = ref(false)

// 追蹤當前載入的設備類型，確保切換類型時重新載入
const currentLoadedTypeCode = ref<DeviceTypeCode | null>(null)

const loadDeviceModels = async (force = false) => {
	// 檢查是否需要重新載入：
	// 1. 強制刷新
	// 2. 當前載入的類型與目標類型不一致
	// 3. 還沒有載入過資料
	const needsReload =
		force || currentLoadedTypeCode.value !== props.deviceTypeCode || deviceModels.value.length === 0

	if (!needsReload) return

	isLoadingDeviceModels.value = true
	try {
		// 清除舊資料，避免顯示錯誤的型號列表
		deviceModels.value = []

		// 強制刷新時添加時間戳以繞過瀏覽器快取
		const params: { type_code: DeviceTypeCode; _t?: string } = { type_code: props.deviceTypeCode }
		if (force) {
			params._t = String(Date.now())
		}
		const result = await deviceApi.getDeviceModels(params)
		deviceModels.value = result.device_models
		// 記錄當前載入的類型
		currentLoadedTypeCode.value = props.deviceTypeCode
	} catch (error) {
		logger.error("載入設備型號失敗:", error)
	} finally {
		isLoadingDeviceModels.value = false
	}
}

// 設備型號選項（用於 FilterDropdown）
const deviceModelOptions = computed(() => {
	if (isLoadingDeviceModels.value) {
		return [{ value: "", label: "載入中..." }]
	}
	if (deviceModels.value.length === 0) {
		return [{ value: "", label: "無可用設備型號" }]
	}
	const source = props.deviceTypeCode === "camera" ? filteredDeviceModels.value : deviceModels.value
	const options = source.map((model) => ({
		value: String(model.id),
		label: model.name,
	}))
	// 添加空選項（用於清除選擇）
	return [{ value: "", label: "請選擇設備型號" }, ...options]
})

// 獲取當前選中的設備型號
const selectedDeviceModel = computed(() => {
	if (!localFormData.model_id || deviceModels.value.length === 0) return null
	return deviceModels.value.find((m) => m.id === localFormData.model_id) || null
})

const isElectricityMeter = computed(() => {
	if (props.deviceTypeCode !== "sensor") return false
	const cfg = selectedDeviceModel.value?.config as { meterKind?: string } | undefined
	return cfg?.meterKind === "electricity"
})

const energyUsageSystemString = computed({
	get: () => String(sensorConfig.energy_usage_system || ""),
	set: (v: string) => {
		sensorConfig.energy_usage_system = (v || undefined) as EnergyUsageSystemKey | undefined
	},
})

const energyUsageSystemOptions = ENERGY_USAGE_SYSTEM_OPTIONS

const isHcnetSdkController = computed(() => isHcnetSdkDeviceModel(selectedDeviceModel.value))

const resolvedVideoIntercomUnitType = computed((): VideoIntercomUnitType | "" => {
	const cfg = selectedDeviceModel.value?.config as { unitType?: string } | undefined
	const fromModel = String(cfg?.unitType || "").trim()
	if (fromModel === "manage" || fromModel === "indoor" || fromModel === "outdoor") {
		return fromModel
	}
	return ""
})

const isVideoIntercomIndoorModel = computed(() => resolvedVideoIntercomUnitType.value === "indoor")

// 從選中的型號繼承 port 與 unit_id
const inheritFromModel = () => {
	const model = selectedDeviceModel.value
	if (!model) return

	if (props.deviceTypeCode === "controller") {
		if (model.port != null) controllerConfig.port = model.port
		if (isHcnetSdkDeviceModel(model)) {
			controllerConfig.protocol = "hcnet_sdk"
			controllerConfig.unitId = undefined
			if (!controllerConfig.username?.trim()) controllerConfig.username = "admin"
		} else {
			controllerConfig.protocol = undefined
			controllerConfig.username = undefined
			controllerConfig.password = ""
			if (model.unit_id != null) controllerConfig.unitId = model.unit_id
		}
	} else if (props.deviceTypeCode === "sensor" && sensorConfig.protocol === "modbus") {
		if (model.port != null) sensorConfig.port = model.port
		if (model.unit_id != null) sensorConfig.unitId = model.unit_id
	} else if (props.deviceTypeCode === "video_intercom") {
		if (model.port != null) videoIntercomConfig.port = model.port
		const cfg = model.config as { sipPort?: number } | undefined
		if (cfg?.sipPort != null) videoIntercomConfig.sipPort = cfg.sipPort
	} else if (props.deviceTypeCode === "access_control") {
		const soyal = isSoyalLinkCategory(model.category_code)
		accessControlConfig.is_soyal_link = soyal
		if (soyal) {
			if (model.port != null) accessControlConfig.port = model.port
			else if (!accessControlConfig.port) accessControlConfig.port = 1631
			if (accessControlConfig.area == null) accessControlConfig.area = 0
			if (!accessControlConfig.nodeStart) accessControlConfig.nodeStart = 1
			if (!accessControlConfig.nodeEnd) {
				accessControlConfig.nodeEnd = accessControlConfig.nodeStart
			}
		} else if (!accessControlConfig.port) {
			accessControlConfig.port = 80
		}
	}
}

const onCameraCategoryChange = () => {
	localFormData.model_id = 0
	modelIdString.value = ""
}

const onModelChange = (value: string) => {
	localFormData.model_id = value ? Number(value) : 0
	inheritFromModel()
	if (!isElectricityMeter.value) {
		sensorConfig.energy_usage_system = undefined
	}
	const detected = detectTpLinkStreamPath(selectedCameraRtspTemplate.value)
	if (detected) cameraStreamPath.value = detected
}

// 監聽感測器協議變化，當切換到 modbus 時，如果已選擇型號則繼承 port / unit_id
watch(
	() => sensorConfig.protocol,
	(newProtocol) => {
		if (newProtocol === "modbus") {
			inheritFromModel()
		}
	}
)

// 監聽設備類型變化：僅在對話框開啟時載入型號／NVR 清單，避免切換分頁時多餘 API
watch(
	() => props.deviceTypeCode,
	(next, prev) => {
		if (next === prev) return
		currentLoadedTypeCode.value = null
		if (!props.modelValue) return
		void loadDeviceModels()
	}
)

// 監聽 model_id 變化，同步更新 modelIdString
watch(
	() => localFormData.model_id,
	(newModelId) => {
		modelIdString.value = newModelId > 0 ? String(newModelId) : ""
	},
	{ immediate: true }
)

watch(deviceApi.modelsCacheGeneration, () => {
	if (props.modelValue) loadDeviceModels(true)
})

const resetForm = () => {
	localFormData.name = ""
	localFormData.model_id = 0
	localFormData.enabled = true
	devicePasswordSet.value = false
	controllerConfig.host = ""
	controllerConfig.port = undefined
	controllerConfig.unitId = undefined
	controllerConfig.protocol = undefined
	controllerConfig.username = "admin"
	controllerConfig.password = ""
	showControllerPassword.value = false
	ioModuleRows.value = ioModulesToFormRows([defaultMasterIoModule()])

	cameraConfig.rtsp_url = ""

	cameraIp.value = ""
	cameraPort.value = DEFAULT_CAMERA_RTSP_PORT
	cameraUsername.value = "admin"
	cameraPassword.value = ""
	cameraStreamPath.value = "stream1"
	cameraChannel.value = undefined
	cameraGroup.value = ""
	cameraCategoryCode.value = ""
	showCameraPassword.value = false

	sensorConfig.protocol = "modbus"
	sensorConfig.host = ""
	sensorConfig.port = undefined
	sensorConfig.unitId = undefined
	sensorConfig.connection_string = ""
	sensorConfig.api_endpoint = ""
	sensorConfig.energy_usage_system = undefined

	accessControlConfig.host = ""
	accessControlConfig.port = 80
	accessControlConfig.username = ""
	accessControlConfig.password = ""
	accessControlConfig.is_soyal_link = false
	accessControlConfig.loginUser = ""
	accessControlConfig.area = 0
	accessControlConfig.nodeStart = 1
	accessControlConfig.nodeEnd = 1
	showAccessControlPassword.value = false

	videoIntercomConfig.host = ""
	videoIntercomConfig.port = 8000
	videoIntercomConfig.password = ""
	videoIntercomConfig.sipPort = 5060
	videoIntercomConfig.voipNumber = ""
	showVideoIntercomPassword.value = false

	nvrConfig.host = ""
	nvrConfig.port = 80
	nvrConfig.rtsp_port = 554
	nvrConfig.username = "admin"
	nvrConfig.password = ""
	showNvrPassword.value = false

	localErrorMessage.value = null
}

const displayErrorMessage = computed(() => {
	return localErrorMessage.value || props.errorMessage
})

// 表單快照（用於比對未保存變更）
interface FormSnapshot {
	name: string
	model_id: number
	enabled: boolean
	config: DeviceConfig
}
const initialFormSnapshot = ref<FormSnapshot | null>(null)

const getFormSnapshot = (): FormSnapshot => ({
	name: localFormData.name,
	model_id: localFormData.model_id,
	enabled: localFormData.enabled,
	config: getCurrentConfig(),
})

// 新增模式下表單是否已填寫（任一欄位有值即視為有變更）
const createModeHasContent = computed(() => {
	if (props.editingDevice) return false
	const nameFilled = localFormData.name.trim() !== ""
	const modelSelected = localFormData.model_id > 0
	const configFilled = (() => {
		const c = getCurrentConfig()
		if (c.type === "controller") {
			const hasPort = c.port != null || controllerConfig.port != null
			if (isHcnetSdkController.value) {
				return !!(
					c.host &&
					hasPort &&
					controllerConfig.username?.trim() &&
					controllerConfig.password?.trim()
				)
			}
			return !!(c.host && hasPort)
		}
		if (c.type === "camera") {
			if (isNvrCameraCategory.value) {
				return !!(
					nvrConfig.host.trim() &&
					nvrConfig.username.trim() &&
					nvrConfig.password
				)
			}
			const ip = cameraIp.value.trim()
			const user = cameraUsername.value.trim()
			const pwd = cameraPassword.value.trim()
			return !!(ip && user && pwd)
		}
		if (c.type === "sensor") {
			if (c.protocol === "modbus")
				return !!(c.host && (c.port != null || sensorConfig.port != null))
			if (c.protocol === "http") return !!c.api_endpoint
			if (c.protocol === "mqtt") return !!c.connection_string
			return false
		}
		if (c.type === "access_control") {
			if (isSoyalLinkCategorySelected.value) {
				return !!(c.host && String(c.loginUser || c.username || "").trim())
			}
			return !!(c.host && c.password)
		}
		if (c.type === "video_intercom") {
			const unitType = resolvedVideoIntercomUnitType.value
			const base = !!(c.host && c.password && unitType && modelSelected)
			if (unitType === "indoor") return base && !!String(c.voipNumber || "").trim()
			return base
		}
		return false
	})()
	return nameFilled || modelSelected || configFilled
})

const hasUnsavedChanges = computed(() => {
	if (props.editingDevice) {
		if (!initialFormSnapshot.value) return false
		const current = getFormSnapshot()
		const initial = initialFormSnapshot.value
		return (
			current.name !== initial.name ||
			current.model_id !== initial.model_id ||
			(deviceEnableFeature.value && current.enabled !== initial.enabled) ||
			JSON.stringify(current.config) !== JSON.stringify(initial.config)
		)
	}
	return createModeHasContent.value
})

const changedFieldsList = computed(() => {
	if (!props.editingDevice || !initialFormSnapshot.value) return []
	const current = getFormSnapshot()
	const initial = initialFormSnapshot.value
	const fields: string[] = []
	if (current.name !== initial.name) {
		fields.push(`設備名稱: ${initial.name || "(空)"} → ${current.name || "(空)"}`)
	}
	if (current.model_id !== initial.model_id) {
		fields.push("設備型號")
	}
	if (deviceEnableFeature.value && current.enabled !== initial.enabled) {
		fields.push(`啟用: ${initial.enabled ? "啟用" : "停用"} → ${current.enabled ? "啟用" : "停用"}`)
	}
	if (JSON.stringify(current.config) !== JSON.stringify(initial.config)) {
		fields.push("連線設定")
	}
	return fields
})

const changeSummary = computed(() => {
	const count = changedFieldsList.value.length
	if (count === 0 && !props.editingDevice && createModeHasContent.value)
		return "表單已填寫，尚未儲存"
	if (count === 0) return ""
	return `有 ${count} 個欄位已修改`
})

// 確認對話框（關閉前未保存提示）
const confirmDialog = useConfirmDialog()
const showConfirmDialog = confirmDialog.showDialog
const confirmDialogConfig = confirmDialog.config

const closeDialog = () => {
	initialFormSnapshot.value = null
	localErrorMessage.value = null
	emit("update:modelValue", false)
	emit("close")
}

// 判斷控制器的 port 是否繼承自型號
const isControllerPortInherited = computed(() => {
	return props.deviceTypeCode === "controller" && !!selectedDeviceModel.value?.port
})

// 判斷感測器的 port 是否繼承自型號（僅當協議為 modbus 時）
const isSensorPortInherited = computed(() => {
	return (
		props.deviceTypeCode === "sensor" &&
		sensorConfig.protocol === "modbus" &&
		selectedDeviceModel.value?.port != null
	)
})

// 判斷感測器的 unitId 是否繼承自型號（僅當協議為 modbus 時）
const isSensorUnitIdInherited = computed(() => {
	return (
		props.deviceTypeCode === "sensor" &&
		sensorConfig.protocol === "modbus" &&
		selectedDeviceModel.value?.unit_id != null
	)
})

const loadConfigFromDevice = (device: Device) => {
	if (!device.config) return

	devicePasswordSet.value = Boolean(
		(device.config as { password_set?: boolean })?.password_set ||
			(typeof (device.config as { password?: string })?.password === "string" &&
				(device.config as { password?: string }).password),
	)

	switch (device.config.type) {
		case "controller": {
			Object.assign(controllerConfig, device.config)
			controllerConfig.password = ""
			const cfg = device.config as ControllerDeviceConfig
			ioModuleRows.value = ioModulesToFormRows(
				cfg.protocol === "hcnet_sdk" ? null : cfg.ioModules,
			)
			break
		}
		case "camera": {
			Object.assign(cameraConfig, device.config)
			const camCfg = device.config as CameraDeviceConfig
			cameraGroup.value = camCfg.group ?? ""
			if (camCfg.is_nvr === true) {
				nvrConfig.host = camCfg.host?.trim() || ""
				nvrConfig.port = camCfg.port ?? 80
				nvrConfig.rtsp_port = camCfg.rtsp_port ?? 554
				nvrConfig.username = camCfg.username?.trim() || "admin"
				nvrConfig.password = ""
				break
			}
			const existingRtspUrl = String(cameraConfig.rtsp_url || "").trim()
			if (!existingRtspUrl) {
				cameraIp.value = ""
				cameraPort.value = normalizeCameraRtspPort(camCfg.port)
				cameraUsername.value = camCfg.username?.trim() || "admin"
				cameraPassword.value = ""
				break
			}
			const { host, port, user } = parseCameraRtspUrl(existingRtspUrl)
			cameraIp.value = host
			cameraPort.value = normalizeCameraRtspPort(camCfg.port ?? port)
			cameraUsername.value = camCfg.username?.trim() || user || "admin"
			cameraPassword.value = ""
			cameraStreamPath.value =
				detectTpLinkStreamPath(existingRtspUrl) ??
				detectTpLinkStreamPath(selectedCameraRtspTemplate.value) ??
				"stream1"
			cameraChannel.value = detectRtspChannelQuery(existingRtspUrl) ?? undefined
			break
		}
		case "sensor":
			Object.assign(sensorConfig, device.config)
			break
		case "access_control": {
			Object.assign(accessControlConfig, device.config)
			accessControlConfig.password = ""
			const ac = device.config as AccessControlDeviceConfig
			accessControlConfig.is_soyal_link =
				ac.is_soyal_link === true ||
				isSoyalLinkCategory(device.model_category_code)
			accessControlConfig.loginUser =
				String(ac.loginUser || ac.username || "").trim() || ""
			accessControlConfig.area = Number.isFinite(Number(ac.area))
				? Number(ac.area)
				: 0
			accessControlConfig.nodeStart =
				Number(ac.nodeStart) > 0 ? Number(ac.nodeStart) : 1
			accessControlConfig.nodeEnd =
				Number(ac.nodeEnd) > 0 ? Number(ac.nodeEnd) : accessControlConfig.nodeStart
			if (accessControlConfig.is_soyal_link && !accessControlConfig.port) {
				accessControlConfig.port = 1631
			}
			break
		}
		case "video_intercom": {
			const { unitType: _ignored, ...rest } = device.config
			Object.assign(videoIntercomConfig, rest)
			videoIntercomConfig.password = ""
			if (!videoIntercomConfig.sipPort) videoIntercomConfig.sipPort = 5060
			if (!videoIntercomConfig.port) videoIntercomConfig.port = 8000
			break
		}
	}
}

watch(
	() => props.editingDevice,
	(device) => {
		if (device) {
			localFormData.name = device.name
			localFormData.model_id = device.model_id // model_id 現在是必填的
			localFormData.enabled = device.enabled !== false
			cameraCategoryCode.value = String(device.model_category_code || "")
			loadConfigFromDevice(device)
		} else {
			resetForm()
		}
	},
	{ immediate: true }
)

watch(
	() => props.modelValue,
	(isOpen) => {
		if (isOpen) {
			loadDeviceModels()
			nextTick(() => {
				initialFormSnapshot.value = getFormSnapshot()
			})
		} else {
			resetForm()
			initialFormSnapshot.value = null
		}
	},
	{ immediate: true }
)

const handleClose = () => {
	if (hasUnsavedChanges.value) {
		confirmDialog.show(FORM_UNSAVED_CLOSE_CONFIRM)
		return
	}
	closeDialog()
}

const getCurrentConfig = (): DeviceConfig => {
	switch (props.deviceTypeCode) {
		case "controller": {
			if (isHcnetSdkController.value) {
				return {
					type: "controller",
					protocol: "hcnet_sdk",
					host: controllerConfig.host,
					port: controllerConfig.port,
					username: controllerConfig.username?.trim() || "admin",
					password: controllerConfig.password || "",
				}
			}
			return {
				type: "controller",
				host: controllerConfig.host,
				port: controllerConfig.port,
				...(controllerConfig.unitId != null && { unitId: controllerConfig.unitId }),
				ioModules: formRowsToIoModules(ioModuleRows.value),
			}
		}
		case "camera": {
			if (isNvrCameraCategory.value) {
				const nvrCameraConfig: CameraDeviceConfig = {
					type: "camera",
					is_nvr: true,
					host: nvrConfig.host.trim(),
					port: 80,
					rtsp_port: nvrConfig.rtsp_port || 554,
					group: cameraGroup.value.trim() || undefined,
					username: String(nvrConfig.username || "").trim() || "admin",
					password: nvrConfig.password || "",
				}
				return nvrCameraConfig
			}
			const ip = cameraIp.value.trim()
			const user = cameraUsername.value.trim() || "admin"
			const pwd = cameraPassword.value.trim()
			const port = normalizeCameraRtspPort(cameraPort.value)
			const rtspUrl =
				ip && pwd
					? buildCameraRtspUrl(
							effectiveCameraRtspTemplate.value,
							ip,
							user,
							pwd,
							cameraChannel.value,
							port
						)
					: String(cameraConfig.rtsp_url || "")
			const streamCameraConfig: CameraDeviceConfig = {
				type: "camera",
				rtsp_url: rtspUrl,
				host: ip || cameraConfig.host,
				port,
				username: user,
				password: pwd || cameraConfig.password,
				group: cameraGroup.value.trim() || undefined,
			}
			return streamCameraConfig
		}
		case "sensor": {
			const { unitId, energy_usage_system, ...rest } = sensorConfig
			const out: SensorDeviceConfig = {
				...rest,
				...(unitId != null && { unitId }),
			}
			if (isElectricityMeter.value && energy_usage_system) {
				out.energy_usage_system = energy_usage_system
			}
			return out
		}
		case "access_control": {
			if (isSoyalLinkCategorySelected.value) {
				const login = String(accessControlConfig.loginUser || "").trim()
				return {
					type: "access_control",
					host: accessControlConfig.host,
					port: accessControlConfig.port || 1631,
					username: login,
					password: "",
					is_soyal_link: true,
					loginUser: login,
					area: Number.isFinite(Number(accessControlConfig.area))
						? Math.trunc(Number(accessControlConfig.area))
						: 0,
					nodeStart:
						Number(accessControlConfig.nodeStart) > 0
							? Math.trunc(Number(accessControlConfig.nodeStart))
							: 1,
					nodeEnd:
						Number(accessControlConfig.nodeEnd) > 0
							? Math.trunc(Number(accessControlConfig.nodeEnd))
							: 1,
				}
			}
			return {
				type: "access_control",
				host: accessControlConfig.host,
				port: accessControlConfig.port || 80,
				username: "admin",
				password: accessControlConfig.password,
				is_soyal_link: false,
			}
		}
		case "video_intercom": {
			const unitType = resolvedVideoIntercomUnitType.value as VideoIntercomUnitType
			const base: VideoIntercomDeviceConfig = {
				type: "video_intercom",
				host: videoIntercomConfig.host,
				port: videoIntercomConfig.port || 8000,
				username: "admin",
				password: videoIntercomConfig.password,
				unitType,
			}
			if (unitType === "indoor") {
				base.voipNumber = String(videoIntercomConfig.voipNumber || "").trim()
				base.sipPort = videoIntercomConfig.sipPort || 5060
			}
			return base
		}
		default:
			throw new Error(`未知的設備類型: ${props.deviceTypeCode}`)
	}
}

const handleSubmit = () => {
	if (!props.canWrite || props.isSubmitting || (props.editingDevice && !hasUnsavedChanges.value)) return

	localErrorMessage.value = null

	const validationError = validateDeviceFormForSave({
		name: localFormData.name,
		deviceTypeCode: props.deviceTypeCode,
		modelId: localFormData.model_id,
		cameraCategoryCode: cameraCategoryCode.value,
		sensorProtocol: sensorConfig.protocol,
		sensorPort: sensorConfig.port,
		sensorUnitId: sensorConfig.unitId,
		isSensorPortInherited: isSensorPortInherited.value,
		isSensorUnitIdInherited: isSensorUnitIdInherited.value,
		isElectricityMeter: isElectricityMeter.value,
		energyUsageSystem: sensorConfig.energy_usage_system,
		controllerPort: controllerConfig.port,
		isControllerPortInherited: isControllerPortInherited.value,
		isHcnetSdkController: isHcnetSdkController.value,
		controllerUsername: controllerConfig.username,
		controllerPassword: controllerConfig.password,
		isEditing: !!props.editingDevice,
		passwordAlreadySet: devicePasswordSet.value,
		cameraIp: cameraIp.value,
		cameraPort: cameraPort.value,
		cameraUsername: cameraUsername.value,
		cameraPassword: cameraPassword.value,
		isNvrCamera: isNvrCameraCategory.value,
		nvrHost: nvrConfig.host,
		nvrPort: 80,
		nvrRtspPort: nvrConfig.rtsp_port,
		nvrUsername: nvrConfig.username,
		nvrPassword: nvrConfig.password,
		isSoyalLink: isSoyalLinkCategorySelected.value,
		soyalHost: accessControlConfig.host,
		soyalLoginUser: accessControlConfig.loginUser,
		soyalPort: accessControlConfig.port,
	})
	if (validationError) {
		localErrorMessage.value = validationError
		return
	}

	if (props.deviceTypeCode === "controller" && !isHcnetSdkController.value) {
		const ioErr = validateIoModuleFormRows(ioModuleRows.value)
		if (ioErr) {
			localErrorMessage.value = ioErr
			return
		}
	}

	const config = getCurrentConfig()

	if (props.editingDevice) {
		emit("submit", {
			name: localFormData.name,
			model_id: localFormData.model_id,
			...(deviceEnableFeature.value ? { enabled: localFormData.enabled } : {}),
			config: config,
		} as UpdateDeviceData)
	} else {
		const submitData: CreateDeviceData = {
			name: localFormData.name,
			type_code: props.deviceTypeCode,
			model_id: localFormData.model_id,
			...(deviceEnableFeature.value ? { enabled: localFormData.enabled } : {}),
			config: config,
		}
		emit("submit", submitData)
	}
}
</script>

<style scoped></style>
