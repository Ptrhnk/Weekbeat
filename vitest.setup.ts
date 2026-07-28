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

// jsdom's Blob has no text() — a gap in the environment, not in the browsers we
// ship to (Safari 14+, Chrome 76+). The import path reads picked files with it.
if (!Blob.prototype.text) {
  Blob.prototype.text = function text(this: Blob) {
    return new Promise<string>((resolve, reject) => {
      const reader = new FileReader()
      reader.onload = () => resolve(String(reader.result))
      reader.onerror = () => reject(reader.error)
      reader.readAsText(this)
    })
  }
}
