<script lang="ts">
	import GameModal from '$lib/components/game/GameModal.svelte';
	import SavePanel from '$lib/components/game/SavePanel.svelte';
	import type { GameState } from '$lib/game/types';
	import type { I18nBundle } from '$lib/i18n';
	import type { createSaveUi } from './saveUi.svelte';

	let {
		ui,
		game,
		i18n
	}: {
		ui: ReturnType<typeof createSaveUi>;
		game: GameState | null;
		i18n: I18nBundle;
	} = $props();
</script>

{#if ui.isOpen}
	<GameModal
		title={i18n.t('savePanel.dialog')}
		closeLabel={i18n.t('savePanel.close')}
		onClose={ui.close}
		variant="wide"
	>
		<SavePanel
			activeGame={game}
			autoSave={ui.autoSave}
			slots={ui.manualSlots}
			diagnostics={ui.diagnostics}
			status={ui.status}
			error={ui.error}
			canStartNewSandboxGame={ui.isNewSandboxGameAvailable}
			onNewGame={ui.startNewSandboxGame}
			{i18n}
			onResumeAutoSave={ui.resumeAutoSave}
			onSaveSlot={ui.saveManualSlot}
			onLoadSlot={ui.loadManualSlot}
			onDeleteSlot={ui.deleteManualSlot}
		/>
	</GameModal>
{/if}
