<script lang="ts">
  import { onMount } from 'svelte'
  import { Plus, X } from 'lucide-svelte'
  import { api, type Combo, type ProviderConnection, type ProviderNode } from '../../api/client'
  import ModelPickerModal from '../combos/ModelPickerModal.svelte'

  interface Props {
    models: string[]
    activeModel: string
    subagentModel: string
    disabled?: boolean
  }

  let {
    models = $bindable(),
    activeModel = $bindable(),
    subagentModel = $bindable(),
    disabled = false,
  }: Props = $props()

  type PickerTarget = 'models' | 'subagent'
  let pickerTarget = $state<PickerTarget | null>(null)
  let connections = $state<ProviderConnection[]>([])
  let combos = $state<Combo[]>([])
  let providerNodes = $state<ProviderNode[]>([])
  let loading = $state(true)
  let loadError = $state(false)

  onMount(() => {
    void loadCatalog()
  })

  async function loadCatalog() {
    loading = true
    loadError = false
    try {
      const [connectionList, comboList, nodes] = await Promise.all([
        api.getConnections(), api.getCombos(), api.getProviderNodes(),
      ])
      connections = connectionList.filter((connection) => connection.isActive !== false)
      combos = comboList
      providerNodes = nodes
    } catch {
      loadError = true
    } finally {
      loading = false
    }
  }

  function addModel(value: string) {
    if (!models.includes(value)) models = [...models, value]
    if (pickerTarget === 'subagent') {
      subagentModel = value
      pickerTarget = null
    } else if (!activeModel && models.length === 1) {
      activeModel = value
    }
  }

  function deselectModel(value: string) {
    models = models.filter((model) => model !== value)
    if (activeModel === value) activeModel = models[0] || ''
    if (subagentModel === value) subagentModel = ''
  }
</script>

<div class="p-3.5 rounded-xl bg-surface-2/70 border border-border/80 space-y-3">
  <div class="flex items-center justify-between gap-2">
    <span class="text-xs font-bold text-text-main">Models to sync with OpenCode</span>
    <button
      type="button"
      data-testid="opencode-select-models"
      disabled={disabled || loading || loadError}
      onclick={() => (pickerTarget = 'models')}
      class="inline-flex items-center gap-1 rounded-lg border border-border bg-surface px-2.5 py-1.5 text-xs text-text-main hover:border-brand-500 disabled:opacity-50"
    >
      <Plus class="w-3.5 h-3.5" />
      <span>Select models</span>
    </button>
  </div>

  {#if loadError}
    <div class="text-xs text-error">
      <span>Could not load the model list.</span>
      <button type="button" onclick={loadCatalog} class="underline ml-1">Retry</button>
    </div>
  {/if}

  <div class="flex flex-wrap gap-1.5 min-h-10 rounded-lg border border-border bg-surface p-2">
    {#each models as model (model)}
      <span class="inline-flex max-w-full items-center gap-1 rounded border border-border bg-surface-2 px-2 py-1 text-xs">
        <span class="truncate font-mono text-text-main" title={model}>{model}</span>
        <button type="button" disabled={disabled} onclick={() => deselectModel(model)} aria-label={`Deselect ${model}`} class="shrink-0 text-text-muted hover:text-error">
          <X class="w-3 h-3" />
        </button>
      </span>
    {:else}
      <span class="text-xs text-text-muted">No models selected</span>
    {/each}
  </div>

  <label class="block space-y-1">
    <span class="text-xs font-medium text-text-main">Default model in OpenCode</span>
    <select data-testid="opencode-active-model" bind:value={activeModel} {disabled} class="w-full rounded-lg border border-border bg-surface px-2.5 py-1.5 text-xs text-text-main">
      <option value="">Let OpenCode choose</option>
      {#each models as model (model)}
        <option value={model}>{model}</option>
      {/each}
    </select>
  </label>

  <div class="space-y-1">
    <label for="opencode-subagent-model" class="text-xs font-medium text-text-main">Explorer subagent model</label>
    <div class="flex gap-1.5">
      <select id="opencode-subagent-model" data-testid="opencode-subagent-model" bind:value={subagentModel} {disabled} class="min-w-0 flex-1 rounded-lg border border-border bg-surface px-2.5 py-1.5 text-xs text-text-main">
        <option value="">Use the first selected model</option>
        {#each models as model (model)}
          <option value={model}>{model}</option>
        {/each}
      </select>
      <button type="button" disabled={disabled || loading || loadError} onclick={() => (pickerTarget = 'subagent')} class="rounded-lg border border-border bg-surface px-2.5 py-1.5 text-xs text-text-main hover:border-brand-500 disabled:opacity-50">Select model</button>
    </div>
  </div>

  <p class="text-[11px] text-text-muted">Apply adds or updates only the selected models. Other saved models and OpenCode settings are preserved.</p>
  <p class="text-[11px] text-text-muted">The config file is on the machine running 9router-go.</p>
</div>

{#if pickerTarget}
  <ModelPickerModal
    isOpen={true}
    target="key"
    title={pickerTarget === 'subagent' ? 'Select explorer model for OpenCode' : 'Select models for OpenCode'}
    hint="Select models, then save and apply the settings to OpenCode."
    {connections}
    {combos}
    {providerNodes}
    addedModelValues={models}
    onSelect={addModel}
    onDeselect={pickerTarget === 'models' ? deselectModel : undefined}
    onClose={() => (pickerTarget = null)}
  />
{/if}
