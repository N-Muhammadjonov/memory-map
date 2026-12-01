# Memory map v50 — fixes

- Preferences (language, theme, spelling on/off, accessibility, word goal, review schedule) are now saved
  next to the vault and restored on every launch. Before, the desktop window used a new local port and a
  private WebView each time, so they reset. (new: ui_prefs.py, web/prefs-boot.js, /api/ui-prefs)
- Typing a space at the end of a note title no longer disappears after autosave.
- Text size can be chosen before typing: the next characters you type use it (Default turns it off).
- Files you add (PDF, Word, Excel, PowerPoint, images, audio/video) now open in the viewer immediately.
- Lists: Tab / Shift+Tab nest and un-nest items; nested lists are saved and reopened correctly;
  numbered lists keep their start number; list markers have an explicit colour and enough room.
- Tests: new tests/test_ui_prefs.py; test_fresh_editor.mjs updated.

## Desktop launch and editor improvements

- The Windows release uses a GUI-subsystem executable rather than a console application. Source launchers start the desktop app independently of the launching terminal; explicit CLI modes remain available. Native launch failures produce a local diagnostic and error dialog where supported.
- The note toolbar displays the actual font size of the current text selection or caret, including mixed sizes. It supports formatting the selection and typing at a chosen size.
- Note attachments appear as expandable, read-only previews in the main note page. New uploads open inline; full-view and download actions remain available. The existing authenticated local viewer is reused.
- Full-width cover gallery with ten themed designs, independent page emoji, and a persisted full-width editor preference. Existing note covers and stored content remain compatible.
- Includes version synchronization and automated regression coverage for formatting, note navigation, and desktop packaging.

Native macOS and Windows graphical smoke checks are required before publishing a release. The source ZIP is not a precompiled desktop installer.
