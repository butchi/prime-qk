import { computed, type Ref } from 'vue'

export function useEndGameAd(showWinDialogState: Ref<boolean>, showLoseDialogState: Ref<boolean>) {
  const shouldShowEndGameAd = computed(
    () => showWinDialogState.value || showLoseDialogState.value,
  )

  const isDevelopment = computed(() => import.meta.env.DEV)

  return {
    shouldShowEndGameAd,
    isDevelopment,
  }
}
