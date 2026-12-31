import { useSyncExternalStore } from 'react'

type DocumentTheme = 'light' | 'dark'

function getDocumentTheme(): DocumentTheme {
  return document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light'
}

function getServerTheme(): DocumentTheme {
  return 'light'
}

function subscribeDocumentTheme(onChange: VoidFunction) {
  const observer = new MutationObserver(onChange)
  observer.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['data-theme'],
  })
  return () => observer.disconnect()
}

// Astrobook's theme toggle fires no event. It writes `data-theme` on <html>.
export function useDocumentTheme(): DocumentTheme {
  return useSyncExternalStore(subscribeDocumentTheme, getDocumentTheme, getServerTheme)
}
