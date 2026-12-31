# @meowdown/react

## 0.86.0

### Minor Changes

- [#856](https://github.com/prosekit/meowdown/pull/856) [`32ccb7a`](https://github.com/prosekit/meowdown/commit/32ccb7a8f183fc05110d319297b69908fce67420) Thanks [@ocavuebot](https://github.com/ocavuebot)! - Code blocks are now highlighted with [`@pierre/highlights`](https://www.npmjs.com/package/@pierre/highlights).

### Patch Changes

- [#860](https://github.com/prosekit/meowdown/pull/860) [`6c8a6db`](https://github.com/prosekit/meowdown/commit/6c8a6db4d7a0c8638e2e655ca70dbe5709b7e809) Thanks [@ocavue](https://github.com/ocavue)! - The link popover and the wikilink hover card now close when the window loses focus, for example when the user switches to another app or clicks a link that opens a browser.

- [#864](https://github.com/prosekit/meowdown/pull/864) [`eaae376`](https://github.com/prosekit/meowdown/commit/eaae3765ec229a6a17bbf94a2c8ebede4e79b397) Thanks [@ocavuebot](https://github.com/ocavuebot)! - `MarkdownView` now numbers an ordered list from its start number, as the editor does.
- Updated dependencies [[`6c8a6db`](https://github.com/prosekit/meowdown/commit/6c8a6db4d7a0c8638e2e655ca70dbe5709b7e809), [`32ccb7a`](https://github.com/prosekit/meowdown/commit/32ccb7a8f183fc05110d319297b69908fce67420)]:
  - @meowdown/core@0.88.0

## 0.85.7

### Patch Changes

- Updated dependencies [[`bea1bba`](https://github.com/prosekit/meowdown/commit/bea1bbaf3b7f9bd7fe2a23c0770ed258dbc57ee8), [`c133acb`](https://github.com/prosekit/meowdown/commit/c133acbda7332d25f551fe59653978983c8d02d6), [`0640bb5`](https://github.com/prosekit/meowdown/commit/0640bb53d17c693af4bfe6b49a7c8fc1134d216f), [`a9071e1`](https://github.com/prosekit/meowdown/commit/a9071e17b49bd6a6747bea330e4f218adc554fa5)]:
  - @meowdown/core@0.87.1

## 0.85.6

### Patch Changes

- [#818](https://github.com/prosekit/meowdown/pull/818) [`109d5e1`](https://github.com/prosekit/meowdown/commit/109d5e110d4d0457c723660f4ce6863b0f2b45de) Thanks [@ocavuebot](https://github.com/ocavuebot)! - Keep empty paragraphs, list items, and headings one line tall in `MarkdownView`.

- [#838](https://github.com/prosekit/meowdown/pull/838) [`171e4df`](https://github.com/prosekit/meowdown/commit/171e4df2e7a450113fd5640d006ce3c5a2f8aa28) Thanks [@ocavuebot](https://github.com/ocavuebot)! - The selection button appears after the pointer is released and hides when the editor loses focus. The selection menu supports Home and End, and scrolls to the highlighted row.

- [#820](https://github.com/prosekit/meowdown/pull/820) [`57d683c`](https://github.com/prosekit/meowdown/commit/57d683cc9a74e3ac44434950eff464f6006b6eba) Thanks [@ocavuebot](https://github.com/ocavuebot)! - Copy text and HTML from `MarkdownView` with the same Markdown formatting as `MarkdownEditor`.
- Updated dependencies [[`c9674d3`](https://github.com/prosekit/meowdown/commit/c9674d3c65c47c239757751a3811906e51879ed1), [`31c2651`](https://github.com/prosekit/meowdown/commit/31c26513352d7fb1e2fb8222ef51aad899aa0510), [`1ff2b84`](https://github.com/prosekit/meowdown/commit/1ff2b84fd1ddb3832502fcc2822a9b8d87e4d2d1), [`b7980ce`](https://github.com/prosekit/meowdown/commit/b7980ce2dc454741233a0215d01f1ca531cab2b5), [`171e4df`](https://github.com/prosekit/meowdown/commit/171e4df2e7a450113fd5640d006ce3c5a2f8aa28), [`57d683c`](https://github.com/prosekit/meowdown/commit/57d683cc9a74e3ac44434950eff464f6006b6eba)]:
  - @meowdown/core@0.87.0

## 0.85.5

### Patch Changes

- [#801](https://github.com/prosekit/meowdown/pull/801) [`e58405e`](https://github.com/prosekit/meowdown/commit/e58405e86e9b57e98e3b92853b85c4bfea98ec78) Thanks [@ocavue](https://github.com/ocavue)! - Fix link preview descriptions leaking an extra clipped line into bottom padding, widen them to full card width, and clamp to three lines with standard `line-clamp` and `-webkit-line-clamp` fallback.
- Updated dependencies [[`791e57e`](https://github.com/prosekit/meowdown/commit/791e57e0a056621736ec326d297befc79e8ceef7), [`8a6cd7d`](https://github.com/prosekit/meowdown/commit/8a6cd7db2464dfd7c1640fc7a8216533f0b54663)]:
  - @meowdown/core@0.86.0

## 0.85.4

### Patch Changes

- [#799](https://github.com/prosekit/meowdown/pull/799) [`cd2b1b7`](https://github.com/prosekit/meowdown/commit/cd2b1b7f8dc4822fe806bfe1ba26f26d8478e474) Thanks [@ocavuebot](https://github.com/ocavuebot)! - Add the `initialSelection` prop, and let a `SelectionHint` be a function that receives the document.

## 0.85.3

### Patch Changes

- Updated dependencies [[`f389f03`](https://github.com/prosekit/meowdown/commit/f389f03eb2a9fd960aaadfacfd16d1d090e6389d), [`a6fd50f`](https://github.com/prosekit/meowdown/commit/a6fd50fd64b6c267e56b1bcbf95eaaa37b52f033), [`b72bc90`](https://github.com/prosekit/meowdown/commit/b72bc90b650c01fe71b044044ac151e7785ae447)]:
  - @meowdown/core@0.85.2

## 0.85.2

### Patch Changes

- Updated dependencies [[`00a3d4d`](https://github.com/prosekit/meowdown/commit/00a3d4deae99cabdcd9f4fe58c81574f3bb447c6)]:
  - @meowdown/core@0.85.1

## 0.85.1

### Patch Changes

- Updated dependencies [[`fa2560f`](https://github.com/prosekit/meowdown/commit/fa2560f3023a1bca471493ba975ac1b3b0ba248b)]:
  - @meowdown/core@0.85.0

## 0.85.0

### Minor Changes

- [#771](https://github.com/prosekit/meowdown/pull/771) [`238c594`](https://github.com/prosekit/meowdown/commit/238c594c5f3c0ac26bbc2c788f038452ee0a3000) Thanks [@ocavue](https://github.com/ocavue)! - Add a menu to images, X post cards, and YouTube cards. Click the menu button, or press `Mod-/` with one selected. X post and YouTube cards offer "Convert to link", images offer "Copy image link", cards offer "Copy link", and all of them offer "Delete". The code block menu also gets "Delete".

### Patch Changes

- [#771](https://github.com/prosekit/meowdown/pull/771) [`238c594`](https://github.com/prosekit/meowdown/commit/238c594c5f3c0ac26bbc2c788f038452ee0a3000) Thanks [@ocavue](https://github.com/ocavue)! - Ship the editor's Lucide icons as `.meowdown-icon .meowdown-icon-{name}` classes in `@meowdown/core/style.css`. `@meowdown/react` draws its icons with them and no longer depends on `lucide-react`.
- Updated dependencies [[`238c594`](https://github.com/prosekit/meowdown/commit/238c594c5f3c0ac26bbc2c788f038452ee0a3000), [`238c594`](https://github.com/prosekit/meowdown/commit/238c594c5f3c0ac26bbc2c788f038452ee0a3000), [`238c594`](https://github.com/prosekit/meowdown/commit/238c594c5f3c0ac26bbc2c788f038452ee0a3000)]:
  - @meowdown/core@0.84.0
  - @meowdown/embed@0.3.3

## 0.84.0

### Minor Changes

- [#770](https://github.com/prosekit/meowdown/pull/770) [`15cb9da`](https://github.com/prosekit/meowdown/commit/15cb9dae282199468f1e37b47df462dfbebc07a1) Thanks [@ocavue](https://github.com/ocavue)! - Add a code block menu with "Change language" and "Copy code" actions. Press `Mod-/` with the caret in a code block to open it from the keyboard.

### Patch Changes

- Updated dependencies [[`15cb9da`](https://github.com/prosekit/meowdown/commit/15cb9dae282199468f1e37b47df462dfbebc07a1), [`687b944`](https://github.com/prosekit/meowdown/commit/687b944e7dede96fb9ecaf59014a03b29da3ee46)]:
  - @meowdown/core@0.83.3
  - @meowdown/embed@0.3.2

## 0.83.2

### Patch Changes

- Updated dependencies [[`53dd86d`](https://github.com/prosekit/meowdown/commit/53dd86d196864c8007538e60861ff65e5863e62e)]:
  - @meowdown/core@0.83.2

## 0.83.1

### Patch Changes

- [#758](https://github.com/prosekit/meowdown/pull/758) [`2d1f855`](https://github.com/prosekit/meowdown/commit/2d1f855a86739bc2e2b7c19257ed23b68aee83c0) Thanks [@ocavuebot](https://github.com/ocavuebot)! - Report an error thrown while mounting or unmounting the editor with `reportError` instead of passing it to the nearest React error boundary.

- [#760](https://github.com/prosekit/meowdown/pull/760) [`0759a8b`](https://github.com/prosekit/meowdown/commit/0759a8b76647787bae562ca7f2c805a64637e29a) Thanks [@ocavuebot](https://github.com/ocavuebot)! - Report an error thrown by an editor plugin's `appendTransaction` or `decorations`, or by an `onDocChange` or pending replacement handler, with `reportError` instead of failing the transaction or the view update.
- Updated dependencies [[`5ea33e3`](https://github.com/prosekit/meowdown/commit/5ea33e372ec7bce683cb2c9314c38756bffa5c1a), [`0759a8b`](https://github.com/prosekit/meowdown/commit/0759a8b76647787bae562ca7f2c805a64637e29a)]:
  - @meowdown/core@0.83.1

## 0.83.0

### Minor Changes

- [#755](https://github.com/prosekit/meowdown/pull/755) [`6c5c06e`](https://github.com/prosekit/meowdown/commit/6c5c06ebbd7d1c7b5292a1d8636fdf98a9f5e122) Thanks [@ocavuebot](https://github.com/ocavuebot)! - Render Mermaid diagrams with Pele, which supports every diagram type in Mermaid 12.1, including mind maps, Venn, pie, Gantt, and timeline diagrams.

## 0.82.3

### Patch Changes

- [#752](https://github.com/prosekit/meowdown/pull/752) [`f346dab`](https://github.com/prosekit/meowdown/commit/f346dab2dc24aaf726dcbed9d3e73a398a603eaa) Thanks [@ocavuebot](https://github.com/ocavuebot)! - Mark code blocks and math and Mermaid previews with `data-scroll-x`, so a host page can tell them apart as horizontal scrollers.

## 0.82.2

### Patch Changes

- [#736](https://github.com/prosekit/meowdown/pull/736) [`826bc6a`](https://github.com/prosekit/meowdown/commit/826bc6a538f137271d2005ce83a72bb7a4cf7d4f) Thanks [@ocavuebot](https://github.com/ocavuebot)! - Rework block spacing.

- [#718](https://github.com/prosekit/meowdown/pull/718) [`b837170`](https://github.com/prosekit/meowdown/commit/b83717032fd1ecf709f8586b979de0b6e337c86e) Thanks [@ocavuebot](https://github.com/ocavuebot)! - Mount the table handle menu items only while a menu is open.
- Updated dependencies [[`e63ad78`](https://github.com/prosekit/meowdown/commit/e63ad788c52cadb0ee0ba9dd629587adf6665bc2), [`75c58e0`](https://github.com/prosekit/meowdown/commit/75c58e083a0bffb929c3ce97024b2b8a162d689d), [`826bc6a`](https://github.com/prosekit/meowdown/commit/826bc6a538f137271d2005ce83a72bb7a4cf7d4f), [`5430959`](https://github.com/prosekit/meowdown/commit/5430959467c567f940e72eb90dcd289185c9a5c6)]:
  - @meowdown/markdown@0.78.0
  - @meowdown/core@0.83.0

## 0.82.1

### Patch Changes

- [#739](https://github.com/prosekit/meowdown/pull/739) [`3e84fdd`](https://github.com/prosekit/meowdown/commit/3e84fddb5232cf7cccd718b65947beb24f2d3947) Thanks [@ocavuebot](https://github.com/ocavuebot)! - Precompile components and hooks with React Compiler.

## 0.82.0

### Minor Changes

- [#729](https://github.com/prosekit/meowdown/pull/729) [`e7a1843`](https://github.com/prosekit/meowdown/commit/e7a1843ad7722a4dedc6b6d3c69526c3b9a6eccf) Thanks [@ocavuebot](https://github.com/ocavuebot)! - Add `MarkdownEditor` props for more HTML attributes on the editor root.

### Patch Changes

- Updated dependencies [[`e7a1843`](https://github.com/prosekit/meowdown/commit/e7a1843ad7722a4dedc6b6d3c69526c3b9a6eccf)]:
  - @meowdown/core@0.82.0

## 0.81.2

### Patch Changes

- Updated dependencies [[`630cd4e`](https://github.com/prosekit/meowdown/commit/630cd4ec512033adf8e755af225dec617dc3064e)]:
  - @meowdown/core@0.81.3

## 0.81.1

### Patch Changes

- [#716](https://github.com/prosekit/meowdown/pull/716) [`609552d`](https://github.com/prosekit/meowdown/commit/609552d730f74f489197925e7aa7f8607c1625f4) Thanks [@ocavuebot](https://github.com/ocavuebot)! - Avoid re-rendering the code block language picker on every keystroke.

- [#712](https://github.com/prosekit/meowdown/pull/712) [`b9c9e84`](https://github.com/prosekit/meowdown/commit/b9c9e846e8e98eeabb2f240706e8c15cafb9599c) Thanks [@ocavuebot](https://github.com/ocavuebot)! - Avoid re-rendering the selection menu on every keystroke.

- [#714](https://github.com/prosekit/meowdown/pull/714) [`c435518`](https://github.com/prosekit/meowdown/commit/c435518852d69d78f912682ac47ef034f3287576) Thanks [@ocavuebot](https://github.com/ocavuebot)! - Avoid re-rendering the built-in slash menu items on every query change.

- [#711](https://github.com/prosekit/meowdown/pull/711) [`c7db252`](https://github.com/prosekit/meowdown/commit/c7db2523c6d2b933b5b897c7e36c86e62089cebf) Thanks [@ocavue](https://github.com/ocavue)! - Avoid re-rendering the table handle on every editor update.

## 0.81.0

### Minor Changes

- [#706](https://github.com/prosekit/meowdown/pull/706) [`eb70e1b`](https://github.com/prosekit/meowdown/commit/eb70e1b4cde5e4eaf7a566a694c39a10f654431a) Thanks [@ocavuebot](https://github.com/ocavuebot)! - Add `collisionBoundary` to keep menus inside an area.

### Patch Changes

- [#705](https://github.com/prosekit/meowdown/pull/705) [`bc09e5b`](https://github.com/prosekit/meowdown/commit/bc09e5b7b9aeabb5acb4876009a8b9715ab6ce39) Thanks [@ocavuebot](https://github.com/ocavuebot)! - Keep the selection menu visible for tall selections.
- Updated dependencies [[`9ba79c9`](https://github.com/prosekit/meowdown/commit/9ba79c99e177c1cda9d478abc8114456e6323aab), [`e1e0e2f`](https://github.com/prosekit/meowdown/commit/e1e0e2fc38bff102ff4b5eb0bb23a6846a258e66), [`318b69f`](https://github.com/prosekit/meowdown/commit/318b69fac1c664e5771070a4c81e30f349771589)]:
  - @meowdown/core@0.81.2

## 0.80.3

### Patch Changes

- [#698](https://github.com/prosekit/meowdown/pull/698) [`ff21b6c`](https://github.com/prosekit/meowdown/commit/ff21b6c3ff647faefd211d6b27babcf4810a4560) Thanks [@ocavuebot](https://github.com/ocavuebot)! - Show the node selection outline on code blocks, including math and Mermaid previews, when they are selected with the block handle.

## 0.80.2

### Patch Changes

- Updated dependencies [[`ab56a0b`](https://github.com/prosekit/meowdown/commit/ab56a0be47d711e61ea9a4b1e1ae600affec5d61)]:
  - @meowdown/markdown@0.77.0
  - @meowdown/core@0.81.1

## 0.80.1

### Patch Changes

- [#692](https://github.com/prosekit/meowdown/pull/692) [`3d2b519`](https://github.com/prosekit/meowdown/commit/3d2b5193dfa27abfef43d6ad6cbcb7278e69b521) Thanks [@ocavuebot](https://github.com/ocavuebot)! - The wikilink menu now shows the full `detail` text of a row in a tooltip on hover, so a truncated detail can still be read.

## 0.80.0

### Minor Changes

- [#691](https://github.com/prosekit/meowdown/pull/691) [`eab09f3`](https://github.com/prosekit/meowdown/commit/eab09f3126da3a4a5d0334eff9173f72194e38c0) Thanks [@ocavuebot](https://github.com/ocavuebot)! - Remove the deprecated `MeowdownEditor`. Use `MarkdownEditor`.

### Patch Changes

- [#688](https://github.com/prosekit/meowdown/pull/688) [`3673523`](https://github.com/prosekit/meowdown/commit/3673523c6ce760b46c2de5ae0871c4a5806e1bf0) Thanks [@ocavuebot](https://github.com/ocavuebot)! - Optional properties in public types now accept an explicit `undefined`, so they work under [`exactOptionalPropertyTypes`](https://www.typescriptlang.org/tsconfig/#exactOptionalPropertyTypes).
- Updated dependencies [[`3673523`](https://github.com/prosekit/meowdown/commit/3673523c6ce760b46c2de5ae0871c4a5806e1bf0), [`3b1fbb5`](https://github.com/prosekit/meowdown/commit/3b1fbb5ce224f0280e6aa4f19acaddf08034d338)]:
  - @meowdown/core@0.81.0
  - @meowdown/markdown@0.76.1

## 0.79.0

### Minor Changes

- [#685](https://github.com/prosekit/meowdown/pull/685) [`810377a`](https://github.com/prosekit/meowdown/commit/810377a97a5f7eb43de0c10463e700e94d8337a9) Thanks [@ocavuebot](https://github.com/ocavuebot)! - Single-paragraph editing is now the `singleParagraph` editor config option: block input rules and enter rules stay quiet while it is set, so typed `# `, `> `, `- ` and fences stay literal while the `[[` and `#` menus and substitutions keep working. `defineSingleParagraph` is no longer exported from `@meowdown/core`; `MarkdownEditor`'s `singleParagraph` prop sets the option.

### Patch Changes

- Updated dependencies [[`810377a`](https://github.com/prosekit/meowdown/commit/810377a97a5f7eb43de0c10463e700e94d8337a9)]:
  - @meowdown/core@0.80.0

## 0.78.0

### Minor Changes

- [#682](https://github.com/prosekit/meowdown/pull/682) [`b099aae`](https://github.com/prosekit/meowdown/commit/b099aaecacd1580b8548d1f28bdfc9e97dc7e1fe) Thanks [@ocavuebot](https://github.com/ocavuebot)! - Add the `backspaceDeletesEmptyFirstBlock` option. When it is on, Backspace in an empty paragraph that is the document's first block deletes that paragraph and keeps the block after it unchanged.

- [#680](https://github.com/prosekit/meowdown/pull/680) [`abb36fd`](https://github.com/prosekit/meowdown/commit/abb36fd72dd53a5e25dbcb92533ea652e3048389) Thanks [@ocavuebot](https://github.com/ocavuebot)! - Rename the `inline` prop of `MarkdownView` to `singleParagraph`, matching `MarkdownEditor`.

### Patch Changes

- Updated dependencies [[`b099aae`](https://github.com/prosekit/meowdown/commit/b099aaecacd1580b8548d1f28bdfc9e97dc7e1fe), [`a4fc5c6`](https://github.com/prosekit/meowdown/commit/a4fc5c6c28e407736873cd2132f518b0c4f493c4)]:
  - @meowdown/core@0.79.0

## 0.77.0

### Minor Changes

- [#677](https://github.com/prosekit/meowdown/pull/677) [`6e1bc35`](https://github.com/prosekit/meowdown/commit/6e1bc350b5d66f4b587ef33077e7c041557796fa) Thanks [@ocavuebot](https://github.com/ocavuebot)! - Rename `MeowdownEditor` to `MarkdownEditor`.

- [#678](https://github.com/prosekit/meowdown/pull/678) [`bdab0a1`](https://github.com/prosekit/meowdown/commit/bdab0a11542e89ff5255f5a1cd3250e0c6fbc2ba) Thanks [@ocavuebot](https://github.com/ocavuebot)! - Remove `MarkdownInlineView`; use `<MarkdownView inline />` instead.

## 0.76.4

### Patch Changes

- Updated dependencies [[`d5378c4`](https://github.com/prosekit/meowdown/commit/d5378c4ad647079244f4f00b8d47b257f1a11cf2)]:
  - @meowdown/core@0.78.4

## 0.76.3

### Patch Changes

- Updated dependencies [[`1202aa5`](https://github.com/prosekit/meowdown/commit/1202aa5c41c02e77f55f386b795810fe9f25f609), [`7eb8d75`](https://github.com/prosekit/meowdown/commit/7eb8d75e0b9bf2c05a4c8ddb93eadcb24a8e95fc)]:
  - @meowdown/markdown@0.76.0
  - @meowdown/core@0.78.3

## 0.76.2

### Patch Changes

- Updated dependencies [[`f76eb39`](https://github.com/prosekit/meowdown/commit/f76eb39322269478447d9b9d37c4288774424376), [`0c695e7`](https://github.com/prosekit/meowdown/commit/0c695e7c45f776f924e406fa945a95516e833f1d)]:
  - @meowdown/core@0.78.2
  - @meowdown/markdown@0.75.0

## 0.76.1

### Patch Changes

- Updated dependencies [[`516f2d0`](https://github.com/prosekit/meowdown/commit/516f2d0ed22c26d5d686fc66bf8e3be39cd92221), [`775e240`](https://github.com/prosekit/meowdown/commit/775e2406c1000bff334b22fae25b9b156beaecc0)]:
  - @meowdown/markdown@0.74.0
  - @meowdown/core@0.78.1

## 0.76.0

### Minor Changes

- [#655](https://github.com/prosekit/meowdown/pull/655) [`b955880`](https://github.com/prosekit/meowdown/commit/b95588035d0f6cb71234b9b16bc736456ff02cd5) Thanks [@ocavuebot](https://github.com/ocavuebot)! - Expose `EditorHandle.isAtTextblockBoundary` for direction-aware caret navigation.

- [#651](https://github.com/prosekit/meowdown/pull/651) [`fd16964`](https://github.com/prosekit/meowdown/commit/fd1696493f33c9c1826208fd63af09d0b89a3b88) Thanks [@ocavuebot](https://github.com/ocavuebot)! - Add single-paragraph editing and inline Markdown previews with reference context.

### Patch Changes

- Updated dependencies [[`851fc06`](https://github.com/prosekit/meowdown/commit/851fc06f061061f8649142876a498f7de822300e), [`fd16964`](https://github.com/prosekit/meowdown/commit/fd1696493f33c9c1826208fd63af09d0b89a3b88)]:
  - @meowdown/markdown@0.73.0
  - @meowdown/core@0.78.0

## 0.75.4

### Patch Changes

- Updated dependencies [[`00fbbcd`](https://github.com/prosekit/meowdown/commit/00fbbcd7d4cc04fd466b0233690e644da6e95da5)]:
  - @meowdown/core@0.77.0

## 0.75.3

### Patch Changes

- Updated dependencies [[`6a30723`](https://github.com/prosekit/meowdown/commit/6a307230c944ad57af6ccad3ea3e73b21f512116)]:
  - @meowdown/core@0.76.0

## 0.75.2

### Patch Changes

- Updated dependencies [[`577e704`](https://github.com/prosekit/meowdown/commit/577e7046686a34b4bf3e3244dd72310e2364218f), [`7cee54a`](https://github.com/prosekit/meowdown/commit/7cee54a55320323d73ab6a73239f35a0118736d3)]:
  - @meowdown/core@0.75.2
  - @meowdown/embed@0.3.1

## 0.75.1

### Patch Changes

- Updated dependencies [[`7081039`](https://github.com/prosekit/meowdown/commit/708103975ce99b0b8980a9f96ef1d281dbd2e4e0)]:
  - @meowdown/embed@0.3.0
  - @meowdown/core@0.75.1

## 0.75.0

### Minor Changes

- [#628](https://github.com/prosekit/meowdown/pull/628) [`b09d2b2`](https://github.com/prosekit/meowdown/commit/b09d2b28495e00dc4a05e2eeda4927dddbf09cf0) Thanks [@ocavuebot](https://github.com/ocavuebot)! - `resolveImageUrl` may return a `Promise<string | undefined>`. The image appears once it resolves; while it is pending, an image with a persisted `width` and `height` reserves a box of that size so the resolved image does not shift the layout. This applies to the editor and to `MarkdownView`.

### Patch Changes

- Updated dependencies [[`b09d2b2`](https://github.com/prosekit/meowdown/commit/b09d2b28495e00dc4a05e2eeda4927dddbf09cf0)]:
  - @meowdown/core@0.75.0

## 0.74.0

### Minor Changes

- [#624](https://github.com/prosekit/meowdown/pull/624) [`39f6f3c`](https://github.com/prosekit/meowdown/commit/39f6f3c7f2badf093610e140f20c998bac6a1236) Thanks [@ocavuebot](https://github.com/ocavuebot)! - Rename `EditorHandle.editor` to `getEditor()`.

### Patch Changes

- [#617](https://github.com/prosekit/meowdown/pull/617) [`6fefe3d`](https://github.com/prosekit/meowdown/commit/6fefe3d867971c824d4844f795bdeddf9dd4564e) Thanks [@ocavuebot](https://github.com/ocavuebot)! - Keep the link preview closed after the link editor or preview is dismissed, until the pointer leaves the link.

- [#614](https://github.com/prosekit/meowdown/pull/614) [`f8b093f`](https://github.com/prosekit/meowdown/commit/f8b093fd4b04cab2284fd6b174e044d2aed57ab6) Thanks [@ocavuebot](https://github.com/ocavuebot)! - Key wikilink and tag menu rows by `target` and `tag`, so rows with the same visible text highlight and select independently.
- Updated dependencies [[`ac3268d`](https://github.com/prosekit/meowdown/commit/ac3268d4999637fe67d91cd3b37757ac960755ec), [`6fefe3d`](https://github.com/prosekit/meowdown/commit/6fefe3d867971c824d4844f795bdeddf9dd4564e), [`84d0577`](https://github.com/prosekit/meowdown/commit/84d05779109e9dce9bc15ac2c1a8b2f4c1386415)]:
  - @meowdown/core@0.74.2

## 0.73.1

### Patch Changes

- Updated dependencies [[`e6b58eb`](https://github.com/prosekit/meowdown/commit/e6b58eb348b8c90e3b7bd02550717681f5e1f171)]:
  - @meowdown/core@0.74.1

## 0.73.0

### Minor Changes

- [#604](https://github.com/prosekit/meowdown/pull/604) [`ca745ea`](https://github.com/prosekit/meowdown/commit/ca745ea350d346e968a973afc3e698cb8acc7705) Thanks [@ocavue](https://github.com/ocavue)! - Add `LightboxFrame` and the `frame` lightbox item, which shows an embedded player such as a YouTube video at its aspect ratio.

- [#602](https://github.com/prosekit/meowdown/pull/602) [`c6fadae`](https://github.com/prosekit/meowdown/commit/c6fadaea4f982241f4e5e8201a442c1b6f4cffb3) Thanks [@ocavue](https://github.com/ocavue)! - Add `onYouTubeVideoClick`: the YouTube card dispatches a cancelable `meowdown-embed-youtube-click` event when its poster is clicked.

### Patch Changes

- Updated dependencies [[`1182619`](https://github.com/prosekit/meowdown/commit/11826190926d4ffc9bfeb9fd9e90d572b75ad483), [`c6fadae`](https://github.com/prosekit/meowdown/commit/c6fadaea4f982241f4e5e8201a442c1b6f4cffb3)]:
  - @meowdown/embed@0.2.0
  - @meowdown/core@0.74.0

## 0.72.0

### Minor Changes

- [#594](https://github.com/prosekit/meowdown/pull/594) [`83c4b36`](https://github.com/prosekit/meowdown/commit/83c4b360850c1c657255d6b496967ceb994a5308) Thanks [@ocavue](https://github.com/ocavue)! - Add `LightboxRoot`, `LightboxImage`, `LightboxVideo`, and `useLightbox` (requires React 19.3), and pass the clicked `<img>` to `onImageClick` as `element`.

- [#591](https://github.com/prosekit/meowdown/pull/591) [`b4611e4`](https://github.com/prosekit/meowdown/commit/b4611e4262306632573ed9c809049e2aca17a782) Thanks [@ocavue](https://github.com/ocavue)! - Add `onXPostMediaClick` for photos and videos in X post cards; card videos now start from a poster button.

### Patch Changes

- [#590](https://github.com/prosekit/meowdown/pull/590) [`42a1c14`](https://github.com/prosekit/meowdown/commit/42a1c14676a85b5765525e9356a700161abfccb9) Thanks [@ocavue](https://github.com/ocavue)! - Render X post and YouTube video cards with `@meowdown/embed`: the elements are now `<meowdown-embed-x>` and `<meowdown-embed-youtube>`, themed by `--meowdown-embed-*` variables.

- [#588](https://github.com/prosekit/meowdown/pull/588) [`3d36899`](https://github.com/prosekit/meowdown/commit/3d368999ad0226b69be230591accc65c5072b62f) Thanks [@ocavue](https://github.com/ocavue)! - Update `@post-embed/elements` to 0.6.0: X post cards are smaller and shrink with a narrow editor.
- Updated dependencies [[`1593f7c`](https://github.com/prosekit/meowdown/commit/1593f7c0e4f0d05dbbe43d7d5355169a02a30825), [`83c4b36`](https://github.com/prosekit/meowdown/commit/83c4b360850c1c657255d6b496967ceb994a5308), [`42a1c14`](https://github.com/prosekit/meowdown/commit/42a1c14676a85b5765525e9356a700161abfccb9), [`55f8809`](https://github.com/prosekit/meowdown/commit/55f880995b4d2076ba7ef64a1280f3455db98547), [`3d36899`](https://github.com/prosekit/meowdown/commit/3d368999ad0226b69be230591accc65c5072b62f), [`b4611e4`](https://github.com/prosekit/meowdown/commit/b4611e4262306632573ed9c809049e2aca17a782)]:
  - @meowdown/embed@0.1.0
  - @meowdown/core@0.73.0

## 0.71.4

### Patch Changes

- Updated dependencies [[`007dc5c`](https://github.com/prosekit/meowdown/commit/007dc5c73bd16a59ed51de0a6664bffcb46b215c), [`35d1807`](https://github.com/prosekit/meowdown/commit/35d1807e89e68a623b896e0b6ffea50633020136)]:
  - @meowdown/core@0.72.1

## 0.71.3

### Patch Changes

- [#578](https://github.com/prosekit/meowdown/pull/578) [`f4b8bce`](https://github.com/prosekit/meowdown/commit/f4b8bcee3616b3a96c168e61546f09047f08d9c6) Thanks [@ocavue](https://github.com/ocavue)! - Move `matchPostEmbed`, `parseXPostId`, and `PostEmbedKind` from `@meowdown/core` to `@meowdown/markdown` as `matchEmbed`, `parseXPostId`, and `EmbedKind`.
- Updated dependencies [[`f4b8bce`](https://github.com/prosekit/meowdown/commit/f4b8bcee3616b3a96c168e61546f09047f08d9c6), [`f4b8bce`](https://github.com/prosekit/meowdown/commit/f4b8bcee3616b3a96c168e61546f09047f08d9c6)]:
  - @meowdown/markdown@0.72.0
  - @meowdown/core@0.72.0
