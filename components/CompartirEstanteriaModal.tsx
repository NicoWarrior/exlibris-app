'use client'

import { useCallback, useEffect, useState } from 'react'
import { QRCodeSVG } from 'qrcode.react'
import { createClient } from '@/utils/supabase/client'
import {
  Check,
  Copy,
  Link2Off,
  Loader2,
  QrCode,
  RefreshCw,
  Share2,
  ShieldCheck,
  X,
} from 'lucide-react'

interface CompartirEstanteriaModalProps {
  userId: string
  onClose: () => void
}

interface EnlaceActivo {
  id: string
  token: string
  activo: boolean
  expira_at: string
  max_usos: number | null
  usos_actuales: number
  created_at: string
}

function generarTokenAleatorio(longitud = 16): string {
  const caracteres = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789'
  const array = new Uint8Array(longitud)
  crypto.getRandomValues(array)
  let resultado = ''
  for (let i = 0; i < longitud; i++) {
    resultado += caracteres[array[i] % caracteres.length]
  }
  return resultado
}

export default function CompartirEstanteriaModal({
  userId,
  onClose,
}: CompartirEstanteriaModalProps) {
  const supabase = createClient()

  const [cargando, setCargando] = useState(true)
  const [guardando, setGuardando] = useState(false)
  const [enlace, setEnlace] = useState<EnlaceActivo | null>(null)
  const [horasCaducidad, setHorasCaducidad] = useState<number>(72)
  const [maxUsos, setMaxUsos] = useState<number>(5)
  const [copiado, setCopiado] = useState(false)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)

  const cargarEnlaceActivo = useCallback(async () => {
    setCargando(true)
    setErrorMsg(null)
    try {
      const { data, error } = await supabase
        .from('enlaces_estanteria')
        .select('id, token, activo, expira_at, max_usos, usos_actuales, created_at')
        .eq('propietario_id', userId)
        .eq('activo', true)
        .gt('expira_at', new Date().toISOString())
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle()

      if (error) throw error

      if (data && (data.max_usos === null || data.usos_actuales < data.max_usos)) {
        setEnlace(data)
      } else {
        setEnlace(null)
      }
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'No se pudo cargar el enlace.')
    } finally {
      setCargando(false)
    }
  }, [supabase, userId])

  useEffect(() => {
    cargarEnlaceActivo()
  }, [cargarEnlaceActivo])

  const crearNuevoEnlace = async () => {
    setGuardando(true)
    setErrorMsg(null)
    try {
      // Desactivar enlaces anteriores del usuario para evitar que sigan vivos
      await supabase
        .from('enlaces_estanteria')
        .update({ activo: false })
        .eq('propietario_id', userId)
        .eq('activo', true)

      const nuevoToken = generarTokenAleatorio(16)
      const expiraEn = new Date(Date.now() + horasCaducidad * 60 * 60 * 1000).toISOString()

      const { data, error } = await supabase
        .from('enlaces_estanteria')
        .insert({
          propietario_id: userId,
          token: nuevoToken,
          activo: true,
          expira_at: expiraEn,
          max_usos: maxUsos,
          usos_actuales: 0,
        })
        .select('id, token, activo, expira_at, max_usos, usos_actuales, created_at')
        .single()

      if (error) throw error
      setEnlace(data)
      setCopiado(false)
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'No se pudo generar el enlace.')
    } finally {
      setGuardando(false)
    }
  }

  const revocarEnlace = async () => {
    if (!enlace) return
    setGuardando(true)
    setErrorMsg(null)
    try {
      const { error } = await supabase
        .from('enlaces_estanteria')
        .update({ activo: false })
        .eq('id', enlace.id)
        .eq('propietario_id', userId)

      if (error) throw error
      setEnlace(null)
      setCopiado(false)
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'No se pudo revocar el enlace.')
    } finally {
      setGuardando(false)
    }
  }

  const urlCompartir = enlace
    ? `${typeof window !== 'undefined' ? window.location.origin : 'https://exlibrislectura.com'}/e/${enlace.token}`
    : ''

  const copiarEnlace = async () => {
    if (!urlCompartir) return
    try {
      await navigator.clipboard.writeText(urlCompartir)
      setCopiado(true)
      setTimeout(() => setCopiado(false), 2500)
    } catch {
      setErrorMsg('No se pudo copiar al portapapeles.')
    }
  }

  const compartirEnlace = async () => {
    if (!urlCompartir) return
    const texto = `Échale un ojo a mi estantería en Exlibris por si te apetece pedir algún libro: ${urlCompartir}`
    if (typeof navigator !== 'undefined' && navigator.share) {
      try {
        await navigator.share({
          title: 'Mi estantería en Exlibris',
          text: texto,
          url: urlCompartir,
        })
        return
      } catch {
        // Si el usuario cancela el share nativo, no mostramos error
        return
      }
    }
    window.open(`https://wa.me/?text=${encodeURIComponent(texto)}`, '_blank', 'noopener,noreferrer')
  }

  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        className="bg-white w-full sm:max-w-md rounded-t-3xl sm:rounded-2xl overflow-hidden shadow-xl border border-stone-200 max-h-[92vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-3.5 border-b border-stone-100 flex items-center justify-between">
          <div className="flex items-center gap-2 font-bold text-stone-900 text-sm">
            <QrCode className="w-4 h-4 text-emerald-700" />
            <span>Compartir estantería por QR o enlace</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-stone-400 hover:text-stone-700 rounded-full hover:bg-stone-100 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {errorMsg && (
            <div className="bg-red-50 border border-red-200 text-red-800 text-xs rounded-xl p-3">
              {errorMsg}
            </div>
          )}

          {cargando ? (
            <div className="py-12 flex flex-col items-center justify-center gap-2 text-stone-600 text-xs">
              <Loader2 className="w-6 h-6 animate-spin text-emerald-700" />
              <span>Comprobando enlace activo...</span>
            </div>
          ) : enlace ? (
            <div className="space-y-4">
              <div className="flex flex-col items-center justify-center bg-[#FAF8F5] border border-stone-200 rounded-2xl p-4 gap-3">
                <div className="bg-white p-3 rounded-xl border border-stone-200 shadow-2xs">
                  <QRCodeSVG
                    value={urlCompartir}
                    size={176}
                    bgColor="#FFFFFF"
                    fgColor="#1C1917"
                    level="M"
                  />
                </div>
                <p className="text-[11px] text-stone-500 text-center">
                  Muestra este código en persona o envía el enlace privado. Solo se muestran tus
                  libros disponibles o prestados.
                </p>
              </div>

              <div className="bg-stone-50 border border-stone-200 rounded-xl px-3 py-2 flex items-center justify-between gap-2">
                <span className="text-xs font-mono text-stone-700 truncate">{urlCompartir}</span>
                <button
                  type="button"
                  onClick={copiarEnlace}
                  className="shrink-0 px-2.5 py-1.5 rounded-lg bg-white hover:bg-stone-100 border border-stone-200 text-xs font-semibold text-stone-800 flex items-center gap-1 cursor-pointer"
                >
                  {copiado ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-700" />
                      <span className="text-emerald-700">Copiado</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      <span>Copiar</span>
                    </>
                  )}
                </button>
              </div>

              <div className="flex items-center justify-between text-[11px] text-stone-500 bg-stone-50 px-3 py-2 rounded-xl border border-stone-100">
                <span>
                  Caduca: <strong className="text-stone-700">{new Date(enlace.expira_at).toLocaleString()}</strong>
                </span>
                <span>
                  Solicitudes: <strong className="text-stone-700">{enlace.usos_actuales}/{enlace.max_usos ?? '∞'}</strong>
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2 pt-1">
                <button
                  type="button"
                  onClick={compartirEnlace}
                  className="py-2.5 px-3 bg-emerald-700 hover:bg-emerald-800 text-white rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Share2 className="w-3.5 h-3.5" />
                  <span>Compartir enlace</span>
                </button>

                <button
                  type="button"
                  disabled={guardando}
                  onClick={revocarEnlace}
                  className="py-2.5 px-3 bg-red-50 hover:bg-red-100 text-red-700 border border-red-200 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <Link2Off className="w-3.5 h-3.5" />
                  <span>Cortar enlace</span>
                </button>
              </div>

              <button
                type="button"
                disabled={guardando}
                onClick={crearNuevoEnlace}
                className="w-full py-2 bg-stone-100 hover:bg-stone-200 text-stone-700 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Generar uno nuevo (invalida el actual)</span>
              </button>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="bg-stone-50 border border-stone-200 rounded-2xl p-4 space-y-2">
                <div className="flex items-center gap-1.5 text-xs font-bold text-stone-800">
                  <ShieldCheck className="w-4 h-4 text-emerald-700" />
                  <span>Enlace temporal protegido</span>
                </div>
                <p className="text-xs text-stone-600 leading-relaxed">
                  Crea un enlace con código aleatorio para enseñar tu estantería sin necesidad de
                  crear un club. Caduca automáticamente y puedes cortarlo cuando quieras.
                </p>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-stone-700 mb-1">
                    Duración del enlace
                  </label>
                  <select
                    value={horasCaducidad}
                    onChange={(e) => setHorasCaducidad(Number(e.target.value))}
                    className="w-full px-3 py-2 bg-stone-50 border border-stone-300 rounded-xl text-xs text-stone-900"
                  >
                    <option value={24}>24 horas</option>
                    <option value={72}>3 días (72 h)</option>
                    <option value={168}>7 días</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-stone-700 mb-1">
                    Tope de solicitudes
                  </label>
                  <select
                    value={maxUsos}
                    onChange={(e) => setMaxUsos(Number(e.target.value))}
                    className="w-full px-3 py-2 bg-stone-50 border border-stone-300 rounded-xl text-xs text-stone-900"
                  >
                    <option value={3}>Hasta 3 solicitudes</option>
                    <option value={5}>Hasta 5 solicitudes</option>
                    <option value={10}>Hasta 10 solicitudes</option>
                  </select>
                </div>
              </div>

              <button
                type="button"
                disabled={guardando}
                onClick={crearNuevoEnlace}
                className="w-full py-2.5 bg-emerald-700 hover:bg-emerald-800 text-white rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                {guardando ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <QrCode className="w-4 h-4" />
                )}
                <span>Crear QR y enlace</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}