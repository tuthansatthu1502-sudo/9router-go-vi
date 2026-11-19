### Vietnamese dashboard distribution
- Add a build-time Vietnamese UI catalogue and extraction checks, based on the merged v1.9.17-exp.9 release (9763d8c6597a8f97b76c815eb348356377f6cffd).
- Keep provider IDs, request payloads, settings keys, executable examples and user data unchanged. The overlay does not change routing or model capabilities.
- Build and validate the translated distribution on GitHub Actions; publication is gated on translation coverage and tests.
