import fs from 'node:fs'
import path from 'node:path'
import { collect, sourceFiles, flattenTargets } from './catalogue.mjs'

const root = path.resolve('src')
const catalogue = JSON.parse(fs.readFileSync('scripts/vi/vi.json', 'utf8'))
const entries = {}
for (const filename of sourceFiles(root)) {
  const source = fs.readFileSync(filename, 'utf8')
  for (const target of flattenTargets(collect(source, filename))) {
    if (target.kind === 'locale') continue
    const entry = entries[target.key] ||= { translation: catalogue[target.key] ?? null, locations: [] }
    entry.locations.push({ file: path.relative(root, filename), line: source.slice(0, target.start).split('\n').length, kind: target.kind })
  }
}
fs.mkdirSync('vi-report', { recursive: true })
fs.writeFileSync('vi-report/strings.json', JSON.stringify(entries, null, 2) + '\n')
const missing = Object.keys(entries).filter((s) => entries[s].translation === null)
fs.writeFileSync('vi-report/missing.json', JSON.stringify(missing, null, 2) + '\n')
console.log(JSON.stringify({ entries: Object.keys(entries).length, missing: missing.length }))
if (process.argv.includes('--check') && missing.length) process.exitCode = 1
