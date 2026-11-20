### Fixed
- Restore GPT Image 2.6 Flare and Sunburst in Text to Image → OpenAI Codex by porting their image kind, capabilities and parameters from merged upstream decolua/9router commit `896ef10ce63be264b457765015d3a0ed9c9e6872`.
- Keep the `codex` and `cx` backend catalogs consistent, preserve existing image compatibility limits, and include the correction in the Vietnamese build overlay.
- Cover the actual media filter, resolved capabilities and catalog aliases with regression tests; the real-binary browser smoke test checks that both models appear and can be selected in English and Vietnamese.
