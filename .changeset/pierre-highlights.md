---
'@meowdown/core': minor
'@meowdown/react': minor
---

Code blocks are now highlighted with `@pierre/highlights`, which is WebAssembly: a page with a Content Security Policy needs `'wasm-unsafe-eval'` in `script-src`. Token colors are now `--meowdown-code-*` CSS variables instead of `tok-*` classes, and each `getCodeTokens` token carries a `style` object instead of class names.
