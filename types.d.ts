interface CacheStorage {
  default: Cache
}

declare module '*.png' {
  const src: number
  export = src
}


