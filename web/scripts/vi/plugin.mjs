import fs from 'node:fs'
import { localize } from './catalogue.mjs'

const catalogue = JSON.parse(fs.readFileSync(new URL('./vi.json', import.meta.url), 'utf8'))
export function vietnamesePlugin() {
  return {
    name: '9router-vietnamese',
    enforce: 'pre',
    transform(source, id) {
      const filename = id.split('?')[0]
      if (id.includes('?') || !filename.includes('/src/') || filename.includes('/node_modules/') ||
        !/\.(?:svelte|ts)$/.test(filename) || /\.(?:test|spec|d)\.ts$/.test(filename) ||
        /\/api\/|\/models\.ts$/.test(filename)) return null
      return { code: localize(source, filename, catalogue), map: null }
    },
    transformIndexHtml(html) {
      return html.replace('<html lang="en">', '<html lang="vi">')
    },
  }
}
