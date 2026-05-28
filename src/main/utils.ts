const importCache = new Map<string, any>()

export async function lazyImport<T = any>(moduleName: string): Promise<T> {
  if (!importCache.has(moduleName)) {
    importCache.set(moduleName, import(moduleName))
  }
  return importCache.get(moduleName)
}
