import fs from 'node:fs'
import { localize } from './catalogue.mjs'

const catalogue = JSON.parse(fs.readFileSync(new URL('./vi.json', import.meta.url), 'utf8'))
export function vietnamesePlugin() {
  return {
    name: '9router-vietnamese',
    enforce: 'pre',
    transform(source, id) {
      if (process.env.VI_LOCALE === 'en') return null
      const filename = id.split('?')[0]
      if (!id.includes('?') && filename.endsWith('/src/index.css')) {
        return { code: "@import '../scripts/vi/fonts.css';\n" + source, map: null }
      }
      if (id.includes('?') || !filename.includes('/src/') || filename.includes('/node_modules/') ||
        !/\.(?:svelte|ts)$/.test(filename) || /\.(?:test|spec|d)\.ts$/.test(filename) ||
        /\/api\/|\/models\.ts$/.test(filename)) return null
      return { code: localize(source, filename, catalogue, process.env.VI_PREVIEW !== '1'), map: null }
    },
    transformIndexHtml(html) {
      if (process.env.VI_LOCALE === 'en') return html
      return html.replace(/(<html\b[^>]*\blang=)["']en["']/, '$1"vi"')
        .replace('<title>9router-go - High-Throughput AI Gateway</title>', '<title>9router-go — Cổng API AI hiệu năng cao</title>')
    },
  }
}
