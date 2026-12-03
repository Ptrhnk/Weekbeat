/// <reference types="vite/client" />
/// <reference types="vite-plugin-pwa/client" />

/** ISO timestamp of the build, injected by Vite. */
declare const __BUILD_TIME__: string

/** Short commit the build came from — 'dev' when git is unavailable. */
declare const __BUILD_COMMIT__: string
