'use client'

import { useCallback, useEffect, useState } from 'react'
import { createClient } from '@/utils/supabase/client'
import ClubesTab from '@/components/ClubesTab'
import AmigosTab from '@/components/AmigosTab'
import { BookOpen, Heart, Repeat, Users, Library } from 'lucide-react'

const STORAGE_KEY_CLUB = 'exlibris_codigo_club_pendiente'
const STORAGE_KEY_AMIGO = 'exlibris_codigo_amigo_pendiente'

type TabActiva = 'estanteria' | 'clubes' | 'amigos' | 'prestamos' | 'deseos'

export default function HomePage() {
  const supabase = createClient()

  const [userId, setUserId] = useState<string | null>(null)
  const [cargandoSesion, setCargandoSesion] = useState(true)
  const [tabActiva, setTabActiva] = useState<TabActiva>('estanteria')

  const [codigoClubUrl, setCodigoClubUrl] = useState<string | null>(null)
  const [codigoAmigoUrl, setCodigoAmigoUrl] = useState<string | null>(null)

  // 1. Capturar ?unirse= y ?amigo= de la URL y persistir en sessionStorage
  useEffect(() => {
    if (typeof window === 'undefined') return

    const params = new URLSearchParams(window.location.search)
    const unirseRaw = params.get('unirse')?.trim().toUpperCase() || ''
    const amigoRaw = params.get('amigo')?.trim().toUpperCase() || ''

    let urlModificada = false

    if (unirseRaw) {
      sessionStorage.setItem(STORAGE_KEY_CLUB, unirseRaw)
      params.delete('unirse')
      urlModificada = true
    }

    if (amigoRaw) {
      sessionStorage.setItem(STORAGE_KEY_AMIGO, amigoRaw)
      params.delete('amigo')
      urlModificada = true
    }

    if (urlModificada) {
      const nuevaQuery = params.toString()
      const nuevaUrl = `${window.location.pathname}${nuevaQuery ? `?${nuevaQuery}` : ''}${window.location.hash}`
      window.history.replaceState({}, '', nuevaUrl)
    }

    const clubGuardado = sessionStorage.getItem(STORAGE_KEY_CLUB)
    const amigoGuardado = sessionStorage.getItem(STORAGE_KEY_AMIGO)

    if (clubGuardado) {
      setCodigoClubUrl(clubGuardado)
      setTabActiva('clubes')
    } else if (amigoGuardado) {
      setCodigoAmigoUrl(amigoGuardado)
      setTabActiva('amigos')
    }
  }, [])

  // 2. Obtener sesión de Supabase y escuchar cambios de auth
  useEffect(() => {
    let activo = true

    const initAuth = async () => {
      const {
        data: { user },
      } = await supabase.auth.getUser()

      if (!activo) return
      setUserId(user?.id ?? null)
      setCargandoSesion(false)
    }

    initAuth()

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!activo) return
      setUserId(session?.user?.id ?? null)
      setCargandoSesion(false)
    })

    return () => {
      activo = false
      subscription.unsubscribe()
    }
  }, [supabase])

  // 3. Rehidratar códigos pendientes en cuanto exista userId
  useEffect(() => {
    if (!userId || typeof window === 'undefined') return

    const clubGuardado = sessionStorage.getItem(STORAGE_KEY_CLUB)
    const amigoGuardado = sessionStorage.getItem(STORAGE_KEY_AMIGO)

    if (clubGuardado && !codigoClubUrl) {
      setCodigoClubUrl(clubGuardado)
      setTabActiva('clubes')
    } else if (amigoGuardado && !codigoAmigoUrl) {
      setCodigoAmigoUrl(amigoGuardado)
      setTabActiva('amigos')
    }
  }, [userId, codigoClubUrl, codigoAmigoUrl])

  const consumirCodigoClub = useCallback(() => {
    if (typeof window !== 'undefined') {
      sessionStorage.removeItem(STORAGE_KEY_CLUB)
    }
    setCodigoClubUrl(null)
  }, [])

  const consumirCodigoAmigo = useCallback(() => {
    if (typeof window !== 'undefined') {
      sessionStorage.removeItem(STORAGE_KEY_AMIGO)
    }
    setCodigoAmigoUrl(null)
  }, [])

  if (cargandoSesion) {
    return (
      <main className="min-h-dvh bg-[#FAF8F5] flex items-center justify-center p-4 text-xs text-stone-500">
        Cargando Exlibris...
      </main>
    )
  }

  if (!userId) {
    return (
      <main className="min-h-dvh bg-[#FAF8F5] flex items-center justify-center p-4">
        <div className="bg-white border border-stone-200 rounded-2xl p-6 max-w-sm w-full text-center space-y-2 shadow-2xs">
          <h1 className="text-base font-bold text-stone-900">Exlibris</h1>
          <p className="text-xs text-stone-500">
            Inicia sesión para acceder a tu estantería, tus clubes y tu red de amigos.
          </p>
        </div>
      </main>
    )
  }

  return (
    <div className="min-h-dvh bg-[#FAF8F5] text-stone-900 flex flex-col">
      {/* Contenido principal con margen inferior suficiente para la barra fija + safe area */}
      <main className="flex-1 w-full max-w-4xl mx-auto px-4 pt-4 pb-24 [padding-bottom:calc(env(safe-area-inset-bottom)+6rem)]">
        {tabActiva === 'clubes' && (
          <ClubesTab
            userId={userId}
            codigoClubUrl={codigoClubUrl}
            onConsumirCodigoUrl={consumirCodigoClub}
            onSolicitado={() => setTabActiva('prestamos')}
          />
        )}

        {tabActiva === 'amigos' && (
          <AmigosTab
            userId={userId}
            codigoAmigoUrl={codigoAmigoUrl}
            onConsumirCodigoUrl={consumirCodigoAmigo}
            onSolicitado={() => setTabActiva('prestamos')}
          />
        )}

        {tabActiva === 'estanteria' && (
          <div className="bg-white border border-stone-200 rounded-2xl p-6 text-xs text-stone-600">
            Estantería personal (conecta aquí tu componente de estantería).
          </div>
        )}

        {tabActiva === 'prestamos' && (
          <div className="bg-white border border-stone-200 rounded-2xl p-6 text-xs text-stone-600">
            Préstamos (conecta aquí tu componente de préstamos).
          </div>
        )}

        {tabActiva === 'deseos' && (
          <div className="bg-white border border-stone-200 rounded-2xl p-6 text-xs text-stone-600">
            Lista de deseos (conecta aquí tu componente de deseos).
          </div>
        )}
      </main>

      {/* Barra inferior fija con soporte de safe-area en iOS */}
      <nav
        aria-label="Navegación principal"
        className="fixed bottom-0 inset-x-0 z-40 bg-white/95 backdrop-blur border-t border-stone-200 [padding-bottom:env(safe-area-inset-bottom)]"
      >
        <div className="max-w-4xl mx-auto grid grid-cols-5 h-14">
          <button
            type="button"
            onClick={() => setTabActiva('estanteria')}
            className={`flex flex-col items-center justify-center gap-0.5 text-[10px] font-semibold cursor-pointer ${
              tabActiva === 'estanteria' ? 'text-emerald-700' : 'text-stone-500'
            }`}
          >
            <BookOpen className="w-4 h-4" />
            <span>Estantería</span>
          </button>

          <button
            type="button"
            onClick={() => setTabActiva('clubes')}
            className={`flex flex-col items-center justify-center gap-0.5 text-[10px] font-semibold cursor-pointer ${
              tabActiva === 'clubes' ? 'text-emerald-700' : 'text-stone-500'
            }`}
          >
            <Library className="w-4 h-4" />
            <span>Clubes</span>
          </button>

          <button
            type="button"
            onClick={() => setTabActiva('amigos')}
            className={`flex flex-col items-center justify-center gap-0.5 text-[10px] font-semibold cursor-pointer ${
              tabActiva === 'amigos' ? 'text-emerald-700' : 'text-stone-500'
            }`}
          >
            <Users className="w-4 h-4" />
            <span>Amigos</span>
          </button>

          <button
            type="button"
            onClick={() => setTabActiva('prestamos')}
            className={`flex flex-col items-center justify-center gap-0.5 text-[10px] font-semibold cursor-pointer ${
              tabActiva === 'prestamos' ? 'text-emerald-700' : 'text-stone-500'
            }`}
          >
            <Repeat className="w-4 h-4" />
            <span>Préstamos</span>
          </button>

          <button
            type="button"
            onClick={() => setTabActiva('deseos')}
            className={`flex flex-col items-center justify-center gap-0.5 text-[10px] font-semibold cursor-pointer ${
              tabActiva === 'deseos' ? 'text-emerald-700' : 'text-stone-500'
            }`}
          >
            <Heart className="w-4 h-4" />
            <span>Deseos</span>
          </button>
        </div>
      </nav>
    </div>
  )
}