'use client'

import { useParams, useRouter, useSearchParams } from 'next/navigation'
import { createClient } from '@/utils/supabase/client'
import { useIdioma } from '@/context/IdiomaContext'
import PortadaLibro from '@/components/PortadaLibro'
import { Suspense, type ReactNode, useCallback, useEffect, useMemo, useState } from 'react'
import {
  AlertCircle,
  BookOpen,
  CheckCircle2,
  Loader2,
  LogIn,
  Search,
  Sparkles,
  X,
} from 'lucide-react'

interface LibroCompartido {
  ejemplar_id: string
  isbn: string
  estado: 'disponible' | 'prestado' | string
  titulo: string
  autor: string
  portada_url: string | null
  genero: string | null
  sinopsis: string | null
}

interface RespuestaEstanteriaRpc {
  valido: boolean
  propietario_id?: string
  alias?: string
  expira_at?: string
  libros?: LibroCompartido[]
}

const PENDIENTE_KEY = 'exlibris_pendiente_prestamo_enlace'

export  function EstanteriaCompartidaContenido() {
  const params = useParams<{ token: string }>()
  const searchParams = useSearchParams()
  const router = useRouter()
  const { t } = useIdioma()
  const supabase = createClient()

  const token = params?.token || ''
  const libroQueryId = searchParams?.get('libro') || null

  const [cargando, setCargando] = useState(true)
  const [valida, setValida] = useState(false)
  const [aliasPropietario, setAliasPropietario] = useState('Lector de Exlibris')
  const [propietarioId, setPropietarioId] = useState<string | null>(null)
  const [libros, setLibros] = useState<LibroCompartido[]>([])
  const [usuarioId, setUsuarioId] = useState<string | null>(null)

  const [busqueda, setBusqueda] = useState('')
  const [soloDisponibles, setSoloDisponibles] = useState(true)
  const [libroSeleccionado, setLibroSeleccionado] = useState<LibroCompartido | null>(null)

  const [enviandoSolicitud, setEnviandoSolicitud] = useState(false)
  const [mensajeEstado, setMensajeEstado] = useState<{
    tipo: 'ok' | 'error' | 'info'
    texto: string
  } | null>(null)
  const [solicitudesEnviadasIds, setSolicitudesEnviadasIds] = useState<string[]>([])

  const cargarDatos = useCallback(async () => {
    if (!token) {
      setValida(false)
      setCargando(false)
      return
    }

    setCargando(true)
    try {
      const [{ data: authData }, { data: rpcData, error: rpcError }] = await Promise.all([
        supabase.auth.getUser(),
        supabase.rpc('obtener_estanteria_compartida', { p_token: token }),
      ])

      setUsuarioId(authData?.user?.id || null)

      if (rpcError) throw rpcError
      const payload = (rpcData || {}) as RespuestaEstanteriaRpc

      if (!payload.valido) {
        setValida(false)
        setLibros([])
      } else {
        setValida(true)
        setAliasPropietario(payload.alias || 'Lector de Exlibris')
        setPropietarioId(payload.propietario_id || null)
        const listaLibros = Array.isArray(payload.libros) ? payload.libros : []
        setLibros(listaLibros)

        // Comprobar si venimos de un retorno tras login con ?libro=... o sessionStorage
        let idObjetivo = libroQueryId
        if (!idObjetivo && typeof window !== 'undefined') {
          try {
            const guardado = sessionStorage.getItem(PENDIENTE_KEY)
            if (guardado) {
              const parsed = JSON.parse(guardado) as { token?: string; ejemplarId?: string }
              if (parsed.token === token && parsed.ejemplarId) {
                idObjetivo = parsed.ejemplarId
              }
              sessionStorage.removeItem(PENDIENTE_KEY)
            }
          } catch {
            // Ignorar
          }
        }

        if (idObjetivo) {
          const encontrado = listaLibros.find((l) => l.ejemplar_id === idObjetivo)
          if (encontrado) {
            setLibroSeleccionado(encontrado)
            if (authData?.user?.id) {
              setMensajeEstado({
                tipo: 'info',
                texto: 'Sesión iniciada. Revisa los datos y pulsa "Confirmar solicitud" para enviar la petición.',
              })
            }
          }
        }
      }
    } catch {
      setValida(false)
    } finally {
      setCargando(false)
    }
  }, [supabase, token, libroQueryId])

  useEffect(() => {
    cargarDatos()
  }, [cargarDatos])

  const iniciarLoginConRetorno = async (ejemplarId: string) => {
    const rutaDestino = ejemplarId
      ? `/e/${token}?libro=${encodeURIComponent(ejemplarId)}`
      : `/e/${token}`

    if (typeof window !== 'undefined' && ejemplarId) {
      try {
        sessionStorage.setItem(PENDIENTE_KEY, JSON.stringify({ token, ejemplarId }))
      } catch {
        // Ignorar
      }
    }

    await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent(rutaDestino)}`,
      },
    })
  }

  const confirmarSolicitudPrestamo = async (libro: LibroCompartido) => {
    if (!usuarioId) {
      await iniciarLoginConRetorno(libro.ejemplar_id)
      return
    }

    setEnviandoSolicitud(true)
    setMensajeEstado(null)

    try {
      const { data, error } = await supabase.rpc('solicitar_prestamo_enlace', {
        p_token: token,
        p_ejemplar_id: libro.ejemplar_id,
      })

      if (error) throw error

      const res = (data || {}) as { ok?: boolean; error?: string }
      if (!res.ok) {
        setMensajeEstado({
          tipo: 'error',
          texto: res.error || 'No se pudo enviar la solicitud.',
        })
      } else {
        setSolicitudesEnviadasIds((prev) => [...prev, libro.ejemplar_id])
        setMensajeEstado({
          tipo: 'ok',
          texto: `Solicitud enviada a ${aliasPropietario} para «${libro.titulo}». Podrás coordinar la entrega en Préstamos.`,
        })
      }
    } catch (err: unknown) {
      setMensajeEstado({
        tipo: 'error',
        texto: err instanceof Error ? err.message : 'Error al enviar la solicitud.',
      })
    } finally {
      setEnviandoSolicitud(false)
    }
  }

  const librosFiltrados = useMemo(() => {
    const q = busqueda.trim().toLowerCase()
    return libros.filter((libro) => {
      if (soloDisponibles && libro.estado !== 'disponible') return false
      if (!q) return true
      return (
        libro.titulo.toLowerCase().includes(q) ||
        libro.autor.toLowerCase().includes(q) ||
        (libro.genero || '').toLowerCase().includes(q)
      )
    })
  }, [libros, busqueda, soloDisponibles])

  const totalDisponibles = useMemo(
    () => libros.filter((l) => l.estado === 'disponible').length,
    [libros]
  )

  if (cargando) {
    return (
      <div className="min-h-screen bg-[#FAF8F5] flex flex-col items-center justify-center gap-3 p-6 text-stone-700">
        <Loader2 className="w-7 h-7 animate-spin text-emerald-700" />
        <p className="text-xs font-medium">Cargando estantería compartida...</p>
      </div>
    )
  }

  if (!valida) {
    return (
      <div className="min-h-screen bg-[#FAF8F5] flex items-center justify-center p-6">
        <div className="max-w-sm w-full bg-white border border-stone-200 rounded-2xl p-6 text-center space-y-4 shadow-2xs">
          <div className="w-11 h-11 rounded-full bg-amber-50 border border-amber-200 text-amber-800 flex items-center justify-center mx-auto">
            <AlertCircle className="w-5 h-5" />
          </div>
          <div className="space-y-1">
            <h1 className="text-base font-bold text-stone-900">
              Enlace no disponible o caducado
            </h1>
            <p className="text-xs text-stone-600 leading-relaxed">
              Este enlace para ver la estantería ha expirado, alcanzó su límite de usos o fue
              desactivado por su propietario.
            </p>
          </div>
          <button
            type="button"
            onClick={() => router.push('/')}
            className="w-full py-2.5 bg-emerald-700 hover:bg-emerald-800 text-white rounded-xl text-xs font-semibold cursor-pointer"
          >
            Ir a Exlibris
          </button>
        </div>
      </div>
    )
  }

  const esPropio = Boolean(usuarioId && propietarioId && usuarioId === propietarioId)

  return (
    <div className="min-h-screen bg-[#FAF8F5] text-stone-900 pb-12">
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-xs border-b border-stone-200">
        <div className="max-w-4xl mx-auto px-4 py-3.5 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold text-emerald-800">
              <Sparkles className="w-3.5 h-3.5" />
              <span>Estantería compartida</span>
            </div>
            <h1 className="text-base font-bold text-stone-900 truncate">
              Libros de {aliasPropietario}
            </h1>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <span className="hidden sm:inline-block text-xs text-stone-600 bg-stone-100 px-2.5 py-1 rounded-full">
              {totalDisponibles} disponibles
            </span>
            {usuarioId ? (
              <button
                type="button"
                onClick={() => router.push('/')}
                className="px-3 py-2 rounded-xl bg-stone-900 hover:bg-stone-800 text-white text-xs font-semibold cursor-pointer"
              >
                Mi Exlibris
              </button>
            ) : (
              <button
                type="button"
                onClick={() => iniciarLoginConRetorno(libros[0]?.ejemplar_id || '')}
                className="px-3 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
              >
                <LogIn className="w-3.5 h-3.5" />
                <span>Entrar</span>
              </button>
            )}
          </div>
        </div>
      </header>

      <main className="max-w-4xl mx-auto px-4 pt-5 space-y-5">
        <div className="flex flex-col sm:flex-row gap-2.5">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-stone-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={busqueda}
              onChange={(e) => setBusqueda(e.target.value)}
              placeholder="Buscar por título, autor o género..."
              className="w-full pl-9 pr-3.5 py-2.5 bg-white border border-stone-200 rounded-xl text-xs text-stone-900 focus:outline-none focus:border-emerald-600"
            />
          </div>

          <button
            type="button"
            onClick={() => setSoloDisponibles((prev) => !prev)}
            className={`px-3.5 py-2.5 rounded-xl text-xs font-semibold border transition cursor-pointer ${
              soloDisponibles
                ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                : 'bg-white text-stone-700 border-stone-200'
            }`}
          >
            {soloDisponibles ? 'Solo disponibles' : 'Todos los visibles'}
          </button>
        </div>

        {librosFiltrados.length === 0 ? (
          <div className="bg-white border border-stone-200 rounded-2xl p-10 text-center space-y-2">
            <BookOpen className="w-7 h-7 text-stone-400 mx-auto" />
            <p className="text-xs font-semibold text-stone-700">
              No hay libros que coincidan con el filtro actual.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3.5">
            {librosFiltrados.map((libro) => {
              const disponible = libro.estado === 'disponible'
              const yaPedido = solicitudesEnviadasIds.includes(libro.ejemplar_id)

              return (
                <button
                  key={libro.ejemplar_id}
                  type="button"
                  onClick={() => {
                    setMensajeEstado(null)
                    setLibroSeleccionado(libro)
                  }}
                  className="bg-white border border-stone-200 hover:border-emerald-500 rounded-2xl p-2.5 text-left flex flex-col gap-2 transition shadow-2xs cursor-pointer"
                >
                  <div className="aspect-2/3 w-full rounded-xl overflow-hidden bg-stone-100 border border-stone-100">
                    <PortadaLibro
                      src={libro.portada_url}
                      alt={libro.titulo}
                      isbn={libro.isbn}
                      className="w-full h-full object-cover"
                    />
                  </div>

                  <div className="min-w-0 flex-1 flex flex-col justify-between gap-1.5">
                    <div>
                      <h2 className="text-xs font-bold text-stone-900 line-clamp-2 leading-snug">
                        {libro.titulo}
                      </h2>
                      <p className="text-[11px] text-stone-500 truncate mt-0.5">
                        {libro.autor}
                      </p>
                    </div>

                    <div className="flex items-center justify-between gap-1 pt-0.5">
                      <span
                        className={`text-[10px] font-semibold px-2 py-0.5 rounded-full ${
                          disponible
                            ? 'bg-emerald-50 text-emerald-700'
                            : 'bg-stone-100 text-stone-500'
                        }`}
                      >
                        {disponible ? 'Disponible' : 'Prestado'}
                      </span>

                      {yaPedido && (
                        <span className="text-[10px] font-semibold text-emerald-700">
                          Solicitado
                        </span>
                      )}
                    </div>
                  </div>
                </button>
              )
            })}
          </div>
        )}
      </main>

      {libroSeleccionado && (
        <div
          className="fixed inset-0 z-50 bg-black/75 flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => setLibroSeleccionado(null)}
        >
          <div
            className="bg-white w-full sm:max-w-md rounded-t-3xl sm:rounded-2xl overflow-hidden shadow-xl border border-stone-200 max-h-[90vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-3.5 border-b border-stone-100 flex items-center justify-between">
              <span className="text-xs font-bold text-stone-900">Detalle del ejemplar</span>
              <button
                type="button"
                onClick={() => setLibroSeleccionado(null)}
                className="p-1.5 text-stone-400 hover:text-stone-700 rounded-full hover:bg-stone-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              <div className="flex gap-4">
                <div className="w-20 h-30 rounded-xl overflow-hidden bg-stone-100 border border-stone-200 shrink-0">
                  <PortadaLibro
                    src={libroSeleccionado.portada_url}
                    alt={libroSeleccionado.titulo}
                    isbn={libroSeleccionado.isbn}
                    className="w-full h-full object-cover"
                    compacto
                  />
                </div>

                <div className="min-w-0 flex-1 space-y-1">
                  <h3 className="text-sm font-bold text-stone-900 leading-snug">
                    {libroSeleccionado.titulo}
                  </h3>
                  <p className="text-xs text-stone-600">{libroSeleccionado.autor}</p>
                  <p className="text-[11px] text-stone-500">
                    De <strong className="text-stone-700">{aliasPropietario}</strong>
                    {libroSeleccionado.genero
                      ? ` · ${t.generos[libroSeleccionado.genero] || libroSeleccionado.genero}`
                      : ''}
                  </p>
                  <span
                    className={`inline-block text-[10px] font-semibold px-2 py-0.5 rounded-full mt-1 ${
                      libroSeleccionado.estado === 'disponible'
                        ? 'bg-emerald-50 text-emerald-700'
                        : 'bg-stone-100 text-stone-500'
                    }`}
                  >
                    {libroSeleccionado.estado === 'disponible' ? 'Disponible' : 'Prestado'}
                  </span>
                </div>
              </div>

              {libroSeleccionado.sinopsis && (
                <div className="bg-stone-50 border border-stone-200/80 rounded-xl p-3 max-h-40 overflow-y-auto">
                  <p className="text-xs text-stone-700 leading-relaxed whitespace-pre-line">
                    {libroSeleccionado.sinopsis}
                  </p>
                </div>
              )}

              {mensajeEstado && (
                <div
                  className={`rounded-xl p-3 text-xs flex items-start gap-2 border ${
                    mensajeEstado.tipo === 'ok'
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                      : mensajeEstado.tipo === 'error'
                        ? 'bg-red-50 border-red-200 text-red-900'
                        : 'bg-amber-50 border-amber-200 text-amber-900'
                  }`}
                >
                  {mensajeEstado.tipo === 'ok' ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                  ) : (
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  )}
                  <span>{mensajeEstado.texto}</span>
                </div>
              )}

              {esPropio ? (
                <p className="text-xs text-stone-500 text-center py-1">
                  Este ejemplar pertenece a tu estantería.
                </p>
              ) : solicitudesEnviadasIds.includes(libroSeleccionado.ejemplar_id) ? (
                <button
                  type="button"
                  onClick={() => router.push('/')}
                  className="w-full py-2.5 bg-emerald-700 hover:bg-emerald-800 text-white rounded-xl text-xs font-semibold cursor-pointer"
                >
                  Ver solicitud en Préstamos
                </button>
              ) : libroSeleccionado.estado !== 'disponible' ? (
                <button
                  type="button"
                  disabled
                  className="w-full py-2.5 bg-stone-100 text-stone-400 rounded-xl text-xs font-semibold cursor-not-allowed"
                >
                  No disponible ahora mismo
                </button>
              ) : usuarioId ? (
                <button
                  type="button"
                  disabled={enviandoSolicitud}
                  onClick={() => confirmarSolicitudPrestamo(libroSeleccionado)}
                  className="w-full py-2.5 bg-emerald-700 hover:bg-emerald-800 text-white rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  {enviandoSolicitud && <Loader2 className="w-4 h-4 animate-spin" />}
                  <span>Confirmar solicitud de préstamo</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => iniciarLoginConRetorno(libroSeleccionado.ejemplar_id)}
                  className="w-full py-2.5 bg-emerald-700 hover:bg-emerald-800 text-white rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <LogIn className="w-4 h-4" />
                  <span>Entrar con Google para pedir este libro</span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
export default function EstanteriaCompartidaPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[#FAF8F5] flex flex-col items-center justify-center gap-3 p-6 text-stone-700">
          <Loader2 className="w-7 h-7 animate-spin text-emerald-700" />
          <p className="text-xs font-medium">Cargando estantería compartida...</p>
        </div>
      }
    >
      <EstanteriaCompartidaContenido />
    </Suspense>
  )
}