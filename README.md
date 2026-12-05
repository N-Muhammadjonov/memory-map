# Memory Map

**A personal workspace for learning, thinking, and organizing knowledge.**

Memory Map brings notes, mind maps, tasks, documents, and connected ideas together in one application. Your workspace is stored in an encrypted vault on your own device.

[Download Memory Map](https://github.com/N-Muhammadjonov/memory-map/releases) · [Official website](https://memory-map-ecru.vercel.app/) · [Report an issue](https://github.com/N-Muhammadjonov/memory-map/issues)

## Download and install

Choose the packaged application for your device from [GitHub Releases](https://github.com/N-Muhammadjonov/memory-map/releases). Do not download the automatically generated source code archives if you only want to use the app.

**No command-line setup or Python installation is required for the packaged applications.**

| Platform | Download file | Installation |
| --- | --- | --- |
| macOS — Apple Silicon (M-series) | `MemoryMap-macos-arm64.dmg` | Open the disk image, drag Memory Map to Applications, and launch it. |
| macOS — Intel | `MemoryMap-macos-x64.dmg` | Open the disk image, drag Memory Map to Applications, and launch it. |
| Windows — x64 | `MemoryMap-windows-x64.exe` | Double-click the executable. |
| Linux — x64 | `MemoryMap-linux-x64.tar.gz` | Extract the archive and open the MemoryMap executable. |
| Linux — ARM64 | `MemoryMap-linux-arm64.tar.gz` | Extract the archive and open the MemoryMap executable. |
| Android | `MemoryMap-android.apk` | Open the APK and follow Android's installation prompts. |

On Mac, check **Apple menu → About This Mac** to identify your processor. Windows requires the [Microsoft Edge WebView2 Runtime](https://developer.microsoft.com/microsoft-edge/webview2/). Linux may require compatible system libraries. macOS and Windows may display a security warning when a release does not have a recognized publisher signature.

## Features

- **Notes and rich-text editing:** formatting, Markdown, code blocks, drawings, and offline English spelling.
- **Mind maps and 3D graph:** organize ideas visually and explore connections between notes.
- **Planning and productivity:** calendars, reminders, roadmaps, databases, Kanban boards, daily notes, and a focus timer.
- **Learning tools:** flashcards, spaced repetition, and 28 built-in templates.
- **Documents and attachments:** place previews inside notes, edit supported DOCX paragraphs and PDF form fields, or save an edited copy back to the same attachment. Desktop apps can open supported formats in the installed editor.
- **Personalization:** 40 themed page covers, page icons, workspace themes, and responsive panels.
- **Import and export:** bring in Markdown notes and supported Obsidian or Notion exports; create encrypted backups and portable exports.

## What's new in V53

- English spelling can detect mixed English and Uzbek text. Choose the note language explicitly when needed. Corrections have an Undo button above the word.
- The cover shows the complete image at its original proportions.
- On a desktop, the default workspace is in `Documents/Memory Map Vaults`. An existing default vault is copied there on the first launch. Daily encrypted backups are kept in its `Backups` folder.
- A shared encrypted memory bank can serve approved facts, notes, and a nightly brief through an optional private MCP connection. See [Shared memory setup](docs/SHARED_MEMORY.md).

## Privacy and your account

Google sign-in is required before creating or unlocking a vault. Your account session remains connected after closing the application until you sign out. The vault uses a separate password, which is still required when reopening it.

Notes and attachments are stored locally in an encrypted vault. Back up your vault regularly and keep your recovery key safe. Portable exports can include unencrypted copies of your notes and files; share them carefully. Public sharing is an explicit action, and operating-system speech recognition may process audio externally.

## Updates and support

Use the in-app update controls or download the newest published version from [Releases](https://github.com/N-Muhammadjonov/memory-map/releases). After V53 copies an existing default desktop vault, keep using the copy in Documents. Android vaults stay in app storage and can be exported as encrypted backups.

For bug reports and feature suggestions, use [GitHub Issues](https://github.com/N-Muhammadjonov/memory-map/issues). Include your operating system, app version, and a description of the problem. Do not include passwords, recovery keys, or private note contents.
