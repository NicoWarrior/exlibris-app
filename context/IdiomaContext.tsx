'use client'

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import { es, Diccionario } from '@/locales/es'
import { eu } from '@/locales/eu'

export type CodigoIdioma = 'es' | 'eu'

export const IDIOMAS_DISPONIBLES: { codigo: CodigoIdioma; etiquetaCorta: string; nombre: string }[] = [
  { codigo: 'es', etiquetaCorta: 'ES', nombre: 'Castellano' },
  { codigo: 'eu', etiquetaCorta: 'EU', nombre: 'Euskara' },
]

const DICCIONARIOS: Record<CodigoIdioma, Diccionario> = {
  es,
  eu,
}

const STORAGE_KEY = 'exlibris_idioma_v1'

interface IdiomaContextValue {
  idioma: CodigoIdioma
  setIdioma: (nuevo: CodigoIdioma) => void
  t: Diccionario
}

const IdiomaContext = createContext<IdiomaContextValue>({
  idioma: 'es',
  setIdioma: () => {},
  t: es,
})

export function IdiomaProvider({ children }: { children: React.ReactNode }) {
  const [idioma, setIdiomaState] = useState<CodigoIdioma>('es')

  useEffect(() => {
    if (typeof window === 'undefined') return
    const guardado = window.localStorage.getItem(STORAGE_KEY) as CodigoIdioma | null
    if (guardado && DICCIONARIOS[guardado]) {
      setIdiomaState(guardado)
      document.documentElement.lang = guardado
    }
  }, [])

  const setIdioma = useCallback((nuevo: CodigoIdioma) => {
    setIdiomaState(nuevo)
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(STORAGE_KEY, nuevo)
      document.documentElement.lang = nuevo
    }
  }, [])

  const value = useMemo(
    () => ({
      idioma,
      setIdioma,
      t: DICCIONARIOS[idioma],
    }),
    [idioma, setIdioma]
  )

  return <IdiomaContext.Provider value={value}>{children}</IdiomaContext.Provider>
}

export function useIdioma() {
  return useContext(IdiomaContext)
}