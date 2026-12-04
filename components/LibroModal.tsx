'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { createClient } from '@/utils/supabase/client'
import { comprimirImagen } from '@/utils/comprimirImagen'
import { GENEROS_ESTANDAR, normalizarGenero } from '@/utils/generos'
import { enviarNotificacionPush } from '@/utils/notificaciones'
import { useIdioma } from '@/context/IdiomaContext'
import PortadaLibro from '@/components/PortadaLibro'
import CriticasPrensaLibro from '@/components/CriticasPrensaLibro'
import { enviarNotificacionEmail } from '@/utils/notificacionesEmail'
import {
  Award,
  BookCheck,
  Bookmark,
  BookmarkCheck,
  BookOpen,
  Camera,
  Check,
  Clock,
  HandHelping,
  Loader2,
  MapPin,
  MessageSquare,
  Pencil,
  Send,
  Star,
  Tag,
  Trash2,
  UserPlus,
  Users,
  X,
} from 'lucide-react'

export interface LibroDetalle {
  ejemplarId: string
  estado: string
  propietarioId?: string
  propietarioNombre: string
  esPropio: boolean
  isbn: string
  titulo: string
  autor: string
  portada_url: string
  genero?: string | null
  sinopsis?: string | null
  premios?: string | null
  clubId?: string | null
  clubNombre?: string | null
}

interface ClubItem {
  id: string
  nombre: string
}

interface ResenaItem {
  id: string
  usuario_id: string
  club_id: string | null
  usuario_nombre: string
  es_del_club_actual: boolean
  puntuacion: number
  comentario: string | null
  creado_en: string
}

interface LibroModalProps {
  libro: LibroDetalle | null
  onClose: () => void
  onActualizado: () => void
}

function extraerPremios(categories?: string[], description?: string): string | null {
  const texto = `${(categories || []).join(' ')} ${description || ''}`
  const patrones = [
    /Premio\s+[A-ZÁÉÍÓÚÑ][a-záéíóúñA-ZÁÉÍÓÚÑ\s]{2,30}/,
    /Pulitzer\s*(?:Prize)?/i,
    /Booker\s*(?:Prize)?/i,
    /Premio\s+Planeta/i,
    /Premio\s+Nadal/i,
    /Premio\s+Cervantes/i,
    /Premio\s+Alfaguara/i,
    /Premio\s+Herralde/i,
    /Premio\s+Nacional\s+de\s+Narrativa/i,
  ]
  for (const regex of patrones) {
    const match = texto.match(regex)
    if (match) return match[0].trim()
  }
  return null
}

export default function LibroModal({ libro, onClose, onActualizado }: LibroModalProps) {
  const { t } = useIdioma()
  const m = t.libroModal
  const supabase = createClient()

  const traducirGenero = (g?: string | null) => {
    if (!g) return t.generos.Otros || 'Otros'
    return t.generos[g] || g
  }

  const [currentUserId, setCurrentUserId] = useState<string | null>(null)
  const [estado, setEstado] = useState(libro?.estado || 'disponible')
  const [tituloActual, setTituloActual] = useState(libro?.titulo || '')
  const [autorActual, setAutorActual] = useState(libro?.autor || '')
  const [editandoMeta, setEditandoMeta] = useState(false)
  const [guardandoMeta, setGuardandoMeta] = useState(false)

  const [genero, setGenero] = useState(libro?.genero || 'Otros')
  const [sinopsis, setSinopsis] = useState(libro?.sinopsis || '')
  const [editandoSinopsis, setEditandoSinopsis] = useState(false)
  const [guardandoSinopsis, setGuardandoSinopsis] = useState(false)

  const [premios, setPremios] = useState(libro?.premios || '')
  const [portadaActual, setPortadaActual] = useState(libro?.portada_url || '')
  const [portadaRota, setPortadaRota] = useState(false)
  const [subiendoPortada, setSubiendoPortada] = useState(false)
  const [cargandoExtra, setCargandoExtra] = useState(false)

  const [misClubes, setMisClubes] = useState<ClubItem[]>([])
  const [clubesCompartidos, setClubesCompartidos] = useState<string[]>([])
  const [visibleLocal, setVisibleLocal] = useState(false)
  const [visibleAmigos, setVisibleAmigos] = useState(false)
  const [codigoPostalUsuario, setCodigoPostalUsuario] = useState<string | null>(null)
  const [guardandoVisibilidad, setGuardandoVisibilidad] = useState(false)

  const [resenas, setResenas] = useState<ResenaItem[]>([])
  const [cargandoResenas, setCargandoResenas] = useState(false)
  const [miPuntuacion, setMiPuntuacion] = useState<number>(5)
  const [miComentario, setMiComentario] = useState('')
  const [guardandoResena, setGuardandoResena] = useState(false)

  const [estadoPrestamoExistente, setEstadoPrestamoExistente] = useState<string | null>(null)
  const [solicitandoPrestamo, setSolicitandoPrestamo] = useState(false)
  const [enListaDeseos, setEnListaDeseos] = useState(false)
  const [guardandoDeseo, setGuardandoDeseo] = useState(false)

  const onActualizadoRef = useRef(onActualizado)
  useEffect(() => {
    onActualizadoRef.current = onActualizado
  }, [onActualizado])

  const enriquecidoIsbnRef = useRef<string | null>(null)

  const cargarResenasGlobales = useCallback(
    async (isbn: string, uidActual: string | null, clubIdActual?: string | null) => {
      setCargandoResenas(true)

      const { data: resenasData } = await supabase
        .from('resenas_libro')
        .select('id, usuario_id, club_id, puntuacion, comentario, creado_en')
        .eq('isbn', isbn)
        .order('creado_en', { ascending: false })

      if (!resenasData || resenasData.length === 0) {
        setResenas([])
        setCargandoResenas(false)
        return
      }

      const idsIdentificables = Array.from(
        new Set(
          resenasData
            .filter(
              (r) =>
                r.usuario_id === uidActual ||
                (Boolean(clubIdActual) && r.club_id === clubIdActual)
            )
            .map((r) => r.usuario_id)
        )
      )

      const { data: perfilesData } =
        idsIdentificables.length > 0
          ? await supabase
              .from('perfiles')
              .select('id, nombre, nombre_usuario')
              .in('id', idsIdentificables)
          : { data: [] }

      const combinadas: ResenaItem[] = resenasData.map((r) => {
        const esPropia = r.usuario_id === uidActual
        const esDelClub = Boolean(clubIdActual) && r.club_id === clubIdActual
        const perfil = perfilesData?.find((p) => p.id === r.usuario_id)

        let nombreMostrar = m.lectorExlibrisDefault
        if (esPropia) {
          nombreMostrar = perfil?.nombre || perfil?.nombre_usuario || m.tuNombre
        } else if (esDelClub) {
          nombreMostrar =
            perfil?.nombre ||
            perfil?.nombre_usuario ||
            `${m.miembroPrefijo}${r.usuario_id.slice(0, 4)}`
        }

        return {
          id: r.id,
          usuario_id: r.usuario_id,
          club_id: r.club_id,
          usuario_nombre: nombreMostrar,
          es_del_club_actual: esDelClub || esPropia,
          puntuacion: r.puntuacion,
          comentario: r.comentario,
          creado_en: r.creado_en,
        }
      })

      setResenas(combinadas)
      setCargandoResenas(false)
    },
    [supabase, m.lectorExlibrisDefault, m.tuNombre, m.miembroPrefijo]
  )

  useEffect(() => {
    if (!libro) return
    setEstado(libro.estado)
    setTituloActual(libro.titulo)
    setAutorActual(libro.autor)
    setEditandoMeta(false)
    setGenero(libro.genero || 'Otros')
    setSinopsis(libro.sinopsis || '')
    setEditandoSinopsis(false)
    setPremios(libro.premios || '')
    setPortadaActual(libro.portada_url || '')
    setPortadaRota(false)
    setMiPuntuacion(5)
    setMiComentario('')
    setEstadoPrestamoExistente(null)
    setEnListaDeseos(false)
    setVisibleLocal(false)
    setVisibleAmigos(false)

    const cargarDatosModal = async () => {
      const {
        data: { user },
      } = await supabase.auth.getUser()

      const uid = user?.id || null
      setCurrentUserId(uid)

      if (user) {
        if (libro.esPropio) {
          const [{ data: membresias }, { data: compartidos }, { data: ejData }, { data: perfilData }] =
            await Promise.all([
              supabase.from('miembros_club').select('club_id').eq('usuario_id', user.id),
              supabase
                .from('ejemplares_club')
                .select('club_id')
                .eq('ejemplar_id', libro.ejemplarId),
              supabase
                .from('ejemplares')
                .select('visible_local, visible_amigos')
                .eq('id', libro.ejemplarId)
                .maybeSingle(),
              supabase
                .from('perfiles')
                .select('codigo_postal')
                .eq('id', user.id)
                .maybeSingle(),
            ])

          setVisibleLocal(Boolean(ejData?.visible_local))
          setVisibleAmigos(Boolean(ejData?.visible_amigos))
          setCodigoPostalUsuario(perfilData?.codigo_postal || null)

          if (membresias && membresias.length > 0) {
            const ids = membresias.map((mb) => mb.club_id)
            const { data: clubesData } = await supabase
              .from('clubes')
              .select('id, nombre')
              .in('id', ids)
            setMisClubes(clubesData || [])
          } else {
            setMisClubes([])
          }

          setClubesCompartidos(compartidos?.map((c) => c.club_id) || [])
        } else {
          const [{ data: prestamoActivo }, { data: deseoExistente }] = await Promise.all([
            supabase
              .from('prestamos')
              .select('estado')
              .eq('ejemplar_id', libro.ejemplarId)
              .eq('lector_id', user.id)
              .in('estado', ['solicitado', 'aceptado', 'entregado'])
              .maybeSingle(),
            supabase
              .from('lista_deseos')
              .select('id')
              .eq('usuario_id', user.id)
              .eq('isbn', libro.isbn)
              .maybeSingle(),
          ])

          if (prestamoActivo?.estado) {
            setEstadoPrestamoExistente(prestamoActivo.estado)
          }
          setEnListaDeseos(Boolean(deseoExistente))
        }
      }

      await cargarResenasGlobales(libro.isbn, uid, libro.clubId)
    }

    cargarDatosModal()

    const faltaTituloOAutor =
      libro.titulo.startsWith(m.libroIsbnPrefijo) ||
      libro.titulo.startsWith('Libro ISBN ') ||
      libro.autor === m.autorDesconocido ||
      libro.autor === 'Autor desconocido'
    const faltaGeneroLimpio =
      !libro.genero || libro.genero === 'Otros' || libro.genero.includes('/')
    const faltaPortada = !libro.portada_url

    if (
      enriquecidoIsbnRef.current !== libro.isbn &&
      (!libro.sinopsis || faltaGeneroLimpio || faltaPortada || faltaTituloOAutor)
    ) {
      enriquecidoIsbnRef.current = libro.isbn
      const enriquecerCatalogo = async () => {
        setCargandoExtra(true)
        try {
          const res = await fetch(
            `https://www.googleapis.com/books/v1/volumes?q=isbn:${libro.isbn}`
          )
          const data = await res.json()
          const info = data.items?.[0]?.volumeInfo

          let nuevoTitulo = libro.titulo
          let nuevoAutor = libro.autor
          const nuevaSinopsis = libro.sinopsis || info?.description || ''
          let nuevoGenero = faltaGeneroLimpio
            ? normalizarGenero(info?.categories)
            : (libro.genero as string)
          const nuevosPremios =
            libro.premios || extraerPremios(info?.categories, info?.description) || ''

          if (
            info?.title &&
            (nuevoTitulo.startsWith(m.libroIsbnPrefijo) || nuevoTitulo.startsWith('Libro ISBN '))
          ) {
            nuevoTitulo = info.title
          }
          if (
            Array.isArray(info?.authors) &&
            info.authors.length > 0 &&
            (nuevoAutor === m.autorDesconocido || nuevoAutor === 'Autor desconocido')
          ) {
            nuevoAutor = info.authors.join(', ')
          }

          if (
            nuevoTitulo.startsWith(m.libroIsbnPrefijo) ||
            nuevoTitulo.startsWith('Libro ISBN ') ||
            nuevoAutor === m.autorDesconocido ||
            nuevoAutor === 'Autor desconocido'
          ) {
            const resOL = await fetch(
              `https://openlibrary.org/api/books?bibkeys=ISBN:${libro.isbn}&format=json&jscmd=data`
            )
            if (resOL.ok) {
              const dataOL = await resOL.json()
              const libroOL = dataOL[`ISBN:${libro.isbn}`]
              if (libroOL) {
                if (
                  (nuevoTitulo.startsWith(m.libroIsbnPrefijo) ||
                    nuevoTitulo.startsWith('Libro ISBN ')) &&
                  libroOL.title
                ) {
                  nuevoTitulo = libroOL.subtitle
                    ? `${libroOL.title}: ${libroOL.subtitle}`
                    : libroOL.title
                }
                if (
                  (nuevoAutor === m.autorDesconocido || nuevoAutor === 'Autor desconocido') &&
                  Array.isArray(libroOL.authors) &&
                  libroOL.authors.length > 0
                ) {
                  nuevoAutor = libroOL.authors
                    .map((a: { name?: string }) => a.name)
                    .filter(Boolean)
                    .join(', ')
                }
                if (nuevoGenero === 'Otros' && Array.isArray(libroOL.subjects)) {
                  const temas = libroOL.subjects
                    .map((s: { name?: string }) => s.name)
                    .filter(Boolean)
                  nuevoGenero = normalizarGenero(temas)
                }
              }
            }
          }

          const portadaGoogle =
            info?.imageLinks?.thumbnail?.replace('http://', 'https://').replace('&edge=curl', '') || ''
          const nuevaPortada = faltaPortada
            ? portadaGoogle || `https://covers.openlibrary.org/b/isbn/${libro.isbn}-M.jpg`
            : libro.portada_url

          if (
            nuevoTitulo !== libro.titulo ||
            nuevoAutor !== libro.autor ||
            nuevaSinopsis !== (libro.sinopsis || '') ||
            nuevoGenero !== (libro.genero || 'Otros') ||
            nuevosPremios !== (libro.premios || '') ||
            nuevaPortada !== libro.portada_url
          ) {
            setTituloActual(nuevoTitulo)
            setAutorActual(nuevoAutor)
            setSinopsis(nuevaSinopsis)
            setGenero(nuevoGenero)
            setPremios(nuevosPremios)
            if (nuevaPortada) setPortadaActual(nuevaPortada)
            await supabase
              .from('libros_catalogo')
              .update({
                titulo: nuevoTitulo,
                autor: nuevoAutor,
                sinopsis: nuevaSinopsis || null,
                genero: nuevoGenero || 'Otros',
                premios: nuevosPremios || null,
                portada_url: nuevaPortada || '',
              })
              .eq('isbn', libro.isbn)
            onActualizadoRef.current()
          }
        } catch {
          // Ignorar fallo secundario
        } finally {
          setCargandoExtra(false)
        }
      }
      enriquecerCatalogo()
    }
  }, [libro, supabase, cargarResenasGlobales, m.libroIsbnPrefijo, m.autorDesconocido])

  useEffect(() => {
    if (currentUserId && resenas.length > 0) {
      const propia = resenas.find((r) => r.usuario_id === currentUserId)
      if (propia) {
        setMiPuntuacion(propia.puntuacion)
        setMiComentario(propia.comentario || '')
      }
    }
  }, [currentUserId, resenas])

  if (!libro) return null

  const toggleDeseoDesdeModal = async () => {
    if (!currentUserId || guardandoDeseo) return
    setGuardandoDeseo(true)

    if (enListaDeseos) {
      const { error } = await supabase
        .from('lista_deseos')
        .delete()
        .eq('usuario_id', currentUserId)
        .eq('isbn', libro.isbn)

      if (!error) {
        setEnListaDeseos(false)
        onActualizadoRef.current()
      }
    } else {
      const { error } = await supabase.from('lista_deseos').upsert(
        {
          usuario_id: currentUserId,
          ejemplar_id: libro.ejemplarId,
          club_id: libro.clubId || null,
          isbn: libro.isbn,
          titulo: tituloActual,
          autor: autorActual,
          portada_url: portadaActual || '',
          propietario_nombre: libro.propietarioNombre,
        },
        { onConflict: 'usuario_id,isbn' }
      )

      if (!error) {
        setEnListaDeseos(true)
        onActualizadoRef.current()
      } else {
        alert(`${m.errorGuardarDeseo}: ${error.message}`)
      }
    }

    setGuardandoDeseo(false)
  }

  const solicitarPrestamoDesdeModal = async () => {
    if (!currentUserId || solicitandoPrestamo || estadoPrestamoExistente) return
    setSolicitandoPrestamo(true)

    try {
      let propietarioId = libro.propietarioId

      if (!propietarioId) {
        const { data: ejInfo, error: ejError } = await supabase
          .from('ejemplares')
          .select('propietario_id')
          .eq('id', libro.ejemplarId)
          .single()

        if (ejError || !ejInfo?.propietario_id) {
          throw new Error(m.errorLocalizarPropietario)
        }
        propietarioId = ejInfo.propietario_id
      }

      if (!propietarioId || propietarioId === currentUserId) {
        throw new Error(m.errorNoSolicitarPropio)
      }

      const propietarioIdSeguro: string = propietarioId

      const { error: insertError } = await supabase.from('prestamos').insert({
        ejemplar_id: libro.ejemplarId,
        propietario_id: propietarioIdSeguro,
        lector_id: currentUserId,
        club_id: libro.clubId || null,
        estado: 'solicitado',
      })

      if (insertError) throw insertError

      const { data: miPerfil } = await supabase
        .from('perfiles')
        .select('nombre, nombre_usuario')
        .eq('id', currentUserId)
        .maybeSingle()

      const nombreLimpio =
        miPerfil?.nombre?.trim() ||
        miPerfil?.nombre_usuario?.trim() ||
        m.lectorExlibrisUnico

      const nombreClub = libro.clubNombre || null

      const origenTexto = nombreClub
        ? `${m.origenEnClubPre}${nombreClub}${m.origenEnClubPost}`
        : m.origenBarrio

      const tituloAviso = nombreClub
        ? `${m.tituloAvisoClubPre}${nombreClub}`
        : m.tituloAvisoBarrio

      const cuerpoEmail = [
        `${nombreLimpio}${m.cuerpoPeticionMedio}${tituloActual}${m.cuerpoPeticionPost}${origenTexto}.`,
        m.cuerpoEmailLinea2,
      ].join('\n\n')

      await Promise.allSettled([
        enviarNotificacionPush({
          destinatarioId: propietarioIdSeguro,
          titulo: tituloAviso,
          cuerpo: `${nombreLimpio}${m.cuerpoPeticionMedio}${tituloActual}${m.cuerpoPeticionPost}${origenTexto}`,
          url: '/',
        }),
        enviarNotificacionEmail({
          tipo: 'usuario',
          destinatarioId: propietarioIdSeguro,
          asunto: `Exlibris${m.emailAsuntoMedio}${nombreLimpio}${m.emailAsuntoQuiereLeer}${tituloActual}${m.emailAsuntoPost}`,
          titulo: tituloAviso,
          cuerpo: cuerpoEmail,
          url: 'https://exlibris-app.vercel.app',
        }),
      ])

      setEstadoPrestamoExistente('solicitado')
      onActualizadoRef.current()
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : m.errorSolicitarPrestamo
      alert(`${m.errorEnviarSolicitud}: ${msg}`)
    } finally {
      setSolicitandoPrestamo(false)
    }
  }

  const guardarTituloAutor = async (e: React.FormEvent) => {
    e.preventDefault()
    if (guardandoMeta) return
    const tituloLimpio = tituloActual.trim()
    const autorLimpio = autorActual.trim()
    if (!tituloLimpio || !autorLimpio) return

    setGuardandoMeta(true)
    const { error } = await supabase
      .from('libros_catalogo')
      .update({ titulo: tituloLimpio, autor: autorLimpio })
      .eq('isbn', libro.isbn)

    setGuardandoMeta(false)
    if (!error) {
      setEditandoMeta(false)
      onActualizadoRef.current()
    } else {
      alert(`${m.errorActualizarFicha}: ${error.message}`)
    }
  }

  const guardarSinopsisManual = async (e: React.FormEvent) => {
    e.preventDefault()
    if (guardandoSinopsis) return
    setGuardandoSinopsis(true)

    const textoLimpio = sinopsis.trim()
    const { error } = await supabase
      .from('libros_catalogo')
      .update({ sinopsis: textoLimpio || null })
      .eq('isbn', libro.isbn)

    setGuardandoSinopsis(false)
    if (!error) {
      setSinopsis(textoLimpio)
      setEditandoSinopsis(false)
      onActualizadoRef.current()
    } else {
      alert(`${m.errorGuardarSinopsis}: ${error.message}`)
    }
  }

  const subirFotoPortada = async (file: File) => {
    if (subiendoPortada) return
    setSubiendoPortada(true)

    try {
      const imagenComprimida = await comprimirImagen(file)
      const rutaArchivo = `${libro.isbn}_${Date.now()}.jpg`

      const { error: uploadError } = await supabase.storage
        .from('portadas-libros')
        .upload(rutaArchivo, imagenComprimida, {
          contentType: 'image/jpeg',
          upsert: true,
        })

      if (uploadError) throw uploadError

      const { data: publicUrlData } = supabase.storage
        .from('portadas-libros')
        .getPublicUrl(rutaArchivo)

      const nuevaUrl = publicUrlData.publicUrl

      const { error: dbError } = await supabase
        .from('libros_catalogo')
        .update({ portada_url: nuevaUrl })
        .eq('isbn', libro.isbn)

      if (dbError) throw dbError

      setPortadaActual(nuevaUrl)
      setPortadaRota(false)
      onActualizadoRef.current()
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : m.errorDesconocido
      alert(`${m.errorSubirPortada}: ${msg}`)
    } finally {
      setSubiendoPortada(false)
    }
  }

  const cambiarEstado = async (nuevoEstado: string) => {
    setEstado(nuevoEstado)
    const { error } = await supabase
      .from('ejemplares')
      .update({ estado: nuevoEstado })
      .eq('id', libro.ejemplarId)

    if (!error) onActualizadoRef.current()
  }

  const cambiarGeneroManual = async (nuevoGenero: string) => {
    setGenero(nuevoGenero)
    const { error } = await supabase
      .from('libros_catalogo')
      .update({ genero: nuevoGenero })
      .eq('isbn', libro.isbn)

    if (!error) onActualizadoRef.current()
  }

  const toggleClub = async (clubId: string) => {
    if (guardandoVisibilidad) return
    setGuardandoVisibilidad(true)
    const yaCompartido = clubesCompartidos.includes(clubId)

    if (yaCompartido) {
      const { error } = await supabase
        .from('ejemplares_club')
        .delete()
        .eq('ejemplar_id', libro.ejemplarId)
        .eq('club_id', clubId)

      if (!error) {
        setClubesCompartidos((prev) => prev.filter((id) => id !== clubId))
        onActualizadoRef.current()
      }
    } else {
      const { error } = await supabase
        .from('ejemplares_club')
        .insert({ ejemplar_id: libro.ejemplarId, club_id: clubId })

      if (!error) {
        setClubesCompartidos((prev) => [...prev, clubId])
        onActualizadoRef.current()
      }
    }
    setGuardandoVisibilidad(false)
  }

  const toggleVisibilidadLocal = async () => {
    if (guardandoVisibilidad) return
    if (!visibleLocal && !codigoPostalUsuario) {
      alert(m.avisoCpRequerido)
      return
    }

    setGuardandoVisibilidad(true)
    const nuevoValor = !visibleLocal
    const { error } = await supabase
      .from('ejemplares')
      .update({ visible_local: nuevoValor })
      .eq('id', libro.ejemplarId)

    if (!error) {
      setVisibleLocal(nuevoValor)
      onActualizadoRef.current()
    } else {
      alert(`${m.errorVisibilidadLocal}: ${error.message}`)
    }
    setGuardandoVisibilidad(false)
  }

  const toggleVisibilidadAmigos = async () => {
    if (guardandoVisibilidad) return
    setGuardandoVisibilidad(true)
    const nuevoValor = !visibleAmigos
    const { error } = await supabase
      .from('ejemplares')
      .update({ visible_amigos: nuevoValor })
      .eq('id', libro.ejemplarId)

    if (!error) {
      setVisibleAmigos(nuevoValor)
      onActualizadoRef.current()
    } else {
      alert(`No se pudo actualizar la visibilidad para amigos: ${error.message}`)
    }
    setGuardandoVisibilidad(false)
  }

  const guardarResena = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!currentUserId || guardandoResena) return
    setGuardandoResena(true)

    const { error } = await supabase.from('resenas_libro').upsert(
      {
        isbn: libro.isbn,
        club_id: libro.clubId || null,
        usuario_id: currentUserId,
        puntuacion: miPuntuacion,
        comentario: miComentario.trim() || null,
      },
      { onConflict: 'isbn,usuario_id' }
    )

    setGuardandoResena(false)
    if (error) {
      alert(`${m.errorGuardarResena}: ${error.message}`)
    } else {
      await cargarResenasGlobales(libro.isbn, currentUserId, libro.clubId)
      onActualizadoRef.current()
    }
  }

  const eliminarLibro = async () => {
    if (!confirm(m.confirmarEliminarLibro)) return
    const { error } = await supabase.from('ejemplares').delete().eq('id', libro.ejemplarId)
    if (!error) {
      onActualizadoRef.current()
      onClose()
    }
  }

  const mediaEstrellas =
    resenas.length > 0
      ? (resenas.reduce((acc, r) => acc + r.puntuacion, 0) / resenas.length).toFixed(1)
      : null

  const resenasDelClub = resenas.filter((r) => r.es_del_club_actual)
  const resenasComunidad = resenas.filter((r) => !r.es_del_club_actual)

  const puedeEditarPortada = libro.esPropio || !portadaActual || portadaRota

  const detalleCpTexto = codigoPostalUsuario
    ? `${m.cpParentesisPre}${codigoPostalUsuario}${m.cpParentesisPost}`
    : m.zonaDesconocida

  return (
    <div
      className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        className="bg-white w-full sm:max-w-lg rounded-t-3xl sm:rounded-2xl max-h-[90vh] overflow-y-auto shadow-xl border border-stone-200"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sticky top-0 bg-white/95 backdrop-blur-xs border-b border-stone-100 px-5 py-3.5 flex items-center justify-between z-10">
          <span className="text-xs font-semibold text-stone-400 uppercase tracking-wider">
            {m.fichaDelEjemplar}
          </span>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-stone-400 hover:text-stone-700 rounded-full hover:bg-stone-100 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-5">
          <div className="flex gap-4">
            <div className="w-24 aspect-[2/3] bg-stone-100 rounded-xl overflow-hidden shrink-0 border border-stone-200 shadow-xs relative group">
              <PortadaLibro
                src={portadaActual}
                alt={tituloActual}
                isbn={libro.isbn}
                onImagenRota={() => setPortadaRota(true)}
              />

              {puedeEditarPortada && (
                <label
                  title={m.portadaTitle}
                  className="absolute inset-x-1.5 bottom-1.5 py-1.5 px-2 bg-stone-900/85 hover:bg-emerald-700 text-white rounded-lg text-[10px] font-semibold flex items-center justify-center gap-1 shadow-sm cursor-pointer transition"
                >
                  {subiendoPortada ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Camera className="w-3.5 h-3.5" />
                  )}
                  <span>{subiendoPortada ? m.subiendoPortada : m.botonFoto}</span>
                  <input
                    type="file"
                    accept="image/*"
                    capture="environment"
                    className="hidden"
                    disabled={subiendoPortada}
                    onChange={(e) => {
                      const file = e.target.files?.[0]
                      if (file) subirFotoPortada(file)
                      e.target.value = ''
                    }}
                  />
                </label>
              )}
            </div>

            <div className="space-y-1.5 flex-1 min-w-0">
              {editandoMeta ? (
                <form onSubmit={guardarTituloAutor} className="space-y-2">
                  <input
                    type="text"
                    required
                    value={tituloActual}
                    onChange={(e) => setTituloActual(e.target.value)}
                    placeholder={m.placeholderTitulo}
                    className="w-full px-2.5 py-1.5 bg-stone-50 border border-stone-300 rounded-lg text-xs font-bold text-stone-900 focus:outline-none focus:border-emerald-600"
                  />
                  <input
                    type="text"
                    required
                    value={autorActual}
                    onChange={(e) => setAutorActual(e.target.value)}
                    placeholder={m.placeholderAutor}
                    className="w-full px-2.5 py-1.5 bg-stone-50 border border-stone-300 rounded-lg text-xs text-stone-700 focus:outline-none focus:border-emerald-600"
                  />
                  <div className="flex gap-1.5">
                    <button
                      type="submit"
                      disabled={guardandoMeta}
                      className="px-2.5 py-1 bg-emerald-700 text-white rounded-lg text-[11px] font-semibold cursor-pointer"
                    >
                      {guardandoMeta ? m.guardando : m.guardar}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setTituloActual(libro.titulo)
                        setAutorActual(libro.autor)
                        setEditandoMeta(false)
                      }}
                      className="px-2.5 py-1 bg-stone-100 text-stone-600 rounded-lg text-[11px] font-medium cursor-pointer"
                    >
                      {m.cancelar}
                    </button>
                  </div>
                </form>
              ) : (
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h2 className="font-bold text-stone-900 text-base leading-snug">
                      {tituloActual}
                    </h2>
                    <p className="text-sm text-stone-600 font-medium mt-0.5">{autorActual}</p>
                  </div>
                  {libro.esPropio && (
                    <button
                      type="button"
                      onClick={() => setEditandoMeta(true)}
                      title={m.editarMetaTitle}
                      className="p-1.5 text-stone-500 hover:text-emerald-700 bg-stone-100 hover:bg-emerald-50 rounded-lg shrink-0 cursor-pointer transition"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              )}

              <div className="flex flex-wrap items-center gap-1.5 pt-1">
                {libro.esPropio ? (
                  <div className="inline-flex items-center gap-1 bg-stone-100 border border-stone-200 rounded-full px-2.5 py-0.5">
                    <Tag className="w-3 h-3 text-stone-500" />
                    <select
                      value={genero}
                      onChange={(e) => cambiarGeneroManual(e.target.value)}
                      aria-label={m.cambiarGeneroAria}
                      className="text-[11px] font-medium text-stone-700 bg-transparent focus:outline-none cursor-pointer"
                    >
                      {GENEROS_ESTANDAR.map((g) => (
                        <option key={g} value={g}>
                          {traducirGenero(g)}
                        </option>
                      ))}
                    </select>
                  </div>
                ) : (
                  <span className="inline-flex items-center gap-1 text-[11px] bg-stone-100 text-stone-700 px-2.5 py-0.5 rounded-full font-medium">
                    <Tag className="w-3 h-3 text-stone-500" />
                    {traducirGenero(genero)}
                  </span>
                )}

                <span className="text-[11px] text-stone-400">
                  {m.isbnPrefijo} {libro.isbn}
                </span>
              </div>

              {mediaEstrellas && (
                <div className="inline-flex items-center gap-1 text-xs font-semibold text-amber-800 bg-amber-50 border border-amber-200 px-2.5 py-0.5 rounded-full">
                  <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" />
                  <span>{mediaEstrellas} / 5</span>
                  <span className="text-amber-700/80 font-normal">
                    ({resenas.length} {resenas.length === 1 ? m.valoracionSingular : m.valoracionPlural})
                  </span>
                </div>
              )}

              {premios && (
                <div className="mt-2 inline-flex items-center gap-1.5 text-xs bg-amber-50 text-amber-900 border border-amber-200 px-2.5 py-1 rounded-lg font-medium">
                  <Award className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                  <span>{premios}</span>
                </div>
              )}
            </div>
          </div>

          {!libro.esPropio && (
            <div className="bg-emerald-50/70 border border-emerald-200/80 rounded-2xl p-3.5 space-y-3">
              <div className="text-xs">
                <p className="font-semibold text-stone-800">
                  {m.ejemplarDe} <span className="text-emerald-800">{libro.propietarioNombre}</span>
                </p>
                <p className="text-[11px] text-stone-500 mt-0.5">
                  {estadoPrestamoExistente === 'solicitado'
                    ? m.msgSolicitudEnviada
                    : estadoPrestamoExistente
                    ? m.msgPrestamoActivo
                    : estado === 'disponible'
                    ? m.msgDisponible
                    : m.msgNoDisponibleAhora}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {estadoPrestamoExistente ? (
                  <span className="flex-1 inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl text-xs font-semibold bg-amber-100 text-amber-900 border border-amber-200">
                    {estadoPrestamoExistente === 'solicitado' ? (
                      <>
                        <Clock className="w-4 h-4" />
                        <span>{m.badgeSolicitudEnviada}</span>
                      </>
                    ) : (
                      <>
                        <BookCheck className="w-4 h-4" />
                        <span>{m.badgePrestamoActivo}</span>
                      </>
                    )}
                  </span>
                ) : estado === 'disponible' ? (
                  <button
                    type="button"
                    onClick={solicitarPrestamoDesdeModal}
                    disabled={solicitandoPrestamo}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 px-4 py-2.5 bg-emerald-700 hover:bg-emerald-800 text-white rounded-xl text-xs font-semibold shadow-2xs cursor-pointer transition disabled:opacity-50"
                  >
                    {solicitandoPrestamo ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <HandHelping className="w-4 h-4" />
                    )}
                    <span>{solicitandoPrestamo ? m.enviando : m.solicitarPrestamo}</span>
                  </button>
                ) : (
                  <span className="flex-1 inline-flex items-center justify-center px-3.5 py-2.5 rounded-xl text-xs font-semibold bg-stone-200/80 text-stone-600">
                    {m.noDisponibleAhora}
                  </span>
                )}

                <button
                  type="button"
                  onClick={toggleDeseoDesdeModal}
                  disabled={guardandoDeseo}
                  className={`inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl text-xs font-semibold border transition cursor-pointer shrink-0 ${
                    enListaDeseos
                      ? 'bg-amber-100 border-amber-300 text-amber-900'
                      : 'bg-white border-stone-300 text-stone-700 hover:bg-stone-50'
                  }`}
                >
                  {enListaDeseos ? (
                    <>
                      <BookmarkCheck className="w-4 h-4 text-amber-700" />
                      <span>{m.enMeLoApunto}</span>
                    </>
                  ) : (
                    <>
                      <Bookmark className="w-4 h-4 text-amber-600" />
                      <span>{m.meLoApunto}</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          )}

          <div className="bg-stone-50 rounded-2xl p-4 border border-stone-100 space-y-2">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold text-stone-700 uppercase tracking-wider flex items-center gap-1.5">
                <BookOpen className="w-3.5 h-3.5 text-emerald-700" />
                <span>{m.sinopsisTitulo}</span>
              </h3>
              {libro.esPropio && !editandoSinopsis && (
                <button
                  type="button"
                  onClick={() => setEditandoSinopsis(true)}
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 hover:text-emerald-800 cursor-pointer"
                >
                  <Pencil className="w-3 h-3" />
                  <span>{sinopsis ? m.editar : m.anadir}</span>
                </button>
              )}
            </div>

            {editandoSinopsis ? (
              <form onSubmit={guardarSinopsisManual} className="space-y-2">
                <textarea
                  rows={4}
                  maxLength={2500}
                  value={sinopsis}
                  onChange={(e) => setSinopsis(e.target.value)}
                  placeholder={m.placeholderSinopsis}
                  className="w-full px-3 py-2 bg-white border border-stone-300 rounded-xl text-xs text-stone-800 placeholder:text-stone-400 focus:outline-none focus:border-emerald-600"
                />
                <div className="flex justify-end gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setSinopsis(libro.sinopsis || '')
                      setEditandoSinopsis(false)
                    }}
                    className="px-3 py-1.5 bg-stone-200/70 text-stone-700 rounded-lg text-[11px] font-medium cursor-pointer"
                  >
                    {m.cancelar}
                  </button>
                  <button
                    type="submit"
                    disabled={guardandoSinopsis}
                    className="px-3 py-1.5 bg-emerald-700 hover:bg-emerald-800 text-white rounded-lg text-[11px] font-semibold cursor-pointer disabled:opacity-50"
                  >
                    {guardandoSinopsis ? m.guardando : m.guardarSinopsis}
                  </button>
                </div>
              </form>
            ) : cargandoExtra ? (
              <p className="text-xs text-stone-400 italic">{m.buscandoDatos}</p>
            ) : sinopsis ? (
              <p className="text-xs text-stone-600 leading-relaxed whitespace-pre-line">
                {sinopsis}
              </p>
            ) : (
              <p className="text-xs text-stone-400 italic">
                {m.sinSinopsis}
              </p>
            )}
          </div>

          <CriticasPrensaLibro isbn={libro.isbn} />

          <div className="border-t border-stone-100 pt-4 space-y-3.5">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold text-stone-800 uppercase tracking-wider flex items-center gap-1.5">
                <MessageSquare className="w-3.5 h-3.5 text-emerald-700" />
                <span>{m.valoracionesTitulo}</span>
              </h3>
              {mediaEstrellas && (
                <span className="text-xs font-bold text-stone-700">★ {mediaEstrellas}</span>
              )}
            </div>

            {currentUserId && (
              <form
                onSubmit={guardarResena}
                className="bg-stone-50 border border-stone-200 rounded-2xl p-3.5 space-y-2.5"
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-stone-700">{m.tuValoracionLabel}</span>
                  <div className="flex items-center gap-1">
                    {[1, 2, 3, 4, 5].map((estrella) => (
                      <button
                        key={estrella}
                        type="button"
                        onClick={() => setMiPuntuacion(estrella)}
                        className="p-0.5 cursor-pointer transition-transform hover:scale-110"
                        title={`${estrella} ${
                          estrella === 1 ? m.estrellaSingular : m.estrellaPlural
                        }`}
                      >
                        <Star
                          className={`w-5 h-5 ${
                            estrella <= miPuntuacion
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
                  value={miComentario}
                  onChange={(e) => setMiComentario(e.target.value)}
                  placeholder={m.placeholderComentario}
                  className="w-full px-3 py-2 bg-white border border-stone-200 rounded-xl text-xs text-stone-800 placeholder:text-stone-400 focus:outline-none focus:border-emerald-600 resize-none"
                />

                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={guardandoResena}
                    className="px-3.5 py-1.5 bg-emerald-700 hover:bg-emerald-800 text-white rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    <Send className="w-3 h-3" />
                    <span>{guardandoResena ? m.guardando : m.publicarValoracion}</span>
                  </button>
                </div>
              </form>
            )}

            {cargandoResenas ? (
              <p className="text-xs text-stone-400 text-center py-2">{m.cargandoValoraciones}</p>
            ) : resenas.length === 0 ? (
              <p className="text-xs text-stone-400 text-center py-2">
                {m.sinValoraciones}
              </p>
            ) : (
              <div className="space-y-3">
                {resenasDelClub.length > 0 && (
                  <div className="space-y-2">
                    {libro.clubNombre && resenasComunidad.length > 0 && (
                      <p className="text-[10px] font-bold uppercase tracking-wider text-stone-400">
                        {m.enClubPrefijo}{libro.clubNombre}
                      </p>
                    )}
                    {resenasDelClub.map((r) => (
                      <div
                        key={r.id}
                        className="bg-white border border-stone-200/80 rounded-xl p-3 space-y-1"
                      >
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-bold text-stone-800">
                            {r.usuario_id === currentUserId
                              ? `${r.usuario_nombre}${m.tuSufijo}`
                              : r.usuario_nombre}
                          </span>
                          <div className="flex items-center gap-0.5">
                            {[1, 2, 3, 4, 5].map((n) => (
                              <Star
                                key={n}
                                className={`w-3 h-3 ${
                                  n <= r.puntuacion
                                    ? 'fill-amber-400 text-amber-400'
                                    : 'text-stone-200'
                                }`}
                              />
                            ))}
                          </div>
                        </div>
                        {r.comentario && (
                          <p className="text-xs text-stone-600 leading-relaxed">{r.comentario}</p>
                        )}
                      </div>
                    ))}
                  </div>
                )}

                {resenasComunidad.length > 0 && (
                  <div className="space-y-2">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-stone-400">
                      {m.otrosLectoresAnonimo}
                    </p>
                    {resenasComunidad.map((r) => (
                      <div
                        key={r.id}
                        className="bg-stone-50/70 border border-stone-200/70 rounded-xl p-3 space-y-1"
                      >
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-semibold text-stone-600">
                            {m.lectorExlibrisDefault}
                          </span>
                          <div className="flex items-center gap-0.5">
                            {[1, 2, 3, 4, 5].map((n) => (
                              <Star
                                key={n}
                                className={`w-3 h-3 ${
                                  n <= r.puntuacion
                                    ? 'fill-amber-400 text-amber-400'
                                    : 'text-stone-200'
                                }`}
                              />
                            ))}
                          </div>
                        </div>
                        {r.comentario && (
                          <p className="text-xs text-stone-600 leading-relaxed">{r.comentario}</p>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          {libro.esPropio && (
            <div className="space-y-4 border-t border-stone-100 pt-4">
              <div>
                <label className="block text-xs font-bold text-stone-700 uppercase tracking-wider mb-2">
                  {m.estadoDisponibilidadLabel}
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {[
                    { id: 'disponible', label: m.estadoDisponible },
                    { id: 'no_disponible', label: m.estadoNoDisponible },
                    { id: 'prestado', label: m.estadoPrestado },
                  ].map((op) => (
                    <button
                      key={op.id}
                      type="button"
                      onClick={() => cambiarEstado(op.id)}
                      className={`py-2 px-2 rounded-xl text-xs font-semibold border transition cursor-pointer ${
                        estado === op.id
                          ? 'bg-emerald-700 text-white border-emerald-700'
                          : 'bg-white text-stone-600 border-stone-200 hover:bg-stone-50'
                      }`}
                    >
                      {op.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-stone-700 uppercase tracking-wider mb-2 flex items-center gap-1.5">
                  <MapPin className="w-3.5 h-3.5 text-sky-600" />
                  {m.prestamoVecinalLabel}
                </label>
                <button
                  type="button"
                  onClick={toggleVisibilidadLocal}
                  disabled={guardandoVisibilidad}
                  className={`w-full px-3.5 py-2.5 rounded-xl border text-left transition flex items-center justify-between gap-3 cursor-pointer ${
                    visibleLocal
                      ? 'bg-sky-50 border-sky-200 text-sky-950'
                      : 'bg-white border-stone-200 text-stone-600 hover:bg-stone-50'
                  }`}
                >
                  <div>
                    <p className="text-xs font-semibold">
                      {visibleLocal
                        ? `${m.compartidoZonaPre}${codigoPostalUsuario ? detalleCpTexto : ''}`
                        : `${m.compartirZonaPre}${codigoPostalUsuario ? detalleCpTexto : m.zonaDesconocida}?`}
                    </p>
                    <p className="text-[11px] text-stone-500 mt-0.5">
                      {visibleLocal ? m.descVisibleLocal : m.descOcultoLocal}
                    </p>
                  </div>
                  <span
                    className={`w-5 h-5 rounded-md flex items-center justify-center shrink-0 ${
                      visibleLocal ? 'bg-sky-600 text-white' : 'border border-stone-300 bg-white'
                    }`}
                  >
                    {visibleLocal && <Check className="w-3.5 h-3.5" />}
                  </span>
                </button>
              </div>

              <div>
                <label className="block text-xs font-bold text-stone-700 uppercase tracking-wider mb-2 flex items-center gap-1.5">
                  <UserPlus className="w-3.5 h-3.5 text-emerald-700" />
                  <span>Red de amigos</span>
                </label>
                <button
                  type="button"
                  onClick={toggleVisibilidadAmigos}
                  disabled={guardandoVisibilidad}
                  className={`w-full px-3.5 py-2.5 rounded-xl border text-left transition flex items-center justify-between gap-3 cursor-pointer ${
                    visibleAmigos
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-950'
                      : 'bg-white border-stone-200 text-stone-600 hover:bg-stone-50'
                  }`}
                >
                  <div>
                    <p className="text-xs font-semibold">
                      {visibleAmigos ? 'Visible para tus amigos' : 'Oculto para tus amigos'}
                    </p>
                    <p className="text-[11px] text-stone-500 mt-0.5">
                      {visibleAmigos
                        ? 'Tus amigos aceptados pueden ver este ejemplar y solicitártelo.'
                        : 'Solo se mostrará a tus amigos si activas esta opción.'}
                    </p>
                  </div>
                  <span
                    className={`w-5 h-5 rounded-md flex items-center justify-center shrink-0 ${
                      visibleAmigos ? 'bg-emerald-700 text-white' : 'border border-stone-300 bg-white'
                    }`}
                  >
                    {visibleAmigos && <Check className="w-3.5 h-3.5" />}
                  </span>
                </button>
              </div>

              <div>
                <label className="block text-xs font-bold text-stone-700 uppercase tracking-wider mb-2 flex items-center gap-1.5">
                  <Users className="w-3.5 h-3.5 text-emerald-700" />
                  {m.visibleClubesLabel}
                </label>
                {misClubes.length === 0 ? (
                  <p className="text-xs text-stone-400">
                    {m.sinClubesMsg}
                  </p>
                ) : (
                  <div className="space-y-2">
                    {misClubes.map((club) => {
                      const activo = clubesCompartidos.includes(club.id)
                      return (
                        <button
                          key={club.id}
                          type="button"
                          onClick={() => toggleClub(club.id)}
                          disabled={guardandoVisibilidad}
                          className={`w-full px-3.5 py-2.5 rounded-xl border text-xs font-medium flex items-center justify-between transition cursor-pointer ${
                            activo
                              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                              : 'bg-white border-stone-200 text-stone-600 hover:bg-stone-50'
                          }`}
                        >
                          <span>{club.nombre}</span>
                          <span
                            className={`w-5 h-5 rounded-md flex items-center justify-center ${
                              activo ? 'bg-emerald-700 text-white' : 'border border-stone-300'
                            }`}
                          >
                            {activo && <Check className="w-3.5 h-3.5" />}
                          </span>
                        </button>
                      )
                    })}
                  </div>
                )}
              </div>

              <div className="pt-2">
                <button
                  type="button"
                  onClick={eliminarLibro}
                  className="w-full py-2.5 text-xs font-medium text-red-600 hover:bg-red-50 rounded-xl flex items-center justify-center gap-1.5 transition cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  {m.eliminarEjemplar}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}