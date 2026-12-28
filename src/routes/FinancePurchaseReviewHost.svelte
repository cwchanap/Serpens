<script lang="ts">
	import type { I18nBundle } from '$lib/i18n';
	import GameModal from '$lib/components/game/GameModal.svelte';
	import FinancePurchaseReviewDialog from '$lib/components/game/FinancePurchaseReviewDialog.svelte';
	import type { FinancePurchaseReviewState } from './financePurchaseReview';

	interface Props {
		review: FinancePurchaseReviewState;
		cash: number;
		i18n: I18nBundle;
		formatApr: (basisPoints: number) => string;
		onConfirm: () => void;
		onDismiss: () => void;
	}

	let { review, cash, i18n, formatApr, onConfirm, onDismiss }: Props = $props();

	function cancelReview(): void {
		if (review.confirmationPending) return;
		onDismiss();
	}

	/**
	 * This capture-phase boundary owns Escape while a review is visible. It
	 * prevents the page's later shortcut handler from consuming the same Escape
	 * and clearing the selected tile/city behind the dialog.
	 */
	function handleKeydownCapture(event: KeyboardEvent): void {
		if (event.key !== 'Escape' || review.purchase === null) return;
		event.preventDefault();
		event.stopImmediatePropagation();
		cancelReview();
	}
</script>

<svelte:window onkeydowncapture={handleKeydownCapture} />

{#if review.purchase}
	<GameModal
		title={i18n.t('financePanel.financedPurchase.review')}
		closeLabel={i18n.t('financePanel.ui.dismissReview')}
		onClose={cancelReview}
		dismissOnBackdrop={!review.confirmationPending}
		closeDisabled={review.confirmationPending}
		variant="wide"
	>
		<FinancePurchaseReviewDialog
			purchase={review.purchase}
			{cash}
			feedback={review.feedback}
			confirmationPending={review.confirmationPending}
			{i18n}
			{formatApr}
			{onConfirm}
			onCancel={cancelReview}
		/>
	</GameModal>
{/if}
