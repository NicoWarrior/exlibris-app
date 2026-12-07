'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  Award,
  Bookmark,
  Check,
  Edit3,
  Eye,
  ImagePlus,
  Save,
  Send,
  Trash2,
  Users,
  X,
} from 'lucide-react'
import { createClient } from '@/utils/supabase/client'
import { enviarNotificacionPush } from '@/utils/notificaciones'
import { useIdioma } from '@/context/IdiomaContext'
import PortadaLibro from '@/components/PortadaLibro'

export interface EjemplarClubModal {
  id: string
  isbn: string
  estado: string
  propietario_id: string
  propietario_nombre: string
  club_id: string | null
  club_nombre: string | null
}

export interface LibroDetalle {
  ejemplarId?: string
  propietarioId?: string
  clubId?: string | null
  clubNombre?: string | null
  visible_local?: boolean
  visible_amigos?: boolean
  estado?: string
  propietarioNombre?: string
  esPropio?: boolean
  isbn: string
  titulo: string
  autor: string
  portada_url: string
  genero?: string | null
  sinopsis?: string | null
  premios?: string | null
  ejemplaresClub?: EjemplarClubModal[]
}

interface ClubCompartible {
  id: string
  nombre: string
}

interface LibroModalProps {
  libro: LibroDetalle | null
  onClose: () => void
  onActualizado: () => void
}

const ESTADOS_EJEMPLAR = ['disponible', 'prestado', 'no_disponible'] as const
const BUCKET_PORTADAS = 'portadas'
const MAX_BYTES_PORTADA = 5 * 1024 * 1024

export default function LibroModal({
  libro,
  onClose,
  onActualizado,
}: LibroModalProps) {
  const { t, idioma } = useIdioma()
  const esEuskera = idioma === 'eu'
  const supabase = useMemo(() => createClient(), [])

  const [editando, setEditando] = useState(false)
  const [titulo, setTitulo] = useState('')
  const [autor, setAutor] = useState('')
  const [genero, setGenero] = useState('')
  const [sinopsis, setSinopsis] = useState('')
  const [premios, setPremios] = useState('')
  const [portadaUrlActual, setPortadaUrlActual] = useState('')
  const [archivoPortada, setArchivoPortada] = useState<File | null>(null)
  const [previewPortadaLocal, setPreviewPortadaLocal] = useState<string | null>(null)
  const [estado, setEstado] = useState('disponible')
  const [visibleLocal, setVisibleLocal] = useState(false)
  const [visibleAmigos, setVisibleAmigos] = useState(false)

  const [clubesUsuario, setClubesUsuario] = useState<ClubCompartible[]>([])
  const [clubesCompartidosIds, setClubesCompartidosIds] = useState<Set<string>>(new Set())
  const [clubesOriginalesIds, setClubesOriginalesIds] = useState<Set<string>>(new Set())
  const [cargandoClubes, setCargandoClubes] = useState(false)

  const [ejemplarSeleccionadoId, setEjemplarSeleccionadoId] = useState<string | null>(null)
  const [guardando, setGuardando] = useState(false)
  const [cambiandoEstadoRapido, setCambiandoEstadoRapido] = useState(false)
  const [solicitando, setSolicitando] = useState(false)
  const [guardandoDeseo, setGuardandoDeseo] = useState(false)
  const [enDeseos, setEnDeseos] = useState(false)
  const [mensajeFeedback, setMensajeFeedback] = useState<{
    tipo: 'ok' | 'error'
    texto: string
  } | null>(null)

  const inputPortadaRef = useRef<HTMLInputElement | null>(null)

  useEffect(() => {
    return () => {
      if (previewPortadaLocal) {
        URL.revokeObjectURL(previewPortadaLocal)
      }
    }
  }, [previewPortadaLocal])

  const limpiarSeleccionPortada = useCallback(() => {
    setArchivoPortada(null)
    setPreviewPortadaLocal((prev) => {
      if (prev) URL.revokeObjectURL(prev)
      return null
    })
    if (inputPortadaRef.current) {
      inputPortadaRef.current.value = ''
    }
  }, [])

  useEffect(() => {
    limpiarSeleccionPortada()

    if (!libro) {
      setClubesUsuario([])
      setClubesCompartidosIds(new Set())
      setClubesOriginalesIds(new Set())
      return
    }

    setEditando(false)
    setMensajeFeedback(null)
    setTitulo(libro.titulo || '')
    setAutor(libro.autor || '')
    setGenero(libro.genero || '')
    setSinopsis(libro.sinopsis || '')
    setPremios(libro.premios || '')
    setPortadaUrlActual(libro.portada_url || '')
    setEstado(libro.estado || 'disponible')
    setVisibleLocal(Boolean(libro.visible_local))
    setVisibleAmigos(Boolean(libro.visible_amigos))

    const candidatos = libro.ejemplaresClub || []
    const libre = candidatos.find((e) => e.estado === 'disponible') || candidatos[0]
    setEjemplarSeleccionadoId(libre?.id || libro.ejemplarId || null)

    let activo = true
    const cargarEstadoInicial = async () => {
      const {
        data: { user },
      } = await supabase.auth.getUser()
      if (!user || !activo) return

      const promesas: Promise<void>[] = []

      if (libro.isbn) {
        promesas.push(
          (async () => {
            const { data } = await supabase
              .from('lista_deseos')
              .select('id')
              .eq('usuario_id', user.id)
              .eq('isbn', libro.isbn)
              .maybeSingle()
            if (activo) setEnDeseos(Boolean(data))
          })()
        )
      }

      if (libro.esPropio && libro.ejemplarId) {
        setCargandoClubes(true)
        promesas.push(
          (async () => {
            try {
              const [{ data: membresias }, { data: vinculos }] = await Promise.all([
                supabase
                  .from('miembros_club')
                  .select('club_id, clubes(id, nombre)')
                  .eq('usuario_id', user.id),
                supabase
                  .from('ejemplares_club')
                  .select('club_id')
                  .eq('ejemplar_id', libro.ejemplarId!),
              ])

              if (!activo) return

              const lista: ClubCompartible[] = []
              const vistos = new Set<string>()
              ;(membresias || []).forEach((m) => {
                const clubObj = Array.isArray(m.clubes) ? m.clubes[0] : m.clubes
                const cid = clubObj?.id || m.club_id
                if (!cid || vistos.has(cid)) return
                vistos.add(cid)
                lista.push({
                  id: cid,
                  nombre: clubObj?.nombre || (esEuskera ? 'Kluba' : 'Club'),
                })
              })

              const compartidosSet = new Set(
                (vinculos || [])
                  .map((v) => v.club_id)
                  .filter((id): id is string => Boolean(id))
              )

              setClubesUsuario(lista)
              setClubesCompartidosIds(new Set(compartidosSet))
              setClubesOriginalesIds(new Set(compartidosSet))
            } finally {
              if (activo) setCargandoClubes(false)
            }
          })()
        )
      } else {
        setClubesUsuario([])
        setClubesCompartidosIds(new Set())
        setClubesOriginalesIds(new Set())
      }

      await Promise.all(promesas)
    }

    cargarEstadoInicial()
    return () => {
      activo = false
    }
  }, [libro, supabase, esEuskera, limpiarSeleccionPortada])

  useEffect(() => {
    if (!libro) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [libro, onClose])

  if (!libro) return null

  const esPropio = Boolean(libro.esPropio && libro.ejemplarId)
  const ejemplaresClub = libro.ejemplaresClub || []
  const ejemplarActivoClub =
    ejemplaresClub.find((e) => e.id === ejemplarSeleccionadoId) || ejemplaresClub[0] || null

  const puedeSolicitarPrestamo =
    !esPropio &&
    (ejemplarActivoClub
      ? ejemplarActivoClub.estado === 'disponible'
      : Boolean(libro.ejemplarId) && (libro.estado || 'disponible') === 'disponible')

  const etiquetaEstado = (val: string) =>
    val === 'disponible'
      ? t.estanteria.estadoDisponible
      : val === 'prestado'
      ? t.estanteria.estadoPrestado
      : t.estanteria.estadoNoDisponible

  const handleSeleccionarFotoPortada = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return

    if (!file.type.startsWith('image/')) {
      setMensajeFeedback({
        tipo: 'error',
        texto: esEuskera
          ? 'Hautatu irudi-fitxategi bat (JPG, PNG, WebP...).'
          : 'Selecciona un archivo de imagen válido (JPG, PNG, WebP...).',
      })
      e.target.value = ''
      return
    }

    if (file.size > MAX_BYTES_PORTADA) {
      setMensajeFeedback({
        tipo: 'error',
        texto: esEuskera
          ? 'Irudiak 5 MB baino gutxiago izan behar ditu.'
          : 'La imagen debe pesar menos de 5 MB.',
      })
      e.target.value = ''
      return
    }

    setMensajeFeedback(null)
    setPreviewPortadaLocal((prev) => {
      if (prev) URL.revokeObjectURL(prev)
      return URL.createObjectURL(file)
    })
    setArchivoPortada(file)
  }

  const subirPortadaStorage = async (isbn: string, userId: string, file: File) => {
    const extRaw = file.name.split('.').pop()?.toLowerCase() || ''
    const ext = ['jpg', 'jpeg', 'png', 'webp'].includes(extRaw)
      ? extRaw
      : file.type.split('/')[1]?.replace('jpeg', 'jpg') || 'jpg'
    const ruta = `${userId}/${isbn}-${Date.now()}.${ext}`

    const { error: uploadError } = await supabase.storage
      .from(BUCKET_PORTADAS)
      .upload(ruta, file, {
        cacheControl: '3600',
        upsert: true,
        contentType: file.type || `image/${ext}`,
      })

    if (uploadError) throw uploadError

    const {
      data: { publicUrl },
    } = supabase.storage.from(BUCKET_PORTADAS).getPublicUrl(ruta)

    return publicUrl
  }

  const handleCambioEstadoRapido = async (nuevoEstado: string) => {
    if (!libro.ejemplarId || nuevoEstado === estado || cambiandoEstadoRapido || guardando) {
      return
    }
    const estadoAnterior = estado
    setEstado(nuevoEstado)
    setCambiandoEstadoRapido(true)
    setMensajeFeedback(null)

    try {
      const { error } = await supabase
        .from('ejemplares')
        .update({ estado: nuevoEstado })
        .eq('id', libro.ejemplarId)

      if (error) throw error

      setMensajeFeedback({
        tipo: 'ok',
        texto: esEuskera
          ? `Egoera eguneratuta: ${etiquetaEstado(nuevoEstado)}.`
          : `Estado actualizado a ${etiquetaEstado(nuevoEstado)}.`,
      })
      onActualizado()
    } catch {
      setEstado(estadoAnterior)
      setMensajeFeedback({
        tipo: 'error',
        texto: esEuskera
          ? 'Ezin izan da egoera aldatu.'
          : 'No se pudo actualizar el estado.',
      })
    } finally {
      setCambiandoEstadoRapido(false)
    }
  }

  const toggleClubCompartido = (clubId: string) => {
    setClubesCompartidosIds((prev) => {
      const next = new Set(prev)
      if (next.has(clubId)) next.delete(clubId)
      else next.add(clubId)
      return next
    })
  }

  const sincronizarClubesEjemplar = async (ejemplarId: string) => {
    const paraAnadir = Array.from(clubesCompartidosIds).filter(
      (cid) => !clubesOriginalesIds.has(cid)
    )
    const paraQuitar = Array.from(clubesOriginalesIds).filter(
      (cid) => !clubesCompartidosIds.has(cid)
    )

    if (paraAnadir.length > 0) {
      const filas = paraAnadir.map((clubId) => ({
        ejemplar_id: ejemplarId,
        club_id: clubId,
      }))
      const { error } = await supabase.from('ejemplares_club').insert(filas)
      if (error) throw error
    }

    if (paraQuitar.length > 0) {
      const { error } = await supabase
        .from('ejemplares_club')
        .delete()
        .eq('ejemplar_id', ejemplarId)
        .in('club_id', paraQuitar)
      if (error) throw error
    }

    setClubesOriginalesIds(new Set(clubesCompartidosIds))
  }

  const handleCancelarEdicion = () => {
    limpiarSeleccionPortada()
    setTitulo(libro.titulo || '')
    setAutor(libro.autor || '')
    setGenero(libro.genero || '')
    setSinopsis(libro.sinopsis || '')
    setPremios(libro.premios || '')
    setPortadaUrlActual(libro.portada_url || '')
    setEstado(libro.estado || 'disponible')
    setVisibleLocal(Boolean(libro.visible_local))
    setVisibleAmigos(Boolean(libro.visible_amigos))
    setClubesCompartidosIds(new Set(clubesOriginalesIds))
    setMensajeFeedback(null)
    setEditando(false)
  }

  const handleGuardarCambios = async () => {
    if (!libro.ejemplarId || guardando) return
    setGuardando(true)
    setMensajeFeedback(null)

    try {
      let nuevaPortadaUrl = portadaUrlActual
      if (archivoPortada) {
        const {
          data: { user },
        } = await supabase.auth.getUser()
        if (!user) throw new Error('Sin sesión activa')
        nuevaPortadaUrl = await subirPortadaStorage(libro.isbn, user.id, archivoPortada)
      }

      const [{ error: catError }, { error: ejError }] = await Promise.all([
        supabase
          .from('libros_catalogo')
          .update({
            titulo: titulo.trim() || libro.titulo,
            autor: autor.trim() || libro.autor,
            genero: genero.trim() || null,
            sinopsis: sinopsis.trim() || null,
            premios: premios.trim() || null,
            portada_url: nuevaPortadaUrl,
          })
          .eq('isbn', libro.isbn),
        supabase
          .from('ejemplares')
          .update({
            estado,
            visible_local: visibleLocal,
            visible_amigos: visibleAmigos,
          })
          .eq('id', libro.ejemplarId),
      ])

      if (catError || ejError) {
        throw catError || ejError
      }

      await sincronizarClubesEjemplar(libro.ejemplarId)

      setPortadaUrlActual(nuevaPortadaUrl)
      limpiarSeleccionPortada()
      setEditando(false)
      setMensajeFeedback({
        tipo: 'ok',
        texto: esEuskera ? 'Aldaketak gorde dira.' : 'Cambios guardados.',
      })
      onActualizado()
    } catch {
      setMensajeFeedback({
        tipo: 'error',
        texto: esEuskera
          ? 'Ezin izan dira aldaketak gorde.'
          : 'No se pudieron guardar los cambios.',
      })
    } finally {
      setGuardando(false)
    }
  }

  const handleEliminarEjemplar = async () => {
    if (!libro.ejemplarId || guardando) return
    const confirmar = window.confirm(
      esEuskera
        ? 'Ziur zaude ale hau zure apalategitik kendu nahi duzula?'
        : '¿Seguro que quieres quitar este ejemplar de tu estantería?'
    )
    if (!confirmar) return

    setGuardando(true)
    setMensajeFeedback(null)
    try {
      const { error } = await supabase
        .from('ejemplares')
        .delete()
        .eq('id', libro.ejemplarId)
      if (error) throw error
      onActualizado()
      onClose()
    } catch {
      setMensajeFeedback({
        tipo: 'error',
        texto: esEuskera
          ? 'Ezin izan da alea ezabatu.'
          : 'No se pudo eliminar el ejemplar.',
      })
      setGuardando(false)
    }
  }

  const handleSolicitarPrestamo = async () => {
    if (solicitando) return

    const {
      data: { user },
    } = await supabase.auth.getUser()
    if (!user) return

    let propietarioId = ejemplarActivoClub?.propietario_id || null
    const ejemplarId = ejemplarActivoClub?.id || libro.ejemplarId || null
    const clubId = ejemplarActivoClub?.club_id || null

    if (!ejemplarId) return

    if (!propietarioId) {
      const { data: ejRow } = await supabase
        .from('ejemplares')
        .select('propietario_id')
        .eq('id', ejemplarId)
        .maybeSingle()
      propietarioId = ejRow?.propietario_id || null
    }

    if (!propietarioId) return

    setSolicitando(true)
    setMensajeFeedback(null)

    try {
      const { error } = await supabase.from('prestamos').insert({
        ejemplar_id: ejemplarId,
        propietario_id: propietarioId,
        lector_id: user.id,
        club_id: clubId,
        estado: 'solicitado',
      })

      if (error) throw error

      enviarNotificacionPush({
        destinatarioId: propietarioId,
        titulo: t.estanteria.notificacionNuevaSolicitudTitulo,
        cuerpo: `${t.estanteria.notificacionNuevaSolicitudCuerpo} "${titulo || libro.titulo}"`,
        url: '/',
      })

      setMensajeFeedback({
        tipo: 'ok',
        texto: esEuskera
          ? 'Mailegu-eskaera bidali da.'
          : 'Solicitud de préstamo enviada.',
      })
      onActualizado()
    } catch {
      setMensajeFeedback({
        tipo: 'error',
        texto: esEuskera
          ? 'Ezin izan da eskaera bidali.'
          : 'No se pudo enviar la solicitud.',
      })
    } finally {
      setSolicitando(false)
    }
  }

  const handleGuardarEnDeseos = async () => {
    if (guardandoDeseo || enDeseos || !libro.isbn) return

    const {
      data: { user },
    } = await supabase.auth.getUser()
    if (!user) return

    setGuardandoDeseo(true)
    setMensajeFeedback(null)

    try {
      const { error } = await supabase.from('lista_deseos').insert({
        usuario_id: user.id,
        ejemplar_id: ejemplarActivoClub?.id || libro.ejemplarId || null,
        club_id: ejemplarActivoClub?.club_id || null,
        isbn: libro.isbn,
        titulo: titulo || libro.titulo,
        autor: autor || libro.autor,
        portada_url: portadaUrlActual || '',
        propietario_nombre:
          ejemplarActivoClub?.propietario_nombre || libro.propietarioNombre || null,
      })

      if (error) throw error

      setEnDeseos(true)
      setMensajeFeedback({
        tipo: 'ok',
        texto: esEuskera ? 'Zerrendan gordeta.' : 'Guardado en Me lo apunto.',
      })
      onActualizado()
    } catch {
      setMensajeFeedback({
        tipo: 'error',
        texto: esEuskera
          ? 'Ezin izan da zerrendan gorde.'
          : 'No se pudo guardar en la lista.',
      })
    } finally {
      setGuardandoDeseo(false)
    }
  }

  const portadaMostrada = previewPortadaLocal || portadaUrlActual

  return (
    <div
      className="fixed inset-0 z-50 bg-stone-950/65 backdrop-blur-xs flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg max-h-[88vh] overflow-y-auto bg-white rounded-3xl p-5 sm:p-6 shadow-2xl border border-stone-200 text-stone-900"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 pb-4 border-b border-stone-100">
          <div className="flex items-center gap-2 min-w-0">
            <span className="text-[11px] font-mono text-stone-400 truncate">
              ISBN {libro.isbn}
            </span>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {esPropio && !editando && (
              <button
                type="button"
                onClick={() => setEditando(true)}
                className="px-2.5 py-1.5 rounded-xl text-xs font-medium text-stone-700 hover:bg-stone-100 inline-flex items-center gap-1 cursor-pointer"
              >
                <Edit3 className="w-3.5 h-3.5 text-emerald-700" />
                <span>{esEuskera ? 'Editatu' : 'Editar'}</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label={esEuskera ? 'Itxi' : 'Cerrar'}
              className="p-1.5 rounded-xl text-stone-500 hover:bg-stone-100 transition cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Cabecera: portada + título / autor / género */}
        <div className="flex gap-4 mt-4">
          <div className="w-24 h-36 rounded-xl overflow-hidden bg-stone-100 border border-stone-200 shrink-0">
            <PortadaLibro
              src={portadaMostrada}
              alt={titulo || libro.titulo}
              isbn={libro.isbn}
            />
          </div>

          <div className="flex-1 min-w-0 space-y-2">
            {editando ? (
              <>
                <input
                  type="text"
                  value={titulo}
                  onChange={(e) => setTitulo(e.target.value)}
                  className="w-full px-3 py-1.5 border border-stone-300 rounded-xl text-xs font-semibold"
                />
                <input
                  type="text"
                  value={autor}
                  onChange={(e) => setAutor(e.target.value)}
                  className="w-full px-3 py-1.5 border border-stone-300 rounded-xl text-xs"
                />
                <input
                  type="text"
                  value={genero}
                  onChange={(e) => setGenero(e.target.value)}
                  placeholder={esEuskera ? 'Generoa' : 'Género'}
                  className="w-full px-3 py-1.5 border border-stone-300 rounded-xl text-xs"
                />
              </>
            ) : (
              <>
                <h2 className="text-base font-bold text-stone-900 leading-snug">
                  {titulo || libro.titulo}
                </h2>
                <p className="text-xs text-stone-600">{autor || libro.autor}</p>

                <div className="flex items-center gap-1.5 flex-wrap pt-1">
                  {(genero || libro.genero) && (
                    <span className="text-[11px] font-medium bg-stone-100 text-stone-700 px-2.5 py-0.5 rounded-full">
                      {genero || libro.genero}
                    </span>
                  )}

                  {esPropio && (
                    <span
                      className={`text-[11px] font-semibold px-2.5 py-0.5 rounded-full ${
                        estado === 'disponible'
                          ? 'bg-emerald-100 text-emerald-800'
                          : estado === 'prestado'
                          ? 'bg-blue-100 text-blue-800'
                          : 'bg-amber-100 text-amber-800'
                      }`}
                    >
                      {etiquetaEstado(estado)}
                    </span>
                  )}
                </div>
              </>
            )}
          </div>
        </div>

        {/* Subir / cambiar foto de portada al editar */}
        {esPropio && editando && (
          <div className="mt-3 bg-stone-50 border border-stone-200/90 rounded-2xl p-3 flex items-center justify-between gap-2 flex-wrap">
            <input
              ref={inputPortadaRef}
              type="file"
              accept="image/*"
              capture="environment"
              onChange={handleSeleccionarFotoPortada}
              className="hidden"
            />

            <div className="min-w-0">
              <p className="text-xs font-semibold text-stone-800">
                {esEuskera ? 'Azalaren argazkia' : 'Foto de portada'}
              </p>
              <p className="text-[11px] text-stone-500 truncate">
                {archivoPortada
                  ? archivoPortada.name
                  : esEuskera
                  ? 'Atera argazkia edo hautatu irudia'
                  : 'Haz foto o elige imagen'}
              </p>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              {archivoPortada && (
                <button
                  type="button"
                  onClick={limpiarSeleccionPortada}
                  className="px-2.5 py-1.5 rounded-xl text-[11px] font-medium text-stone-600 hover:bg-stone-200/70 cursor-pointer"
                >
                  {esEuskera ? 'Desegin' : 'Deshacer'}
                </button>
              )}
              <button
                type="button"
                onClick={() => inputPortadaRef.current?.click()}
                className="px-3 py-1.5 rounded-xl text-xs font-semibold bg-white hover:bg-stone-100 text-stone-800 border border-stone-300 inline-flex items-center gap-1.5 cursor-pointer"
              >
                <ImagePlus className="w-3.5 h-3.5 text-emerald-700" />
                <span>{esEuskera ? 'Argazkia' : 'Subir foto'}</span>
              </button>
            </div>
          </div>
        )}

        {/* Selector rápido de estado del ejemplar propio (fuera del modo edición) */}
        {esPropio && !editando && (
          <div className="mt-4 bg-stone-50 border border-stone-200/80 rounded-2xl p-3 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-stone-800">
                {esEuskera ? 'Alearen egoera' : 'Estado del ejemplar'}
              </span>
              {cambiandoEstadoRapido && (
                <span className="text-[10px] text-stone-400">
                  {esEuskera ? 'Gordetzen...' : 'Actualizando...'}
                </span>
              )}
            </div>

            <div className="grid grid-cols-3 gap-1.5">
              {ESTADOS_EJEMPLAR.map((opcion) => {
                const activo = estado === opcion
                const claseActiva =
                  opcion === 'disponible'
                    ? 'bg-emerald-700 text-white border-emerald-700'
                    : opcion === 'prestado'
                    ? 'bg-blue-700 text-white border-blue-700'
                    : 'bg-amber-600 text-white border-amber-600'

                return (
                  <button
                    key={opcion}
                    type="button"
                    disabled={cambiandoEstadoRapido || guardando}
                    onClick={() => handleCambioEstadoRapido(opcion)}
                    className={`py-1.5 px-2 rounded-xl text-[11px] font-semibold border transition cursor-pointer disabled:opacity-60 truncate ${
                      activo
                        ? `${claseActiva} shadow-2xs`
                        : 'bg-white text-stone-700 border-stone-200 hover:bg-stone-100'
                    }`}
                  >
                    {etiquetaEstado(opcion)}
                  </button>
                )
              })}
            </div>
          </div>
        )}

        {/* Ejemplares disponibles o presentes en tus clubes (vista de lector) */}
        {!esPropio && ejemplaresClub.length > 0 && (
          <div className="mt-4 bg-emerald-50/70 border border-emerald-200/80 rounded-2xl p-3.5 space-y-2">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-emerald-900">
              <Users className="w-3.5 h-3.5 text-emerald-700" />
              <span>
                {esEuskera ? 'Zure klubetako aleak' : 'Ejemplares en tus clubes'}
              </span>
            </div>

            <div className="space-y-1.5">
              {ejemplaresClub.map((ej) => {
                const seleccionado = ej.id === (ejemplarActivoClub?.id || null)
                const libre = ej.estado === 'disponible'
                return (
                  <button
                    key={ej.id}
                    type="button"
                    onClick={() => setEjemplarSeleccionadoId(ej.id)}
                    className={`w-full text-left px-3 py-2 rounded-xl border text-xs flex items-center justify-between gap-2 transition cursor-pointer ${
                      seleccionado
                        ? 'bg-white border-emerald-500 shadow-2xs'
                        : 'bg-white/70 border-emerald-200/60 hover:bg-white'
                    }`}
                  >
                    <div className="min-w-0">
                      <p className="font-semibold text-stone-900 truncate">
                        {ej.propietario_nombre ||
                          (esEuskera ? 'Kidea' : 'Compañero/a')}
                        {ej.club_nombre ? ` · ${ej.club_nombre}` : ''}
                      </p>
                    </div>
                    <span
                      className={`shrink-0 text-[10px] font-semibold px-2 py-0.5 rounded-full ${
                        libre
                          ? 'bg-emerald-100 text-emerald-800'
                          : 'bg-amber-100 text-amber-800'
                      }`}
                    >
                      {libre
                        ? t.estanteria.estadoDisponible
                        : t.estanteria.estadoPrestado}
                    </span>
                  </button>
                )
              })}
            </div>
          </div>
        )}

        {/* Compartir ejemplar propio en clubes (vista de propietario) */}
        {esPropio && (
          <div className="mt-4 bg-stone-50 border border-stone-200/80 rounded-2xl p-3.5 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-stone-800">
                <Users className="w-3.5 h-3.5 text-emerald-700" />
                <span>
                  {esEuskera ? 'Partekatu nire klubetan' : 'Compartir en mis clubes'}
                </span>
              </div>
              {!editando && clubesUsuario.length > 0 && (
                <span className="text-[10px] text-stone-500">
                  {esEuskera
                    ? 'Sakatu "Editatu" aldatzeko'
                    : 'Pulsa "Editar" para cambiar'}
                </span>
              )}
            </div>

            {cargandoClubes ? (
              <p className="text-[11px] text-stone-400">
                {esEuskera ? 'Klubak kargatzen...' : 'Cargando clubes...'}
              </p>
            ) : clubesUsuario.length === 0 ? (
              <p className="text-[11px] text-stone-500">
                {esEuskera
                  ? 'Oraindik ez zara inongo klubeko kide.'
                  : 'Todavía no perteneces a ningún club.'}
              </p>
            ) : (
              <div className="space-y-1.5">
                {clubesUsuario.map((club) => {
                  const activo = clubesCompartidosIds.has(club.id)
                  return (
                    <button
                      key={club.id}
                      type="button"
                      disabled={!editando || guardando}
                      onClick={() => toggleClubCompartido(club.id)}
                      className={`w-full flex items-center justify-between px-3 py-2 rounded-xl border text-xs transition ${
                        editando ? 'cursor-pointer' : 'cursor-default opacity-90'
                      } ${
                        activo
                          ? 'bg-emerald-50/90 border-emerald-300 text-stone-900 font-medium'
                          : 'bg-white border-stone-200 text-stone-600'
                      }`}
                    >
                      <span className="truncate">{club.nombre}</span>
                      <span
                        className={`text-[10px] font-semibold px-2 py-0.5 rounded-full shrink-0 ${
                          activo
                            ? 'bg-emerald-700 text-white'
                            : 'bg-stone-100 text-stone-500'
                        }`}
                      >
                        {activo
                          ? esEuskera
                            ? 'Partekatuta'
                            : 'Compartido'
                          : esEuskera
                          ? 'Ez'
                          : 'No'}
                      </span>
                    </button>
                  )
                })}
              </div>
            )}
          </div>
        )}

        {/* Visibilidad en Barrio y Amigos en vista de lectura */}
        {esPropio && !editando && (
          <div className="mt-3 bg-stone-50 border border-stone-200/80 rounded-2xl p-3.5 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-stone-800">
                <Eye className="w-3.5 h-3.5 text-emerald-700" />
                <span>
                  {esEuskera ? 'Ikusgarritasuna' : 'Visibilidad'}
                </span>
              </div>
              <span className="text-[10px] text-stone-500">
                {esEuskera
                  ? 'Sakatu "Editatu" aldatzeko'
                  : 'Pulsa "Editar" para cambiar'}
              </span>
            </div>

            <div className="space-y-1.5">
              <div
                className={`w-full flex items-center justify-between px-3 py-2 rounded-xl border text-xs ${
                  visibleLocal
                    ? 'bg-emerald-50/90 border-emerald-300 text-stone-900 font-medium'
                    : 'bg-white border-stone-200 text-stone-600'
                }`}
              >
                <span className="truncate">{t.estanteria.badgeBarrio}</span>
                <span
                  className={`text-[10px] font-semibold px-2 py-0.5 rounded-full shrink-0 ${
                    visibleLocal
                      ? 'bg-emerald-700 text-white'
                      : 'bg-stone-100 text-stone-500'
                  }`}
                >
                  {visibleLocal
                    ? esEuskera
                      ? 'Partekatuta'
                      : 'Compartido'
                    : esEuskera
                    ? 'Ez'
                    : 'No'}
                </span>
              </div>

              <div
                className={`w-full flex items-center justify-between px-3 py-2 rounded-xl border text-xs ${
                  visibleAmigos
                    ? 'bg-emerald-50/90 border-emerald-300 text-stone-900 font-medium'
                    : 'bg-white border-stone-200 text-stone-600'
                }`}
              >
                <span className="truncate">{esEuskera ? 'Lagunak' : 'Amigos'}</span>
                <span
                  className={`text-[10px] font-semibold px-2 py-0.5 rounded-full shrink-0 ${
                    visibleAmigos
                      ? 'bg-emerald-700 text-white'
                      : 'bg-stone-100 text-stone-500'
                  }`}
                >
                  {visibleAmigos
                    ? esEuskera
                      ? 'Partekatuta'
                      : 'Compartido'
                    : esEuskera
                    ? 'Ez'
                    : 'No'}
                </span>
              </div>
            </div>
          </div>
        )}

        {/* Estado, visibilidad (Barrio y Amigos), premios y sinopsis */}
        <div className="mt-4 space-y-3 text-xs">
          {editando ? (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                <div>
                  <label className="block font-medium text-stone-700 mb-1">
                    {esEuskera ? 'Egoera' : 'Estado'}
                  </label>
                  <select
                    value={estado}
                    onChange={(e) => setEstado(e.target.value)}
                    className="w-full px-3 py-2 border border-stone-300 rounded-xl text-xs bg-white"
                  >
                    <option value="disponible">{t.estanteria.estadoDisponible}</option>
                    <option value="prestado">{t.estanteria.estadoPrestado}</option>
                    <option value="no_disponible">
                      {t.estanteria.estadoNoDisponible}
                    </option>
                  </select>
                </div>

                <div className="bg-stone-50 border border-stone-200/80 rounded-xl p-2.5 space-y-2">
                  <span className="block text-[11px] font-semibold text-stone-700">
                    {esEuskera ? 'Ikusgarritasuna' : 'Visibilidad'}
                  </span>

                  <label className="flex items-center gap-2 text-xs font-medium text-stone-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={visibleLocal}
                      onChange={(e) => setVisibleLocal(e.target.checked)}
                      className="rounded border-stone-300 text-emerald-700 focus:ring-emerald-600"
                    />
                    <span>{t.estanteria.badgeBarrio}</span>
                  </label>

                  <label className="flex items-center gap-2 text-xs font-medium text-stone-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={visibleAmigos}
                      onChange={(e) => setVisibleAmigos(e.target.checked)}
                      className="rounded border-stone-300 text-emerald-700 focus:ring-emerald-600"
                    />
                    <span>{esEuskera ? 'Lagunak' : 'Amigos'}</span>
                  </label>
                </div>
              </div>

              <div>
                <label className="block font-medium text-stone-700 mb-1">
                  {esEuskera ? 'Sariak' : 'Premios'}
                </label>
                <input
                  type="text"
                  value={premios}
                  onChange={(e) => setPremios(e.target.value)}
                  className="w-full px-3 py-2 border border-stone-300 rounded-xl text-xs"
                />
              </div>

              <div>
                <label className="block font-medium text-stone-700 mb-1">
                  {esEuskera ? 'Sinopsia' : 'Sinopsis'}
                </label>
                <textarea
                  rows={4}
                  value={sinopsis}
                  onChange={(e) => setSinopsis(e.target.value)}
                  className="w-full px-3 py-2 border border-stone-300 rounded-xl text-xs"
                />
              </div>
            </>
          ) : (
            <>
              {(premios || libro.premios) && (
                <div className="bg-amber-50/80 border border-amber-200/80 rounded-2xl p-3 flex items-start gap-2">
                  <Award className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                  <p className="text-amber-950 leading-relaxed">
                    {premios || libro.premios}
                  </p>
                </div>
              )}

              {(sinopsis || libro.sinopsis) && (
                <div className="bg-stone-50 border border-stone-200/80 rounded-2xl p-3.5">
                  <h3 className="font-semibold text-stone-800 mb-1">
                    {esEuskera ? 'Sinopsia' : 'Sinopsis'}
                  </h3>
                  <p className="text-stone-600 leading-relaxed whitespace-pre-line">
                    {sinopsis || libro.sinopsis}
                  </p>
                </div>
              )}
            </>
          )}
        </div>

        {mensajeFeedback && (
          <p
            className={`mt-3 text-xs rounded-xl px-3 py-2 border ${
              mensajeFeedback.tipo === 'ok'
                ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                : 'bg-red-50 text-red-700 border-red-200'
            }`}
          >
            {mensajeFeedback.texto}
          </p>
        )}

        {/* Acciones inferiores */}
        <div className="mt-5 pt-4 border-t border-stone-100 flex items-center justify-between gap-2 flex-wrap">
          {esPropio ? (
            <>
              <button
                type="button"
                onClick={handleEliminarEjemplar}
                disabled={guardando}
                className="px-3 py-2 rounded-xl text-xs font-medium text-red-600 hover:bg-red-50 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>{esEuskera ? 'Kendu' : 'Quitar'}</span>
              </button>

              {editando && (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleCancelarEdicion}
                    disabled={guardando}
                    className="px-3 py-2 rounded-xl text-xs font-medium text-stone-600 hover:bg-stone-100 cursor-pointer disabled:opacity-50"
                  >
                    {esEuskera ? 'Utzi' : 'Cancelar'}
                  </button>
                  <button
                    type="button"
                    onClick={handleGuardarCambios}
                    disabled={guardando}
                    className="px-4 py-2 rounded-xl text-xs font-semibold bg-emerald-700 hover:bg-emerald-800 text-white inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    <Save className="w-3.5 h-3.5" />
                    <span>
                      {guardando
                        ? esEuskera
                          ? 'Gordetzen...'
                          : 'Guardando...'
                        : esEuskera
                        ? 'Gorde'
                        : 'Guardar'}
                    </span>
                  </button>
                </div>
              )}
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={handleGuardarEnDeseos}
                disabled={enDeseos || guardandoDeseo}
                className={`px-3.5 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 transition cursor-pointer ${
                  enDeseos
                    ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                    : 'bg-stone-100 hover:bg-stone-200 text-stone-800'
                }`}
              >
                {enDeseos ? (
                  <>
                    <Check className="w-3.5 h-3.5" />
                    <span>{esEuskera ? 'Gordeta' : 'Apuntado'}</span>
                  </>
                ) : (
                  <>
                    <Bookmark className="w-3.5 h-3.5" />
                    <span>{t.estanteria.meLoApunto}</span>
                  </>
                )}
              </button>

              {puedeSolicitarPrestamo && (
                <button
                  type="button"
                  onClick={handleSolicitarPrestamo}
                  disabled={solicitando}
                  className="px-4 py-2 rounded-xl text-xs font-semibold bg-emerald-700 hover:bg-emerald-800 text-white inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>
                    {solicitando ? t.estanteria.pidiendo : t.estanteria.pedir}
                  </span>
                </button>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  )
}