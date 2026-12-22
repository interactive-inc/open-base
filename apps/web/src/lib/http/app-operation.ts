const operations = new Map([
  ["/app/collections", "collection_change"],
  ["/app/collections/inspect", "collection_inspect"],
  ["/app/collections/search", "collection_search"],
  ["/app/collections/grants", "collection_agent_grant"],
  ["/app/collections/exceptions", "collection_history_exception"],
])

export function appOperation(path: string) {
  return operations.get(path)
}
