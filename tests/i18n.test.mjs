import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import vm from 'node:vm'

const i18nPath = new URL('../apps/mobile/src/i18n.js', import.meta.url)

function loadI18nTables() {
  const source = readFileSync(i18nPath, 'utf8')
    .replace(/import .*?\r?\n/, '')
    .replace(/\bexport\s+/g, '')
  const context = { __tables: {} }
  vm.runInNewContext(
    `${source}\n__tables = {
      strings,
      categoryTranslations,
      dateTypeTranslations,
      localityTranslations,
      moderationTranslations,
      pickupEventTranslations,
      dietaryTranslations,
      ratingTagTranslations,
      reportReasonTranslations,
    };`,
    context,
  )
  return context.__tables
}

function extractPlaceholders(template) {
  return [...String(template).matchAll(/\{([a-zA-Z0-9_]+)\}/g)]
    .map(match => match[1])
    .sort()
}

test('i18n strings and auxiliary tables keep full EN / HI / MR key and placeholder parity', () => {
  const tables = loadI18nTables()
  const locales = ['hi', 'mr']

  for (const [tableName, table] of Object.entries(tables)) {
    const enMap = table.en
    assert.ok(enMap && typeof enMap === 'object', `${tableName}.en missing`)
    const enKeys = Object.keys(enMap)
    assert.ok(enKeys.length > 0, `${tableName}.en is empty`)

    for (const locale of locales) {
      const targetMap = table[locale]
      assert.ok(targetMap && typeof targetMap === 'object', `${tableName}.${locale} missing`)

      const missing = enKeys.filter(key => !(key in targetMap))
      assert.deepEqual(missing, [], `${tableName}.${locale} is missing keys: ${missing.join(', ')}`)

      const extra = Object.keys(targetMap).filter(key => !(key in enMap))
      assert.deepEqual(extra, [], `${tableName}.${locale} has extra keys not in en: ${extra.join(', ')}`)

      for (const key of enKeys) {
        const enValue = enMap[key]
        const targetValue = targetMap[key]
        assert.equal(typeof targetValue, typeof enValue, `${tableName}.${locale}.${key} type mismatch`)
        if (typeof enValue === 'string') {
          assert.ok(targetValue.trim().length > 0, `${tableName}.${locale}.${key} must not be empty`)
          assert.deepEqual(
            extractPlaceholders(targetValue),
            extractPlaceholders(enValue),
            `${tableName}.${locale}.${key} placeholder mismatch vs en`,
          )
        }
      }
    }
  }
})
