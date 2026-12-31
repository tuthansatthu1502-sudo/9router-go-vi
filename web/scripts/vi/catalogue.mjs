// Build-time localization: UI text only. Provider IDs, request values, code
// samples, icons and operator data never pass through a DOM text rewriter.
import fs from 'node:fs'
import path from 'node:path'
import tsModule from 'typescript'
import { parse } from 'svelte/compiler'

// TypeScript 7 is the native compiler and no longer ships the JavaScript
// compiler API (createSourceFile/forEachChild). Keep the pinned JS compiler
// vendored so catalogue extraction does not depend on the upstream devDependency.
const ts = tsModule?.createSourceFile ? tsModule : (await import('./vendor/typescript.js')).default

const UI = /^(?:label|title|description|desc|hint|tooltip|placeholder|message|heading|caption|subtitle|emptyText|emptyTitle|emptyDescription|helpText|confirmText|cancelText|submitLabel|errorMessage|successMessage|statusText|detail)$/i
const MESSAGE = /(?:^error$|errorMessage|successMessage|statusMessage|loadingText|emptyMessage|notificationMessage|confirmMessage|displayText|Label|Title|Caption|Subtitle|Hint|Tooltip|Reason|Note)$/i
const ATTR = /^(?:title|placeholder|aria-label|alt|label|description|hint|tooltip|emptyText|emptyTitle|emptyDescription|confirmText|cancelText|submitLabel|heading|subtitle)$/i
const DISPLAY = /(?:label|title|description|message|subtext|timeAgo|relativeTime|formatAge|fmtAge|formatDuration|fmtDuration|formatTime|formatDate|displayStatus)$/i
const CODE_TAGS = new Set(['pre', 'code', 'script', 'style', 'svelte:options'])
const NOTICE_TYPES = new Set(['success', 'error', 'warning', 'info'])
const noText = /^(?:https?:|wss?:|\/|\.\/|\.\.\/|#[\da-f]{3,8}\b|[A-Z][A-Z_\d]*=|[a-z\d_-]+\.[a-z\d_-]+(?:\.[a-z]+)?$)/i
const utilityClasses = /^(?:(?:[\w-]+:)*(?:text|bg|border|ring|shadow|font|rounded|p[trblxy]?|m[trblxy]?|w|h|min-w|max-w|min-h|max-h|gap|space-[xy]|opacity)-\S+)(?:\s+(?:[\w-]+:)*(?:text|bg|border|ring|shadow|font|rounded|p[trblxy]?|m[trblxy]?|w|h|min-w|max-w|min-h|max-h|gap|space-[xy]|opacity)-\S+)*$/
export const normalize = (s) => s.replace(/\s+/g, ' ').trim()

export function isHumanText(s) {
  const v = normalize(s)
  return /[A-Za-z]/.test(v.replace(/__VI_EXPR_\d+__/g, '')) && !noText.test(v) && !utilityClasses.test(v) &&
    !/^[\w-]+\/[\w/.:-]+$/.test(v) && !/^[\w-]+:[\w.-]+$/.test(v) &&
    !/^[a-z\d]+(?:[-_][a-z\d]+)+$/.test(v) &&
    !/^(?:git|npm|npx|bun|docker|curl|wget|pip3?|uv|apt|sudo|go|python3?|node|9router-go)\s+(?!\()/.test(v) &&
    !/^(?:px|rem|em|rgb|rgba|hsl)\(/.test(v)
}

function escapeHTML(s) {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;')
    .replace(/\{/g, '&#123;').replace(/\}/g, '&#125;')
}

export function collect(source, filename) {
  const targets = new Map()
  function add(start, end, text, kind = 'js', expressions = []) {
    const key = normalize(text)
    if (!isHumanText(key)) return
    const id = `${start}:${end}`
    if (!targets.has(id)) targets.set(id, {
      start, end, key, kind, expressions,
      leading: kind === 'html' ? '' : (text.match(/^\s+/)?.[0] ?? ''),
      trailing: kind === 'html' ? '' : (text.match(/\s+$/)?.[0] ?? ''),
      nested: expressions.flatMap((e) => collect(`<p>{${e}}</p>`, 'Expression.svelte')),
    })
  }
  function tsPart(code, offset) {
    const file = ts.createSourceFile(filename + '.ts', code, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS)
    function display(node) {
      if (!node) return
      if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) {
        add(offset + node.getStart(file), offset + node.end, node.text)
        return
      }
      if (ts.isTemplateExpression(node)) {
        let text = node.head.text
        const expressions = node.templateSpans.map((span, i) => {
          text += `__VI_EXPR_${i}__` + span.literal.text
          return span.expression.getText(file)
        })
        add(offset + node.getStart(file), offset + node.end, text, 'template', expressions)
        return
      }
      if (ts.isConditionalExpression(node)) {
        display(node.whenTrue); display(node.whenFalse)
      } else if (ts.isBinaryExpression(node) && [ts.SyntaxKind.BarBarToken, ts.SyntaxKind.QuestionQuestionToken, ts.SyntaxKind.PlusToken, ts.SyntaxKind.AmpersandAmpersandToken].includes(node.operatorToken.kind)) {
        display(node.left); display(node.right)
      } else if (ts.isParenthesizedExpression(node) || ts.isAsExpression(node) || ts.isSatisfiesExpression(node)) {
        display(node.expression)
      } else if (ts.isCallExpression(node) && /^(?:\$state(?:\.raw)?|\$derived)$/.test(node.expression.getText(file))) {
        display(node.arguments[0])
      }
    }
    function visit(node) {
      if (ts.isPropertyAssignment(node) && UI.test(node.name.getText(file).replace(/^['"]|['"]$/g, ''))) display(node.initializer)
      if (ts.isPropertyAssignment(node) && node.name.getText(file).replace(/^['"]|['"]$/g, '') === 'text' && ts.isObjectLiteralExpression(node.parent)) {
        const notice = node.parent.properties.some((property) => ts.isPropertyAssignment(property) &&
          property.name.getText(file).replace(/^['"]|['"]$/g, '') === 'type' &&
          ts.isStringLiteral(property.initializer) && NOTICE_TYPES.has(property.initializer.text))
        if (notice) display(node.initializer)
      }
      if ((ts.isVariableDeclaration(node) || ts.isBindingElement(node)) && node.initializer && MESSAGE.test(node.name.getText(file))) display(node.initializer)
      if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.EqualsToken && MESSAGE.test(node.left.getText(file))) display(node.right)
      if (ts.isCallExpression(node) || ts.isNewExpression(node)) {
        const name = node.expression.getText(file)
        if (/^(?:(?:window\.)?(?:alert|confirm|prompt)|Error|setError|showError|showToast|showNotification|(?:notifications|toast)\.(?:success|error|warning|info))$/.test(name)) {
          display(node.arguments?.[0])
          if (/^(?:notifications|toast)\./.test(name)) display(node.arguments?.[1])
        }
        if (/\.(?:toLocaleString|toLocaleDateString|toLocaleTimeString)$/.test(name) || /^Intl\.(?:DateTimeFormat|RelativeTimeFormat|NumberFormat|ListFormat|PluralRules)$/.test(name)) {
          const arg = node.arguments?.[0]
          if (arg && ts.isStringLiteral(arg) && /^en(?:-US|-GB)?$/.test(arg.text)) {
            targets.set(`locale:${offset + arg.pos}`, { start: offset + arg.getStart(file), end: offset + arg.end, key: arg.text, kind: 'locale', expressions: [] })
          }
        }
      }
      if (ts.isReturnStatement(node)) {
        let p = node.parent
        while (p && !ts.isFunctionLike(p)) p = p.parent
        const name = p?.name?.getText(file) || (p?.parent && ts.isVariableDeclaration(p.parent) ? p.parent.name.getText(file) : '')
        if (DISPLAY.test(name)) display(node.expression)
      }
      ts.forEachChild(node, visit)
    }
    visit(file)
  }
  function expression(node) {
    if (!node) return
    if (node.type === 'Literal' && typeof node.value === 'string') add(node.start, node.end, node.value)
    else if (node.type === 'TemplateLiteral') {
      let text = node.quasis[0].value.cooked
      const expressions = node.expressions.map((e, i) => {
        text += `__VI_EXPR_${i}__` + node.quasis[i + 1].value.cooked
        return source.slice(e.start, e.end)
      })
      add(node.start, node.end, text, 'template', expressions)
    } else if (node.type === 'ConditionalExpression') {
      expression(node.consequent); expression(node.alternate)
    } else if (node.type === 'LogicalExpression' || (node.type === 'BinaryExpression' && node.operator === '+')) {
      expression(node.left); expression(node.right)
    }
  }
  if (filename.endsWith('.svelte')) {
    const ast = parse(source, { modern: true, filename })
    for (const script of [ast.instance, ast.module]) {
      if (script) tsPart(source.slice(script.content.start, script.content.end), script.content.start)
    }
    function html(node, excluded = false) {
      if (!node || typeof node !== 'object') return
      if (Array.isArray(node)) { for (const child of node) html(child, excluded); return }
      if (['Script', 'StyleSheet', 'Comment'].includes(node.type)) return
      const skip = excluded || CODE_TAGS.has(node.name) || node.attributes?.some((a) =>
        a.name === 'class' && a.value?.some?.((v) => v.type === 'Text' && /material-symbols/.test(v.data)))
      if (node.type === 'EachBlock' && !skip && node.expression.type === 'ArrayExpression') {
        tsPart(source.slice(node.expression.start, node.expression.end), node.expression.start)
      }
      if (node.type === 'ConstTag') {
        if (!skip) {
          for (const declaration of node.declaration.declarations) {
            if (declaration.id.type === 'Identifier' && MESSAGE.test(declaration.id.name)) expression(declaration.init)
          }
        }
        return
      }
      if (node.type === 'Text' && !skip) {
        const raw = source.slice(node.start, node.end)
        const lead = raw.match(/^\s*/)[0].length
        const tail = raw.match(/\s*$/)[0].length
        add(node.start + lead, node.end - tail, node.data, 'html')
        return
      }
      if (node.type === 'ExpressionTag') { if (!skip) expression(node.expression); return }
      if (node.type === 'Attribute') {
        if (!skip && ATTR.test(node.name) && node.value) {
          for (const v of Array.isArray(node.value) ? node.value : [node.value]) {
            if (v.type === 'Text') add(v.start, v.end, v.data, 'html')
            else if (v.type === 'ExpressionTag') expression(v.expression)
          }
        }
        return
      }
      for (const [key, value] of Object.entries(node)) {
        if (['expression', 'test', 'key', 'context', 'index', 'metadata', 'parent', 'instance', 'module', 'css', 'attributes'].includes(key)) continue
        if (value && typeof value === 'object') html(value, skip)
      }
      if (node.attributes) html(node.attributes, skip)
    }
    html(ast.fragment)
  } else tsPart(source, 0)
  const ordered = [...targets.values()].sort((a, b) => a.start - b.start || b.end - a.end)
  return ordered.filter((t, i) => !ordered.slice(0, i).some((p) => p.start <= t.start && p.end >= t.end))
}

export function renderTarget(target, translated) {
  if (target.kind === 'locale') return JSON.stringify('vi-VN')
  if (target.kind === 'html') return escapeHTML(translated)
  translated = (target.leading ?? '') + translated + (target.trailing ?? '')
  if (target.kind === 'template') {
    let value = translated.replace(/\\/g, '\\\\').replace(/`/g, '\\`').replace(/\$\{/g, '\\${')
    value = value.replace(/__VI_EXPR_(\d+)__/g, (_, i) => '${' + target.expressions[Number(i)] + '}')
    return '`' + value + '`'
  }
  return JSON.stringify(translated)
}

export function localize(source, filename, catalogue, strict = true) {
  const targets = collect(source, filename)
  let out = source
  for (const target of targets.reverse()) {
    const value = target.kind === 'locale' ? 'vi-VN' : catalogue[target.key]
    if (value === undefined) {
      if (strict) throw new Error(`Missing Vietnamese translation in ${filename}: ${target.key}`)
      continue
    }
    const before = [...target.key.matchAll(/__VI_EXPR_\d+__/g)].map((m) => m[0]).sort()
    const after = [...value.matchAll(/__VI_EXPR_\d+__/g)].map((m) => m[0]).sort()
    if (JSON.stringify(before) !== JSON.stringify(after)) throw new Error(`Interpolation mismatch: ${target.key}`)
    const codeTokens = (s) => [...s.matchAll(/\{\{[^{}]+\}\}|`[^`]+`|https?:\/\/[^\s]+/g)].map((m) => m[0]).sort()
    if (JSON.stringify(codeTokens(target.key)) !== JSON.stringify(codeTokens(value))) {
      throw new Error(`Technical example changed in translation: ${target.key}`)
    }
    const translated = { ...target, expressions: target.expressions.map((e) => {
      const wrapped = localize(`<p>{${e}}</p>`, 'Expression.svelte', catalogue, strict)
      return wrapped.slice(4, -5)
    }) }
    out = out.slice(0, target.start) + renderTarget(translated, value) + out.slice(target.end)
  }
  return out
}

export function flattenTargets(targets) {
  return targets.flatMap((t) => [t, ...flattenTargets(t.nested ?? [])])
}

export function sourceFiles(root) {
  return fs.readdirSync(root, { withFileTypes: true }).flatMap((e) => {
    const name = path.join(root, e.name)
    if (e.isDirectory()) return sourceFiles(name)
    return /\.(?:svelte|ts)$/.test(name) && !/\.(?:test|spec|d)\.ts$/.test(name) &&
      !/[\\/]api[\\/]|[\\/]models\.ts$/.test(name) ? [name] : []
  })
}
