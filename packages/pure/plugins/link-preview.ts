import { preview } from 'linkpeek'

class LRU<K, V> extends Map<K, V> {
  constructor(private readonly maxSize: number) {
    super()
  }

  override get(key: K): V | undefined {
    const value = super.get(key)
    if (value) this.#touch(key, value)
    return value
  }

  override set(key: K, value: V): this {
    this.#touch(key, value)
    if (this.size > this.maxSize) {
      const firstKey = this.keys().next().value
      if (firstKey !== undefined) this.delete(firstKey)
    }
    return this
  }

  #touch(key: K, value: V): void {
    this.delete(key)
    super.set(key, value)
  }
}

const formatError = (...lines: string[]) => lines.join('\n         ')

const cache = new LRU<string, Awaited<ReturnType<typeof preview>>>(1000)

/**
 * Fetch a URL and read its link preview metadata, but catch errors to stop builds erroring.
 * linkpeek times out slow pages, decodes the page charset and resolves relative URLs.
 * @param url URL to fetch
 */
async function safePreview(url: string) {
  try {
    const cached = cache.get(url)
    if (cached) return cached
    // Builds can afford a larger head budget than linkpeek's 30 KB default; reading still stops at </head>.
    const result = await preview(url, { maxBytes: 200_000 })
    if (result.statusCode < 200 || result.statusCode > 299)
      throw new Error(formatError(`Failed to fetch ${url}`, `Error ${result.statusCode}`))
    cache.set(url, result)
    return result
  } catch (e) {
    console.error(formatError(`[error] astro-embed`, (e as Error)?.message ?? e, `URL: ${url}`))
    return undefined
  }
}

/** Helper to filter out insecure URLs. */
const urlOrNull = (url: string | null | undefined) => (url?.slice(0, 8) === 'https://' ? url : null)

/**
 * Loads and parses an HTML page to return Open Graph metadata.
 * @param pageUrl URL to parse
 */
async function parseOpenGraph(pageUrl: string) {
  const meta = await safePreview(pageUrl)
  if (!meta) return

  const { title, description, imageAlt, videoType } = meta
  const image = urlOrNull(meta.image)
  const video = urlOrNull(meta.video)
  const url = urlOrNull(meta.canonicalUrl) || pageUrl

  return { title, description, image, imageAlt, url, video, videoType }
}

export { parseOpenGraph }
