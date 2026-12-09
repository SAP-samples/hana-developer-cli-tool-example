---
description: "Use when adding or updating text elements in _i18n/ translation files. Enforces consistent key-value structure, language completeness, and synchronization across all 10 supported language variants (English base + de, es, fr, hi, ja, ko, pl, pt, zh)."
applyTo: "_i18n/**/*.properties"
---

# i18n Translation Management Guidelines

Use this guide whenever adding, updating, or removing text elements in `_i18n/`.

## Scope and Structure

The `_i18n/` folder contains `@sap/textbundle` `.properties` files across **10 language variants** (enforced by `scripts/validate-i18n.js`):

- **Base file**: `{feature}.properties` → English (default)
- **9 Localized variants**:
  - `{feature}_de.properties` → German (Deutsch)
  - `{feature}_es.properties` → Spanish (Español)
  - `{feature}_fr.properties` → French (Français)
  - `{feature}_hi.properties` → Hindi (हिन्दी)
  - `{feature}_ja.properties` → Japanese (日本語)
  - `{feature}_ko.properties` → Korean (한국어)
  - `{feature}_pl.properties` → Polish (Polski)
  - `{feature}_pt.properties` → Portuguese (Português)
  - `{feature}_zh.properties` → Simplified Chinese (简体中文)

## Key Principle

**All 10 files for a feature must contain the exact same set of keys.** When adding, renaming, or removing a key in the English base file, update all 9 localized variants in the same change.

## Adding or Updating Text Elements

1. **Add to English base file** (`_i18n/{feature}.properties`):
   ```properties
   newKey=English text here
   parameterizedKey=Connected to {0} as {1}
   ```
2. **Add to all 9 localized variants** (`_de`, `_es`, `_fr`, `_hi`, `_ja`, `_ko`, `_pl`, `_pt`, `_zh`).
3. **Register new feature bundles** (if creating a brand-new `{feature}.properties` set):
   - Add `'{feature}'` to `additionalBundles` in `utils/base-lite.js`.
4. **Validate completeness**:
   ```bash
   npm run validate:i18n:quiet
   # Or run with --fix to scaffold missing keys:
   node scripts/validate-i18n.js --fix
   ```

## Formatting Rules

- Strict `key=value` format (no spaces around `=`).
- One key-value pair per line; `#` for comments.
- Positional placeholders use `{0}`, `{1}`, etc.
- UTF-8 encoding for all non-ASCII characters (do not use `\uXXXX` escapes).
