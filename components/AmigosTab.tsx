'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { QRCodeSVG } from 'qrcode.react'
import { createClient } from '@/utils/supabase/client'
import { enviarNotificacionPush } from '@/utils/notificaciones'
import { enviarNotificacionEmail } from '@/utils/notificacionesEmail'
import { useIdioma } from '@/context/IdiomaContext'
import LibroModal, { LibroDetalle } from '@/components/LibroModal'
import PortadaLibro from '@/components/PortadaLibro'
import {
  Award,
  Bookmark,
  BookmarkCheck,
  Check,
  Clock,
  Copy,
  KeyRound,
  LayoutGrid,
  List,
  QrCode,
  RefreshCw,
  Search,
  Send,
  Share2,
  Star,
  Tag,
  UserCheck,
  UserMinus,
  UserPlus,
  Users,
  X,
} from 'lucide-react'

interface PerfilAmigo {
  id: string
  nombre: string | null
  nombre_usuario: string | null
  avatar_url: string | null
  codigo_amigo?: string | null
}

interface AmistadRow {
  id: string
  solicitante_id: string
  receptor_id: string
  estado: 'pendiente' | 'aceptada'
  created_at: string
}

interface EjemplarAmigo {
  id: string
  isbn: string
  estado: string
  propietario_id: string
  propietario_nombre: string
  resenas_count: number
  media_estrellas: string | null
  libros_catalogo: {
    isbn: string
    titulo: string
    autor: string
    portada_url: string
    genero?: string | null
    sinopsis?: string | null
    premios?: string | null
  }
}

interface AmigosTabProps {
  userId: string
  codigoAmigoUrl?: string | null
  onConsumirCodigoUrl?: () => void
  onSolicitado: () => void
}

function getBaseUrl(): string {
  const origin =
    typeof window !== 'undefined' ? window.location.origin : 'https://www.exlibrislectura.com'
  return process.env.NEXT_PUBLIC_SITE_URL?.trim().replace(/\/$/, '') || origin
}

export default function AmigosTab({
  userId,
  codigoAmigoUrl,
  onConsumirCodigoUrl,
  onSolicitado,
}: AmigosTabProps) {
  const { t, idioma } = useIdioma()
  const supabase = createClient()

  const traducirGenero = (genero?: string | null) => {
    if (!genero) return t.generos?.Otros || 'Otros'
    return t.generos?.[genero] || genero
  }

  const [miCodigoAmigo, setMiCodigoAmigo] = useState<string>('')
  const [mostrarMiQr, setMostrarMiQr] = useState(false)
  const [regenerandoCodigo, setRegenerandoCodigo] = useState(false)
  const [copiadoCodigo, setCopiadoCodigo] = useState(false)
  const [copiadoEnlace, setCopiadoEnlace] = useState(false)

  const [mostrarFormCodigo, setMostrarFormCodigo] = useState(false)
  const [codigoEntrada, setCodigoEntrada] = useState('')
  const [modalSolicitudUrlAbierto, setModalSolicitudUrlAbierto] = useState(false)
  const [enviandoSolicitud, setEnviandoSolicitud] = useState(false)

  const [amistades, setAmistades] = useState<AmistadRow[]>([])
  const [perfilesMap, setPerfilesMap] = useState<Record<string, PerfilAmigo>>({})
  const perfilesRef = useRef<Record<string, PerfilAmigo>>({})
  useEffect(() => {
    perfilesRef.current = perfilesMap
  }, [perfilesMap])

  const [librosAmigos, setLibrosAmigos] = useState<EjemplarAmigo[]>([])
  const [cargando, setCargando] = useState(true)
  const [cargandoLibros, setCargandoLibros] = useState(false)

  const [vista, setVista] = useState<'grid' | 'lista'>('grid')
  const [busqueda, setBusqueda] = useState('')
  const [amigoFiltro, setAmigoFiltro] = useState<string>('todos')
  const [soloDisponibles, setSoloDisponibles] = useState(false)
  const [generoFiltro, setGeneroFiltro] = useState<string>('Todos')
  const [libroSeleccionado, setLibroSeleccionado] = useState<LibroDetalle | null>(null)
  const scrollAmigosRef = useRef<number>(0)
  const restaurarScrollAmigosRef = useRef<boolean>(false)

  useEffect(() => {
    if (libroSeleccionado !== null || !restaurarScrollAmigosRef.current) return
    restaurarScrollAmigosRef.current = false
    const destinoY = scrollAmigosRef.current

    requestAnimationFrame(() => {
      window.scrollTo({ top: destinoY, behavior: 'auto' })
    })
  }, [libroSeleccionado])

  const [solicitandoId, setSolicitandoId] = useState<string | null>(null)
  const [ejemplaresSolicitados, setEjemplaresSolicitados] = useState<Set<string>>(new Set())
  const [deseosIsbns, setDeseosIsbns] = useState<Set<string>>(new Set())
  const [guardandoDeseoId, setGuardandoDeseoId] = useState<string | null>(null)

  const cargarMiPerfil = useCallback(async () => {
    const [{ data: perfil }, { data: codigoData }] = await Promise.all([
      supabase
        .from('perfiles')
        .select('id, nombre, nombre_usuario, avatar_url')
        .eq('id', userId)
        .maybeSingle(),
      supabase.rpc('obtener_mi_codigo_amigo'),
    ])

    if (perfil) {
      setPerfilesMap((prev) => ({ ...prev, [userId]: perfil }))
    }
    if (typeof codigoData === 'string') {
      setMiCodigoAmigo(codigoData)
    }
  }, [supabase, userId])

  const cargarMisDeseos = useCallback(async () => {
    const { data } = await supabase
      .from('lista_deseos')
      .select('isbn')
      .eq('usuario_id', userId)

    if (data) {
      setDeseosIsbns(new Set(data.map((d) => d.isbn)))
    }
  }, [supabase, userId])

  const cargarMisSolicitudesActivas = useCallback(async () => {
    const { data } = await supabase
      .from('prestamos')
      .select('ejemplar_id')
      .eq('lector_id', userId)
      .in('estado', ['solicitado', 'aceptado', 'entregado'])

    if (data) {
      setEjemplaresSolicitados(new Set(data.map((p) => p.ejemplar_id)))
    }
  }, [supabase, userId])

  const cargarLibrosDeAmigos = useCallback(
    async (idsAmigos: string[], mapaPerfiles: Record<string, PerfilAmigo>) => {
      if (idsAmigos.length === 0) {
        setLibrosAmigos([])
        setCargandoLibros(false)
        return
      }

      setCargandoLibros(true)
      try {
        const { data: ejemplaresData, error } = await supabase
          .from('ejemplares')
          .select('id, isbn, estado, propietario_id')
          .in('propietario_id', idsAmigos)
          .eq('visible_amigos', true)
          .in('estado', ['disponible', 'prestado'])

        if (error || !ejemplaresData || ejemplaresData.length === 0) {
          setLibrosAmigos([])
          return
        }

        const isbns = Array.from(new Set(ejemplaresData.map((e) => e.isbn)))
        const [{ data: catalogoData }, { data: resenasData }] = await Promise.all([
          supabase
            .from('libros_catalogo')
            .select('isbn, titulo, autor, portada_url, genero, sinopsis, premios')
            .in('isbn', isbns),
          supabase.from('resenas_libro').select('isbn, puntuacion').in('isbn', isbns),
        ])

        const lista: EjemplarAmigo[] = ejemplaresData.map((ej) => {
          const perfil = mapaPerfiles[ej.propietario_id]
          const resenasLibro = resenasData?.filter((r) => r.isbn === ej.isbn) || []
          const media =
            resenasLibro.length > 0
              ? (
                  resenasLibro.reduce((acc, r) => acc + r.puntuacion, 0) / resenasLibro.length
                ).toFixed(1)
              : null

          return {
            id: ej.id,
            isbn: ej.isbn,
            estado: ej.estado,
            propietario_id: ej.propietario_id,
            propietario_nombre:
              perfil?.nombre ||
              perfil?.nombre_usuario ||
              `Lector ${ej.propietario_id.slice(0, 4)}`,
            resenas_count: resenasLibro.length,
            media_estrellas: media,
            libros_catalogo: catalogoData?.find((cat) => cat.isbn === ej.isbn) || {
              isbn: ej.isbn,
              titulo: `ISBN: ${ej.isbn}`,
              autor: 'Sin datos de catálogo',
              portada_url: '',
              genero: 'Otros',
              sinopsis: null,
              premios: null,
            },
          }
        })

        lista.sort((a, b) => {
          const dispA = a.estado === 'disponible' ? 0 : 1
          const dispB = b.estado === 'disponible' ? 0 : 1
          if (dispA !== dispB) return dispA - dispB
          return (a.libros_catalogo?.titulo || '').localeCompare(
            b.libros_catalogo?.titulo || '',
            idioma,
            { sensitivity: 'base' }
          )
        })

        setLibrosAmigos(lista)
      } finally {
        setCargandoLibros(false)
      }
    },
    [supabase, idioma]
  )

  const cargarRedAmigos = useCallback(async () => {
    setCargando(true)
    try {
      const { data: filas, error } = await supabase
        .from('amistades')
        .select('id, solicitante_id, receptor_id, estado, created_at')
        .or(`solicitante_id.eq.${userId},receptor_id.eq.${userId}`)
        .order('created_at', { ascending: false })

      if (error) {
        setAmistades([])
        setLibrosAmigos([])
        return
      }

      const listaAmistades = (filas || []) as AmistadRow[]
      setAmistades(listaAmistades)

      const otrosIds = Array.from(
        new Set(
          listaAmistades.map((a) =>
            a.solicitante_id === userId ? a.receptor_id : a.solicitante_id
          )
        )
      )

      let nuevoMapa: Record<string, PerfilAmigo> = {}
      if (otrosIds.length > 0) {
        const { data: perfilesData } = await supabase
          .from('perfiles')
          .select('id, nombre, nombre_usuario, avatar_url')
          .in('id', otrosIds)

        if (perfilesData) {
          nuevoMapa = perfilesData.reduce<Record<string, PerfilAmigo>>((acc, p) => {
            acc[p.id] = p
            return acc
          }, {})
        }
      }

      const mapaCombinado = { ...perfilesRef.current, ...nuevoMapa }
      setPerfilesMap(mapaCombinado)

      const idsAceptados = listaAmistades
        .filter((a) => a.estado === 'aceptada')
        .map((a) => (a.solicitante_id === userId ? a.receptor_id : a.solicitante_id))

      await cargarLibrosDeAmigos(idsAceptados, mapaCombinado)
    } finally {
      setCargando(false)
    }
  }, [supabase, userId, cargarLibrosDeAmigos])

  useEffect(() => {
    if (!codigoAmigoUrl || cargando) return
    setCodigoEntrada(codigoAmigoUrl.trim().toUpperCase())
    setModalSolicitudUrlAbierto(true)
    onConsumirCodigoUrl?.()
  }, [codigoAmigoUrl, cargando, onConsumirCodigoUrl])

  useEffect(() => {
    cargarMiPerfil()
    cargarMisDeseos()
    cargarMisSolicitudesActivas()
    cargarRedAmigos()
  }, [cargarMiPerfil, cargarMisDeseos, cargarMisSolicitudesActivas, cargarRedAmigos])

  const solicitudesRecibidas = useMemo(
    () => amistades.filter((a) => a.estado === 'pendiente' && a.receptor_id === userId),
    [amistades, userId]
  )

  const solicitudesEnviadas = useMemo(
    () => amistades.filter((a) => a.estado === 'pendiente' && a.solicitante_id === userId),
    [amistades, userId]
  )

  const amigosAceptados = useMemo(() => {
    return amistades
      .filter((a) => a.estado === 'aceptada')
      .map((a) => {
        const otroId = a.solicitante_id === userId ? a.receptor_id : a.solicitante_id
        const perfil = perfilesMap[otroId]
        return {
          amistadId: a.id,
          id: otroId,
          nombre:
            perfil?.nombre || perfil?.nombre_usuario || `Lector ${otroId.slice(0, 4)}`,
        }
      })
      .sort((a, b) => a.nombre.localeCompare(b.nombre, idioma))
  }, [amistades, userId, perfilesMap, idioma])

  const cerrarModalSolicitudUrl = () => {
    if (enviandoSolicitud) return
    setModalSolicitudUrlAbierto(false)
    setCodigoEntrada('')
  }

  const enviarSolicitudPorCodigo = async (rawCodigo: string) => {
    const clean = rawCodigo.trim().toUpperCase()
    if (!clean || enviandoSolicitud) return
    setEnviandoSolicitud(true)

    try {
      const { data, error } = await supabase.rpc('enviar_solicitud_amistad_por_codigo', {
        p_codigo: clean,
      })

      if (error) throw error

      const res = data as {
        ok?: boolean
        motivo?: string
        estado?: string
        receptor_id?: string
        receptor_nombre?: string
      }

      if (!res?.ok) {
        if (res?.motivo === 'es_uno_mismo') {
          alert('Ese es tu propio código de amigo.')
        } else {
          alert('No se encontró ningún lector con ese código.')
        }
        return
      }

      const { data: miPerfil } = await supabase
        .from('perfiles')
        .select('nombre, nombre_usuario')
        .eq('id', userId)
        .maybeSingle()

      const nombreEmisor =
        miPerfil?.nombre?.trim() || miPerfil?.nombre_usuario?.trim() || 'Un lector'

      if (res.receptor_id && res.estado === 'pendiente') {
        await Promise.allSettled([
          enviarNotificacionPush({
            destinatarioId: res.receptor_id,
            titulo: 'Nueva solicitud de amistad en Exlibris',
            cuerpo: `${nombreEmisor} quiere conectarse contigo para compartir estantería.`,
            url: '/',
          }),
          enviarNotificacionEmail({
            tipo: 'usuario',
            destinatarioId: res.receptor_id,
            asunto: `Exlibris · ${nombreEmisor} quiere ser tu amigo`,
            titulo: 'Nueva solicitud de amistad',
            cuerpo: `${nombreEmisor} ha enviado una solicitud para conectar estanterías en Exlibris.`,
            url: getBaseUrl(),
          }),
        ])
      }

      if (res.estado === 'ya_amigos') {
        alert(`Ya estáis conectados con ${res.receptor_nombre || 'este lector'}.`)
      } else if (res.estado === 'aceptada_mutua') {
        alert(`¡Ya sois amigos con ${res.receptor_nombre || 'este lector'}!`)
      } else {
        alert(`Solicitud enviada a ${res.receptor_nombre || 'el lector'}.`)
      }

      setCodigoEntrada('')
      setMostrarFormCodigo(false)
      setModalSolicitudUrlAbierto(false)
      await cargarRedAmigos()
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : 'No se pudo enviar la solicitud.')
    } finally {
      setEnviandoSolicitud(false)
    }
  }

  const aceptarSolicitud = async (amistadId: string) => {
    const { error } = await supabase
      .from('amistades')
      .update({ estado: 'aceptada', updated_at: new Date().toISOString() })
      .eq('id', amistadId)
      .eq('receptor_id', userId)

    if (error) {
      alert(`No se pudo aceptar la solicitud: ${error.message}`)
      return
    }
    await cargarRedAmigos()
  }

  const eliminarRelacion = async (amistadId: string, confirmMsg?: string) => {
    if (confirmMsg && !window.confirm(confirmMsg)) return
    const { error } = await supabase.from('amistades').delete().eq('id', amistadId)
    if (error) {
      alert(`No se pudo completar la acción: ${error.message}`)
      return
    }
    if (amigoFiltro !== 'todos') setAmigoFiltro('todos')
    await cargarRedAmigos()
  }

  const regenerarCodigo = async () => {
    if (regenerandoCodigo) return
    setRegenerandoCodigo(true)
    try {
      const { data, error } = await supabase.rpc('regenerar_mi_codigo_amigo')
      if (error) throw error
      if (typeof data === 'string' && data) {
        setMiCodigoAmigo(data)
        setCopiadoCodigo(false)
        setCopiadoEnlace(false)
      }
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : 'No se pudo regenerar el código.')
    } finally {
      setRegenerandoCodigo(false)
    }
  }

  const urlInvitacionAmigo = miCodigoAmigo
    ? `${getBaseUrl()}/?amigo=${miCodigoAmigo}`
    : ''

  const copiarTexto = async (texto: string, tipo: 'codigo' | 'enlace') => {
    if (!texto) return
    await navigator.clipboard.writeText(texto)
    if (tipo === 'codigo') {
      setCopiadoCodigo(true)
      setTimeout(() => setCopiadoCodigo(false), 2000)
    } else {
      setCopiadoEnlace(true)
      setTimeout(() => setCopiadoEnlace(false), 2000)
    }
  }

  const compartirInvitacionAmigo = async () => {
    if (!urlInvitacionAmigo) return
    const texto = `Conectemos nuestras estanterías en Exlibris con mi código ${miCodigoAmigo}: ${urlInvitacionAmigo}`
    if (typeof navigator !== 'undefined' && navigator.share) {
      try {
        await navigator.share({
          title: 'Mi código de amigo en Exlibris',
          text: texto,
          url: urlInvitacionAmigo,
        })
        return
      } catch {
        // Usuario canceló o no soportado
      }
    }
    await copiarTexto(urlInvitacionAmigo, 'enlace')
  }

  const toggleDeseo = async (item: EjemplarAmigo) => {
    if (guardandoDeseoId) return
    setGuardandoDeseoId(item.id)
    const yaGuardado = deseosIsbns.has(item.isbn)

    if (yaGuardado) {
      const { error } = await supabase
        .from('lista_deseos')
        .delete()
        .eq('usuario_id', userId)
        .eq('isbn', item.isbn)

      if (!error) {
        setDeseosIsbns((prev) => {
          const copia = new Set(prev)
          copia.delete(item.isbn)
          return copia
        })
      }
    } else {
      const { error } = await supabase.from('lista_deseos').upsert(
        {
          usuario_id: userId,
          ejemplar_id: item.id,
          club_id: null,
          isbn: item.isbn,
          titulo: item.libros_catalogo.titulo,
          autor: item.libros_catalogo.autor,
          portada_url: item.libros_catalogo.portada_url || '',
          propietario_nombre: item.propietario_nombre,
        },
        { onConflict: 'usuario_id,isbn' }
      )

      if (!error) {
        setDeseosIsbns((prev) => new Set(prev).add(item.isbn))
      }
    }
    setGuardandoDeseoId(null)
  }

  const solicitarPrestamoAmigo = async (item: EjemplarAmigo) => {
    if (item.estado !== 'disponible' || solicitandoId || ejemplaresSolicitados.has(item.id)) {
      return
    }
    setSolicitandoId(item.id)

    try {
      const { error } = await supabase.from('prestamos').insert({
        ejemplar_id: item.id,
        propietario_id: item.propietario_id,
        lector_id: userId,
        club_id: null,
        estado: 'solicitado',
      })

      if (error) {
        alert(`No se pudo solicitar el préstamo: ${error.message}`)
        return
      }

      setEjemplaresSolicitados((prev) => new Set(prev).add(item.id))

      const { data: miPerfil } = await supabase
        .from('perfiles')
        .select('nombre, nombre_usuario')
        .eq('id', userId)
        .maybeSingle()

      const nombreLector =
        miPerfil?.nombre?.trim() || miPerfil?.nombre_usuario?.trim() || 'Un amigo'
      const tituloLibro = item.libros_catalogo.titulo

      await Promise.allSettled([
        enviarNotificacionPush({
          destinatarioId: item.propietario_id,
          titulo: 'Petición de libro de un amigo',
          cuerpo: `${nombreLector} quiere leer "${tituloLibro}".`,
          url: '/',
        }),
        enviarNotificacionEmail({
          tipo: 'usuario',
          destinatarioId: item.propietario_id,
          asunto: `Exlibris · ${nombreLector} quiere leer "${tituloLibro}"`,
          titulo: 'Petición de libro de un amigo',
          cuerpo: `${nombreLector} ha solicitado leer "${tituloLibro}" desde vuestra red de amigos en Exlibris.`,
          url: getBaseUrl(),
        }),
      ])

      alert(`Solicitud enviada a ${item.propietario_nombre}.`)
      onSolicitado()
    } finally {
      setSolicitandoId(null)
    }
  }

  const abrirDetalle = (item: EjemplarAmigo) => {
  scrollAmigosRef.current = window.scrollY
  restaurarScrollAmigosRef.current = true
  setLibroSeleccionado({
    ejemplarId: item.id,
    estado: item.estado,
    propietarioId: item.propietario_id,
    propietarioNombre: item.propietario_nombre,
    esPropio: false,
    isbn: item.libros_catalogo.isbn,
    titulo: item.libros_catalogo.titulo,
    autor: item.libros_catalogo.autor,
    portada_url: item.libros_catalogo.portada_url,
    genero: item.libros_catalogo.genero,
    sinopsis: item.libros_catalogo.sinopsis,
    premios: item.libros_catalogo.premios,
    clubId: null,
    clubNombre: null,
  })
}

  const librosBaseFiltrados = useMemo(() => {
    const termino = busqueda.trim().toLowerCase()
    return librosAmigos.filter((l) => {
      if (amigoFiltro !== 'todos' && l.propietario_id !== amigoFiltro) return false
      if (soloDisponibles && l.estado !== 'disponible') return false
      if (termino) {
        const coincide =
          l.libros_catalogo?.titulo?.toLowerCase().includes(termino) ||
          l.libros_catalogo?.autor?.toLowerCase().includes(termino) ||
          l.propietario_nombre.toLowerCase().includes(termino)
        if (!coincide) return false
      }
      return true
    })
  }, [librosAmigos, busqueda, amigoFiltro, soloDisponibles])

  const conteoPorGenero = useMemo(() => {
    return librosBaseFiltrados.reduce<Record<string, number>>((acc, item) => {
      const g = item.libros_catalogo?.genero || 'Otros'
      acc[g] = (acc[g] || 0) + 1
      return acc
    }, {})
  }, [librosBaseFiltrados])

  const generosDisponibles = useMemo(() => {
    const presentes = Object.keys(conteoPorGenero).sort((a, b) => a.localeCompare(b, idioma))
    return ['Todos', ...presentes]
  }, [conteoPorGenero, idioma])

  const librosFiltrados = useMemo(() => {
    if (generoFiltro === 'Todos') return librosBaseFiltrados
    return librosBaseFiltrados.filter(
      (l) => (l.libros_catalogo?.genero || 'Otros') === generoFiltro
    )
  }, [librosBaseFiltrados, generoFiltro])

  if (cargando) {
    return <div className="py-12 text-center text-xs text-stone-500">Cargando red de amigos...</div>
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-lg font-bold text-stone-900">Amigos</h1>
          <p className="text-xs text-stone-500">
            {amigosAceptados.length}{' '}
            {amigosAceptados.length === 1 ? 'amigo conectado' : 'amigos conectados'} ·{' '}
            {librosAmigos.length}{' '}
            {librosAmigos.length === 1 ? 'libro visible' : 'libros visibles'}
          </p>
        </div>

        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => setMostrarMiQr((prev) => !prev)}
            className="py-2 px-3 bg-white border border-stone-300 hover:bg-stone-50 text-stone-800 font-medium rounded-xl text-xs flex items-center gap-1.5 cursor-pointer"
          >
            <QrCode className="w-3.5 h-3.5 text-emerald-700" />
            <span>Mi código / QR</span>
          </button>

          <button
            type="button"
            onClick={() => setMostrarFormCodigo((prev) => !prev)}
            className="py-2 px-3 bg-emerald-700 hover:bg-emerald-800 text-white font-medium rounded-xl text-xs flex items-center gap-1.5 shadow-2xs cursor-pointer"
          >
            <UserPlus className="w-3.5 h-3.5" />
            <span>Añadir código</span>
          </button>
        </div>
      </div>

      {mostrarMiQr && (
        <div className="bg-white border border-stone-200 rounded-2xl p-4 shadow-2xs space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-xs font-bold text-stone-900">
              <KeyRound className="w-4 h-4 text-emerald-700" />
              <span>Tu código privado de amigo</span>
            </div>
            <button
              type="button"
              onClick={() => setMostrarMiQr(false)}
              className="p-1 text-stone-400 hover:text-stone-700 rounded-lg cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="flex flex-col sm:flex-row items-center gap-4">
            {urlInvitacionAmigo && (
              <div className="bg-[#FAF8F5] p-2.5 rounded-xl border border-stone-200 shrink-0">
                <QRCodeSVG
                  value={urlInvitacionAmigo}
                  size={124}
                  bgColor="#FAF8F5"
                  fgColor="#1C1917"
                  level="M"
                />
              </div>
            )}

            <div className="flex-1 w-full space-y-2.5">
              <p className="text-xs text-stone-600 leading-relaxed">
                Comparte tu código o QR con personas de confianza. Nadie puede buscarte por
                nombre o correo, y siempre tendrás que aceptar la solicitud.
              </p>

              <div className="flex items-center justify-between bg-stone-50 border border-stone-200 rounded-xl px-3 py-2">
                <span className="font-mono text-sm font-bold tracking-widest text-stone-900">
                  {miCodigoAmigo || '--------'}
                </span>
                <button
                  type="button"
                  onClick={() => copiarTexto(miCodigoAmigo, 'codigo')}
                  className="px-2.5 py-1 bg-white border border-stone-200 hover:bg-stone-100 rounded-lg text-xs font-semibold text-stone-800 inline-flex items-center gap-1 cursor-pointer"
                >
                  {copiadoCodigo ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-700" />
                      <span className="text-emerald-700">Copiado</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      <span>Código</span>
                    </>
                  )}
                </button>
              </div>

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => copiarTexto(urlInvitacionAmigo, 'enlace')}
                  className="px-3 py-1.5 bg-white border border-stone-300 hover:bg-stone-50 rounded-xl text-xs font-semibold text-stone-800 inline-flex items-center gap-1.5 cursor-pointer"
                >
                  {copiadoEnlace ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-700" />
                      <span className="text-emerald-700">Enlace copiado</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      <span>Copiar enlace</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={compartirInvitacionAmigo}
                  className="px-3 py-1.5 bg-stone-900 hover:bg-stone-800 text-white rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Share2 className="w-3.5 h-3.5" />
                  <span>Compartir</span>
                </button>

                <button
                  type="button"
                  disabled={regenerandoCodigo}
                  onClick={regenerarCodigo}
                  className="px-3 py-1.5 bg-stone-100 hover:bg-stone-200 text-stone-700 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>{regenerandoCodigo ? 'Renovando...' : 'Regenerar código'}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {mostrarFormCodigo && (
        <form
          onSubmit={(e) => {
            e.preventDefault()
            enviarSolicitudPorCodigo(codigoEntrada)
          }}
          className="bg-white p-4 rounded-2xl border border-stone-200 shadow-2xs space-y-2.5"
        >
          <label className="block text-xs font-semibold text-stone-700">
            Introduce el código de amigo de la otra persona
          </label>
          <div className="flex gap-2">
            <input
              type="text"
              value={codigoEntrada}
              onChange={(e) => setCodigoEntrada(e.target.value.toUpperCase())}
              placeholder="EJ: 8K4M2P9Q"
              className="flex-1 px-3 py-2 border border-stone-300 rounded-xl text-xs uppercase font-mono focus:outline-none focus:border-emerald-600"
              required
            />
            <button
              type="submit"
              disabled={enviandoSolicitud}
              className="px-4 py-2 bg-stone-900 hover:bg-stone-800 text-white rounded-xl text-xs font-semibold cursor-pointer disabled:opacity-50"
            >
              {enviandoSolicitud ? 'Enviando...' : 'Solicitar'}
            </button>
          </div>
        </form>
      )}

      {solicitudesRecibidas.length > 0 && (
        <div className="bg-amber-50/70 border border-amber-200 rounded-2xl p-3.5 space-y-2">
          <div className="text-xs font-bold text-amber-950 flex items-center gap-1.5">
            <UserCheck className="w-4 h-4 text-amber-700" />
            <span>Solicitudes pendientes ({solicitudesRecibidas.length})</span>
          </div>
          <div className="divide-y divide-amber-200/70">
            {solicitudesRecibidas.map((sol) => {
              const perfil = perfilesMap[sol.solicitante_id]
              const nombre =
                perfil?.nombre ||
                perfil?.nombre_usuario ||
                `Lector ${sol.solicitante_id.slice(0, 4)}`
              return (
                <div
                  key={sol.id}
                  className="py-2 flex items-center justify-between gap-2 text-xs"
                >
                  <span className="font-semibold text-stone-900 truncate">{nombre}</span>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => aceptarSolicitud(sol.id)}
                      className="px-2.5 py-1 bg-emerald-700 hover:bg-emerald-800 text-white rounded-lg text-[11px] font-semibold cursor-pointer"
                    >
                      Aceptar
                    </button>
                    <button
                      type="button"
                      onClick={() => eliminarRelacion(sol.id)}
                      className="px-2.5 py-1 bg-white border border-stone-300 hover:bg-stone-50 text-stone-700 rounded-lg text-[11px] font-semibold cursor-pointer"
                    >
                      Rechazar
                    </button>
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      )}

      {solicitudesEnviadas.length > 0 && (
        <div className="bg-white border border-stone-200 rounded-2xl p-3 space-y-1.5">
          <span className="text-[11px] font-semibold text-stone-500">
            Solicitudes enviadas pendientes ({solicitudesEnviadas.length})
          </span>
          <div className="flex flex-wrap gap-2">
            {solicitudesEnviadas.map((sol) => {
              const perfil = perfilesMap[sol.receptor_id]
              const nombre =
                perfil?.nombre ||
                perfil?.nombre_usuario ||
                `Lector ${sol.receptor_id.slice(0, 4)}`
              return (
                <span
                  key={sol.id}
                  className="inline-flex items-center gap-1.5 text-xs bg-stone-100 text-stone-700 px-2.5 py-1 rounded-full"
                >
                  <span>{nombre}</span>
                  <button
                    type="button"
                    onClick={() => eliminarRelacion(sol.id)}
                    title="Cancelar solicitud"
                    className="text-stone-400 hover:text-red-600 cursor-pointer"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </span>
              )
            })}
          </div>
        </div>
      )}

      {amigosAceptados.length > 0 && (
        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 no-scrollbar">
          <button
            type="button"
            onClick={() => setAmigoFiltro('todos')}
            className={`px-3 py-1 rounded-full text-[11px] font-semibold whitespace-nowrap transition cursor-pointer ${
              amigoFiltro === 'todos'
                ? 'bg-stone-900 text-white'
                : 'bg-white text-stone-600 border border-stone-200 hover:bg-stone-100'
            }`}
          >
            Todos ({amigosAceptados.length})
          </button>

          {amigosAceptados.map((am) => (
            <div
              key={am.id}
              className={`inline-flex items-center gap-1 rounded-full text-[11px] font-semibold whitespace-nowrap border transition ${
                amigoFiltro === am.id
                  ? 'bg-emerald-700 text-white border-emerald-700'
                  : 'bg-white text-stone-700 border-stone-200 hover:bg-stone-50'
              }`}
            >
              <button
                type="button"
                onClick={() => setAmigoFiltro(am.id)}
                className="pl-3 pr-1.5 py-1 cursor-pointer"
              >
                {am.nombre}
              </button>
              <button
                type="button"
                onClick={() =>
                  eliminarRelacion(
                    am.amistadId,
                    `¿Eliminar a ${am.nombre} de tu red de amigos?`
                  )
                }
                title={`Eliminar a ${am.nombre}`}
                className={`pr-2 py-1 cursor-pointer ${
                  amigoFiltro === am.id
                    ? 'text-emerald-100 hover:text-white'
                    : 'text-stone-400 hover:text-red-600'
                }`}
              >
                <UserMinus className="w-3 h-3" />
              </button>
            </div>
          ))}
        </div>
      )}

      {amigosAceptados.length === 0 ? (
        <div className="bg-white border border-stone-200 rounded-2xl p-6 text-center space-y-2 shadow-2xs">
          <div className="w-10 h-10 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-700 flex items-center justify-center mx-auto">
            <Users className="w-5 h-5" />
          </div>
          <h2 className="text-sm font-bold text-stone-900">
            Aún no tienes amigos conectados
          </h2>
          <p className="text-xs text-stone-500 max-w-sm mx-auto leading-relaxed">
            Comparte tu código o QR con una compañera o amigo, o introduce el suyo para empezar a
            intercambiar libros sin crear un club.
          </p>
        </div>
      ) : (
        <>
          {librosAmigos.length > 0 && (
            <div className="space-y-2.5">
              <div className="flex items-center gap-2">
                <div className="relative flex-1">
                  <Search className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={busqueda}
                    onChange={(e) => setBusqueda(e.target.value)}
                    placeholder="Buscar por título, autor o amigo..."
                    className="w-full pl-9 pr-8 py-2 bg-white border border-stone-200 rounded-xl text-xs text-stone-800 placeholder:text-stone-400 focus:outline-none focus:border-emerald-600"
                  />
                  {busqueda && (
                    <button
                      type="button"
                      onClick={() => setBusqueda('')}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-stone-400 hover:text-stone-700 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => setSoloDisponibles((prev) => !prev)}
                  className={`px-3 py-2 rounded-xl text-[11px] font-semibold border transition cursor-pointer shrink-0 ${
                    soloDisponibles
                      ? 'bg-emerald-700 text-white border-emerald-700'
                      : 'bg-white text-stone-700 border-stone-200 hover:bg-stone-50'
                  }`}
                >
                  Disponibles
                </button>

                <div className="flex items-center bg-white border border-stone-200 rounded-xl p-0.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => setVista('grid')}
                    className={`p-1.5 rounded-lg transition cursor-pointer ${
                      vista === 'grid'
                        ? 'bg-emerald-700 text-white'
                        : 'text-stone-500 hover:text-stone-800'
                    }`}
                  >
                    <LayoutGrid className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setVista('lista')}
                    className={`p-1.5 rounded-lg transition cursor-pointer ${
                      vista === 'lista'
                        ? 'bg-emerald-700 text-white'
                        : 'text-stone-500 hover:text-stone-800'
                    }`}
                  >
                    <List className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {generosDisponibles.length > 2 && (
                <div className="flex items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar">
                  {generosDisponibles.map((gen) => {
                    const cantidad =
                      gen === 'Todos' ? librosBaseFiltrados.length : conteoPorGenero[gen] || 0
                    return (
                      <button
                        key={gen}
                        type="button"
                        onClick={() => setGeneroFiltro(gen)}
                        className={`px-2.5 py-1 rounded-full text-[11px] font-medium whitespace-nowrap transition flex items-center gap-1 cursor-pointer ${
                          generoFiltro === gen
                            ? 'bg-emerald-700 text-white'
                            : 'bg-stone-200/70 text-stone-700 hover:bg-stone-200'
                        }`}
                      >
                        {gen !== 'Todos' && <Tag className="w-2.5 h-2.5 opacity-75" />}
                        <span>{gen === 'Todos' ? 'Todos' : traducirGenero(gen)}</span>
                        <span className="text-[10px] opacity-80">({cantidad})</span>
                      </button>
                    )
                  })}
                </div>
              )}
            </div>
          )}

          {cargandoLibros ? (
            <div className="py-10 text-center text-xs text-stone-500">
              Cargando libros de amigos...
            </div>
          ) : librosFiltrados.length === 0 ? (
            <div className="bg-white border border-stone-200 rounded-2xl p-8 text-center text-xs text-stone-500">
              No hay libros visibles con esos filtros o tus amigos aún no han marcado ejemplares para
              amigos.
            </div>
          ) : vista === 'grid' ? (
            <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 gap-2.5 sm:gap-3">
              {librosFiltrados.map((item) => {
                const yaSolicitado = ejemplaresSolicitados.has(item.id)
                return (
                  <div
                    key={item.id}
                    onClick={() => abrirDetalle(item)}
                    className="group bg-white rounded-xl border border-stone-200/90 overflow-hidden shadow-2xs flex flex-col cursor-pointer hover:border-emerald-500 transition"
                  >
                    <div className="aspect-[2/3] bg-stone-100 relative overflow-hidden">
                      <PortadaLibro
                        src={item.libros_catalogo?.portada_url}
                        alt={item.libros_catalogo?.titulo || 'Libro'}
                        isbn={item.isbn}
                      />
                      {item.libros_catalogo?.premios && (
                        <span className="absolute top-1.5 left-1.5 bg-amber-400/95 text-amber-950 p-1 rounded-full">
                          <Award className="w-2.5 h-2.5" />
                        </span>
                      )}
                      {item.estado === 'disponible' ? (
                        <span className="absolute top-1.5 right-1.5 w-2.5 h-2.5 rounded-full bg-emerald-500 ring-2 ring-white" />
                      ) : (
                        <span className="absolute top-1.5 right-1.5 text-[9px] font-bold px-1.5 py-0.5 rounded-md bg-blue-600/95 text-white">
                          Prestado
                        </span>
                      )}
                      {item.media_estrellas && (
                        <span className="absolute bottom-1.5 left-1.5 bg-stone-900/85 text-white text-[9px] font-semibold px-1.5 py-0.5 rounded-md flex items-center gap-0.5">
                          <Star className="w-2.5 h-2.5 fill-amber-400 text-amber-400" />
                          <span>{item.media_estrellas}</span>
                        </span>
                      )}
                    </div>

                    <div className="p-2 flex-1 flex flex-col justify-between gap-1.5">
                      <div>
                        <h3 className="font-semibold text-stone-900 text-[11px] leading-snug line-clamp-2">
                          {item.libros_catalogo?.titulo}
                        </h3>
                        <p className="text-[10px] text-stone-500 mt-0.5 truncate">
                          De <strong className="text-stone-700">{item.propietario_nombre}</strong>
                        </p>
                      </div>

                      <div className="flex items-center gap-1 pt-0.5">
                        {yaSolicitado ? (
                          <span className="flex-1 py-1 px-2 bg-amber-100 text-amber-900 rounded-lg text-[10px] font-semibold flex items-center justify-center gap-1 truncate">
                            <Clock className="w-2.5 h-2.5 shrink-0" />
                            <span>Pedido</span>
                          </span>
                        ) : item.estado === 'disponible' ? (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation()
                              solicitarPrestamoAmigo(item)
                            }}
                            disabled={solicitandoId === item.id}
                            className="flex-1 py-1 px-2 bg-emerald-700 hover:bg-emerald-800 text-white rounded-lg text-[10px] font-semibold flex items-center justify-center gap-1 cursor-pointer disabled:opacity-50"
                          >
                            <Send className="w-2.5 h-2.5" />
                            <span>{solicitandoId === item.id ? 'Pidiendo...' : 'Pedir'}</span>
                          </button>
                        ) : (
                          <span className="flex-1 text-[10px] text-stone-400 truncate">
                            En préstamo
                          </span>
                        )}

                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation()
                            toggleDeseo(item)
                          }}
                          disabled={guardandoDeseoId === item.id}
                          className={`p-1.5 rounded-lg border transition cursor-pointer shrink-0 ${
                            deseosIsbns.has(item.isbn)
                              ? 'bg-amber-50 border-amber-300 text-amber-700'
                              : 'bg-stone-50 border-stone-200 text-stone-500 hover:text-stone-800'
                          }`}
                        >
                          {deseosIsbns.has(item.isbn) ? (
                            <BookmarkCheck className="w-3 h-3" />
                          ) : (
                            <Bookmark className="w-3 h-3" />
                          )}
                        </button>
                      </div>
                    </div>
                  </div>
                )
              })}
            </div>
          ) : (
            <div className="space-y-2">
              {librosFiltrados.map((item) => {
                const yaSolicitado = ejemplaresSolicitados.has(item.id)
                return (
                  <div
                    key={item.id}
                    onClick={() => abrirDetalle(item)}
                    className="bg-white rounded-xl border border-stone-200 p-2.5 flex items-center gap-3 cursor-pointer hover:border-emerald-500 transition"
                  >
                    <div className="w-11 h-16 rounded-lg overflow-hidden bg-stone-100 shrink-0">
                      <PortadaLibro
                        src={item.libros_catalogo?.portada_url}
                        alt={item.libros_catalogo?.titulo || 'Libro'}
                        isbn={item.isbn}
                      />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-start justify-between gap-2">
                        <h3 className="font-semibold text-stone-900 text-xs line-clamp-1">
                          {item.libros_catalogo?.titulo}
                        </h3>
                        <span
                          className={`shrink-0 text-[10px] font-semibold px-2 py-0.5 rounded-full ${
                            item.estado === 'disponible'
                              ? 'bg-emerald-100 text-emerald-800'
                              : 'bg-blue-100 text-blue-800'
                          }`}
                        >
                          {item.estado === 'disponible' ? 'Disponible' : 'Prestado'}
                        </span>
                      </div>
                      <p className="text-[11px] text-stone-500 truncate mt-0.5">
                        {item.libros_catalogo?.autor} · De{' '}
                        <strong className="text-stone-700">{item.propietario_nombre}</strong>
                      </p>
                      <div className="flex items-center justify-end gap-1.5 mt-1.5">
                        {yaSolicitado ? (
                          <span className="py-1 px-2.5 bg-amber-100 text-amber-900 rounded-lg text-[10px] font-semibold inline-flex items-center gap-1">
                            <Clock className="w-2.5 h-2.5" />
                            <span>Pedido</span>
                          </span>
                        ) : (
                          item.estado === 'disponible' && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation()
                                solicitarPrestamoAmigo(item)
                              }}
                              disabled={solicitandoId === item.id}
                              className="py-1 px-2.5 bg-emerald-700 hover:bg-emerald-800 text-white rounded-lg text-[10px] font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                            >
                              <Send className="w-2.5 h-2.5" />
                              <span>{solicitandoId === item.id ? 'Pidiendo...' : 'Pedir'}</span>
                            </button>
                          )
                        )}
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation()
                            toggleDeseo(item)
                          }}
                          disabled={guardandoDeseoId === item.id}
                          className={`p-1.5 rounded-lg border transition cursor-pointer shrink-0 ${
                            deseosIsbns.has(item.isbn)
                              ? 'bg-amber-50 border-amber-300 text-amber-700'
                              : 'bg-stone-50 border-stone-200 text-stone-500 hover:text-stone-800'
                          }`}
                        >
                          {deseosIsbns.has(item.isbn) ? (
                            <BookmarkCheck className="w-3.5 h-3.5" />
                          ) : (
                            <Bookmark className="w-3.5 h-3.5" />
                          )}
                        </button>
                      </div>
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </>
      )}

      {modalSolicitudUrlAbierto && (
        <div
          className="fixed inset-0 z-50 bg-black/65 flex items-center justify-center p-4"
          onClick={cerrarModalSolicitudUrl}
        >
          <div
            className="bg-white w-full max-w-sm rounded-2xl border border-stone-200 shadow-xl p-5 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-center text-emerald-700 shrink-0">
                  <UserPlus className="w-4 h-4" />
                </div>
                <div>
                  <h2 className="text-sm font-bold text-stone-900">
                    ¿Enviar solicitud de amistad?
                  </h2>
                  <p className="text-xs text-stone-500">
                    Conectaréis vuestras estanterías marcadas para amigos.
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={enviandoSolicitud}
                onClick={cerrarModalSolicitudUrl}
                className="p-1 text-stone-400 hover:text-stone-700 rounded-lg cursor-pointer disabled:opacity-50"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="bg-stone-50 border border-stone-200 rounded-xl px-3.5 py-2.5 flex items-center justify-between">
              <span className="text-xs text-stone-500">Código</span>
              <span className="font-mono text-xs font-bold tracking-wider text-stone-900">
                {codigoEntrada}
              </span>
            </div>

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={enviandoSolicitud}
                onClick={cerrarModalSolicitudUrl}
                className="px-3.5 py-2 rounded-xl border border-stone-300 bg-white hover:bg-stone-50 text-xs font-semibold text-stone-700 cursor-pointer disabled:opacity-50"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={enviandoSolicitud}
                onClick={() => enviarSolicitudPorCodigo(codigoEntrada)}
                className="px-4 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                {enviandoSolicitud ? 'Enviando...' : 'Enviar solicitud'}
              </button>
            </div>
          </div>
        </div>
      )}

      <LibroModal
  libro={libroSeleccionado}
  onClose={() => setLibroSeleccionado(null)}
  onActualizado={() => {
    cargarRedAmigos()
    cargarMisSolicitudesActivas()
  }}
      />
    </div>
  )
}