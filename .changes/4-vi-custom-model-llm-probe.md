### Fix custom chat-model connectivity checks

- Accept the explicit `llm` kind sent by the Add Custom Model dialog and probe it through the standard chat-completions route, matching the omitted-kind chat probe.
- Pin the request through the real router and assert in the Vietnamese browser smoke test that the dialog's Test button sends its selected chat kind.
- This fixes the connectivity-test error across providers without changing custom-model saving.
