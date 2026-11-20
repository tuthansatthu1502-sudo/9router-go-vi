import { describe, expect, it } from 'bun:test'
import { getModelKind, getModelsByProviderId } from './models'

// The media detail view filters the built-in catalog with getModelKind. A
// published id without its upstream image kind vanishes from Text to Image.
describe('Codex GPT Image 2.6 catalog', () => {
  const imageModels = getModelsByProviderId('codex').filter((model) => getModelKind(model) === 'image')

  it.each(['gpt-image-2.6-flare', 'gpt-image-2.6-sunburst'])(
    'offers %s in Text to Image with the upstream controls',
    (id) => {
      const model = imageModels.find((entry) => entry.id === id)
      expect(model).toBeDefined()
      expect(model?.capabilities).toEqual(['text2img', 'edit', 'multiImage'])
      expect(model?.params).toEqual(['size', 'quality', 'background', 'image_detail', 'output_format'])
    },
  )

  it('keeps the ordinary Codex chat model out of Text to Image', () => {
    expect(imageModels.some((model) => model.id === 'gpt-6.1-sol')).toBe(false)
  })
})
