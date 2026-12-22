<template>
	<div class="page-shell">
		<header class="flex flex-wrap items-end justify-between gap-4 2xl:gap-6">
			<div class="space-y-2 2xl:space-y-4">
				<h1 class="page-title">環境設定</h1>
				<p class="page-subtitle">
					左欄為平台歸檔（本機保險）、校時與跑馬燈；右欄資料匯出（對接／轉存）供客戶系統取用。
				</p>
			</div>
		</header>

		<div class="grid grid-cols-1 items-stretch gap-6 lg:grid-cols-2 2xl:gap-8">
			<RuntimeConfigSection class="h-full" />

			<section class="section-card flex h-full flex-col">
				<div class="mb-4 flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
					<div class="flex min-w-0 flex-1 flex-col gap-2">
						<div class="flex flex-wrap items-center gap-4 2xl:gap-6">
							<h2 class="text-lg font-semibold text-theme-primary 2xl:text-xl">資料匯出</h2>
							<PageTabs
								v-model="activeTab"
								:tabs="EXPORT_TABS"
								:panels="false"
								aria-label="資料匯出方式"
								id-prefix="data-export-tab"
							/>
						</div>
						<p class="text-sm text-theme-muted 2xl:text-base">
							客戶要的「備份到我們系統」請用對接或轉存。截圖欄僅輸出路徑，不含圖檔本體。
						</p>
					</div>
					<button
						type="button"
						class="rounded-xl bg-emerald-500/80 px-4 py-2 text-sm text-white hover:bg-emerald-400 disabled:cursor-not-allowed disabled:bg-emerald-500/40 2xl:px-6 2xl:py-3 2xl:text-base"
						:disabled="actionDisabled"
						@click="handleAction"
					>
						{{ actionLabel }}
					</button>
				</div>

				<KeepAlive>
					<ExternalDatabaseSyncSection
						v-if="activeTab === 'database'"
						ref="dbSectionRef"
					/>
					<RecordExportRulesSection
						v-else
						ref="exportSectionRef"
					/>
				</KeepAlive>
			</section>
		</div>
	</div>
</template>

<script setup lang="ts">
import RuntimeConfigSection from "~/components/env/RuntimeConfigSection.vue";
import ExternalDatabaseSyncSection from "~/components/env/ExternalDatabaseSyncSection.vue";
import RecordExportRulesSection from "~/components/env/RecordExportRulesSection.vue";
import PageTabs, { type PageTabItem } from "~/components/common/PageTabs.vue";
import { unref } from "vue";

type ExportTab = "database" | "export";

type ExportSectionInstance = {
	openDialog: () => void;
	actionLabel: string | Ref<string>;
	actionDisabled: boolean | Ref<boolean>;
};

const EXPORT_TABS: PageTabItem<ExportTab>[] = [
	{ id: "database", label: "資料庫對接" },
	{ id: "export", label: "記錄轉存" }
];

const activeTab = ref<ExportTab>("database");

const dbSectionRef = ref<ExportSectionInstance | null>(null);
const exportSectionRef = ref<ExportSectionInstance | null>(null);

const activeSection = computed(() =>
	activeTab.value === "database" ? dbSectionRef.value : exportSectionRef.value
);
const actionLabel = computed(() => unref(activeSection.value?.actionLabel) ?? "");
const actionDisabled = computed(() => unref(activeSection.value?.actionDisabled) ?? true);
const handleAction = () => activeSection.value?.openDialog();

definePageMeta({
	layout: "auxiliary"
});
</script>
