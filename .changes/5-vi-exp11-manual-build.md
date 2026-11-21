### Prepare the Vietnamese exp.11 build

- Carry the custom-model LLM probe fix into the OpenCode feature overlay so the Vietnamese build retains the mod already selected for this installation.
- Add the 11 newly surfaced exp.11 dashboard strings to the reviewed Vietnamese catalogue and remove the hourly upstream-check trigger; builds now run only when explicitly dispatched.
- Verified the published exp.11 tag is on upstream `main` and the feature overlay applies cleanly. Full frontend, Go, integration, browser and binary checks run in GitHub Actions before a release is published.
