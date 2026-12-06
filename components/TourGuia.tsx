'use client'

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createClient } from '@/utils/supabase/client'
import { ArrowLeft, ArrowRight, Check, Sparkles, X } from 'lucide-react'
import { useIdioma } from '@/context/IdiomaContext'

export interface PasoTour {
  id: string
  target: string
  titulo: string
  descripcion: string
  tabRequerida?: string
}

interface TourGuiaProps {
  userId: string
  abiertoManual?: boolean
  onCerrarManual?: () => void
  onCambiarTab?: (tab: string) => void
  pasos?: PasoTour[]
}

interface Rectangulo {
  top: number
  left: number
  width: number
  height: number
}

const claveLocalTour = (uid: string) => `exlibris_tour_v1_${uid}`

export default function TourGuia({
  userId,
  abiertoManual = false,
  onCerrarManual,
  onCambiarTab,
  pasos,
}: TourGuiaProps) {
  const supabase = useMemo(() => createClient(), [])
  const { t, idioma } = useIdioma()
  const esEuskera = idioma === 'es' || idioma === 'eu'

  const pasosPorDefecto: PasoTour[] = useMemo(() => {
    const p = t.tour.pasos as Record<string, string>

    return [
      {
        id: 'estanteria-anadir',
        target: 'tour-anadir-libro',
        tabRequerida: 'estanteria',
        titulo: p.estanteriaTitulo,
        descripcion: p.estanteriaDesc,
      },
      {
        id: 'estanteria-compartir',
        target: 'tour-compartir-estanteria',
        tabRequerida: 'estanteria',
        titulo: p.compartirEstanteriaTitulo || (esEuskera ? 'Partekatu zure apalategia' : 'Comparte tu estantería'),
        descripcion:
          p.compartirEstanteriaDesc ||
          (esEuskera
            ? 'Sortu eta partekatu zure apalategiaren esteka edo QR-a liburuak erraz erakusteko.'
            : 'Genera y comparte el enlace o QR de tu estantería para mostrar tus libros fácilmente.'),
      },
      {
        id: 'rankings',
        target: 'tour-tab-rankings',
        tabRequerida: 'rankings',
        titulo: p.rankingsTitulo || (esEuskera ? 'Rankingsak eta nobedadeak' : 'Rankings y novedades'),
        descripcion:
          p.rankingsDesc ||
          (esEuskera
            ? 'Arakatu munduko, gaztelaniazko eta euskarazko rankingen zerrendak eta ikusi zure klubetan dauden aleak.'
            : 'Explora los tops mundial, en castellano y en euskera, y comprueba si hay ejemplares en tus clubes.'),
      },
      {
        id: 'clubes',
        target: 'tour-tab-clubes',
        tabRequerida: 'clubes',
        titulo: p.clubesTitulo,
        descripcion: p.clubesDesc,
      },
      {
        id: 'amigos',
        target: 'tour-tab-amigos',
        tabRequerida: 'amigos',
        titulo: p.amigosTitulo || (esEuskera ? 'Lagunak eta gonbidapenak' : 'Amigos e invitaciones'),
        descripcion:
          p.amigosDesc ||
          (esEuskera
            ? 'Konektatu lagunekin eta erabili estekak edo gonbidapen-kodeak irakurketak batzeko.'
            : 'Conecta con amigos y usa enlaces o códigos de invitación para sumar lecturas y contactos.'),
      },
      {
        id: 'barrio',
        target: 'tour-tab-barrio',
        tabRequerida: 'barrio',
        titulo: p.barrioTitulo,
        descripcion: p.barrioDesc,
      },
      {
        id: 'prestamos',
        target: 'tour-tab-prestamos',
        tabRequerida: 'prestamos',
        titulo: p.prestamosTitulo,
        descripcion: p.prestamosDesc,
      },
      {
        id: 'perfil',
        target: 'tour-perfil',
        titulo: p.perfilTitulo,
        descripcion: p.perfilDesc,
      },
    ]
  }, [t, esEuskera])

  const listaPasos = pasos ?? pasosPorDefecto

  const [visible, setVisible] = useState(false)
  const [indice, setIndice] = useState(0)
  const [rect, setRect] = useState<Rectangulo | null>(null)
  const [viewport, setViewport] = useState({ width: 390, height: 844 })
  const [guardando, setGuardando] = useState(false)

  const tooltipRef = useRef<HTMLDivElement | null>(null)
  const [tooltipHeight, setTooltipHeight] = useState(190)

  useEffect(() => {
    let cancelado = false

    const comprobarOnboarding = async () => {
      if (!userId) return

      if (
        typeof window !== 'undefined' &&
        window.localStorage.getItem(claveLocalTour(userId)) === 'done'
      ) {
        return
      }

      const { data } = await supabase
        .from('perfiles')
        .select('onboarding_completado')
        .eq('id', userId)
        .maybeSingle()

      if (!cancelado && data && data.onboarding_completado === false) {
        setIndice(0)
        setVisible(true)
      }
    }

    comprobarOnboarding()
    return () => {
      cancelado = true
    }
  }, [supabase, userId])

  useEffect(() => {
    if (abiertoManual) {
      setIndice(0)
      setVisible(true)
    }
  }, [abiertoManual])

  const pasoActual = listaPasos[indice]

  const medirElemento = useCallback(() => {
    if (!visible || !pasoActual || typeof window === 'undefined') return

    setViewport({ width: window.innerWidth, height: window.innerHeight })

    const el = document.querySelector(`[data-tour="${pasoActual.target}"]`) as HTMLElement | null
    if (!el) {
      setRect(null)
      return
    }

    const r = el.getBoundingClientRect()
    const padding = 6
    setRect({
      top: Math.max(4, r.top - padding),
      left: Math.max(4, r.left - padding),
      width: r.width + padding * 2,
      height: r.height + padding * 2,
    })
  }, [visible, pasoActual])

  useEffect(() => {
    if (!visible || !pasoActual) return

    if (pasoActual.tabRequerida && onCambiarTab) {
      onCambiarTab(pasoActual.tabRequerida)
    }

    const timer = window.setTimeout(() => {
      const el = document.querySelector(`[data-tour="${pasoActual.target}"]`) as HTMLElement | null
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'nearest' })
      }
      medirElemento()
    }, 150)

    return () => window.clearTimeout(timer)
  }, [visible, indice, pasoActual, onCambiarTab, medirElemento])

  useEffect(() => {
    if (!visible) return
    window.addEventListener('resize', medirElemento)
    window.addEventListener('scroll', medirElemento, true)
    return () => {
      window.removeEventListener('resize', medirElemento)
      window.removeEventListener('scroll', medirElemento, true)
    }
  }, [visible, medirElemento])

  useLayoutEffect(() => {
    if (tooltipRef.current) {
      setTooltipHeight(tooltipRef.current.offsetHeight || 190)
    }
  }, [indice, visible, rect, t])

  const finalizarTour = async () => {
    if (guardando) return
    setGuardando(true)
    setVisible(false)

    if (typeof window !== 'undefined' && userId) {
      window.localStorage.setItem(claveLocalTour(userId), 'done')
    }

    if (userId) {
      await supabase
        .from('perfiles')
        .update({ onboarding_completado: true })
        .eq('id', userId)
    }

    setGuardando(false)
    onCerrarManual?.()
  }

  if (!visible || !pasoActual) return null

  const esUltimo = indice === listaPasos.length - 1

  const margenLateral = 16
  const anchoTooltip = Math.min(340, viewport.width - margenLateral * 2)

  let tooltipLeft = (viewport.width - anchoTooltip) / 2
  let mostrarArriba = false
  let tooltipTop = viewport.height / 2 - tooltipHeight / 2
  let flechaLeft = anchoTooltip / 2

  if (rect) {
    const centroElementoX = rect.left + rect.width / 2
    tooltipLeft = Math.min(
      Math.max(margenLateral, centroElementoX - anchoTooltip / 2),
      viewport.width - anchoTooltip - margenLateral
    )
    flechaLeft = Math.min(Math.max(24, centroElementoX - tooltipLeft), anchoTooltip - 24)

    const espacioAbajo = viewport.height - (rect.top + rect.height)
    const espacioArriba = rect.top

    if (espacioAbajo < tooltipHeight + 24 && espacioArriba > espacioAbajo) {
      mostrarArriba = true
      tooltipTop = Math.max(12, rect.top - tooltipHeight - 14)
    } else {
      mostrarArriba = false
      tooltipTop = Math.min(
        viewport.height - tooltipHeight - 12,
        rect.top + rect.height + 14
      )
    }
  }

  return (
    <div className="fixed inset-0 z-[70] pointer-events-auto">
      {rect ? (
        <div
          style={{
            position: 'fixed',
            top: rect.top,
            left: rect.left,
            width: rect.width,
            height: rect.height,
            borderRadius: '14px',
            boxShadow: '0 0 0 9999px rgba(12, 10, 9, 0.72)',
            transition: 'all 220ms ease-out',
          }}
          className="ring-2 ring-emerald-400 pointer-events-none"
        />
      ) : (
        <div className="fixed inset-0 bg-stone-950/72 transition-opacity" />
      )}

      <div
        ref={tooltipRef}
        style={{
          position: 'fixed',
          top: tooltipTop,
          left: tooltipLeft,
          width: anchoTooltip,
          transition: 'top 220ms ease-out, left 220ms ease-out',
        }}
        className="bg-white rounded-2xl p-4 shadow-2xl border border-stone-200 text-stone-900 z-[71]"
      >
        {rect && (
          <span
            style={{ left: flechaLeft - 7 }}
            className={`w-3.5 h-3.5 bg-white rotate-45 absolute border-stone-200 ${
              mostrarArriba
                ? '-bottom-[7px] border-r border-b'
                : '-top-[7px] border-l border-t'
            }`}
          />
        )}

        <div className="flex items-center justify-between gap-2 mb-2">
          <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-emerald-800 bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 rounded-full">
            <Sparkles className="w-3 h-3 text-emerald-600" />
            <span>
              {indice + 1} / {listaPasos.length}
            </span>
          </span>

          <button
            type="button"
            onClick={finalizarTour}
            disabled={guardando}
            className="inline-flex items-center gap-1 text-[11px] font-medium text-stone-400 hover:text-stone-700 cursor-pointer disabled:opacity-50"
          >
            <span>{t.tour.saltar}</span>
            <X className="w-3.5 h-3.5" />
          </button>
        </div>

        <h3 className="text-sm font-bold text-stone-900 leading-snug">
          {pasoActual.titulo}
        </h3>
        <p className="text-xs text-stone-600 leading-relaxed mt-1">
          {pasoActual.descripcion}
        </p>

        <div className="flex gap-1 mt-3.5">
          {listaPasos.map((p, i) => (
            <span
              key={p.id}
              className={`h-1 flex-1 rounded-full transition-colors ${
                i <= indice ? 'bg-emerald-600' : 'bg-stone-200'
              }`}
            />
          ))}
        </div>

        <div className="flex items-center justify-between gap-2 mt-3.5 pt-2.5 border-t border-stone-100">
          <button
            type="button"
            onClick={() => setIndice((prev) => Math.max(0, prev - 1))}
            disabled={indice === 0}
            className="px-3 py-1.5 rounded-xl text-xs font-medium text-stone-600 hover:bg-stone-100 disabled:opacity-35 disabled:pointer-events-none inline-flex items-center gap-1 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>{t.tour.atras}</span>
          </button>

          {esUltimo ? (
            <button
              type="button"
              onClick={finalizarTour}
              disabled={guardando}
              className="px-4 py-1.5 bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 shadow-2xs cursor-pointer"
            >
              <Check className="w-3.5 h-3.5" />
              <span>{t.tour.empezar}</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setIndice((prev) => Math.min(listaPasos.length - 1, prev + 1))}
              className="px-4 py-1.5 bg-emerald-700 hover:bg-emerald-800 text-white rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 shadow-2xs cursor-pointer"
            >
              <span>{t.tour.siguiente}</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>
    </div>
  )
}