### Vietnamese capability descriptions and inline option labels

- Extract `desc` display metadata and labels in inline Svelte `each` arrays. Screenshot review of the published `v1.9.17-exp.10` build found English capability descriptions that the previous coverage gate could not see.
- Review 43 newly detected entries for model capabilities, token compression and smart routing. Keep command/tool inventories and stored option values intact.
- Add an extraction regression covering inline labels, descriptions, identifiers and code examples, and assert the translated capability descriptions in Chromium before publication.
