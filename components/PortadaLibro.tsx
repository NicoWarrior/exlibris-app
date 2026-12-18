'use client'

import { useEffect, useRef, useState } from 'react'
import { BookOpen } from 'lucide-react'

interface PortadaLibroProps {
  src?: string | null
  alt: string
  isbn?: string
  className?: string
  compacto?: boolean
  onImagenRota?: () => void
}

interface GoogleBookIdentifier {
  identifier?: string
}

interface GoogleBookVolumeItem {
  volumeInfo?: {
    industryIdentifiers?: GoogleBookIdentifier[]
    imageLinks?: {
      thumbnail?: string
      smallThumbnail?: string
    }
  }
}

interface EntradaCache {
  url?: string
  sinPortadaHasta?: number
}

const CACHE_KEY = 'exlibris_portadas_cache_v7'
const TTL_SIN_PORTADA_MS = 24 * 60 * 60 * 1000
const memoriaCache = new Map<string, EntradaCache>()
let colaFetch: Promise<void> = Promise.resolve()

function normalizarIsbn(isbn?: string): string {
  if (!isbn) return ''
  return isbn.replace(/[^0-9X]/gi, '').toUpperCase()
}

function cargarMapaStorage(): Record<string, EntradaCache> {
  if (typeof window === 'undefined') return {}
  try {
    const raw = window.localStorage.getItem(CACHE_KEY)
    if (!raw) return {}
    return JSON.parse(raw) as Record<string, EntradaCache>
  } catch {
    return {}
  }
}

function guardarEntradaCache(isbn: string, entrada: EntradaCache) {
  if (isbn.length < 10) return
  memoriaCache.set(isbn, entrada)
  if (typeof window === 'undefined') return
  try {
    const actual = cargarMapaStorage()
    actual[isbn] = entrada
    window.localStorage.setItem(CACHE_KEY, JSON.stringify(actual))
  } catch {
    // Ignorar errores de cuota
  }
}

function leerCacheLocal(isbn: string): { url?: string; bloqueadoSinPortada: boolean } {
  if (isbn.length < 10) return { bloqueadoSinPortada: false }

  const ahora = Date.now()
  let entrada = memoriaCache.get(isbn)

  if (!entrada) {
    const mapa = cargarMapaStorage()
    if (mapa[isbn]) {
      entrada = mapa[isbn]
      memoriaCache.set(isbn, entrada)
    }
  }

  if (!entrada) return { bloqueadoSinPortada: false }

  if (entrada.url) {
    return { url: entrada.url, bloqueadoSinPortada: false }
  }

  if (entrada.sinPortadaHasta && entrada.sinPortadaHasta > ahora) {
    return { bloqueadoSinPortada: true }
  }

  return { bloqueadoSinPortada: false }
}

function limpiarUrl(url?: string | null): string {
  if (!url) return ''
  return url.trim().replace(/^http:\/\//i, 'https://').replace('&edge=curl', '')
}

function extraerPortadaGoogle(items: GoogleBookVolumeItem[] = [], isbn: string): string | null {
  const exacto = items.find((item) => {
    const ids = item?.volumeInfo?.industryIdentifiers || []
    return ids.some((idObj) => normalizarIsbn(idObj?.identifier) === isbn)
  })

  const candidato =
    exacto ||
    items.find(
      (item) => item?.volumeInfo?.imageLinks?.thumbnail || item?.volumeInfo?.imageLinks?.smallThumbnail
    )

  const thumb =
    candidato?.volumeInfo?.imageLinks?.thumbnail ||
    candidato?.volumeInfo?.imageLinks?.smallThumbnail

  return thumb ? limpiarUrl(thumb) : null
}

function buscarEnGoogleBooksEnCola(isbn: string): Promise<string | null> {
  if (isbn.length < 10) return Promise.resolve(null)

  const cached = leerCacheLocal(isbn)
  if (cached.url) return Promise.resolve(cached.url)
  if (cached.bloqueadoSinPortada) return Promise.resolve(null)

  return new Promise((resolve) => {
    colaFetch = colaFetch
      .then(async () => {
        const recheck = leerCacheLocal(isbn)
        if (recheck.url) {
          resolve(recheck.url)
          return
        }
        if (recheck.bloqueadoSinPortada) {
          resolve(null)
          return
        }

        try {
          const apiKey = process.env.NEXT_PUBLIC_GOOGLE_BOOKS_API_KEY
          const endpoint = apiKey
            ? `https://www.googleapis.com/books/v1/volumes?q=isbn:${encodeURIComponent(isbn)}&key=${apiKey}`
            : `https://www.googleapis.com/books/v1/volumes?q=isbn:${encodeURIComponent(isbn)}`

          const res = await fetch(endpoint)
          if (res.ok) {
            const data = (await res.json()) as { items?: GoogleBookVolumeItem[] }
            const urlEncontrada = extraerPortadaGoogle(data.items, isbn)

            if (urlEncontrada) {
              guardarEntradaCache(isbn, { url: urlEncontrada })
              resolve(urlEncontrada)
              await new Promise((r) => setTimeout(r, 120))
              return
            }

            guardarEntradaCache(isbn, { sinPortadaHasta: Date.now() + TTL_SIN_PORTADA_MS })
          } else if (res.status === 429) {
            guardarEntradaCache(isbn, { sinPortadaHasta: Date.now() + 10 * 60 * 1000 })
          }
        } catch {
          // Fallo de red transitorio
        }

        await new Promise((r) => setTimeout(r, 120))
        resolve(null)
      })
      .catch(() => resolve(null))
  })
}

export default function PortadaLibro({
  src,
  alt,
  isbn,
  className = 'w-full h-full object-cover',
  compacto = false,
  onImagenRota,
}: PortadaLibroProps) {
  const isbnNorm = normalizarIsbn(isbn)
  const srcLimpio = limpiarUrl(src)
  const clavePropRef = useRef<string>('')
  const isbnActualRef = useRef<string>(isbnNorm)
  isbnActualRef.current = isbnNorm

  const estadoInicial = () => {
    const cache = leerCacheLocal(isbnNorm)
    if (srcLimpio) return { url: srcLimpio, error: false, buscando: false }
    if (cache.url) return { url: cache.url, error: false, buscando: false }
    return { url: '', error: true, buscando: false }
  }

  const [urlActiva, setUrlActiva] = useState<string>(() => estadoInicial().url)
  const [errorFinal, setErrorFinal] = useState<boolean>(() => estadoInicial().error)
  const [buscandoFallback, setBuscandoFallback] = useState<boolean>(false)
  const intentadoFallbackRef = useRef<boolean>(false)
  const notificadoRotaRef = useRef<boolean>(false)

  useEffect(() => {
    const claveActual = `${isbnNorm}::${srcLimpio}`
    if (clavePropRef.current === claveActual) return
    clavePropRef.current = claveActual

    intentadoFallbackRef.current = false
    notificadoRotaRef.current = false

    const cache = leerCacheLocal(isbnNorm)
    if (srcLimpio) {
      setUrlActiva(srcLimpio)
      setErrorFinal(false)
      setBuscandoFallback(false)
    } else if (cache.url) {
      setUrlActiva(cache.url)
      setErrorFinal(false)
      setBuscandoFallback(false)
    } else {
      setUrlActiva('')
      setErrorFinal(true)
      setBuscandoFallback(false)
    }
  }, [srcLimpio, isbnNorm])

  const marcarRota = () => {
    if (isbnActualRef.current === isbnNorm) {
      setBuscandoFallback(false)
      setErrorFinal(true)
      if (!notificadoRotaRef.current && onImagenRota) {
        notificadoRotaRef.current = true
        onImagenRota()
      }
    }
  }

  const manejarError = async () => {
    const isbnAlDisparar = isbnNorm

    if (!intentadoFallbackRef.current && isbnAlDisparar.length >= 10) {
      intentadoFallbackRef.current = true
      setBuscandoFallback(true)

      const urlRecuperada = await buscarEnGoogleBooksEnCola(isbnAlDisparar)
      if (isbnActualRef.current !== isbnAlDisparar) return

      if (urlRecuperada && urlRecuperada !== urlActiva) {
        setUrlActiva(urlRecuperada)
        setErrorFinal(false)
        setBuscandoFallback(false)
        return
      }
    }

    marcarRota()
  }

  const manejarCarga = (e: React.SyntheticEvent<HTMLImageElement>) => {
    const img = e.currentTarget
    if (img.naturalWidth <= 1 || img.naturalHeight <= 1) {
      manejarError()
    } else {
      setErrorFinal(false)
      setBuscandoFallback(false)
    }
  }

  if (!urlActiva || errorFinal || buscandoFallback) {
    return (
      <div className="w-full h-full bg-gradient-to-br from-[#F6F1E7] to-[#EAE2D3] flex flex-col items-center justify-center text-[#7A6F63] p-3 text-center select-none">
        <BookOpen
          className={compacto ? 'w-4 h-4 text-[#8A7E70]' : 'w-6 h-6 text-[#8A7E70] mb-1.5'}
        />
        {!compacto && (
          <span className="text-[11px] font-medium text-[#5C5349] line-clamp-3 leading-tight">
            {alt}
          </span>
        )}
      </div>
    )
  }

  return (
    <img
      key={`${isbnNorm}-${urlActiva}`}
      src={urlActiva}
      alt={alt}
      className={className}
      loading="lazy"
      onLoad={(e) => {
        const img = e.currentTarget
        if (img.naturalWidth <= 1 || img.naturalHeight <= 1) {
          // Pasar a la siguiente URL candidata o al fallback por ISBN
        }
      }}
      onError={manejarError}
    />
  )
}