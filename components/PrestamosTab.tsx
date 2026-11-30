'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { createClient } from '@/utils/supabase/client'
import { comprimirImagen } from '@/utils/comprimirImagen'
import { enviarNotificacionPush } from '@/utils/notificaciones'
import { useIdioma } from '@/context/IdiomaContext'
import PortadaLibro from '@/components/PortadaLibro'
import MapaPuntosExlibris, { PuntoExlibris } from '@/components/MapaPuntosExlibris'
import { enviarNotificacionEmail } from '@/utils/notificacionesEmail'
import {
  ArrowDownLeft,
  ArrowUpRight,
  BellRing,
  BookOpen,
  Camera,
  Check,
  ChevronDown,
  ChevronUp,
  Clock,
  Image as ImageIcon,
  Loader2,
  MessageCircle,
  RotateCcw,
  Send,
  Star,
  X,
  MapPin,
} from 'lucide-react'

interface PrestamoItem {
  id: string
  ejemplar_id: string
  propietario_id: string
  lector_id: string
  club_id: string | null
  estado: string
  fecha_solicitud: string
  fecha_entrega: string | null
  fecha_devolucion_real: string | null
  foto_entrega_url: string | null
  foto_devolucion_url: string | null
  titulo: string
  autor: string
  portada_url: string
  isbn: string
  otro_usuario_nombre: string
  club_nombre: string | null
  es_propietario: boolean
  sin_leer_count: number
}

interface MensajeChat {
  id: string
  prestamo_id: string
  remitente_id: string
  contenido: string
  creado_en: string
  leido?: boolean
}

interface MiResenaMap {
  puntuacion: number
  comentario: string
}

interface PrestamosTabProps {
  userId: string
  onCambioEstado: () => void
}

export default function PrestamosTab({ userId, onCambioEstado }: PrestamosTabProps) {
  const { t, idioma } = useIdioma()
  const p = t.prestamosTab
  const supabase = createClient()

  const [prestamos, setPrestamos] = useState<PrestamoItem[]>([])
  const [cargando, setCargando] = useState(true)
  const [procesandoId, setProcesandoId] = useState<string | null>(null)
  const [avisosEnviados, setAvisosEnviados] = useState<Record<string, boolean>>({})
  const [filtroVista, setFiltroVista] = useState<'activos' | 'historial'>('activos')

  // Control de desplegables y valoraciones en Historial
  const [historialExpandidoIds, setHistorialExpandidoIds] = useState<Record<string, boolean>>({})
  const [resenaAbiertaId, setResenaAbiertaId] = useState<string | null>(null)
  const [misResenas, setMisResenas] = useState<Record<string, MiResenaMap>>({})
  const [puntuacionDraft, setPuntuacionDraft] = useState<number>(5)
  const [comentarioDraft, setComentarioDraft] = useState<string>('')
  const [guardandoResena, setGuardandoResena] = useState(false)

  const [subiendoFotoKey, setSubiendoFotoKey] = useState<string | null>(null)
  const [fotoAmpliada, setFotoAmpliada] = useState<{ url: string; titulo: string } | null>(null)

  const [chatAbiertoId, setChatAbiertoId] = useState<string | null>(null)
  const [mensajes, setMensajes] = useState<MensajeChat[]>([])
  const [cargandoChat, setCargandoChat] = useState(false)
  const [nuevoMensaje, setNuevoMensaje] = useState('')
  const [enviandoMensaje, setEnviandoMensaje] = useState(false)

  const chatContainerRef = useRef<HTMLDivElement | null>(null)
  const onCambioEstadoRef = useRef(onCambioEstado)
  const [mostrarSelectorPunto, setMostrarSelectorPunto] = useState(false)

  useEffect(() => {
    onCambioEstadoRef.current = onCambioEstado
  }, [onCambioEstado])

  const cargarPrestamos = useCallback(async () => {
    setCargando(true)

    const { data: prestamosData, error } = await supabase
      .from('prestamos')
      .select(
        'id, ejemplar_id, propietario_id, lector_id, club_id, estado, fecha_solicitud, fecha_entrega, fecha_devolucion_real, foto_entrega_url, foto_devolucion_url'
      )
      .or(`propietario_id.eq.${userId},lector_id.eq.${userId}`)
      .order('fecha_solicitud', { ascending: false })

    if (error || !prestamosData || prestamosData.length === 0) {
      setPrestamos([])
      setCargando(false)
      return
    }

    const prestamoIds = prestamosData.map((item) => item.id)
    const ejemplarIds = Array.from(new Set(prestamosData.map((item) => item.ejemplar_id)))
    const otroUserIds = Array.from(
      new Set(
        prestamosData.map((item) =>
          item.propietario_id === userId ? item.lector_id : item.propietario_id
        )
      )
    )
    const clubIds = Array.from(
      new Set(prestamosData.map((item) => item.club_id).filter(Boolean) as string[])
    )

    const [
      { data: ejemplaresData },
      { data: perfilesData },
      { data: clubesData },
      { data: noLeidosData },
      { data: resenasUsuarioData },
    ] = await Promise.all([
      supabase.from('ejemplares').select('id, isbn').in('id', ejemplarIds),
      supabase.from('perfiles').select('id, nombre, nombre_usuario').in('id', otroUserIds),
      clubIds.length > 0
        ? supabase.from('clubes').select('id, nombre').in('id', clubIds)
        : Promise.resolve({ data: [] as { id: string; nombre: string }[] }),
      supabase
        .from('mensajes_prestamo')
        .select('prestamo_id')
        .in('prestamo_id', prestamoIds)
        .neq('remitente_id', userId)
        .eq('leido', false),
      supabase
        .from('resenas_libro')
        .select('isbn, puntuacion, comentario')
        .eq('usuario_id', userId),
    ])

    if (resenasUsuarioData) {
      const mapaResenas: Record<string, MiResenaMap> = {}
      resenasUsuarioData.forEach((r) => {
        mapaResenas[r.isbn] = {
          puntuacion: r.puntuacion,
          comentario: r.comentario || '',
        }
      })
      setMisResenas(mapaResenas)
    }

    const conteoSinLeerPorPrestamo = (noLeidosData || []).reduce<Record<string, number>>(
      (acc, m) => {
        acc[m.prestamo_id] = (acc[m.prestamo_id] || 0) + 1
        return acc
      },
      {}
    )

    const isbns = Array.from(
      new Set((ejemplaresData || []).map((e) => e.isbn).filter(Boolean))
    )

    const { data: catalogoData } =
      isbns.length > 0
        ? await supabase
            .from('libros_catalogo')
            .select('isbn, titulo, autor, portada_url')
            .in('isbn', isbns)
        : { data: [] }

    const combinados: PrestamoItem[] = prestamosData.map((item) => {
      const esPropietario = item.propietario_id === userId
      const otroId = esPropietario ? item.lector_id : item.propietario_id
      const perfil = perfilesData?.find((u) => u.id === otroId)
      const ejemplar = ejemplaresData?.find((e) => e.id === item.ejemplar_id)
      const libro = catalogoData?.find((cat) => cat.isbn === ejemplar?.isbn)
      const club = clubesData?.find((cl) => cl.id === item.club_id)

      return {
        id: item.id,
        ejemplar_id: item.ejemplar_id,
        propietario_id: item.propietario_id,
        lector_id: item.lector_id,
        club_id: item.club_id,
        estado: item.estado,
        fecha_solicitud: item.fecha_solicitud,
        fecha_entrega: item.fecha_entrega,
        fecha_devolucion_real: item.fecha_devolucion_real,
        foto_entrega_url: item.foto_entrega_url || null,
        foto_devolucion_url: item.foto_devolucion_url || null,
        titulo: libro?.titulo || p.libroSinTitulo,
        autor: libro?.autor || p.autorDesconocido,
        portada_url: libro?.portada_url || '',
        isbn: ejemplar?.isbn || '',
        otro_usuario_nombre:
          perfil?.nombre || perfil?.nombre_usuario || `${p.usuarioPrefijo}${otroId.slice(0, 4)}`,
        club_nombre: club?.nombre || null,
        es_propietario: esPropietario,
        sin_leer_count: conteoSinLeerPorPrestamo[item.id] || 0,
      }
    })

    setPrestamos(combinados)
    setCargando(false)
  }, [
    supabase,
    userId,
    p.libroSinTitulo,
    p.autorDesconocido,
    p.usuarioPrefijo,
  ])

  useEffect(() => {
    cargarPrestamos()
  }, [cargarPrestamos])

  useEffect(() => {
    const channel = supabase
      .channel(`prestamos-unread-${userId}`)
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'mensajes_prestamo' },
        (payload) => {
          const nuevo = payload.new as MensajeChat
          if (nuevo.remitente_id !== userId && nuevo.prestamo_id !== chatAbiertoId) {
            setPrestamos((prev) =>
              prev.map((item) =>
                item.id === nuevo.prestamo_id
                  ? { ...item, sin_leer_count: item.sin_leer_count + 1 }
                  : item
              )
            )
          }
        }
      )
      .subscribe()

    return () => {
      supabase.removeChannel(channel)
    }
  }, [supabase, userId, chatAbiertoId])

  const marcarChatComoLeido = useCallback(
    async (prestamoId: string) => {
      await supabase
        .from('mensajes_prestamo')
        .update({ leido: true })
        .eq('prestamo_id', prestamoId)
        .neq('remitente_id', userId)
        .eq('leido', false)

      setPrestamos((prev) =>
        prev.map((item) => (item.id === prestamoId ? { ...item, sin_leer_count: 0 } : item))
      )
      onCambioEstadoRef.current()
    },
    [supabase, userId]
  )

  useEffect(() => {
    if (!chatAbiertoId) {
      setMensajes([])
      return
    }

    let activo = true

    const cargarMensajes = async () => {
      setCargandoChat(true)
      const { data } = await supabase
        .from('mensajes_prestamo')
        .select('id, prestamo_id, remitente_id, contenido, creado_en, leido')
        .eq('prestamo_id', chatAbiertoId)
        .order('creado_en', { ascending: true })

      if (activo) {
        setMensajes(data || [])
        setCargandoChat(false)
        await marcarChatComoLeido(chatAbiertoId)
      }
    }

    cargarMensajes()

    const channel = supabase
      .channel(`chat-prestamo-${chatAbiertoId}`)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'mensajes_prestamo',
          filter: `prestamo_id=eq.${chatAbiertoId}`,
        },
        async (payload) => {
          const nuevo = payload.new as MensajeChat
          setMensajes((prev) =>
            prev.some((m) => m.id === nuevo.id) ? prev : [...prev, nuevo]
          )
          if (nuevo.remitente_id !== userId) {
            await marcarChatComoLeido(chatAbiertoId)
          }
        }
      )
      .subscribe()

    return () => {
      activo = false
      supabase.removeChannel(channel)
    }
  }, [chatAbiertoId, supabase, userId, marcarChatComoLeido])

  useEffect(() => {
    const el = chatContainerRef.current
    if (el) {
      el.scrollTop = el.scrollHeight
    }
  }, [mensajes.length, chatAbiertoId])

  const subirFotoEstado = async (
    prestamoId: string,
    tipo: 'entrega' | 'devolucion',
    file: File
  ) => {
    const key = `${prestamoId}-${tipo}`
    setSubiendoFotoKey(key)

    try {
      const imagenComprimida = await comprimirImagen(file)
      const rutaArchivo = `${prestamoId}/${tipo}_${Date.now()}.jpg`

      const { error: uploadError } = await supabase.storage
        .from('estados-libros')
        .upload(rutaArchivo, imagenComprimida, {
          contentType: 'image/jpeg',
          upsert: true,
        })

      if (uploadError) throw uploadError

      const { data: publicUrlData } = supabase.storage
        .from('estados-libros')
        .getPublicUrl(rutaArchivo)

      const columna = tipo === 'entrega' ? 'foto_entrega_url' : 'foto_devolucion_url'

      const { error: dbError } = await supabase
        .from('prestamos')
        .update({ [columna]: publicUrlData.publicUrl })
        .eq('id', prestamoId)

      if (dbError) throw dbError

      await cargarPrestamos()
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : p.errorDesconocido
      alert(`${p.errorSubirFoto}: ${msg}`)
    } finally {
      setSubiendoFotoKey(null)
    }
  }

  const enviarMensaje = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!chatAbiertoId || !nuevoMensaje.trim() || enviandoMensaje) return

    const texto = nuevoMensaje.trim()
    setNuevoMensaje('')
    setEnviandoMensaje(true)

    const { data, error } = await supabase
      .from('mensajes_prestamo')
      .insert({
        prestamo_id: chatAbiertoId,
        remitente_id: userId,
        contenido: texto,
        leido: false,
      })
      .select()
      .single()

    setEnviandoMensaje(false)

    if (error) {
      alert(`${p.errorEnviarMensaje}: ${error.message}`)
      setNuevoMensaje(texto)
    } else if (data) {
      setMensajes((prev) => (prev.some((m) => m.id === data.id) ? prev : [...prev, data]))

      const chatActual = prestamos.find((item) => item.id === chatAbiertoId)
      if (chatActual) {
        const destinatario = chatActual.es_propietario
          ? chatActual.lector_id
          : chatActual.propietario_id

        enviarNotificacionPush({
          destinatarioId: destinatario,
          titulo: `${p.notificacionChatPre} ${chatActual.titulo}`,
          cuerpo: texto,
          url: '/',
        })
      }
    }
  }

  const aceptarPrestamo = async (item: PrestamoItem) => {
    if (!item.es_propietario || procesandoId) return
    setProcesandoId(item.id)

    const [{ error: pErr }, { error: eErr }] = await Promise.all([
      supabase
        .from('prestamos')
        .update({
          estado: 'activo',
          fecha_entrega: new Date().toISOString(),
        })
        .eq('id', item.id),
      supabase
        .from('ejemplares')
        .update({ estado: 'prestado' })
        .eq('id', item.ejemplar_id),
    ])

    setProcesandoId(null)
    if (pErr || eErr) {
      alert(`${p.errorAceptar}: ${pErr?.message || eErr?.message}`)
    } else {
      enviarNotificacionPush({
        destinatarioId: item.lector_id,
        titulo: p.pushAceptadoTitulo,
        cuerpo: `${p.pushAceptadoCuerpoPre}${item.titulo}${p.pushAceptadoCuerpoPost}`,
        url: '/',
      })
      enviarNotificacionEmail({
        destinatarioId: item.lector_id,
        asunto: `${p.emailAceptadoAsuntoPre}${item.titulo}${p.emailAceptadoAsuntoPost}`,
        titulo: p.pushAceptadoTitulo,
        cuerpo: `${p.emailAceptadoCuerpoPre}${item.titulo}${
          item.club_nombre ? `${p.emailAceptadoCuerpoEnClub}${item.club_nombre}` : p.emailAceptadoCuerpoFueraClub
        }${p.emailAceptadoCuerpoPost}`,
      })
      await cargarPrestamos()
      onCambioEstadoRef.current()
    }
  }

  const rechazarOCancelar = async (item: PrestamoItem, nuevoEstado: 'rechazado' | 'cancelado') => {
    if (procesandoId) return
    setProcesandoId(item.id)

    const { error } = await supabase
      .from('prestamos')
      .update({ estado: nuevoEstado })
      .eq('id', item.id)

    setProcesandoId(null)
    if (error) {
      alert(`${p.errorActualizarSolicitud}: ${error.message}`)
    } else {
      if (nuevoEstado === 'rechazado') {
        enviarNotificacionPush({
          destinatarioId: item.lector_id,
          titulo: p.pushRechazadoTitulo,
          cuerpo: `${p.pushRechazadoCuerpoPre}${item.titulo}${p.pushRechazadoCuerpoPost}`,
          url: '/',
        })
      }
      await cargarPrestamos()
      onCambioEstadoRef.current()
    }
  }

  const marcarDevuelto = async (item: PrestamoItem) => {
    if (!item.es_propietario || procesandoId) return
    setProcesandoId(item.id)

    const [{ error: pErr }, { error: eErr }] = await Promise.all([
      supabase
        .from('prestamos')
        .update({
          estado: 'devuelto',
          fecha_devolucion_real: new Date().toISOString(),
        })
        .eq('id', item.id),
      supabase
        .from('ejemplares')
        .update({ estado: 'disponible' })
        .eq('id', item.ejemplar_id),
    ])

    setProcesandoId(null)
    if (pErr || eErr) {
      alert(`${p.errorDevolucion}: ${pErr?.message || eErr?.message}`)
    } else {
      enviarNotificacionPush({
        destinatarioId: item.lector_id,
        titulo: p.pushDevueltoTitulo,
        cuerpo: `${p.pushDevueltoCuerpoPre}${item.titulo}${p.pushDevueltoCuerpoPost}`,
        url: '/',
      })
      await cargarPrestamos()
      onCambioEstadoRef.current()
    }
  }

  const avisarDevolucionAlDueno = async (item: PrestamoItem) => {
    if (item.es_propietario || procesandoId || avisosEnviados[item.id]) return
    setProcesandoId(item.id)

    const textoAviso = `${p.mensajeAvisoDevolucionPre}${item.titulo}${p.mensajeAvisoDevolucionPost}`

    const { data, error } = await supabase
      .from('mensajes_prestamo')
      .insert({
        prestamo_id: item.id,
        remitente_id: userId,
        contenido: textoAviso,
        leido: false,
      })
      .select()
      .single()

    setProcesandoId(null)

    if (error) {
      alert(`${p.errorRecordatorio}: ${error.message}`)
      return
    }

    if (data && chatAbiertoId === item.id) {
      setMensajes((prev) => (prev.some((m) => m.id === data.id) ? prev : [...prev, data]))
    }

    enviarNotificacionPush({
      destinatarioId: item.propietario_id,
      titulo: `${p.pushRecordatorioTituloPre} ${item.titulo}`,
      cuerpo: `${p.pushRecordatorioCuerpoPre}${item.titulo}${p.pushRecordatorioCuerpoPost}`,
      url: '/',
    })

    setAvisosEnviados((prev) => ({ ...prev, [item.id]: true }))
  }

  const abrirPanelResena = (item: PrestamoItem) => {
    if (resenaAbiertaId === item.id) {
      setResenaAbiertaId(null)
      return
    }
    const existente = misResenas[item.isbn]
    setPuntuacionDraft(existente?.puntuacion || 5)
    setComentarioDraft(existente?.comentario || '')
    setChatAbiertoId(null)
    setResenaAbiertaId(item.id)
  }

  const guardarValoracionHistorial = async (e: React.FormEvent, item: PrestamoItem) => {
    e.preventDefault()
    if (!item.isbn || guardandoResena) return
    setGuardandoResena(true)

    const comentarioLimpio = comentarioDraft.trim()
    const { error } = await supabase.from('resenas_libro').upsert(
      {
        isbn: item.isbn,
        club_id: item.club_id || null,
        usuario_id: userId,
        puntuacion: puntuacionDraft,
        comentario: comentarioLimpio || null,
      },
      { onConflict: 'isbn,usuario_id' }
    )

    setGuardandoResena(false)
    if (error) {
      alert(`${p.errorGuardarResena}: ${error.message}`)
    } else {
      setMisResenas((prev) => ({
        ...prev,
        [item.isbn]: {
          puntuacion: puntuacionDraft,
          comentario: comentarioLimpio,
        },
      }))
      setResenaAbiertaId(null)
      onCambioEstadoRef.current()
    }
  }

  const esActivo = (estado: string) =>
    estado === 'solicitado' || estado === 'activo' || estado === 'en_curso'

  const sinLeerActivos = prestamos
    .filter((item) => esActivo(item.estado))
    .reduce((acc, item) => acc + item.sin_leer_count, 0)

  const sinLeerHistorial = prestamos
    .filter((item) => !esActivo(item.estado))
    .reduce((acc, item) => acc + item.sin_leer_count, 0)

  const prestamosFiltrados = prestamos.filter((item) =>
    filtroVista === 'activos' ? esActivo(item.estado) : !esActivo(item.estado)
  )

  const formatearHora = (iso: string) => {
    try {
      return new Date(iso).toLocaleTimeString(idioma, {
        hour: '2-digit',
        minute: '2-digit',
      })
    } catch {
      return ''
    }
  }

  const formatearFechaCorta = (iso: string | null) => {
    if (!iso) return ''
    try {
      return new Date(iso).toLocaleDateString(idioma, {
        day: 'numeric',
        month: 'short',
      })
    } catch {
      return ''
    }
  }

  const renderBloqueChat = (item: PrestamoItem) => (
    <div className="border-t border-stone-200 bg-stone-50 p-3.5 space-y-2.5">
      <div className="flex items-center justify-between">
        <span className="text-[11px] font-bold uppercase tracking-wider text-stone-500">
          {p.chatConPrefijo} {item.otro_usuario_nombre}
        </span>
        <span className="text-[10px] text-emerald-700 font-medium">{p.enTiempoReal}</span>
      </div>

      <div
        ref={chatContainerRef}
        className="bg-white border border-stone-200 rounded-xl p-3 h-48 overflow-y-auto space-y-2.5"
      >
        {cargandoChat ? (
          <div className="h-full flex items-center justify-center text-xs text-stone-400">
            <Loader2 className="w-4 h-4 animate-spin mr-1.5" />
            {p.cargandoMensajes}
          </div>
        ) : mensajes.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center text-center px-4">
            <p className="text-xs text-stone-500 font-medium">
              {p.sinMensajesTitulo}
            </p>
            <p className="text-[11px] text-stone-400 mt-1">
              {p.sinMensajesDesc}
            </p>
          </div>
        ) : (
          mensajes.map((msg) => {
            const esMio = msg.remitente_id === userId
            return (
              <div
                key={msg.id}
                className={`flex flex-col ${esMio ? 'items-end' : 'items-start'}`}
              >
                <div
                  className={`max-w-[82%] px-3 py-2 rounded-2xl text-xs leading-relaxed ${
                    esMio
                      ? 'bg-emerald-700 text-white rounded-br-xs'
                      : 'bg-stone-100 text-stone-800 rounded-bl-xs'
                  }`}
                >
                  <p className="whitespace-pre-line">{msg.contenido}</p>
                </div>
                <span className="text-[10px] text-stone-400 mt-0.5 px-1">
                  {esMio ? p.tuNombre : item.otro_usuario_nombre} · {formatearHora(msg.creado_en)}
                </span>
              </div>
            )
          })
        )}
      </div>

      {esActivo(item.estado) && (
        <>
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => setMostrarSelectorPunto((prev) => !prev)}
              className="inline-flex items-center gap-1.5 px-3 py-1 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 rounded-xl text-[11px] font-semibold cursor-pointer transition"
            >
              <MapPin className="w-3 h-3" />
              <span>{mostrarSelectorPunto ? p.cerrarMapa : p.proponerPunto}</span>
            </button>
          </div>

          {mostrarSelectorPunto && (
            <div>
              <MapaPuntosExlibris
                modoSelector
                onClose={() => setMostrarSelectorPunto(false)}
                onSeleccionarPunto={(punto: PuntoExlibris) => {
                  const textoPunto = `${p.propongoPuntoPre} ${punto.nombre} (${punto.direccion}, CP ${punto.codigo_postal})${
                    punto.horario_orientativo ? ` · ${p.horarioPrefijo} ${punto.horario_orientativo}` : ''
                  }`
                  setNuevoMensaje(textoPunto)
                  setMostrarSelectorPunto(false)
                }}
              />
            </div>
          )}
        </>
      )}

      <form onSubmit={enviarMensaje} className="flex gap-2">
        <input
          type="text"
          maxLength={1000}
          value={nuevoMensaje}
          onChange={(e) => setNuevoMensaje(e.target.value)}
          placeholder={p.escribirMensajePlaceholder}
          className="flex-1 px-3 py-2 bg-white border border-stone-300 rounded-xl text-xs text-stone-800 placeholder:text-stone-400 focus:outline-none focus:border-emerald-600"
        />
        <button
          type="submit"
          disabled={enviandoMensaje || !nuevoMensaje.trim()}
          className="px-3.5 py-2 bg-emerald-700 hover:bg-emerald-800 text-white rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
        >
          <Send className="w-3.5 h-3.5" />
          <span>{p.enviar}</span>
        </button>
      </form>
    </div>
  )

  const renderActaFotos = (item: PrestamoItem) => (
    <div className="border-t border-stone-100 bg-stone-50/70 px-3.5 py-2.5">
      <p className="text-[10px] font-bold uppercase tracking-wider text-stone-400 mb-2 flex items-center gap-1.5">
        <ImageIcon className="w-3 h-3" />
        <span>{p.estadoFisicoTitulo}</span>
      </p>

      <div className="grid grid-cols-2 gap-2">
        <div className="bg-white border border-stone-200 rounded-xl p-2 flex items-center justify-between gap-2">
          {item.foto_entrega_url ? (
            <button
              type="button"
              onClick={() =>
                setFotoAmpliada({
                  url: item.foto_entrega_url!,
                  titulo: `${p.tituloFotoEntregaPre} ${item.titulo}`,
                })
              }
              className="flex items-center gap-2 text-left min-w-0 cursor-pointer group"
            >
              <img
                src={item.foto_entrega_url}
                alt={p.entregaTitulo}
                className="w-9 h-9 rounded-lg object-cover border border-stone-200 shrink-0 group-hover:opacity-90"
              />
              <div className="min-w-0">
                <p className="text-[11px] font-semibold text-stone-800 truncate">{p.entregaTitulo}</p>
                <p className="text-[10px] text-emerald-700">{p.verFoto}</p>
              </div>
            </button>
          ) : (
            <div className="min-w-0">
              <p className="text-[11px] font-semibold text-stone-700">{p.entregaTitulo}</p>
              <p className="text-[10px] text-stone-400">{p.sinFoto}</p>
            </div>
          )}

          {item.estado !== 'devuelto' && (
            <label className="px-2 py-1 bg-stone-100 hover:bg-stone-200 text-stone-700 rounded-lg text-[10px] font-semibold flex items-center gap-1 shrink-0 cursor-pointer">
              {subiendoFotoKey === `${item.id}-entrega` ? (
                <Loader2 className="w-3 h-3 animate-spin" />
              ) : (
                <Camera className="w-3 h-3" />
              )}
              <span>{item.foto_entrega_url ? p.cambiarFoto : p.subirFoto}</span>
              <input
                type="file"
                accept="image/*"
                capture="environment"
                className="hidden"
                disabled={subiendoFotoKey !== null}
                onChange={(e) => {
                  const file = e.target.files?.[0]
                  if (file) subirFotoEstado(item.id, 'entrega', file)
                  e.target.value = ''
                }}
              />
            </label>
          )}
        </div>

        <div className="bg-white border border-stone-200 rounded-xl p-2 flex items-center justify-between gap-2">
          {item.foto_devolucion_url ? (
            <button
              type="button"
              onClick={() =>
                setFotoAmpliada({
                  url: item.foto_devolucion_url!,
                  titulo: `${p.tituloFotoDevolucionPre} ${item.titulo}`,
                })
              }
              className="flex items-center gap-2 text-left min-w-0 cursor-pointer group"
            >
              <img
                src={item.foto_devolucion_url}
                alt={p.devolucionTitulo}
                className="w-9 h-9 rounded-lg object-cover border border-stone-200 shrink-0 group-hover:opacity-90"
              />
              <div className="min-w-0">
                <p className="text-[11px] font-semibold text-stone-800 truncate">{p.devolucionTitulo}</p>
                <p className="text-[10px] text-emerald-700">{p.verFoto}</p>
              </div>
            </button>
          ) : (
            <div className="min-w-0">
              <p className="text-[11px] font-semibold text-stone-700">{p.devolucionTitulo}</p>
              <p className="text-[10px] text-stone-400">{p.sinFoto}</p>
            </div>
          )}

          <label className="px-2 py-1 bg-stone-100 hover:bg-stone-200 text-stone-700 rounded-lg text-[10px] font-semibold flex items-center gap-1 shrink-0 cursor-pointer">
            {subiendoFotoKey === `${item.id}-devolucion` ? (
              <Loader2 className="w-3 h-3 animate-spin" />
            ) : (
              <Camera className="w-3 h-3" />
            )}
            <span>{item.foto_devolucion_url ? p.cambiarFoto : p.subirFoto}</span>
            <input
              type="file"
              accept="image/*"
              capture="environment"
              className="hidden"
              disabled={subiendoFotoKey !== null}
              onChange={(e) => {
                const file = e.target.files?.[0]
                if (file) subirFotoEstado(item.id, 'devolucion', file)
                e.target.value = ''
              }}
            />
          </label>
        </div>
      </div>
    </div>
  )

  if (cargando) {
    return (
      <div className="py-12 text-center text-xs text-stone-500">
        {p.cargandoMovimientos}
      </div>
    )
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h1 className="text-lg font-bold text-stone-900">{p.titulo}</h1>
          <p className="text-xs text-stone-500">
            {filtroVista === 'activos' ? p.subtituloActivos : p.subtituloHistorial}
          </p>
        </div>

        <div className="flex bg-stone-200/70 p-1 rounded-xl text-xs font-semibold shrink-0">
          <button
            type="button"
            onClick={() => setFiltroVista('activos')}
            className={`px-3 py-1.5 rounded-lg transition flex items-center gap-1.5 cursor-pointer ${
              filtroVista === 'activos'
                ? 'bg-white text-stone-900 shadow-2xs'
                : 'text-stone-600 hover:text-stone-900'
            }`}
          >
            <span>{p.enCurso}</span>
            {sinLeerActivos > 0 && (
              <span className="bg-red-600 text-white text-[10px] font-bold px-1.5 py-0.2 rounded-full">
                {sinLeerActivos}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => setFiltroVista('historial')}
            className={`px-3 py-1.5 rounded-lg transition flex items-center gap-1.5 cursor-pointer ${
              filtroVista === 'historial'
                ? 'bg-white text-stone-900 shadow-2xs'
                : 'text-stone-600 hover:text-stone-900'
            }`}
          >
            <span>{p.historial}</span>
            {sinLeerHistorial > 0 && (
              <span className="bg-red-600 text-white text-[10px] font-bold px-1.5 py-0.2 rounded-full">
                {sinLeerHistorial}
              </span>
            )}
          </button>
        </div>
      </div>

      {prestamosFiltrados.length === 0 ? (
        <div className="bg-white border border-dashed border-stone-300 rounded-2xl p-10 text-center">
          <BookOpen className="w-10 h-10 text-stone-300 mx-auto mb-3" />
          <h2 className="font-semibold text-stone-800 mb-1 text-sm">
            {filtroVista === 'activos' ? p.sinPrestamosTitulo : p.sinHistorialTitulo}
          </h2>
          <p className="text-xs text-stone-500 max-w-xs mx-auto">
            {p.sinPrestamosDesc}
          </p>
        </div>
      ) : filtroVista === 'historial' ? (
        /* VISTA COMPACTA MINIMIZADA PARA HISTORIAL */
        <div className="space-y-2">
          {prestamosFiltrados.map((item) => {
            const chatAbierto = chatAbiertoId === item.id
            const resenaAbierta = resenaAbiertaId === item.id
            const detallesAbiertos = Boolean(historialExpandidoIds[item.id])
            const resenaGuardada = item.isbn ? misResenas[item.isbn] : undefined
            const puedeValorar = item.estado === 'devuelto' && Boolean(item.isbn)
            const fechaCierre = formatearFechaCorta(
              item.fecha_devolucion_real || item.fecha_entrega || item.fecha_solicitud
            )

            return (
              <div
                key={item.id}
                className={`bg-white rounded-xl border overflow-hidden transition ${
                  item.sin_leer_count > 0 && !chatAbierto
                    ? 'border-emerald-400 ring-1 ring-emerald-200'
                    : 'border-stone-200/90'
                }`}
              >
                <div className="p-2.5 flex items-center gap-2.5">
                  <div className="w-10 h-14 bg-stone-100 rounded-lg overflow-hidden shrink-0 border border-stone-200/80">
                    <PortadaLibro
                      src={item.portada_url}
                      alt={item.titulo}
                      isbn={item.isbn}
                      compacto
                    />
                  </div>

                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="font-semibold text-stone-900 text-xs truncate">
                        {item.titulo}
                      </h3>
                      <span
                        className={`text-[10px] font-semibold px-2 py-0.5 rounded-full shrink-0 ${
                          item.estado === 'devuelto'
                            ? 'bg-stone-100 text-stone-700'
                            : 'bg-red-50 text-red-700'
                        }`}
                      >
                        {item.estado === 'devuelto'
                          ? p.estadoDevuelto
                          : item.estado === 'rechazado'
                          ? p.estadoRechazado
                          : p.estadoCancelado}
                      </span>
                    </div>

                    <p className="text-[11px] text-stone-500 truncate mt-0.5">
                      {item.es_propietario ? p.prestadoA : p.dePrefijo}{' '}
                      <strong className="text-stone-700 font-medium">
                        {item.otro_usuario_nombre}
                      </strong>
                      {item.club_nombre ? ` · ${item.club_nombre}` : ` · ${p.barrioEtiqueta}`}
                      {fechaCierre && ` · ${fechaCierre}`}
                    </p>

                    <div className="flex items-center gap-1.5 mt-1.5 flex-wrap">
                      <button
                        type="button"
                        onClick={() => {
                          setResenaAbiertaId(null)
                          setChatAbiertoId(chatAbierto ? null : item.id)
                        }}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold flex items-center gap-1 transition cursor-pointer ${
                          chatAbierto
                            ? 'bg-stone-900 text-white'
                            : item.sin_leer_count > 0
                            ? 'bg-emerald-50 text-emerald-900 border border-emerald-300'
                            : 'bg-stone-100 hover:bg-stone-200 text-stone-700'
                        }`}
                      >
                        <MessageCircle className="w-3 h-3" />
                        <span>{chatAbierto ? p.cerrarCorto : p.chatCorto}</span>
                        {!chatAbierto && item.sin_leer_count > 0 && (
                          <span className="bg-red-600 text-white text-[9px] font-bold px-1 rounded-full">
                            {item.sin_leer_count}
                          </span>
                        )}
                      </button>

                      {puedeValorar && (
                        <button
                          type="button"
                          onClick={() => abrirPanelResena(item)}
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold flex items-center gap-1 border transition cursor-pointer ${
                            resenaAbierta
                              ? 'bg-amber-600 text-white border-amber-600'
                              : resenaGuardada
                              ? 'bg-amber-50 text-amber-900 border-amber-200 hover:bg-amber-100'
                              : 'bg-white text-stone-700 border-stone-200 hover:bg-stone-50'
                          }`}
                        >
                          <Star
                            className={`w-3 h-3 ${
                              resenaAbierta
                                ? 'fill-white text-white'
                                : resenaGuardada
                                ? 'fill-amber-400 text-amber-400'
                                : 'text-amber-500'
                            }`}
                          />
                          <span>
                            {resenaGuardada
                              ? `${p.tuNotaPrefijo} ${resenaGuardada.puntuacion}/5`
                              : p.valorar}
                          </span>
                        </button>
                      )}

                      {item.estado === 'devuelto' && (
                        <button
                          type="button"
                          onClick={() =>
                            setHistorialExpandidoIds((prev) => ({
                              ...prev,
                              [item.id]: !prev[item.id],
                            }))
                          }
                          className="ml-auto px-2 py-1 text-[11px] font-medium text-stone-500 hover:text-stone-800 rounded-lg hover:bg-stone-100 flex items-center gap-0.5 cursor-pointer"
                        >
                          <span>{p.fotos}</span>
                          {detallesAbiertos ? (
                            <ChevronUp className="w-3.5 h-3.5" />
                          ) : (
                            <ChevronDown className="w-3.5 h-3.5" />
                          )}
                        </button>
                      )}
                    </div>
                  </div>
                </div>

                {resenaAbierta && puedeValorar && (
                  <form
                    onSubmit={(e) => guardarValoracionHistorial(e, item)}
                    className="border-t border-amber-100 bg-amber-50/50 p-3 space-y-2.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <p className="text-[11px] font-bold text-stone-800">
                          {p.valoraPrefijo} &ldquo;{item.titulo}&rdquo;
                        </p>
                        <p className="text-[10px] text-stone-500">
                          {p.visibilidadResena}
                        </p>
                      </div>
                      <div className="flex items-center gap-0.5 shrink-0">
                        {[1, 2, 3, 4, 5].map((estrella) => (
                          <button
                            key={estrella}
                            type="button"
                            onClick={() => setPuntuacionDraft(estrella)}
                            className="p-0.5 cursor-pointer transition-transform hover:scale-110"
                          >
                            <Star
                              className={`w-4 h-4 ${
                                estrella <= puntuacionDraft
                                  ? 'fill-amber-400 text-amber-400'
                                  : 'text-stone-300'
                              }`}
                            />
                          </button>
                        ))}
                      </div>
                    </div>

                    <textarea
                      rows={2}
                      maxLength={500}
                      value={comentarioDraft}
                      onChange={(e) => setComentarioDraft(e.target.value)}
                      placeholder={p.comentarioPlaceholder}
                      className="w-full px-3 py-2 bg-white border border-stone-200 rounded-xl text-xs text-stone-800 placeholder:text-stone-400 focus:outline-none focus:border-amber-500 resize-none"
                    />

                    <div className="flex justify-end gap-1.5">
                      <button
                        type="button"
                        onClick={() => setResenaAbiertaId(null)}
                        className="px-2.5 py-1 bg-white border border-stone-200 text-stone-600 rounded-lg text-[11px] font-medium cursor-pointer"
                      >
                        {p.cancelar}
                      </button>
                      <button
                        type="submit"
                        disabled={guardandoResena}
                        className="px-3 py-1 bg-amber-600 hover:bg-amber-700 text-white rounded-lg text-[11px] font-semibold cursor-pointer disabled:opacity-50"
                      >
                        {guardandoResena ? p.guardandoResena : p.publicarValoracion}
                      </button>
                    </div>
                  </form>
                )}

                {detallesAbiertos && renderActaFotos(item)}
                {chatAbierto && renderBloqueChat(item)}
              </div>
            )
          })}
        </div>
      ) : (
        /* VISTA DETALLADA PARA PRÉSTAMOS EN CURSO */
        <div className="space-y-3.5">
          {prestamosFiltrados.map((item) => {
            const chatAbierto = chatAbiertoId === item.id
            const estaProcesando = procesandoId === item.id
            const mostrarActaFotos =
              item.estado === 'activo' ||
              item.estado === 'en_curso' ||
              Boolean(item.foto_entrega_url) ||
              Boolean(item.foto_devolucion_url)

            return (
              <div
                key={item.id}
                className={`bg-white rounded-2xl border shadow-2xs overflow-hidden transition ${
                  item.sin_leer_count > 0 && !chatAbierto
                    ? 'border-emerald-400 ring-1 ring-emerald-200'
                    : 'border-stone-200'
                }`}
              >
                <div className="p-4 flex gap-3.5">
                  <div className="w-16 aspect-[2/3] bg-stone-100 rounded-lg overflow-hidden shrink-0 border border-stone-200">
                    <PortadaLibro
                      src={item.portada_url}
                      alt={item.titulo}
                      isbn={item.isbn}
                      compacto
                    />
                  </div>

                  <div className="flex-1 min-w-0 space-y-1.5">
                    <div className="flex items-start justify-between gap-2">
                      <span
                        className={`inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-full ${
                          item.es_propietario
                            ? 'bg-amber-100/80 text-amber-900'
                            : 'bg-sky-100/80 text-sky-900'
                        }`}
                      >
                        {item.es_propietario ? (
                          <>
                            <ArrowUpRight className="w-3 h-3" />
                            <span>
                              {p.prestasA} {item.otro_usuario_nombre}
                            </span>
                          </>
                        ) : (
                          <>
                            <ArrowDownLeft className="w-3 h-3" />
                            <span>
                              {p.pidesA} {item.otro_usuario_nombre}
                            </span>
                          </>
                        )}
                      </span>

                      <span
                        className={`text-[10px] font-semibold px-2 py-0.5 rounded-full shrink-0 ${
                          item.estado === 'solicitado'
                            ? 'bg-amber-100 text-amber-800'
                            : 'bg-emerald-100 text-emerald-800'
                        }`}
                      >
                        {item.estado === 'solicitado' ? p.estadoSolicitado : p.estadoEnPrestamo}
                      </span>
                    </div>

                    <h3 className="font-bold text-stone-900 text-sm leading-snug line-clamp-1">
                      {item.titulo}
                    </h3>
                    <p className="text-xs text-stone-500 line-clamp-1">{item.autor}</p>

                    {item.club_nombre && (
                      <p className="text-[11px] text-stone-400">
                        {p.clubPrefijo} <strong className="text-stone-600">{item.club_nombre}</strong>
                      </p>
                    )}

                    <div className="pt-1.5 flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setChatAbiertoId(chatAbierto ? null : item.id)}
                        className={`relative px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer ${
                          chatAbierto
                            ? 'bg-stone-900 text-white'
                            : item.sin_leer_count > 0
                            ? 'bg-emerald-50 hover:bg-emerald-100 text-emerald-900 border border-emerald-300'
                            : 'bg-stone-100 hover:bg-stone-200 text-stone-800'
                        }`}
                      >
                        <MessageCircle className="w-3.5 h-3.5" />
                        <span>{chatAbierto ? p.cerrarChat : p.chatQuedadaNovela}</span>
                        {!chatAbierto && item.sin_leer_count > 0 && (
                          <span className="ml-0.5 bg-red-600 text-white text-[10px] font-bold min-w-[18px] h-[18px] px-1 rounded-full flex items-center justify-center shadow-2xs">
                            {item.sin_leer_count}
                          </span>
                        )}
                      </button>

                      {item.es_propietario && item.estado === 'solicitado' && (
                        <>
                          <button
                            type="button"
                            onClick={() => aceptarPrestamo(item)}
                            disabled={estaProcesando}
                            className="px-3 py-1.5 bg-emerald-700 hover:bg-emerald-800 text-white rounded-lg text-xs font-semibold flex items-center gap-1 cursor-pointer"
                          >
                            <Check className="w-3.5 h-3.5" />
                            <span>{p.aceptar}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => rechazarOCancelar(item, 'rechazado')}
                            disabled={estaProcesando}
                            className="px-2.5 py-1.5 bg-red-50 hover:bg-red-100 text-red-700 border border-red-200 rounded-lg text-xs font-semibold flex items-center gap-1 cursor-pointer"
                          >
                            <X className="w-3.5 h-3.5" />
                            <span>{p.rechazar}</span>
                          </button>
                        </>
                      )}

                      {!item.es_propietario && item.estado === 'solicitado' && (
                        <button
                          type="button"
                          onClick={() => rechazarOCancelar(item, 'cancelado')}
                          disabled={estaProcesando}
                          className="px-2.5 py-1.5 text-stone-500 hover:text-red-700 hover:bg-red-50 rounded-lg text-xs font-medium flex items-center gap-1 cursor-pointer"
                        >
                          <Clock className="w-3.5 h-3.5" />
                          <span>{p.cancelarSolicitud}</span>
                        </button>
                      )}

                      {item.es_propietario &&
                        (item.estado === 'activo' || item.estado === 'en_curso') && (
                          <button
                            type="button"
                            onClick={() => marcarDevuelto(item)}
                            disabled={estaProcesando}
                            className="px-3 py-1.5 bg-blue-700 hover:bg-blue-800 text-white rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                            <span>{p.marcarComoDevuelto}</span>
                          </button>
                        )}

                      {!item.es_propietario &&
                        (item.estado === 'activo' || item.estado === 'en_curso') && (
                          <button
                            type="button"
                            onClick={() => avisarDevolucionAlDueno(item)}
                            disabled={estaProcesando || Boolean(avisosEnviados[item.id])}
                            className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer ${
                              avisosEnviados[item.id]
                                ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                : 'bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-200'
                            }`}
                          >
                            {avisosEnviados[item.id] ? (
                              <>
                                <Check className="w-3.5 h-3.5" />
                                <span>{p.avisoEnviado}</span>
                              </>
                            ) : (
                              <>
                                <BellRing className="w-3.5 h-3.5" />
                                <span>{p.avisarDevolucion}</span>
                              </>
                            )}
                          </button>
                        )}
                    </div>
                  </div>
                </div>

                {mostrarActaFotos && renderActaFotos(item)}
                {chatAbierto && renderBloqueChat(item)}
              </div>
            )
          })}
        </div>
      )}

      {fotoAmpliada && (
        <div
          className="fixed inset-0 z-50 bg-black/85 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setFotoAmpliada(null)}
        >
          <div
            className="max-w-lg w-full bg-stone-900 rounded-2xl overflow-hidden shadow-2xl border border-stone-700"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3 flex items-center justify-between border-b border-stone-800">
              <p className="text-xs font-semibold text-stone-200 truncate">
                {fotoAmpliada.titulo}
              </p>
              <button
                type="button"
                onClick={() => setFotoAmpliada(null)}
                className="p-1 text-stone-400 hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="bg-black flex items-center justify-center max-h-[75vh]">
              <img
                src={fotoAmpliada.url}
                alt={fotoAmpliada.titulo}
                className="max-h-[75vh] w-auto object-contain"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  )
}