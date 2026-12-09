'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  Award,
  Bookmark,
  BookCheck,
  Check,
  Edit3,
  ImagePlus,
  MessageSquarePlus,
  Save,
  Send,
  Share2,
  Star,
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

interface ResenaFila {
  id: string
  isbn: string
  club_id: string | null
  usuario_id: string
  puntuacion: number
  comentario: string | null
}

interface ResenaConAutor extends ResenaFila {
  autorNombre: string
}

interface LibroModalProps {
  libro: LibroDetalle | null
  onClose: () => void
  onActualizado: () => void
}

const ESTADOS_EJEMPLAR = ['disponible', 'prestado', 'no_disponible'] as const
const BUCKET_PORTADAS = 'portadas'
const MAX_BYTES_PORTADA = 5 * 1024 * 1024

function extraerNombrePerfil(
  perfil: Record<string, unknown> | undefined,
  fallback: string
): string {
  if (!perfil) return fallback
  const candidatos = [
    perfil.alias,
    perfil.nombre,
    perfil.nombre_completo,
    perfil.full_name,
    perfil.username,
  ]
  for (const val of candidatos) {
    if (typeof val === 'string' && val.trim()) return val.trim()
  }
  return fallback
}

export default function LibroModal({
  libro,
  onClose,
  onActualizado,
}: LibroModalProps) {
  const { t, idioma } = useIdioma()
  const esEuskera = idioma === 'eu'
  const supabase = useMemo(() => createClient(), [])

  const [usuarioActualId, setUsuarioActualId] = useState<string | null>(null)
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

  const [resenas, setResenas] = useState<ResenaConAutor[]>([])
  const [cargandoResenas, setCargandoResenas] = useState(false)
  const [miPuntuacion, setMiPuntuacion] = useState<number>(5)
  const [miComentario, setMiComentario] = useState('')
  const [miResenaId, setMiResenaId] = useState<string | null>(null)
  const [guardandoResena, setGuardandoResena] = useState(false)

  const [marcadoLeido, setMarcadoLeido] = useState(false)
  const [cambiandoLeido, setCambiandoLeido] = useState(false)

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
  const inputGaleriaRef = useRef<HTMLInputElement | null>(null)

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
    if (inputGaleriaRef.current) {
      inputGaleriaRef.current.value = ''
    }
  }, [])

  const cargarResenasLibro = useCallback(
    async (
      isbnTarget: string,
      userIdActual: string | null,
      clubActivoId?: string | null,
      canceladoRef?: { current: boolean }
    ) => {
      if (!isbnTarget) return
      setCargandoResenas(true)
      try {
        const { data: filasRaw, error } = await supabase
          .from('resenas_libro')
          .select('id, isbn, club_id, usuario_id, puntuacion, comentario')
          .eq('isbn', isbnTarget)

        if (error) throw error
        if (canceladoRef?.current) return

        const filas = (filasRaw || []) as ResenaFila[]

        const clubIdsAConsultar = Array.from(
          new Set(
            [clubActivoId, ...filas.map((f) => f.club_id)].filter(
              (id): id is string => Boolean(id)
            )
          )
        )

        const miembrosPorClub = new Map<string, Set<string>>()
        if (clubIdsAConsultar.length > 0) {
          const { data: miembrosData } = await supabase
            .from('miembros_club')
            .select('club_id, usuario_id')
            .in('club_id', clubIdsAConsultar)

          if (canceladoRef?.current) return
          ;(miembrosData || []).forEach((m) => {
            if (!m.club_id || !m.usuario_id) return
            if (!miembrosPorClub.has(m.club_id)) {
              miembrosPorClub.set(m.club_id, new Set())
            }
            miembrosPorClub.get(m.club_id)!.add(m.usuario_id)
          })
        }

        const autorIds = Array.from(
          new Set(
            filas
              .filter((f) => {
                if (f.usuario_id === userIdActual) return false
                const clubRef = clubActivoId || f.club_id || null
                return Boolean(clubRef && miembrosPorClub.get(clubRef)?.has(f.usuario_id))
              })
              .map((f) => f.usuario_id)
              .filter((id): id is string => Boolean(id))
          )
        )

        const mapaNombres = new Map<string, string>()
        if (autorIds.length > 0) {
          const { data: perfilesData } = await supabase
            .from('perfiles')
            .select('*')
            .in('id', autorIds)

          if (canceladoRef?.current) return
          ;(perfilesData || []).forEach((p) => {
            const row = p as Record<string, unknown>
            const pid = typeof row.id === 'string' ? row.id : null
            if (pid) {
              mapaNombres.set(
                pid,
                extraerNombrePerfil(row, esEuskera ? 'Kidea' : 'Lector/a')
              )
            }
          })
        }

        const enriquecidas: ResenaConAutor[] = filas.map((f) => {
          const esPropia = Boolean(userIdActual && f.usuario_id === userIdActual)
          const clubRef = clubActivoId || f.club_id || null
          const perteneceAlClub = Boolean(
            clubRef && miembrosPorClub.get(clubRef)?.has(f.usuario_id)
          )

          let autorNombre: string
          if (esPropia) {
            autorNombre = esEuskera ? 'Zu' : 'Tú'
          } else if (perteneceAlClub) {
            autorNombre =
              mapaNombres.get(f.usuario_id) || (esEuskera ? 'Kidea' : 'Lector/a')
          } else {
            autorNombre = esEuskera ? 'Exlibris-eko erabiltzailea' : 'Usuario Exlibris'
          }

          return {
            ...f,
            puntuacion: Number(f.puntuacion) || 0,
            autorNombre,
          }
        })

        enriquecidas.sort((a, b) => {
          if (a.usuario_id === userIdActual) return -1
          if (b.usuario_id === userIdActual) return 1
          return 0
        })

        setResenas(enriquecidas)

        if (userIdActual) {
          const propia = filas.find((f) => f.usuario_id === userIdActual)
          if (propia) {
            setMiResenaId(propia.id)
            setMiPuntuacion(Number(propia.puntuacion) || 5)
            setMiComentario(propia.comentario || '')
          } else {
            setMiResenaId(null)
            setMiPuntuacion(5)
            setMiComentario('')
          }
        }
      } catch {
        if (!canceladoRef?.current) {
          setResenas([])
        }
      } finally {
        if (!canceladoRef?.current) {
          setCargandoResenas(false)
        }
      }
    },
    [supabase, esEuskera]
  )

  useEffect(() => {
    limpiarSeleccionPortada()

    if (!libro) {
      setUsuarioActualId(null)
      setClubesUsuario([])
      setClubesCompartidosIds(new Set())
      setClubesOriginalesIds(new Set())
      setResenas([])
      setMiResenaId(null)
      setMiComentario('')
      setMiPuntuacion(5)
      setMarcadoLeido(false)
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

    const canceladoRef = { current: false }

    const cargarEstadoInicial = async () => {
      const {
        data: { user },
      } = await supabase.auth.getUser()
      if (canceladoRef.current) return

      const uid = user?.id || null
      setUsuarioActualId(uid)

      const promesas: Promise<void>[] = []

      if (libro.isbn) {
        promesas.push(cargarResenasLibro(libro.isbn, uid, libro.clubId, canceladoRef))
      }

      if (uid && libro.isbn) {
        promesas.push(
          (async () => {
            const { data } = await supabase
              .from('lista_deseos')
              .select('id')
              .eq('usuario_id', uid)
              .eq('isbn', libro.isbn)
              .maybeSingle()
            if (!canceladoRef.current) setEnDeseos(Boolean(data))
          })()
        )

        promesas.push(
          (async () => {
            const { data } = await supabase
              .from('libros_leidos')
              .select('id')
              .eq('usuario_id', uid)
              .eq('isbn', libro.isbn)
              .maybeSingle()
            if (!canceladoRef.current) setMarcadoLeido(Boolean(data))
          })()
        )
      }

      if (uid && libro.esPropio && libro.ejemplarId) {
        setCargandoClubes(true)
        promesas.push(
          (async () => {
            try {
              const [{ data: membresias }, { data: vinculos }] = await Promise.all([
                supabase
                  .from('miembros_club')
                  .select('club_id, clubes(id, nombre)')
                  .eq('usuario_id', uid),
                supabase
                  .from('ejemplares_club')
                  .select('club_id')
                  .eq('ejemplar_id', libro.ejemplarId!),
              ])

              if (canceladoRef.current) return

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
              if (!canceladoRef.current) setCargandoClubes(false)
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
      canceladoRef.current = true
    }
  }, [libro, supabase, esEuskera, limpiarSeleccionPortada, cargarResenasLibro])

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

  const puntuacionesValidas = resenas
    .map((r) => Number(r.puntuacion))
    .filter((n) => Number.isFinite(n) && n >= 1 && n <= 5)

  const mediaPuntuacion =
    puntuacionesValidas.length > 0
      ? (
          puntuacionesValidas.reduce((acc, n) => acc + n, 0) /
          puntuacionesValidas.length
        ).toFixed(1)
      : null

  const clubesCompartidosNombres = clubesUsuario
    .filter((c) => clubesCompartidosIds.has(c.id))
    .map((c) => c.nombre)

  const etiquetaEstado = (val: string) =>
    val === 'disponible'
      ? t.estanteria.estadoDisponible
      : val === 'prestado'
      ? t.estanteria.estadoPrestado
      : t.estanteria.estadoNoDisponible

  const handleToggleLeido = async () => {
    if (!libro.isbn || cambiandoLeido) return

    const {
      data: { user },
    } = await supabase.auth.getUser()
    const uid = user?.id || usuarioActualId
    if (!uid) return

    setCambiandoLeido(true)
    setMensajeFeedback(null)

    try {
      if (marcadoLeido) {
        const { error } = await supabase
          .from('libros_leidos')
          .delete()
          .eq('usuario_id', uid)
          .eq('isbn', libro.isbn)

        if (error) throw error
        setMarcadoLeido(false)
        setMensajeFeedback({
          tipo: 'ok',
          texto: esEuskera
            ? 'Irakurritako zerrendatik kendu da.'
            : 'Quitado de tus libros leídos.',
        })
      } else {
        const { error } = await supabase.from('libros_leidos').insert({
          usuario_id: uid,
          isbn: libro.isbn,
        })

        if (error) throw error
        setMarcadoLeido(true)
        setMensajeFeedback({
          tipo: 'ok',
          texto: esEuskera
            ? 'Irakurrita gisa markatu da.'
            : 'Marcado como leído.',
        })
      }
      onActualizado()
    } catch {
      setMensajeFeedback({
        tipo: 'error',
        texto: esEuskera
          ? 'Ezin izan da egoera eguneratu.'
          : 'No se pudo actualizar el estado de leído.',
      })
    } finally {
      setCambiandoLeido(false)
    }
  }

  const handleGuardarResena = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!libro.isbn || guardandoResena) return

    const {
      data: { user },
    } = await supabase.auth.getUser()
    const uid = user?.id || usuarioActualId
    if (!uid) return

    setGuardandoResena(true)
    setMensajeFeedback(null)

    const comentarioLimpio = miComentario.trim() || null
    const clubContexto = ejemplarActivoClub?.club_id || libro.clubId || null

    try {
      if (miResenaId) {
        const { error } = await supabase
          .from('resenas_libro')
          .update({
            puntuacion: miPuntuacion,
            comentario: comentarioLimpio,
          })
          .eq('id', miResenaId)
          .eq('usuario_id', uid)

        if (error) throw error
      } else {
        const { error } = await supabase.from('resenas_libro').insert({
          isbn: libro.isbn,
          club_id: clubContexto,
          usuario_id: uid,
          puntuacion: miPuntuacion,
          comentario: comentarioLimpio,
        })

        if (error) throw error
      }

      await cargarResenasLibro(libro.isbn, uid, libro.clubId)
      setMensajeFeedback({
        tipo: 'ok',
        texto: esEuskera
          ? 'Balorazioa gorde da.'
          : 'Valoración y comentario guardados.',
      })
    } catch {
      setMensajeFeedback({
        tipo: 'error',
        texto: esEuskera
          ? 'Ezin izan da balorazioa gorde.'
          : 'No se pudo guardar la valoración.',
      })
    } finally {
      setGuardandoResena(false)
    }
  }

  const handleEliminarMiResena = async () => {
    if (!miResenaId || !usuarioActualId || guardandoResena) return
    setGuardandoResena(true)
    setMensajeFeedback(null)

    try {
      const { error } = await supabase
        .from('resenas_libro')
        .delete()
        .eq('id', miResenaId)
        .eq('usuario_id', usuarioActualId)

      if (error) throw error

      setMiResenaId(null)
      setMiPuntuacion(5)
      setMiComentario('')
      await cargarResenasLibro(libro.isbn, usuarioActualId, libro.clubId)
      setMensajeFeedback({
        tipo: 'ok',
        texto: esEuskera ? 'Balorazioa ezabatu da.' : 'Valoración eliminada.',
      })
    } catch {
      setMensajeFeedback({
        tipo: 'error',
        texto: esEuskera
          ? 'Ezin izan da balorazioa ezabatu.'
          : 'No se pudo eliminar la valoración.',
      })
    } finally {
      setGuardandoResena(false)
    }
  }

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
        <div className="flex items-start justify-between gap-3 pb-3.5 border-b border-stone-100">
          <span className="text-[11px] font-mono text-stone-400 truncate">
            ISBN {libro.isbn}
          </span>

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

        {/* 1. Foto + título / autor / género / valoración / estado / leído */}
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

                  {mediaPuntuacion && (
                    <span className="text-[11px] font-semibold bg-amber-50 text-amber-800 border border-amber-200/80 px-2.5 py-0.5 rounded-full inline-flex items-center gap-1">
                      <Star className="w-3 h-3 fill-amber-400 text-amber-500" />
                      <span>{mediaPuntuacion}</span>
                      <span className="text-[10px] font-normal text-amber-700">
                        ({puntuacionesValidas.length})
                      </span>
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

                  {usuarioActualId && (
                    <button
                      type="button"
                      disabled={cambiandoLeido}
                      onClick={handleToggleLeido}
                      className={`text-[11px] font-semibold px-2.5 py-0.5 rounded-full inline-flex items-center gap-1 transition cursor-pointer disabled:opacity-50 ${
                        marcadoLeido
                          ? 'bg-emerald-700 text-white'
                          : 'bg-stone-100 text-stone-600 hover:bg-stone-200/80'
                      }`}
                    >
                      <BookCheck className="w-3 h-3" />
                      <span>{esEuskera ? 'Irakurrita' : 'Leído'}</span>
                    </button>
                  )}
                </div>
              </>
            )}
          </div>
        </div>

        {/* Controles al editar */}
        {esPropio && editando ? (
          <div className="mt-4 space-y-3 text-xs">
            <div className="bg-stone-50 border border-stone-200/90 rounded-2xl p-3 flex items-center justify-between gap-2 flex-wrap">
              <input
                ref={inputGaleriaRef}
                type="file"
                accept="image/*"
                onChange={handleSeleccionarFotoPortada}
                className="hidden"
              />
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
                    ? 'Hautatu galeriatik edo atera argazkia'
                    : 'Elige de la galería o haz una foto'}
                </p>
              </div>

              <div className="flex items-center gap-1.5 shrink-0 flex-wrap">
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
                  onClick={() => inputGaleriaRef.current?.click()}
                  className="px-3 py-1.5 rounded-xl text-xs font-semibold bg-white hover:bg-stone-100 text-stone-800 border border-stone-300 inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <ImagePlus className="w-3.5 h-3.5 text-emerald-700" />
                  <span>{esEuskera ? 'Galeria' : 'Galería'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => inputPortadaRef.current?.click()}
                  className="px-3 py-1.5 rounded-xl text-xs font-semibold bg-white hover:bg-stone-100 text-stone-800 border border-stone-300 inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <ImagePlus className="w-3.5 h-3.5 text-emerald-700" />
                  <span>{esEuskera ? 'Kamera' : 'Cámara'}</span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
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

            <div className="bg-stone-50 border border-stone-200/80 rounded-2xl p-3 space-y-2">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-stone-800">
                <Users className="w-3.5 h-3.5 text-emerald-700" />
                <span>
                  {esEuskera ? 'Partekatu nire klubetan' : 'Compartir en mis clubes'}
                </span>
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
                <div className="flex flex-wrap gap-1.5">
                  {clubesUsuario.map((club) => {
                    const activo = clubesCompartidosIds.has(club.id)
                    return (
                      <button
                        key={club.id}
                        type="button"
                        disabled={guardando}
                        onClick={() => toggleClubCompartido(club.id)}
                        className={`px-2.5 py-1 rounded-full border text-[11px] font-medium transition cursor-pointer ${
                          activo
                            ? 'bg-emerald-700 border-emerald-700 text-white'
                            : 'bg-white border-stone-200 text-stone-600 hover:bg-stone-100'
                        }`}
                      >
                        {club.nombre}
                      </button>
                    )
                  })}
                </div>
              )}
            </div>
          </div>
        ) : (
          <>
            {/* 2. Sinopsis */}
            <div className="mt-4 space-y-2.5 text-xs">
              {(premios || libro.premios) && (
                <div className="bg-amber-50/80 border border-amber-200/80 rounded-2xl px-3 py-2.5 flex items-start gap-2">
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
            </div>

            {/* 3. Valoraciones y comentarios */}
            <div className="mt-3.5 bg-stone-50 border border-stone-200/80 rounded-2xl p-3.5 space-y-3 text-xs">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 font-semibold text-stone-800">
                  <MessageSquarePlus className="w-3.5 h-3.5 text-emerald-700" />
                  <span>
                    {esEuskera
                      ? 'Balorazioak eta iruzkinak'
                      : 'Valoraciones y comentarios'}
                  </span>
                </div>
                {mediaPuntuacion && (
                  <span className="text-[11px] font-semibold text-amber-800 inline-flex items-center gap-1">
                    <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-500" />
                    <span>{mediaPuntuacion} / 5</span>
                  </span>
                )}
              </div>

              {usuarioActualId && (
                <form
                  onSubmit={handleGuardarResena}
                  className="bg-white border border-stone-200 rounded-xl p-2.5 space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-medium text-stone-700">
                      {miResenaId
                        ? esEuskera
                          ? 'Zure balorazioa'
                          : 'Tu valoración'
                        : esEuskera
                        ? 'Baloratu eta iruzkina utzi'
                        : 'Valora y deja un comentario'}
                    </span>
                    <div className="flex items-center gap-1">
                      {[1, 2, 3, 4, 5].map((estrella) => (
                        <button
                          key={estrella}
                          type="button"
                          onClick={() => setMiPuntuacion(estrella)}
                          aria-label={`${estrella} ${esEuskera ? 'izar' : 'estrellas'}`}
                          className="p-0.5 cursor-pointer"
                        >
                          <Star
                            className={`w-4 h-4 transition ${
                              estrella <= miPuntuacion
                                ? 'fill-amber-400 text-amber-500'
                                : 'text-stone-300'
                            }`}
                          />
                        </button>
                      ))}
                    </div>
                  </div>

                  <textarea
                    rows={2}
                    value={miComentario}
                    onChange={(e) => setMiComentario(e.target.value)}
                    placeholder={
                      esEuskera
                        ? 'Idatzi liburuari buruzko iruzkina (aukerakoa)...'
                        : 'Escribe un comentario sobre el libro (opcional)...'
                    }
                    className="w-full px-3 py-1.5 border border-stone-200 rounded-lg text-xs text-stone-900 focus:outline-none focus:border-emerald-600 resize-none"
                  />

                  <div className="flex items-center justify-end gap-1.5">
                    {miResenaId && (
                      <button
                        type="button"
                        onClick={handleEliminarMiResena}
                        disabled={guardandoResena}
                        className="px-2.5 py-1 rounded-lg text-[11px] font-medium text-red-600 hover:bg-red-50 cursor-pointer disabled:opacity-50"
                      >
                        {esEuskera ? 'Ezabatu' : 'Borrar'}
                      </button>
                    )}
                    <button
                      type="submit"
                      disabled={guardandoResena}
                      className="px-3 py-1 rounded-lg text-[11px] font-semibold bg-emerald-700 hover:bg-emerald-800 text-white cursor-pointer disabled:opacity-50"
                    >
                      {guardandoResena
                        ? esEuskera
                          ? 'Gordetzen...'
                          : 'Guardando...'
                        : miResenaId
                        ? esEuskera
                          ? 'Eguneratu'
                          : 'Actualizar'
                        : esEuskera
                        ? 'Argitaratu'
                        : 'Publicar'}
                    </button>
                  </div>
                </form>
              )}

              {cargandoResenas ? (
                <p className="text-[11px] text-stone-400">
                  {esEuskera ? 'Balorazioak kargatzen...' : 'Cargando valoraciones...'}
                </p>
              ) : resenas.length === 0 ? (
                <p className="text-[11px] text-stone-500">
                  {esEuskera
                    ? 'Oraindik ez dago baloraziorik liburu honetan.'
                    : 'Todavía no hay valoraciones para este libro.'}
                </p>
              ) : (
                <div className="space-y-2">
                  {resenas.map((r) => (
                    <div
                      key={r.id}
                      className="bg-white border border-stone-200/80 rounded-xl p-2.5 space-y-1"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-stone-800 text-[11px] truncate">
                          {r.autorNombre}
                        </span>
                        <div className="flex items-center gap-0.5 shrink-0">
                          {[1, 2, 3, 4, 5].map((n) => (
                            <Star
                              key={n}
                              className={`w-3 h-3 ${
                                n <= r.puntuacion
                                  ? 'fill-amber-400 text-amber-500'
                                  : 'text-stone-200'
                              }`}
                            />
                          ))}
                        </div>
                      </div>
                      {r.comentario && (
                        <p className="text-stone-600 leading-relaxed whitespace-pre-line text-xs">
                          {r.comentario}
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Ejemplares en tus clubes (vista de lector) */}
            {!esPropio && ejemplaresClub.length > 0 && (
              <div className="mt-3.5 bg-emerald-50/70 border border-emerald-200/80 rounded-2xl p-3.5 space-y-2">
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

            {/* 4. Estado rápido del ejemplar propio */}
            {esPropio && (
              <div className="mt-3.5 bg-stone-50 border border-stone-200/80 rounded-2xl p-3 space-y-2">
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

            {/* 5. Dónde está compartido */}
            {esPropio && (
              <div className="mt-3 bg-stone-50/80 border border-stone-200/75 rounded-2xl px-3.5 py-2.5 space-y-2 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 font-semibold text-stone-700">
                    <Share2 className="w-3.5 h-3.5 text-stone-500" />
                    <span>
                      {esEuskera ? 'Non dago partekatuta' : 'Compartido en'}
                    </span>
                  </div>
                  <span className="text-[10px] text-stone-400">
                    {esEuskera ? '"Editatu"-tik' : 'Desde "Editar"'}
                  </span>
                </div>

                {cargandoClubes ? (
                  <p className="text-[11px] text-stone-400">
                    {esEuskera ? 'Kargatzen...' : 'Cargando...'}
                  </p>
                ) : (
                  <div className="space-y-1.5">
                    <div className="flex items-start gap-1.5 flex-wrap">
                      <span className="text-[11px] text-stone-500 shrink-0 py-0.5">
                        {esEuskera ? 'Klubak:' : 'Clubes:'}
                      </span>
                      {clubesCompartidosNombres.length > 0 ? (
                        clubesCompartidosNombres.map((nombre) => (
                          <span
                            key={nombre}
                            className="text-[11px] font-medium bg-emerald-50 text-emerald-800 border border-emerald-200/70 px-2 py-0.5 rounded-full"
                          >
                            {nombre}
                          </span>
                        ))
                      ) : (
                        <span className="text-[11px] text-stone-400 py-0.5">
                          {esEuskera ? 'Inongo klubetan ez' : 'Ningún club'}
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="text-[11px] text-stone-500 shrink-0">
                        {esEuskera ? 'Sarea:' : 'Red:'}
                      </span>
                      <span
                        className={`text-[11px] px-2 py-0.5 rounded-full ${
                          visibleLocal
                            ? 'font-medium bg-emerald-50 text-emerald-800 border border-emerald-200/70'
                            : 'text-stone-400 bg-stone-100/80'
                        }`}
                      >
                        {t.estanteria.badgeBarrio}
                      </span>
                      <span
                        className={`text-[11px] px-2 py-0.5 rounded-full ${
                          visibleAmigos
                            ? 'font-medium bg-emerald-50 text-emerald-800 border border-emerald-200/70'
                            : 'text-stone-400 bg-stone-100/80'
                        }`}
                      >
                        {esEuskera ? 'Lagunak' : 'Amigos'}
                      </span>
                    </div>
                  </div>
                )}
              </div>
            )}
          </>
        )}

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