// 一次性事件（回合開始、結算…）走這裡，不塞進 store
type Handler = (data: any) => void
const handlers = new Map<string, Set<Handler>>()

export function on(event: string, fn: Handler): () => void {
  if (!handlers.has(event)) handlers.set(event, new Set())
  handlers.get(event)!.add(fn)
  return () => handlers.get(event)?.delete(fn)
}

export function emit(event: string, data?: any) {
  handlers.get(event)?.forEach((fn) => fn(data))
}
