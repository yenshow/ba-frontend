<template>
	<div>
		<NuxtRouteAnnouncer />
		<NuxtLayout>
			<NuxtPage />
		</NuxtLayout>
		<SetupWizardDialog />
	</div>
</template>

<script setup lang="ts">
import SetupWizardDialog from "~/components/common/SetupWizardDialog.vue"
</script>
