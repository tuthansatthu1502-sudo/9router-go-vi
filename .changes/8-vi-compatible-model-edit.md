### feat(vi): edit saved chat models on compatible providers
- Reuse the custom-model editor on OpenAI-compatible and Anthropic-compatible nodes. Save capability declarations and token limits without changing the model ID, type, or provider.
- Browser smoke tests exercise the editor against a temporary gateway for both provider types, including re-opening the form after turning a saved capability off.
