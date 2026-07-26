import '@testing-library/jest-dom/vitest'
import 'fake-indexeddb/auto'

// jsdom has no matchMedia, and `useMediaQuery` calls it during render. Reports
// desktop; a test that needs the phone layout stubs this itself.
if (!window.matchMedia) {
  window.matchMedia = ((query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
    dispatchEvent: () => false,
  })) as typeof window.matchMedia
}
