#!/usr/bin/env python3
"""Produce a resumable translation DRAFT on Actions, never publish it directly."""
import json
import re
import time
import urllib.parse
import urllib.request
import urllib.error
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
REPORT = ROOT / 'web/vi-report'
TARGET = ROOT / 'web/scripts/vi/vi.json'
PROTECTED = re.compile(
    r'__VI_EXPR_\d+__|\{\{[^{}]+\}\}|`[^`]+`|https?://\S+|(?<!\w)/(?:[A-Za-z0-9_.-]+/?)+|\b[a-z]+(?:_[a-z0-9]+)+\b|\b(?:'
    r'9router-go|9Router|OpenAI|Anthropic|Claude|ChatGPT|Codex|Gemini|Antigravity|'
    r'OpenCode|Copilot|GitHub|Google|DeepSeek|Deepseek|Qoder|MiniMax|Groq|Grok|'
    r'Mistral|Ollama|Whisper|ElevenLabs|Firecrawl|Tavily|WebView2|Cloudflare|'
    r'OAuth|API|MCP|CLI|JSON|SSE|HTML|HTTP|HTTPS|URL|URI|UUID|ID|IP|DNS|TLS|SSL|'
    r'TTL|AES|RSA|PEM|SQLite|SQL|WebSocket|JWT|RAG|PII|IBAN|NIK|TOTP|OTP|'
    r'CPU|RAM|RSS|GPU|SSH|TCP|UDP|SOCKS5|SOCKS|VPN|Windows|macOS|Linux|'
    r'PowerShell|Docker|Brotli|gzip|UTF-8|token|tokens|proxy|proxies|'
    r'max_tokens|baseUrl|providerId|modelId|apiKey|system_prompt)\b', re.I)
GLOSSARY = [
    (r'\bproviders?\b', 'nhà cung cấp'),
    (r'\bAPI keys?\b', 'khóa API'),
    (r'\bconnections?\b', 'kết nối'),
    (r'\bcombos?\b', 'tổ hợp'),
    (r'\bquota\b', 'hạn mức'),
    (r'\bmodels?\b', 'mô hình'),
    (r'\bcache\b', 'bộ nhớ đệm'),
    (r'\bsystem prompt\b', 'chỉ dẫn hệ thống'),
    (r'\bprompts?\b', 'lời nhắc'),
    (r'\brequest routing\b', 'định tuyến yêu cầu'),
    (r'\brate limits?\b', 'giới hạn tần suất'),
    (r'\bfallback\b', 'dự phòng'),
]


def save(data):
    tmp = REPORT / 'vi-draft.tmp'
    tmp.write_text(json.dumps(data, ensure_ascii=False, indent=2) + '\n')
    tmp.replace(REPORT / 'vi-draft.json')


def protect(value):
    parts = []

    def token(text):
        parts.append(text)
        return f' ZXQ{len(parts) - 1:04d}QXZ '

    # Replace a term once with an opaque marker so the translation endpoint
    # cannot change it or its casing. Expressions are restored byte-for-byte.
    value = PROTECTED.sub(lambda m: token(m[0]), value)
    for pattern, translated in GLOSSARY:
        value = re.sub(pattern, lambda _: token(translated), value, flags=re.I)
    return value, parts


def restore(value, parts):
    for i, part in enumerate(parts):
        marker = re.compile(r'\s*ZXQ\s*0*' + str(i) + r'\s*QXZ\s*', re.I)
        # Whitespace is normalized later; keep word boundaries around tokens.
        value, count = marker.subn(lambda _: ' ' + part + ' ', value)
        if count != 1:
            raise ValueError(f'protected token {i} count {count}')
    value = re.sub(r'\s+', ' ', value).strip()
    value = re.sub(r'\s+([,.;:!?%\)\]])', r'\1', value)
    value = re.sub(r'([\(\[])\s+', r'\1', value)
    if re.search(r'ZXQ|QXZ', value, re.I):
        raise ValueError('unrestored marker')
    return value


def translate(batch):
    protected = [protect(s) for s in batch]
    # Markers need their own lines: translation may reorder an inline marker
    # after a short label ("ZZROW... Enabled" -> "Đã bật ZZROW...").
    text = '\n'.join(f'ZZROW{i:04d}ZZ\n{item[0]}\n' for i, item in enumerate(protected))
    text += f'\nZZROW{len(protected):04d}ZZ'
    query = urllib.parse.urlencode({'client': 'gtx', 'sl': 'en', 'tl': 'vi', 'dt': 't', 'q': text})
    req = urllib.request.Request('https://translate.googleapis.com/translate_a/single?' + query,
                                 headers={'User-Agent': 'Mozilla/5.0'})
    with urllib.request.urlopen(req, timeout=50) as response:
        data = json.load(response)
    output = ''.join(part[0] for part in data[0] if part[0])
    matches = list(re.finditer(r'ZZ\s*ROW\s*(\d+)\s*ZZ', output, re.I))
    if len(matches) != len(batch) + 1 or [int(m[1]) for m in matches] != list(range(len(batch) + 1)):
        raise ValueError('row markers mismatch')
    result = {}
    for i, match in enumerate(matches[:-1]):
        end = matches[i + 1].start()
        translated = restore(output[match.end():end].strip(), protected[i][1])
        before = sorted(re.findall(r'__VI_EXPR_\d+__', batch[i]))
        after = sorted(re.findall(r'__VI_EXPR_\d+__', translated))
        if before != after or not translated:
            raise ValueError('interpolation mismatch or empty translation')
        result[batch[i]] = translated
    return result


def main():
    entries = json.loads((REPORT / 'strings.json').read_text())
    draft = json.loads(TARGET.read_text())
    cache = REPORT / 'vi-draft.json'
    if cache.exists():
        draft.update(json.loads(cache.read_text()))
    pending = [s for s in entries if s not in draft]
    batches, batch, size = [], [], 0
    for value in pending:
        cost = len(protect(value)[0]) + 20
        if batch and size + cost > 3000:
            batches.append(batch)
            batch, size = [], 0
        batch.append(value)
        size += cost
    if batch:
        batches.append(batch)
    failures = []
    for index, batch in enumerate(batches):
        try:
            draft.update(translate(batch))
        except urllib.error.HTTPError as error:
            if error.code == 429:
                save(draft)
                raise SystemExit('Translation service rate limited the draft; saved progress, no retries')
            failures.extend(s for s in batch if s not in draft)
            print(f'Batch {index + 1}: HTTP {error.code}', flush=True)
        except Exception as error:
            print(f'Batch {index + 1}: {type(error).__name__}: {error}', flush=True)
            # Keep each successful child; one malformed marker cannot discard
            # the rest of a previously successful batch.
            for small in [batch[i:i + 5] for i in range(0, len(batch), 5)]:
                time.sleep(1.5)
                try:
                    draft.update(translate(small))
                except Exception as child_error:
                    failures.extend(s for s in small if s not in draft)
                    print(f'Unresolved: {type(child_error).__name__}: {child_error}', flush=True)
        save(draft)
        print(f'Batch {index + 1}/{len(batches)}; translated {len(draft)}; unresolved {len(failures)}', flush=True)
        time.sleep(1.5)
    (REPORT / 'unresolved.json').write_text(json.dumps(failures, ensure_ascii=False, indent=2) + '\n')
    if failures:
        raise SystemExit(1)


if __name__ == '__main__':
    main()
