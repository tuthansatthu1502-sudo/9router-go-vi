// TS 7 on some platforms no longer surfaces Svelte's ambient `*.svelte` module
// declaration through the package import graph. Declare it explicitly here so
// `tsc -b` resolves `.svelte` imports consistently.
declare module '*.svelte' {
  const component: import('svelte').Component<any>
  export default component
}
