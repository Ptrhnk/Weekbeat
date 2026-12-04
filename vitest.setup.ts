import '@testing-library/jest-dom/vitest'
import 'fake-indexeddb/auto'
import { Blob as NodeBlob, File as NodeFile } from 'node:buffer'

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

// fake-indexeddb copies values with Node's structuredClone, which turns a
// jsdom Blob into an empty object: a stored recording would come back as
// nothing. Node's own Blob and File survive the copy, and browsers keep
// Blobs in IndexedDB natively, so tests use Node's.
globalThis.Blob = NodeBlob as unknown as typeof Blob
globalThis.File = NodeFile as unknown as typeof File
