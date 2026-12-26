'use client'

import { FormEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import type { User } from '@supabase/supabase-js'
import { createClient } from '@/utils/supabase/client'
import {
  activarNotificacionesPushConDetalle,
  enviarNotificacionPush,
  type ResultadoActivacionPush,
} from '@/utils/notificaciones'
import { useIdioma } from '@/context/IdiomaContext'
import SelectorIdioma from '@/components/SelectorIdioma'
import IsbnScanner from '@/components/IsbnScanner'
import RankingsTab, { SeleccionLibroRanking } from '@/components/RankingsTab'
import ComparteTab, { SubTabComparte } from '@/components/ComparteTab'
import PrestamosTab from '@/components/PrestamosTab'
import LibroModal, { LibroDetalle } from '@/components/LibroModal'
import PerfilModal from '@/components/PerfilModal'
import FeedbackModal from '@/components/FeedbackModal'
import PortadaLibro from '@/components/PortadaLibro'
import InstalarAppBanner from '@/components/InstalarAppBanner'
import TourGuia from '@/components/TourGuia'
import CompartirEstanteriaModal from '@/components/CompartirEstanteriaModal'
import TablonEventosTab from '@/components/TablonEventosTab'
import {
  ArrowLeftRight,
  Award,
  Bell,
  BellRing,
  Bookmark,
  BookCheck,
  BookOpen,
  Compass,
  LayoutGrid,
  List,
  LogOut,
  MapPin,
  Menu,
  MessageSquarePlus,
  Plus,
  ScanBarcode,
  Search,
  Send,
  Trash2,
  Trophy,
  UserCircle2,
  Users,
  X,
  QrCode,
  Megaphone,
  Star,
} from 'lucide-react'

const STORAGE_KEY_CLUB = 'exlibris_codigo_club_pendiente'
const STORAGE_KEY_AMIGO = 'exlibris_codigo_amigo_pendiente'
const STORAGE_KEY_RESENAS_DESCARTADAS = 'exlibris_resenas_descartadas'

type TabPrincipal = 'estanteria' | 'rankings' | 'comparte' | 'prestamos' | 'tablon'

interface CatalogoLibro {
  isbn: string
  titulo: string
  autor: string
  portada_url: string
  genero?: string | null
  sinopsis?: string | null
  premios?: string | null
}

interface LibroEstanteria {
  id: string
  estado: string
  visible_local?: boolean
  visible_amigos?: boolean
  libros_catalogo: CatalogoLibro
}

interface LibroDeseo {
  id: string
  ejemplar_id: string | null
  club_id: string | null
  isbn: string
  titulo: string
  autor: string
  portada_url: string
  propietario_nombre: string | null
  propietario_id?: string | null
  estado_actual?: string | null
}

interface LibroLeidoItem {
  id: string
  isbn: string
  marcado_en?: string | null
  catalogo: CatalogoLibro
}

interface PrestamoDevueltoPendiente {
  prestamoId: string
  isbn: string
  titulo: string
  autor: string
  portada_url: string
  genero?: string | null
  sinopsis?: string | null
  premios?: string | null
  clubId?: string | null
}

export default function Home() {
  const [menuAbierto, setMenuAbierto] = useState(false)
  const [user, setUser] = useState<User | null>(null)
  const [mostrarVideoPortada, setMostrarVideoPortada] = useState(true)
  const [videoSilenciado, setVideoSilenciado] = useState(true)
  const [mostrarMisionVision, setMostrarMisionVision] = useState(false)

  const [prestamoPendienteResena, setPrestamoPendienteResena] =
    useState<PrestamoDevueltoPendiente | null>(null)

  useEffect(() => {
    if (!menuAbierto) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuAbierto(false)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [menuAbierto])

  const scrollPosicionRef = useRef<number>(0)
  const restaurarScrollPendienteRef = useRef<boolean>(false)

  useEffect(() => {
    if (user || !mostrarVideoPortada) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMostrarVideoPortada(false)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [user, mostrarVideoPortada])

  const { t, idioma } = useIdioma()
  const esEuskera = idioma === 'eu'
  const locale = esEuskera ? 'eu-ES' : 'es-ES'

  const [aliasUsuario, setAliasUsuario] = useState<string>('')
  const [loading, setLoading] = useState(true)
  const [tab, setTab] = useState<TabPrincipal>('estanteria')
  const [subTabComparte, setSubTabComparte] = useState<SubTabComparte>('clubes')

  const etiquetasPantalla: Record<TabPrincipal, string> = {
    estanteria: t.nav.estanteria,
    rankings: esEuskera ? 'Rankingsak' : 'Rankings',
    comparte: esEuskera ? 'Partekatu' : 'Comparte',
    prestamos: t.nav.prestamos,
    tablon: esEuskera ? 'Literatura-taula' : 'Tablón',
  }

  // Estados de login/registro con correo y contraseña
  const [modoAuth, setModoAuth] = useState<'login' | 'registro'>('login')
  const [emailAuth, setEmailAuth] = useState('')
  const [passwordAuth, setPasswordAuth] = useState('')
  const [enviandoAuth, setEnviandoAuth] = useState(false)
  const [mensajeAuth, setMensajeAuth] = useState<string | null>(null)
  const [errorAuth, setErrorAuth] = useState<string | null>(null)

  const [misLibros, setMisLibros] = useState<LibroEstanteria[]>([])
  const [notificacionesPrestamosCount, setNotificacionesPrestamosCount] = useState(0)
  const [showScanner, setShowScanner] = useState(false)
  const [showPerfil, setShowPerfil] = useState(false)
  const [showCompartirEstanteria, setShowCompartirEstanteria] = useState(false)
  const [showFeedback, setShowFeedback] = useState(false)
  const [libroSeleccionado, setLibroSeleccionado] = useState<LibroDetalle | null>(null)
  const [pushActivo, setPushActivo] = useState(false)
  const [activandoPush, setActivandoPush] = useState(false)
  const [avisoPush, setAvisoPush] = useState<string | null>(null)

  const [subTabEstanteria, setSubTabEstanteria] = useState<'propios' | 'deseos' | 'leidos'>('propios')
  const [listaDeseos, setListaDeseos] = useState<LibroDeseo[]>([])
  const [librosLeidos, setLibrosLeidos] = useState<LibroLeidoItem[]>([])
  const [busquedaLeidos, setBusquedaLeidos] = useState('')
  const [pidiendoDeseoId, setPidiendoDeseoId] = useState<string | null>(null)

  const [vistaEstanteria, setVistaEstanteria] = useState<'grid' | 'lista'>('grid')
  const [busquedaEstanteria, setBusquedaEstanteria] = useState('')
  const [estadoFiltro, setEstadoFiltro] = useState<'todos' | 'disponible' | 'prestado'>('todos')
  const [generoFiltro, setGeneroFiltro] = useState<string>('Todos')

  const supabase = useMemo(() => createClient(), [])
  const [verGuiaManual, setVerGuiaManual] = useState(false)
  const [codigoAmigoPendiente, setCodigoAmigoPendiente] = useState<string | null>(null)
  const [codigoClubPendiente, setCodigoClubPendiente] = useState<string | null>(null)

  useEffect(() => {
    if (libroSeleccionado !== null || !restaurarScrollPendienteRef.current) return
    restaurarScrollPendienteRef.current = false
    const destinoY = scrollPosicionRef.current

    requestAnimationFrame(() => {
      window.scrollTo({ top: destinoY, behavior: 'auto' })
    })
  }, [libroSeleccionado])

  // 1. Capturar ?unirse= y ?amigo= de la URL y persistir en sessionStorage
  useEffect(() => {
    if (typeof window === 'undefined') return
    const params = new URLSearchParams(window.location.search)
    const codigoClub = params.get('unirse')?.trim().toUpperCase() || ''
    const codigoAmigo = params.get('amigo')?.trim().toUpperCase() || ''

    let urlModificada = false

    if (codigoClub) {
      sessionStorage.setItem(STORAGE_KEY_CLUB, codigoClub)
      params.delete('unirse')
      urlModificada = true
    }

    if (codigoAmigo) {
      sessionStorage.setItem(STORAGE_KEY_AMIGO, codigoAmigo)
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
      setCodigoClubPendiente(clubGuardado)
      setTab('comparte')
      setSubTabComparte('clubes')
    } else if (amigoGuardado) {
      setCodigoAmigoPendiente(amigoGuardado)
      setTab('comparte')
      setSubTabComparte('amigos')
    }
  }, [])

  // 2. Rehidratar códigos pendientes cuando ya tenemos user
  useEffect(() => {
    if (!user?.id || typeof window === 'undefined') return

    const clubGuardado = sessionStorage.getItem(STORAGE_KEY_CLUB)
    const amigoGuardado = sessionStorage.getItem(STORAGE_KEY_AMIGO)

    if (clubGuardado && !codigoClubPendiente) {
      setCodigoClubPendiente(clubGuardado)
      setTab('comparte')
      setSubTabComparte('clubes')
    } else if (amigoGuardado && !codigoAmigoPendiente) {
      setCodigoAmigoPendiente(amigoGuardado)
      setTab('comparte')
      setSubTabComparte('amigos')
    }
  }, [user?.id, codigoClubPendiente, codigoAmigoPendiente])

  const consumirCodigoClub = useCallback(() => {
    if (typeof window !== 'undefined') {
      sessionStorage.removeItem(STORAGE_KEY_CLUB)
    }
    setCodigoClubPendiente(null)
  }, [])

  const consumirCodigoAmigo = useCallback(() => {
    if (typeof window !== 'undefined') {
      sessionStorage.removeItem(STORAGE_KEY_AMIGO)
    }
    setCodigoAmigoPendiente(null)
  }, [])

  const traducirGenero = useCallback(
    (genero?: string | null) => {
      if (!genero) return t.generos.Otros || 'Otros'
      return t.generos[genero] || genero
    },
    [t.generos]
  )

  const sincronizarPerfilInicial = useCallback(
    async (authUser: User) => {
      const nombrePorDefecto =
        (typeof authUser.user_metadata?.full_name === 'string' && authUser.user_metadata.full_name) ||
        authUser.email?.split('@')[0] ||
        t.common.lectorFallback

      const { data: perfilExistente } = await supabase
        .from('perfiles')
        .select('nombre, nombre_usuario')
        .eq('id', authUser.id)
        .maybeSingle()

      if (perfilExistente?.nombre || perfilExistente?.nombre_usuario) {
        setAliasUsuario(perfilExistente.nombre || perfilExistente.nombre_usuario)
      } else {
        setAliasUsuario(nombrePorDefecto)
        await supabase.from('perfiles').upsert({
          id: authUser.id,
          email: authUser.email,
          nombre: nombrePorDefecto,
          nombre_usuario: nombrePorDefecto,
        })
      }
    },
    [supabase, t.common.lectorFallback]
  )

  const cargarDatos = useCallback(
    async (uid: string) => {
      const { data: ejemplaresData, error: ejError } = await supabase
        .from('ejemplares')
        .select('id, isbn, estado, visible_local, visible_amigos')
        .eq('propietario_id', uid)

      if (!ejError && ejemplaresData) {
        if (ejemplaresData.length === 0) {
          setMisLibros([])
        } else {
          const isbns = ejemplaresData.map((e) => e.isbn)
          const { data: catalogoData } = await supabase
            .from('libros_catalogo')
            .select('isbn, titulo, autor, portada_url, genero, sinopsis, premios')
            .in('isbn', isbns)

          const combinados = ejemplaresData
            .map((ej) => ({
              id: ej.id,
              estado: ej.estado,
              visible_local: Boolean(ej.visible_local),
              visible_amigos: Boolean(ej.visible_amigos),
              libros_catalogo: catalogoData?.find((c) => c.isbn === ej.isbn) || {
                isbn: ej.isbn,
                titulo: `ISBN: ${ej.isbn}`,
                autor: t.estanteria.sinDatosCatalogo,
                portada_url: '',
                genero: 'Otros',
                sinopsis: null,
                premios: null,
              },
            }))
            .sort((a, b) =>
              a.libros_catalogo.titulo.localeCompare(b.libros_catalogo.titulo, locale, {
                sensitivity: 'base',
              })
            )
          setMisLibros(combinados)
        }
      }

      const [{ count: solicitudesPendientes }, { data: misPrestamosIds }] = await Promise.all([
        supabase
          .from('prestamos')
          .select('id', { count: 'exact', head: true })
          .eq('propietario_id', uid)
          .eq('estado', 'solicitado'),
        supabase
          .from('prestamos')
          .select('id')
          .or(`propietario_id.eq.${uid},lector_id.eq.${uid}`),
      ])

      let mensajesSinLeer = 0
      if (misPrestamosIds && misPrestamosIds.length > 0) {
        const ids = misPrestamosIds.map((p) => p.id)
        const { count: unreadCount } = await supabase
          .from('mensajes_prestamo')
          .select('id', { count: 'exact', head: true })
          .in('prestamo_id', ids)
          .neq('remitente_id', uid)
          .eq('leido', false)

        mensajesSinLeer = unreadCount || 0
      }

      setNotificacionesPrestamosCount((solicitudesPendientes || 0) + mensajesSinLeer)

      const { data: deseosData } = await supabase
        .from('lista_deseos')
        .select('id, ejemplar_id, club_id, isbn, titulo, autor, portada_url, propietario_nombre')
        .eq('usuario_id', uid)
        .order('creado_en', { ascending: false })

      if (deseosData && deseosData.length > 0) {
        const ejIds = deseosData
          .map((d) => d.ejemplar_id)
          .filter((id): id is string => Boolean(id))

        const { data: ejemplaresActuales } =
          ejIds.length > 0
            ? await supabase
                .from('ejemplares')
                .select('id, estado, propietario_id')
                .in('id', ejIds)
            : { data: [] }

        setListaDeseos(
          deseosData.map((d) => {
            const ej = ejemplaresActuales?.find((e) => e.id === d.ejemplar_id)
            return {
              ...d,
              propietario_id: ej?.propietario_id || null,
              estado_actual: ej?.estado || null,
            }
          })
        )
      } else {
        setListaDeseos([])
      }

      const { data: leidosData } = await supabase
        .from('libros_leidos')
        .select('id, isbn, marcado_en')
        .eq('usuario_id', uid)
        .order('marcado_en', { ascending: false })

      if (leidosData && leidosData.length > 0) {
        const isbnsLeidos = Array.from(new Set(leidosData.map((l) => l.isbn).filter(Boolean)))
        const { data: catalogoLeidos } =
          isbnsLeidos.length > 0
            ? await supabase
                .from('libros_catalogo')
                .select('isbn, titulo, autor, portada_url, genero, sinopsis, premios')
                .in('isbn', isbnsLeidos)
            : { data: [] }

        const mapaCat = new Map<string, CatalogoLibro>()
        ;(catalogoLeidos || []).forEach((c) => {
          if (c?.isbn) mapaCat.set(c.isbn, c)
        })

        setLibrosLeidos(
          leidosData.map((l) => ({
            id: l.id,
            isbn: l.isbn,
            marcado_en: l.marcado_en || null,
            catalogo: mapaCat.get(l.isbn) || {
              isbn: l.isbn,
              titulo: `ISBN: ${l.isbn}`,
              autor: t.estanteria.sinDatosCatalogo,
              portada_url: '',
              genero: 'Otros',
              sinopsis: null,
              premios: null,
            },
          }))
        )
      } else {
        setLibrosLeidos([])
      }

      // Detectar el préstamo devuelto más reciente pendiente de valorar por el lector
      const hace30Dias = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString()

      const [{ data: prestamosDevueltos }, { data: misResenasData }] = await Promise.all([
        supabase
          .from('prestamos')
          .select('id, ejemplar_id, club_id, fecha_devolucion_real, fecha_solicitud')
          .eq('lector_id', uid)
          .eq('estado', 'devuelto')
          .gte('fecha_devolucion_real', hace30Dias)
          .order('fecha_devolucion_real', { ascending: false, nullsFirst: false })
          .order('fecha_solicitud', { ascending: false })
          .limit(10),
        supabase.from('resenas_libro').select('isbn').eq('usuario_id', uid),
      ])

      const isbnsYaResenados = new Set(
        (misResenasData || []).map((r) => r.isbn).filter(Boolean)
      )

      let descartadosSet = new Set<string>()
      if (typeof window !== 'undefined') {
        try {
          const raw = window.localStorage.getItem(
            `${STORAGE_KEY_RESENAS_DESCARTADAS}_${uid}`
          )
          const parsed = raw ? (JSON.parse(raw) as string[]) : []
          descartadosSet = new Set(parsed)
        } catch {
          descartadosSet = new Set()
        }
      }

      const candidatosDevueltos = (prestamosDevueltos || []).filter(
        (pr) => !descartadosSet.has(pr.id) && Boolean(pr.ejemplar_id)
      )

      if (candidatosDevueltos.length === 0) {
        setPrestamoPendienteResena(null)
      } else {
        const ejIdsDev = Array.from(
          new Set(candidatosDevueltos.map((pr) => pr.ejemplar_id))
        )
        const { data: ejDevData } = await supabase
          .from('ejemplares')
          .select('id, isbn')
          .in('id', ejIdsDev)

        const mapaEjIsbn = new Map<string, string>()
        ;(ejDevData || []).forEach((ej) => {
          if (ej.id && ej.isbn) mapaEjIsbn.set(ej.id, ej.isbn)
        })

        const primerPendiente = candidatosDevueltos.find((pr) => {
          const isbn = mapaEjIsbn.get(pr.ejemplar_id)
          return Boolean(isbn && !isbnsYaResenados.has(isbn))
        })

        if (!primerPendiente) {
          setPrestamoPendienteResena(null)
        } else {
          const isbnPendiente = mapaEjIsbn.get(primerPendiente.ejemplar_id)!
          const { data: catPendiente } = await supabase
            .from('libros_catalogo')
            .select('isbn, titulo, autor, portada_url, genero, sinopsis, premios')
            .eq('isbn', isbnPendiente)
            .maybeSingle()

          setPrestamoPendienteResena({
            prestamoId: primerPendiente.id,
            isbn: isbnPendiente,
            titulo: catPendiente?.titulo || `ISBN: ${isbnPendiente}`,
            autor: catPendiente?.autor || t.estanteria.sinDatosCatalogo,
            portada_url: catPendiente?.portada_url || '',
            genero: catPendiente?.genero,
            sinopsis: catPendiente?.sinopsis,
            premios: catPendiente?.premios,
            clubId: primerPendiente.club_id,
          })
        }
      }
    },
    [supabase, t.estanteria.sinDatosCatalogo, locale]
  )

  const abrirValoracionDesdeBanner = (item: PrestamoDevueltoPendiente) => {
    scrollPosicionRef.current = window.scrollY
    restaurarScrollPendienteRef.current = true
    setLibroSeleccionado({
      esPropio: false,
      clubId: item.clubId || null,
      isbn: item.isbn,
      titulo: item.titulo,
      autor: item.autor,
      portada_url: item.portada_url,
      genero: item.genero,
      sinopsis: item.sinopsis,
      premios: item.premios,
    })
  }

  const descartarBannerResena = (prestamoId: string) => {
    if (user?.id && typeof window !== 'undefined') {
      try {
        const clave = `${STORAGE_KEY_RESENAS_DESCARTADAS}_${user.id}`
        const raw = window.localStorage.getItem(clave)
        const actual = raw ? (JSON.parse(raw) as string[]) : []
        if (!actual.includes(prestamoId)) {
          actual.push(prestamoId)
          window.localStorage.setItem(clave, JSON.stringify(actual))
        }
      } catch {
        // Ignorar errores de almacenamiento local
      }
    }
    setPrestamoPendienteResena((prev) =>
      prev?.prestamoId === prestamoId ? null : prev
    )
  }

  const eliminarDeseo = async (deseoId: string) => {
    const { error } = await supabase.from('lista_deseos').delete().eq('id', deseoId)
    if (!error) {
      setListaDeseos((prev) => prev.filter((d) => d.id !== deseoId))
    }
  }

  const pedirDesdeDeseos = async (deseo: LibroDeseo) => {
    if (!user || !deseo.ejemplar_id || !deseo.propietario_id || pidiendoDeseoId) return
    setPidiendoDeseoId(deseo.id)

    const { error } = await supabase.from('prestamos').insert({
      ejemplar_id: deseo.ejemplar_id,
      propietario_id: deseo.propietario_id,
      lector_id: user.id,
      club_id: deseo.club_id,
      estado: 'solicitado',
    })

    if (error) {
      alert(`${t.estanteria.errorPedirPrestamo}: ${error.message}`)
      setPidiendoDeseoId(null)
      return
    }

    await supabase.from('lista_deseos').delete().eq('id', deseo.id)
    setListaDeseos((prev) => prev.filter((d) => d.id !== deseo.id))
    setPidiendoDeseoId(null)

    enviarNotificacionPush({
      destinatarioId: deseo.propietario_id,
      titulo: t.estanteria.notificacionNuevaSolicitudTitulo,
      cuerpo: `${t.estanteria.notificacionNuevaSolicitudCuerpo} "${deseo.titulo}"`,
      url: '/',
    })

    await cargarDatos(user.id)
    alert(
      `${t.estanteria.solicitudEnviadaA} ${deseo.propietario_nombre || t.estanteria.suPropietario}.`
    )
  }

  useEffect(() => {
    if (typeof window !== 'undefined' && 'Notification' in window) {
      setPushActivo(Notification.permission === 'granted')
    }

    let activo = true

    const inicializarUsuario = async (authUser: User | null) => {
      if (!activo) return
      setUser(authUser)
      if (authUser) {
        await Promise.all([sincronizarPerfilInicial(authUser), cargarDatos(authUser.id)])
        if (
          activo &&
          typeof window !== 'undefined' &&
          'Notification' in window &&
          Notification.permission === 'granted'
        ) {
          activarNotificacionesPushConDetalle(authUser.id, { mostrarAlertas: false }).catch(
            () => {}
          )
        }
      }
      if (activo) setLoading(false)
    }

    supabase.auth.getUser().then(({ data: { user: authUser } }) => {
      inicializarUsuario(authUser)
    })

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      inicializarUsuario(session?.user ?? null)
    })

    return () => {
      activo = false
      subscription.unsubscribe()
    }
  }, [supabase, cargarDatos, sincronizarPerfilInicial])

  useEffect(() => {
    if (!user?.id) return

    const channel = supabase
      .channel(`badge-global-${user.id}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'mensajes_prestamo' },
        () => cargarDatos(user.id)
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'prestamos' },
        () => cargarDatos(user.id)
      )
      .subscribe()

    return () => {
      supabase.removeChannel(channel)
    }
  }, [user?.id, supabase, cargarDatos])

  useEffect(() => {
    if (user?.id && tab === 'estanteria') {
      cargarDatos(user.id)
    }
  }, [tab, user?.id, cargarDatos])

  const generosEstanteria = useMemo(() => {
    const unicos = new Set<string>()
    misLibros.forEach((item) => {
      if (item.libros_catalogo?.genero) {
        unicos.add(item.libros_catalogo.genero)
      }
    })
    return ['Todos', ...Array.from(unicos).sort((a, b) => a.localeCompare(b, locale))]
  }, [misLibros, locale])

  const librosFiltrados = useMemo(() => {
    const q = busquedaEstanteria.trim().toLowerCase()
    return misLibros.filter((item) => {
      if (estadoFiltro === 'disponible' && item.estado !== 'disponible') return false
      if (estadoFiltro === 'prestado' && item.estado !== 'prestado') return false
      if (generoFiltro !== 'Todos' && (item.libros_catalogo?.genero || 'Otros') !== generoFiltro) {
        return false
      }
      if (q) {
        const titulo = item.libros_catalogo?.titulo?.toLowerCase() || ''
        const autor = item.libros_catalogo?.autor?.toLowerCase() || ''
        if (!titulo.includes(q) && !autor.includes(q)) return false
      }
      return true
    })
  }, [misLibros, busquedaEstanteria, estadoFiltro, generoFiltro])

  const leidosFiltrados = useMemo(() => {
    const q = busquedaLeidos.trim().toLowerCase()
    if (!q) return librosLeidos
    return librosLeidos.filter((item) => {
      const titulo = item.catalogo?.titulo?.toLowerCase() || ''
      const autor = item.catalogo?.autor?.toLowerCase() || ''
      return titulo.includes(q) || autor.includes(q) || item.isbn.toLowerCase().includes(q)
    })
  }, [librosLeidos, busquedaLeidos])

  const leidosIsbnsSet = useMemo(
    () => new Set(librosLeidos.map((l) => l.isbn).filter(Boolean)),
    [librosLeidos]
  )

  const resumenContadores = useMemo(() => {
    const disponibles = misLibros.filter((l) => l.estado === 'disponible').length
    const prestados = misLibros.filter((l) => l.estado === 'prestado').length
    return { disponibles, prestados }
  }, [misLibros])

  const handleActivarNotificaciones = async () => {
    if (!user || activandoPush) return
    setActivandoPush(true)
    setAvisoPush(null)

    const res: ResultadoActivacionPush = await activarNotificacionesPushConDetalle(user.id, {
      mostrarAlertas: false,
    })

    setActivandoPush(false)

    if (res.ok) {
      setPushActivo(true)
      setAvisoPush(t.common.notificacionesActivadasAlert)
      return
    }

    switch (res.motivo) {
      case 'ios_no_pwa':
        setAvisoPush(
          esEuskera
            ? 'iPhonen/iPaden: sakatu Partekatu → Gehitu hasierako pantailan eta ireki Exlibris handik.'
            : 'En iPhone/iPad: pulsa Compartir → Añadir a pantalla de inicio y abre Exlibris desde ahí.'
        )
        break
      case 'denegado':
        setAvisoPush(
          esEuskera
            ? 'Jakinarazpenak blokeatuta daude. Aktibatu Doikuntzak → Jakinarazpenak atalean.'
            : 'Las notificaciones están bloqueadas. Actívalas en Ajustes → Notificaciones.'
        )
        break
      case 'no_soportado':
        setAvisoPush(
          esEuskera
            ? 'Nabigatzaile honek ez ditu Push jakinarazpenak onartzen.'
            : 'Este navegador no soporta notificaciones Push.'
        )
        break
      case 'falta_vapid':
        setAvisoPush('Falta configurar NEXT_PUBLIC_VAPID_PUBLIC_KEY.')
        break
      case 'descartado':
        break
      default:
        setAvisoPush(
          esEuskera
            ? 'Ezin izan dira jakinarazpenak aktibatu. Saiatu berriro.'
            : 'No se pudieron activar las notificaciones. Inténtalo de nuevo.'
        )
    }
  }

  const handleLogin = async () => {
    setErrorAuth(null)
    setMensajeAuth(null)
    await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo: `${window.location.origin}/auth/callback`,
      },
    })
  }

  const handleSubmitEmailAuth = async (e: FormEvent) => {
    e.preventDefault()
    if (enviandoAuth) return

    const emailLimpio = emailAuth.trim()
    if (!emailLimpio || !passwordAuth) {
      setErrorAuth('Introduce tu correo y contraseña.')
      return
    }

    if (modoAuth === 'registro' && passwordAuth.length < 6) {
      setErrorAuth('La contraseña debe tener al menos 6 caracteres.')
      return
    }

    setEnviandoAuth(true)
    setErrorAuth(null)
    setMensajeAuth(null)

    try {
      if (modoAuth === 'login') {
        const { error } = await supabase.auth.signInWithPassword({
          email: emailLimpio,
          password: passwordAuth,
        })
        if (error) {
          setErrorAuth(
            error.message.toLowerCase().includes('invalid login credentials')
              ? 'Correo o contraseña incorrectos.'
              : error.message
          )
        }
      } else {
        const { data, error } = await supabase.auth.signUp({
          email: emailLimpio,
          password: passwordAuth,
        })
        if (error) {
          setErrorAuth(error.message)
        } else if (!data.session) {
          setMensajeAuth(
            'Te hemos enviado un enlace de confirmación al correo. Ábrelo para activar tu cuenta.'
          )
        }
      }
    } finally {
      setEnviandoAuth(false)
    }
  }

  const handleResetPassword = async () => {
    const emailLimpio = emailAuth.trim()
    if (!emailLimpio) {
      setErrorAuth('Escribe primero tu correo para enviarte el enlace de recuperación.')
      return
    }
    if (enviandoAuth) return

    setEnviandoAuth(true)
    setErrorAuth(null)
    setMensajeAuth(null)

    try {
      const { error } = await supabase.auth.resetPasswordForEmail(emailLimpio, {
        redirectTo: `${window.location.origin}/auth/callback`,
      })
      if (error) {
        setErrorAuth(error.message)
      } else {
        setMensajeAuth('Si el correo está registrado, recibirás un enlace para restablecer la contraseña.')
      }
    } finally {
      setEnviandoAuth(false)
    }
  }

  const handleLogout = async () => {
    await supabase.auth.signOut()
    setUser(null)
    setMisLibros([])
    setListaDeseos([])
    setLibrosLeidos([])
    setPrestamoPendienteResena(null)
  }

  const abrirDetalleLibro = (item: LibroEstanteria) => {
    scrollPosicionRef.current = window.scrollY
    restaurarScrollPendienteRef.current = true
    setLibroSeleccionado({
      ejemplarId: item.id,
      estado: item.estado,
      visible_local: Boolean(item.visible_local),
      visible_amigos: Boolean(item.visible_amigos),
      propietarioNombre: aliasUsuario || t.libroModal.tuNombre,
      esPropio: true,
      isbn: item.libros_catalogo.isbn,
      titulo: item.libros_catalogo.titulo,
      autor: item.libros_catalogo.autor,
      portada_url: item.libros_catalogo.portada_url,
      genero: item.libros_catalogo.genero,
      sinopsis: item.libros_catalogo.sinopsis,
      premios: item.libros_catalogo.premios,
    })
  }

  const abrirDetalleLeido = (item: LibroLeidoItem) => {
    const propioCoincidente = misLibros.find((m) => m.libros_catalogo.isbn === item.isbn)
    if (propioCoincidente) {
      abrirDetalleLibro(propioCoincidente)
      return
    }
    scrollPosicionRef.current = window.scrollY
    restaurarScrollPendienteRef.current = true
    setLibroSeleccionado({
      esPropio: false,
      isbn: item.catalogo.isbn,
      titulo: item.catalogo.titulo,
      autor: item.catalogo.autor,
      portada_url: item.catalogo.portada_url,
      genero: item.catalogo.genero,
      sinopsis: item.catalogo.sinopsis,
      premios: item.catalogo.premios,
    })
  }

  const handleSeleccionarDesdeRanking = (seleccion: SeleccionLibroRanking) => {
    const ejemplarDisponible =
      seleccion.ejemplaresClub.find((e) => e.estado === 'disponible') ||
      seleccion.ejemplaresClub[0]

    scrollPosicionRef.current = window.scrollY
    restaurarScrollPendienteRef.current = true
    setLibroSeleccionado({
      ejemplarId: ejemplarDisponible?.id,
      estado: ejemplarDisponible?.estado || 'disponible',
      propietarioNombre: ejemplarDisponible?.propietario_nombre || '',
      esPropio: false,
      isbn: seleccion.isbn,
      titulo: seleccion.titulo,
      autor: seleccion.autor,
      portada_url: seleccion.portada_url,
      genero: seleccion.genero,
      sinopsis: seleccion.sinopsis,
      premios: seleccion.premios,
      ejemplaresClub: seleccion.ejemplaresClub,
    })
  }

  if (loading) {
    return (
      <div className="min-h-dvh flex items-center justify-center bg-stone-50 text-stone-600">
        {t.common.cargandoBiblioteca}
      </div>
    )
  }

  if (!user) {
    return (
      <main className="min-h-dvh bg-[#F6F1E7] text-[#231F1B]">
        {/* Barra superior minimalista */}
        <header className="max-w-5xl mx-auto px-5 pt-5 pb-2 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <img
              src="/logo.png"
              alt="Exlibris"
              className="w-9 h-9 rounded-full object-cover border border-[#DFD5C0] bg-[#F3ECE0] p-0.5"
            />
            <span className="font-bold text-lg tracking-tight text-[#231F1B]">
              Exlibris
            </span>
          </div>

          <div className="flex items-center gap-3">
            <a
              href="#proposito"
              className="hidden sm:inline text-xs font-medium text-[#5C5349] hover:text-[#1F4D3B] transition"
            >
              {esEuskera ? 'Misioa eta balioak' : 'Misión y valores'}
            </a>
            <SelectorIdioma />
          </div>
        </header>

        {/* Bloque principal: Acceso + Vídeo integrado sin tapar pantalla */}
        <section className="max-w-5xl mx-auto px-5 pt-4 pb-12">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
            {/* Columna izquierda: Propuesta + Login */}
            <div className="lg:col-span-7 bg-[#FFFDF9] p-6 sm:p-8 rounded-3xl shadow-[0_12px_32px_-12px_rgba(68,53,35,0.12)] border border-[#E5DEC9]">
              <span className="inline-block text-[11px] font-semibold uppercase tracking-wider text-[#1F4D3B] bg-[#1F4D3B]/10 px-3 py-1 rounded-full mb-3">
                {esEuskera
                  ? 'Gertuko liburutegi partekatua'
                  : 'Biblioteca compartida de proximidad'}
              </span>

              <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#231F1B] mb-2">
                {esEuskera
                  ? 'Zure liburuak, zure jendearen eskuetan'
                  : 'Tus libros, en manos de tu gente'}
              </h1>
              <p className="text-[#5C5349] text-sm leading-relaxed mb-6">
                {t.login.subtitulo}
              </p>

              <button
                type="button"
                onClick={handleLogin}
                className="w-full py-3 px-4 bg-[#1F4D3B] hover:bg-[#173B2D] text-[#FFFDF9] font-medium rounded-xl shadow-xs transition flex items-center justify-center gap-3 cursor-pointer text-sm"
              >
                {t.login.continuarGoogle}
              </button>

              <div className="my-5 flex items-center gap-3 text-[11px] text-[#7D7267]">
                <span className="h-px bg-[#E5DEC9] flex-1" />
                <span>
                  {esEuskera ? 'edo posta eta pasahitzarekin' : 'o con correo y contraseña'}
                </span>
                <span className="h-px bg-[#E5DEC9] flex-1" />
              </div>

              <div className="grid grid-cols-2 gap-1 bg-[#F3ECE0] p-1 rounded-xl text-xs font-semibold mb-4">
                <button
                  type="button"
                  onClick={() => {
                    setModoAuth('login')
                    setErrorAuth(null)
                    setMensajeAuth(null)
                  }}
                  className={`py-1.5 rounded-lg transition cursor-pointer ${
                    modoAuth === 'login'
                      ? 'bg-white text-[#231F1B] shadow-2xs'
                      : 'text-[#6B6156] hover:text-[#231F1B]'
                  }`}
                >
                  {esEuskera ? 'Saioa hasi' : 'Iniciar sesión'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setModoAuth('registro')
                    setErrorAuth(null)
                    setMensajeAuth(null)
                  }}
                  className={`py-1.5 rounded-lg transition cursor-pointer ${
                    modoAuth === 'registro'
                      ? 'bg-white text-[#231F1B] shadow-2xs'
                      : 'text-[#6B6156] hover:text-[#231F1B]'
                  }`}
                >
                  {esEuskera ? 'Kontua sortu' : 'Crear cuenta'}
                </button>
              </div>

              <form onSubmit={handleSubmitEmailAuth} className="space-y-3 text-left">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label
                      htmlFor="auth-email"
                      className="block text-xs font-medium text-[#4A4238] mb-1"
                    >
                      {esEuskera ? 'Posta elektronikoa' : 'Correo electrónico'}
                    </label>
                    <input
                      id="auth-email"
                      type="email"
                      autoComplete="email"
                      required
                      value={emailAuth}
                      onChange={(e) => setEmailAuth(e.target.value)}
                      placeholder="tu@correo.com"
                      className="w-full px-3.5 py-2.5 bg-white border border-[#DCD2BE] rounded-xl text-xs text-[#231F1B] placeholder:text-[#9A8F82] focus:outline-none focus:border-[#1F4D3B]"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="auth-password"
                      className="block text-xs font-medium text-[#4A4238] mb-1"
                    >
                      {esEuskera ? 'Pasahitza' : 'Contraseña'}
                    </label>
                    <input
                      id="auth-password"
                      type="password"
                      autoComplete={modoAuth === 'login' ? 'current-password' : 'new-password'}
                      required
                      minLength={6}
                      value={passwordAuth}
                      onChange={(e) => setPasswordAuth(e.target.value)}
                      placeholder={modoAuth === 'registro' ? 'Mínimo 6 caracteres' : '••••••••'}
                      className="w-full px-3.5 py-2.5 bg-white border border-[#DCD2BE] rounded-xl text-xs text-[#231F1B] placeholder:text-[#9A8F82] focus:outline-none focus:border-[#1F4D3B]"
                    />
                  </div>
                </div>

                {errorAuth && (
                  <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-xl px-3 py-2">
                    {errorAuth}
                  </p>
                )}

                {mensajeAuth && (
                  <p className="text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-xl px-3 py-2">
                    {mensajeAuth}
                  </p>
                )}

                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-1">
                  <button
                    type="submit"
                    disabled={enviandoAuth}
                    className="w-full sm:w-auto flex-1 py-2.5 px-5 bg-[#231F1B] hover:bg-[#38312B] text-[#FFFDF9] font-medium rounded-xl text-xs transition cursor-pointer disabled:opacity-50"
                  >
                    {enviandoAuth
                      ? modoAuth === 'login'
                        ? 'Entrando...'
                        : 'Creando cuenta...'
                      : modoAuth === 'login'
                      ? 'Entrar con correo'
                      : 'Registrarme con correo'}
                  </button>

                  {modoAuth === 'login' && (
                    <button
                      type="button"
                      onClick={handleResetPassword}
                      disabled={enviandoAuth}
                      className="text-[11px] text-[#5C5349] hover:text-[#1F4D3B] underline underline-offset-2 cursor-pointer disabled:opacity-50 text-center sm:text-right"
                    >
                      ¿Has olvidado tu contraseña?
                    </button>
                  )}
                </div>
              </form>

              <p className="mt-5 pt-4 border-t border-[#E5DEC9]/70 text-[11px] text-[#7D7267] leading-relaxed">
                {t.login.aceptoPre}
                <Link
                  href="/privacidad"
                  className="text-[#1F4D3B] font-medium underline underline-offset-2 hover:text-[#173B2D] transition"
                >
                  {t.login.terminosLink}
                </Link>
                {t.login.aceptoPost}
              </p>
            </div>

            {/* Columna derecha: Vídeo integrado con control de sonido bien visible */}
            <div className="lg:col-span-5 flex flex-col items-center">
              <div className="relative w-full max-w-[300px] bg-[#231F1B] rounded-3xl overflow-hidden shadow-xl border border-[#DFD5C0]">
                <video
                  key={esEuskera ? 'video-eu' : 'video-es'}
                  src={esEuskera ? '/promo-exlibris-eu.mp4' : '/promo-exlibris.mp4'}
                  autoPlay
                  muted={videoSilenciado}
                  loop
                  playsInline
                  preload="metadata"
                  className="w-full aspect-[9/16] max-h-[470px] object-cover bg-black"
                />

                <button
                  type="button"
                  onClick={() => setVideoSilenciado((prev) => !prev)}
                  className="absolute bottom-3 left-3 right-3 py-2 px-3 rounded-xl text-xs font-semibold bg-[#231F1B]/85 hover:bg-[#231F1B] text-[#FFFDF9] backdrop-blur-xs border border-white/15 transition cursor-pointer flex items-center justify-center gap-2 shadow-md"
                >
                  <span>
                    {videoSilenciado
                      ? esEuskera
                        ? '🔊 Entzun aurkezpena'
                        : '🔊 Escuchar presentación'
                      : esEuskera
                      ? '🔇 Mututu bideoa'
                      : '🔇 Silenciar vídeo'}
                  </span>
                </button>
              </div>
            </div>
          </div>
        </section>

        {/* Sección visible directamente: Misión, Visión y Valores */}
        <section
          id="proposito"
          className="border-t border-[#E5DEC9] bg-[#FFFDF9]/80 py-12 px-5"
        >
          <div className="max-w-5xl mx-auto space-y-8">
            <div className="max-w-2xl">
              <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-[#231F1B]">
                {esEuskera ? 'Misioa, ikuspegia eta balioak' : 'Misión, visión y valores'}
              </h2>
              <p className="text-xs sm:text-sm text-[#5C5349] mt-1">
                {esEuskera
                  ? 'Zergatik dagoen Exlibris eta zein irizpidek gidatzen duen plataforma.'
                  : 'Por qué existe Exlibris y qué criterio guía la plataforma.'}
              </p>
            </div>

            {/* Misión y Visión lado a lado */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="bg-[#F6F1E7] border border-[#E5DEC9] rounded-2xl p-5">
                <span className="text-[11px] font-bold uppercase tracking-wider text-[#1F4D3B]">
                  {esEuskera ? 'Misioa' : 'Misión'}
                </span>
                <p className="text-xs sm:text-sm leading-relaxed text-[#3A332B] mt-2">
                  {esEuskera
                    ? 'Apal pribatuak liburutegi bizi eta partekatu bilakatzea, liburu fisikoak lagunen, irakurketa-kluben eta auzokideen artean konfiantzaz ibili daitezen erraztuz.'
                    : 'Convertir las estanterías privadas en bibliotecas vivas y compartidas, facilitando que los libros físicos circulen con confianza entre amigos, clubes de lectura y vecinos.'}
                </p>
              </div>

              <div className="bg-[#F6F1E7] border border-[#E5DEC9] rounded-2xl p-5">
                <span className="text-[11px] font-bold uppercase tracking-wider text-[#1F4D3B]">
                  {esEuskera ? 'Ikuspegia' : 'Visión'}
                </span>
                <p className="text-xs sm:text-sm leading-relaxed text-[#3A332B] mt-2">
                  {esEuskera
                    ? 'Gertuko irakurketa-sare erreferentziala izatea, auzo eta komunitate bakoitzak inguruan zer irakurtzen den deskubritu dezan, aleak marruskadurarik gabe partekatu eta tokiko kultura bizirik mantendu dezan.'
                    : 'Ser la red de lectura de proximidad de referencia, donde cada barrio y cada comunidad pueda descubrir qué se está leyendo a su alrededor, compartir ejemplares sin fricciones y mantener viva la cultura local.'}
                </p>
              </div>
            </div>

            {/* Valores en tarjetas claras */}
            <div>
              <h3 className="text-xs font-bold uppercase tracking-wider text-[#1F4D3B] mb-3">
                {esEuskera ? 'Gure balioak' : 'Nuestros valores'}
              </h3>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
                {(esEuskera
                  ? [
                      {
                        titulo: 'Konfiantza anonimotasunaren aurrean',
                        desc: 'Benetako loturak lehenesten ditugu —lagunak, klubak eta gertutasuna— profil anonimoen aurrean.',
                      },
                      {
                        titulo: 'Liburua objektu bizitzat',
                        desc: 'Ez doa salerosketaz, baizik eta mailegatzeaz, gomendatzeaz eta itzultzeaz, ale bakoitzak irakurketak pilatu ditzan.',
                      },
                      {
                        titulo: 'Gertutasuna eta kultura-errotzea',
                        desc: 'Tokiko ehunaren, gertuko literatura-agendaren eta euskara zein gaztelania bezalako hizkuntzen errespetuaren alde egiten dugu.',
                      },
                      {
                        titulo: 'Sinpletasuna zaratarik gabe',
                        desc: 'Katalogatzeko eta mailegatzeko tresna azkarrak, algoritmo adiktiborik eta erakusleiho-metrikarik gabe.',
                      },
                      {
                        titulo: 'Jasangarritasun praktikoa',
                        desc: 'Etxean inprimatuta dauden liburuei bizitza gehiago ematea, inertziaz pilatu edo erosi aurretik.',
                      },
                    ]
                  : [
                      {
                        titulo: 'Confianza frente a anonimato',
                        desc: 'Priorizamos vínculos reales —amigos, clubes y cercanía— frente a perfiles anónimos.',
                      },
                      {
                        titulo: 'El libro como objeto vivo',
                        desc: 'No va de compraventa, sino de prestar, recomendar y devolver para que cada ejemplar sume lecturas.',
                      },
                      {
                        titulo: 'Proximidad y arraigo cultural',
                        desc: 'Apostamos por el tejido local, la agenda literaria cercana y el respeto a lenguas como el euskera y el castellano.',
                      },
                      {
                        titulo: 'Sencillez sin ruido',
                        desc: 'Herramientas rápidas para catalogar y prestar, sin algoritmos adictivos ni métricas de escaparate.',
                      },
                      {
                        titulo: 'Sostenibilidad práctica',
                        desc: 'Dar más vida a los libros ya impresos en casa antes de acumular o comprar por inercia.',
                      },
                    ]
                ).map((valor) => (
                  <div
                    key={valor.titulo}
                    className="bg-white border border-[#E5DEC9] rounded-2xl p-4 shadow-2xs"
                  >
                    <h4 className="text-xs font-bold text-[#231F1B] mb-1">
                      {valor.titulo}
                    </h4>
                    <p className="text-xs text-[#5C5349] leading-relaxed">
                      {valor.desc}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>
      </main>
    )
  }

  return (
    <div className="min-h-dvh bg-stone-50 flex flex-col">
      <header className="bg-white border-b border-stone-200 sticky top-0 z-20">
        <div className="max-w-3xl mx-auto px-3 sm:px-4 h-14 flex items-center justify-between gap-2 relative">
          <div className="flex items-center gap-2 font-bold text-stone-900 text-base sm:text-lg min-w-0">
            <img
              src="/logo.png"
              alt="Exlibris"
              className="w-8 h-8 rounded-lg object-cover shrink-0 border border-stone-200/80"
            />
            <span className="truncate">Exlibris</span>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              data-tour="tour-perfil"
              onClick={() => {
                setMenuAbierto(false)
                setShowPerfil(true)
              }}
              className="px-2.5 py-1.5 rounded-lg text-xs font-medium text-stone-700 hover:bg-stone-100 border border-stone-200/80 flex items-center gap-1.5 cursor-pointer"
              title={t.common.editarPerfilTitle}
            >
              <UserCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
              <span className="max-w-[110px] sm:max-w-[150px] truncate">
                {aliasUsuario || t.common.miPerfil}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setMenuAbierto((prev) => !prev)}
              aria-expanded={menuAbierto}
              aria-label={t.common.menuOpcionesTitle}
              title={t.common.menuOpcionesTitle}
              className={`p-2 rounded-lg border transition cursor-pointer ${
                menuAbierto
                  ? 'bg-stone-900 text-white border-stone-900'
                  : 'text-stone-700 bg-white hover:bg-stone-100 border-stone-200/80'
              }`}
            >
              {menuAbierto ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
            </button>
          </div>

          {menuAbierto && (
            <>
              <div
                className="fixed inset-0 z-20"
                onClick={() => setMenuAbierto(false)}
                aria-hidden="true"
              />
              <div className="absolute right-3 sm:right-4 top-16 w-72 bg-white border border-stone-200 rounded-2xl shadow-xl p-2 z-30 space-y-1">
                <div className="flex items-center justify-between px-3 py-2 rounded-xl bg-stone-50">
                  <span className="text-xs font-medium text-stone-600">
                    {t.common.idiomaLabel}
                  </span>
                  <SelectorIdioma />
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setMenuAbierto(false)
                    setVerGuiaManual(true)
                  }}
                  className="w-full px-3 py-2.5 rounded-xl text-left text-xs font-medium text-stone-700 hover:bg-stone-100 flex items-center gap-2.5 cursor-pointer transition"
                >
                  <Compass className="w-4 h-4 text-emerald-700 shrink-0" />
                  <span>{t.common.verTour}</span>
                </button>

                <button
                  type="button"
                  onClick={async () => {
                    await handleActivarNotificaciones()
                  }}
                  disabled={activandoPush}
                  className="w-full px-3 py-2.5 rounded-xl text-left text-xs font-medium text-stone-700 hover:bg-stone-100 flex items-center justify-between gap-2 cursor-pointer transition disabled:opacity-50"
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    {pushActivo ? (
                      <BellRing className="w-4 h-4 text-emerald-700 shrink-0" />
                    ) : (
                      <Bell className="w-4 h-4 text-amber-600 shrink-0" />
                    )}
                    <span className="truncate">
                      {activandoPush
                        ? t.common.activandoNotificacionesLabel
                        : pushActivo
                        ? t.common.notificacionesActivadasLabel
                        : t.common.activarNotificacionesLabel}
                    </span>
                  </span>
                </button>

                {avisoPush && (
                  <div className="mx-1 mt-1 px-3 py-2 rounded-xl bg-amber-50 border border-amber-200 text-[11px] text-amber-900 flex items-start justify-between gap-2">
                    <span>{avisoPush}</span>
                    <button
                      type="button"
                      onClick={() => setAvisoPush(null)}
                      className="text-amber-700 hover:text-amber-950 cursor-pointer shrink-0"
                      aria-label={esEuskera ? 'Abisua itxi' : 'Cerrar aviso'}
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}

                <button
                  type="button"
                  onClick={() => {
                    setMenuAbierto(false)
                    setShowFeedback(true)
                  }}
                  className="w-full px-3 py-2.5 rounded-xl text-left text-xs font-medium text-stone-700 hover:bg-stone-100 flex items-center gap-2.5 cursor-pointer transition"
                >
                  <MessageSquarePlus className="w-4 h-4 text-stone-500 shrink-0" />
                  <span className="truncate">{t.common.feedbackTitle}</span>
                </button>

                <div className="border-t border-stone-100 pt-1 mt-1">
                  <button
                    type="button"
                    onClick={async () => {
                      setMenuAbierto(false)
                      await handleLogout()
                    }}
                    className="w-full px-3 py-2.5 rounded-xl text-left text-xs font-medium text-red-600 hover:bg-red-50 flex items-center gap-2.5 cursor-pointer transition"
                  >
                    <LogOut className="w-4 h-4 shrink-0" />
                    <span>{t.common.cerrarSesion}</span>
                  </button>
                </div>
              </div>
            </>
          )}
        </div>
      </header>

      <main className="flex-1 max-w-3xl w-full mx-auto px-4 pt-5 [padding-bottom:calc(env(safe-area-inset-bottom)+6rem)]">
        <InstalarAppBanner />

        {prestamoPendienteResena && (
          <div className="mb-4 bg-amber-50/90 border border-amber-200 rounded-2xl p-3.5 shadow-2xs flex items-center gap-3">
            <div className="w-10 h-14 rounded-lg overflow-hidden bg-stone-100 border border-amber-200/70 shrink-0">
              <PortadaLibro
                src={prestamoPendienteResena.portada_url}
                alt={prestamoPendienteResena.titulo}
                isbn={prestamoPendienteResena.isbn}
                compacto
              />
            </div>

            <div className="flex-1 min-w-0">
              <p className="text-[10px] font-bold uppercase tracking-wider text-amber-800">
                {esEuskera ? 'Liburua itzulita' : 'Libro devuelto'}
              </p>
              <p className="text-xs font-bold text-stone-900 truncate">
                {prestamoPendienteResena.titulo}
              </p>
              <p className="text-[11px] text-stone-600 line-clamp-1">
                {esEuskera
                  ? 'Zer iruditu zaizu? Utzi zure izar-balorazioa eta iruzkina.'
                  : '¿Qué te pareció? Deja tu puntuación y comentario para otros lectores.'}
              </p>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => abrirValoracionDesdeBanner(prestamoPendienteResena)}
                className="px-3 py-1.5 bg-amber-600 hover:bg-amber-700 text-white rounded-xl text-xs font-semibold inline-flex items-center gap-1 cursor-pointer transition shadow-2xs"
              >
                <Star className="w-3.5 h-3.5 fill-white text-white" />
                <span>{esEuskera ? 'Baloratu' : 'Valorar'}</span>
              </button>

              <button
                type="button"
                onClick={() => descartarBannerResena(prestamoPendienteResena.prestamoId)}
                aria-label={esEuskera ? 'Ezkutatu abisua' : 'Ocultar aviso'}
                className="p-1.5 text-stone-400 hover:text-stone-700 hover:bg-amber-100/70 rounded-lg cursor-pointer transition"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        {tab === 'estanteria' && (
          <>
            <div className="flex items-center justify-between gap-2 mb-4">
              <div className="min-w-0">
                <h1 className="text-lg font-bold text-stone-900 truncate">{t.estanteria.titulo}</h1>
                <p className="text-xs text-stone-500 truncate">
                  {misLibros.length}{' '}
                  {misLibros.length === 1
                    ? t.estanteria.ejemplarSingular
                    : t.estanteria.ejemplarPlural}
                  {misLibros.length > 0 && (
                    <span>
                      {' '}
                      · {resumenContadores.disponibles} {t.estanteria.enCasa}
                      {resumenContadores.prestados > 0 &&
                        ` · ${resumenContadores.prestados} ${t.estanteria.prestados}`}
                    </span>
                  )}
                  {librosLeidos.length > 0 && (
                    <span>
                      {' '}
                      · {librosLeidos.length} {esEuskera ? 'irakurrita' : 'leídos'}
                    </span>
                  )}
                </p>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  data-tour="tour-compartir-estanteria"
                  onClick={() => setShowCompartirEstanteria(true)}
                  className="py-2 px-3 bg-white hover:bg-stone-100 text-stone-800 border border-stone-200 font-medium rounded-xl text-xs flex items-center gap-1.5 shadow-2xs transition cursor-pointer"
                >
                  <QrCode className="w-4 h-4 text-emerald-700" />
                  <span className="hidden sm:inline">Compartir</span>
                </button>

                <button
                  data-tour="tour-anadir-libro"
                  onClick={() => setShowScanner(true)}
                  className="py-2 px-3.5 bg-emerald-700 hover:bg-emerald-800 text-white font-medium rounded-xl text-xs flex items-center gap-1.5 shadow-sm transition cursor-pointer"
                >
                  <ScanBarcode className="w-4 h-4" />
                  <span>{t.estanteria.escanearIsbn}</span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-1.5 bg-stone-200/70 p-1 rounded-xl text-xs font-semibold mb-4">
              <button
                type="button"
                onClick={() => setSubTabEstanteria('propios')}
                className={`py-1.5 px-2 rounded-lg transition truncate cursor-pointer ${
                  subTabEstanteria === 'propios'
                    ? 'bg-white text-stone-900 shadow-2xs'
                    : 'text-stone-600 hover:text-stone-900'
                }`}
              >
                {t.estanteria.misLibros} ({misLibros.length})
              </button>
              <button
                type="button"
                onClick={() => setSubTabEstanteria('deseos')}
                className={`py-1.5 px-2 rounded-lg transition flex items-center justify-center gap-1 truncate cursor-pointer ${
                  subTabEstanteria === 'deseos'
                    ? 'bg-white text-stone-900 shadow-2xs'
                    : 'text-stone-600 hover:text-stone-900'
                }`}
              >
                <Bookmark className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                <span className="truncate">
                  {t.estanteria.meLoApunto} ({listaDeseos.length})
                </span>
              </button>
              <button
                type="button"
                onClick={() => setSubTabEstanteria('leidos')}
                className={`py-1.5 px-2 rounded-lg transition flex items-center justify-center gap-1 truncate cursor-pointer ${
                  subTabEstanteria === 'leidos'
                    ? 'bg-white text-stone-900 shadow-2xs'
                    : 'text-stone-600 hover:text-stone-900'
                }`}
              >
                <BookCheck className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                <span className="truncate">
                  {esEuskera ? 'Irakurrita' : 'Leídos'} ({librosLeidos.length})
                </span>
              </button>
            </div>

            {subTabEstanteria === 'leidos' ? (
              <div className="space-y-3">
                <div className="relative">
                  <Search className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={busquedaLeidos}
                    onChange={(e) => setBusquedaLeidos(e.target.value)}
                    placeholder={
                      esEuskera
                        ? 'Bilatu irakurritako liburua izenburu edo egilearen arabera...'
                        : 'Buscar libro leído por título o autor...'
                    }
                    className="w-full pl-9 pr-8 py-2 bg-white border border-stone-200 rounded-xl text-xs text-stone-900 placeholder:text-stone-400 focus:outline-none focus:border-emerald-600"
                  />
                  {busquedaLeidos && (
                    <button
                      type="button"
                      onClick={() => setBusquedaLeidos('')}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-stone-400 hover:text-stone-700 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                {librosLeidos.length === 0 ? (
                  <div className="bg-white border border-dashed border-stone-300 rounded-2xl p-10 text-center">
                    <BookCheck className="w-10 h-10 text-stone-300 mx-auto mb-3" />
                    <h2 className="font-semibold text-stone-800 mb-1 text-sm">
                      {esEuskera
                        ? 'Oraindik ez duzu libururik irakurrita markatu'
                        : 'Todavía no has marcado libros como leídos'}
                    </h2>
                    <p className="text-xs text-stone-500 max-w-xs mx-auto">
                      {esEuskera
                        ? 'Ireki edozein libururen fitxa eta sakatu "Irakurrita" zure erreferentzia-zerrendan gordetzeko.'
                        : 'Abre la ficha de cualquier libro y pulsa "Leído" para tenerlo aquí como referencia.'}
                    </p>
                  </div>
                ) : leidosFiltrados.length === 0 ? (
                  <div className="bg-white border border-stone-200 rounded-2xl p-8 text-center">
                    <p className="text-xs font-semibold text-stone-700">
                      {t.estanteria.sinResultadosFiltro}
                    </p>
                  </div>
                ) : (
                  <div className="space-y-2">
                    {leidosFiltrados.map((item) => (
                      <div
                        key={item.id}
                        onClick={() => abrirDetalleLeido(item)}
                        className="bg-white rounded-xl border border-stone-200 p-2.5 flex items-center gap-3 cursor-pointer hover:border-emerald-500 transition"
                      >
                        <div className="w-11 h-16 rounded-lg overflow-hidden bg-stone-100 shrink-0">
                          <PortadaLibro
                            src={item.catalogo?.portada_url}
                            alt={item.catalogo?.titulo || 'Libro'}
                            isbn={item.isbn}
                          />
                        </div>

                        <div className="flex-1 min-w-0">
                          <div className="flex items-start justify-between gap-2">
                            <h3 className="font-semibold text-stone-900 text-xs line-clamp-1">
                              {item.catalogo?.titulo}
                            </h3>
                            <span className="shrink-0 text-[10px] font-semibold bg-emerald-50 text-emerald-800 border border-emerald-200/80 px-2 py-0.5 rounded-full inline-flex items-center gap-1">
                              <BookCheck className="w-3 h-3" />
                              {esEuskera ? 'Irakurrita' : 'Leído'}
                            </span>
                          </div>

                          <p className="text-[11px] text-stone-500 truncate mt-0.5">
                            {item.catalogo?.autor}
                          </p>

                          <div className="flex items-center gap-1.5 mt-1.5 flex-wrap">
                            {item.catalogo?.genero && (
                              <span className="text-[10px] font-medium bg-stone-100 text-stone-600 px-2 py-0.5 rounded-md">
                                {traducirGenero(item.catalogo.genero)}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ) : subTabEstanteria === 'deseos' ? (
              listaDeseos.length === 0 ? (
                <div className="bg-white border border-dashed border-stone-300 rounded-2xl p-10 text-center">
                  <Bookmark className="w-10 h-10 text-stone-300 mx-auto mb-3" />
                  <h2 className="font-semibold text-stone-800 mb-1 text-sm">
                    {t.estanteria.deseosVaciaTitulo}
                  </h2>
                  <p className="text-xs text-stone-500 max-w-xs mx-auto">
                    {t.estanteria.deseosVaciaDesc}
                  </p>
                </div>
              ) : (
                <div className="space-y-2.5">
                  {listaDeseos.map((deseo) => {
                    const disponibleAhora = deseo.estado_actual === 'disponible'
                    return (
                      <div
                        key={deseo.id}
                        className="bg-white rounded-xl border border-stone-200 p-3 flex items-center gap-3"
                      >
                        <div className="w-11 h-16 rounded-lg overflow-hidden bg-stone-100 shrink-0">
                          <PortadaLibro
                            src={deseo.portada_url}
                            alt={deseo.titulo}
                            isbn={deseo.isbn}
                          />
                        </div>

                        <div className="flex-1 min-w-0">
                          <h3 className="font-semibold text-stone-900 text-xs line-clamp-1">
                            {deseo.titulo}
                          </h3>
                          <p className="text-[11px] text-stone-500 truncate mt-0.5">
                            {deseo.autor}
                          </p>
                          <div className="flex items-center gap-2 mt-1.5 flex-wrap">
                            {deseo.propietario_nombre && (
                              <span className="text-[10px] text-stone-500">
                                {t.estanteria.dePropietario}{' '}
                                <strong className="text-stone-700">
                                  {deseo.propietario_nombre}
                                </strong>
                              </span>
                            )}
                            {deseo.estado_actual && (
                              <span
                                className={`text-[10px] font-semibold px-2 py-0.5 rounded-full ${
                                  disponibleAhora
                                    ? 'bg-emerald-100 text-emerald-800'
                                    : 'bg-amber-100 text-amber-800'
                                }`}
                              >
                                {disponibleAhora
                                  ? t.estanteria.disponibleAhora
                                  : t.estanteria.prestadoAhora}
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          {disponibleAhora && deseo.ejemplar_id && deseo.propietario_id && (
                            <button
                              type="button"
                              onClick={() => pedirDesdeDeseos(deseo)}
                              disabled={pidiendoDeseoId === deseo.id}
                              className="py-1.5 px-2.5 bg-emerald-700 hover:bg-emerald-800 text-white rounded-lg text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
                            >
                              <Send className="w-3 h-3" />
                              <span>
                                {pidiendoDeseoId === deseo.id
                                  ? t.estanteria.pidiendo
                                  : t.estanteria.pedir}
                              </span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => eliminarDeseo(deseo.id)}
                            title={t.estanteria.quitarDeseoTitle}
                            className="p-1.5 text-stone-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    )
                  })}
                </div>
              )
            ) : misLibros.length === 0 ? (
              <div className="bg-white border border-dashed border-stone-300 rounded-2xl p-10 text-center">
                <BookOpen className="w-10 h-10 text-stone-300 mx-auto mb-3" />
                <h2 className="font-semibold text-stone-800 mb-1 text-sm">
                  {t.estanteria.estanteriaVaciaTitulo}
                </h2>
                <p className="text-xs text-stone-500 mb-5 max-w-xs mx-auto">
                  {t.estanteria.estanteriaVaciaDesc}
                </p>
                <button
                  onClick={() => setShowScanner(true)}
                  className="py-2 px-4 bg-stone-900 text-white text-xs font-medium rounded-xl inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  {t.estanteria.anadirPrimerLibro}
                </button>
              </div>
            ) : (
              <div className="space-y-3.5">
                <div className="flex items-center gap-2">
                  <div className="relative flex-1">
                    <Search className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={busquedaEstanteria}
                      onChange={(e) => setBusquedaEstanteria(e.target.value)}
                      placeholder={t.estanteria.buscarPlaceholder}
                      className="w-full pl-9 pr-8 py-2 bg-white border border-stone-200 rounded-xl text-xs text-stone-900 placeholder:text-stone-400 focus:outline-none focus:border-emerald-600"
                    />
                    {busquedaEstanteria && (
                      <button
                        type="button"
                        onClick={() => setBusquedaEstanteria('')}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-stone-400 hover:text-stone-700 cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>

                  <div className="flex items-center bg-white border border-stone-200 rounded-xl p-0.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => setVistaEstanteria('grid')}
                      className={`p-1.5 rounded-lg transition cursor-pointer ${
                        vistaEstanteria === 'grid'
                          ? 'bg-emerald-700 text-white'
                          : 'text-stone-500 hover:text-stone-800'
                      }`}
                      title={t.estanteria.vistaGridTitle}
                    >
                      <LayoutGrid className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setVistaEstanteria('lista')}
                      className={`p-1.5 rounded-lg transition cursor-pointer ${
                        vistaEstanteria === 'lista'
                          ? 'bg-emerald-700 text-white'
                          : 'text-stone-500 hover:text-stone-800'
                      }`}
                      title={t.estanteria.vistaListaTitle}
                    >
                      <List className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                <div className="space-y-2">
                  <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 no-scrollbar">
                    {(
                      [
                        { id: 'todos', label: `${t.estanteria.filtroTodos} (${misLibros.length})` },
                        {
                          id: 'disponible',
                          label: `${t.estanteria.filtroEnCasa} (${resumenContadores.disponibles})`,
                        },
                        {
                          id: 'prestado',
                          label: `${t.estanteria.filtroPrestados} (${resumenContadores.prestados})`,
                        },
                      ] as const
                    ).map((f) => (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => setEstadoFiltro(f.id)}
                        className={`px-3 py-1 rounded-full text-[11px] font-semibold whitespace-nowrap transition cursor-pointer ${
                          estadoFiltro === f.id
                            ? 'bg-stone-900 text-white'
                            : 'bg-white text-stone-600 border border-stone-200 hover:bg-stone-100'
                        }`}
                      >
                        {f.label}
                      </button>
                    ))}
                  </div>

                  {generosEstanteria.length > 2 && (
                    <div className="flex items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar">
                      {generosEstanteria.map((gen) => (
                        <button
                          key={gen}
                          type="button"
                          onClick={() => setGeneroFiltro(gen)}
                          className={`px-2.5 py-1 rounded-full text-[11px] font-medium whitespace-nowrap transition cursor-pointer ${
                            generoFiltro === gen
                              ? 'bg-emerald-700 text-white shadow-2xs'
                              : 'bg-stone-200/70 text-stone-700 hover:bg-stone-200'
                          }`}
                        >
                          {gen === 'Todos' ? t.estanteria.generoTodos : traducirGenero(gen)}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {librosFiltrados.length === 0 ? (
                  <div className="bg-white border border-stone-200 rounded-2xl p-8 text-center">
                    <p className="text-xs font-semibold text-stone-700">
                      {t.estanteria.sinResultadosFiltro}
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        setBusquedaEstanteria('')
                        setEstadoFiltro('todos')
                        setGeneroFiltro('Todos')
                      }}
                      className="mt-3 px-3 py-1.5 bg-stone-100 hover:bg-stone-200 text-stone-700 rounded-lg text-xs font-medium cursor-pointer"
                    >
                      {t.estanteria.limpiarFiltros}
                    </button>
                  </div>
                ) : vistaEstanteria === 'grid' ? (
                  <div className="grid grid-cols-3 sm:grid-cols-5 md:grid-cols-5 gap-2.5 sm:gap-3">
                    {librosFiltrados.map((item) => (
                      <div
                        key={item.id}
                        onClick={() => abrirDetalleLibro(item)}
                        className="group bg-white rounded-xl border border-stone-200/90 overflow-hidden shadow-2xs flex flex-col cursor-pointer hover:border-emerald-500 hover:shadow-sm transition"
                      >
                        <div className="aspect-[2/3] bg-stone-100 relative overflow-hidden">
                          <PortadaLibro
                            src={item.libros_catalogo?.portada_url}
                            alt={item.libros_catalogo?.titulo || 'Libro'}
                            isbn={item.libros_catalogo?.isbn}
                          />

                          <div className="absolute top-1.5 left-1.5 flex flex-col gap-1">
                            {item.libros_catalogo?.premios && (
                              <span
                                title={item.libros_catalogo.premios}
                                className="bg-amber-400/95 text-amber-950 p-1 rounded-full shadow-xs"
                              >
                                <Award className="w-2.5 h-2.5" />
                              </span>
                            )}
                            {item.visible_local && (
                              <span
                                title={t.estanteria.visibleBarrioTitle}
                                className="bg-sky-600/95 text-white p-1 rounded-full shadow-xs"
                              >
                                <MapPin className="w-2.5 h-2.5" />
                              </span>
                            )}
                          </div>

                          {item.estado === 'disponible' ? (
                            <span
                              title={t.estanteria.disponibleEnCasaTitle}
                              className="absolute top-1.5 right-1.5 w-2.5 h-2.5 rounded-full bg-emerald-500 ring-2 ring-white shadow-xs"
                            />
                          ) : (
                            <span
                              className={`absolute bottom-1.5 inset-x-1.5 text-center text-[9px] font-bold py-0.5 px-1.5 rounded-md shadow-xs truncate ${
                                item.estado === 'prestado'
                                  ? 'bg-blue-600/95 text-white'
                                  : 'bg-amber-500/95 text-white'
                              }`}
                            >
                              {item.estado === 'prestado'
                                ? t.estanteria.estadoPrestado
                                : t.estanteria.estadoNoDispCorto}
                            </span>
                          )}
                        </div>

                        <div className="p-2 flex-1 flex flex-col justify-between">
                          <h3 className="font-semibold text-stone-900 text-[11px] leading-snug line-clamp-2 group-hover:text-emerald-800 transition">
                            {item.libros_catalogo?.titulo}
                          </h3>
                          <p className="text-[10px] text-stone-500 mt-0.5 truncate">
                            {item.libros_catalogo?.autor}
                          </p>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="space-y-2">
                    {librosFiltrados.map((item) => (
                      <div
                        key={item.id}
                        onClick={() => abrirDetalleLibro(item)}
                        className="bg-white rounded-xl border border-stone-200 p-2.5 flex items-center gap-3 cursor-pointer hover:border-emerald-500 transition"
                      >
                        <div className="w-11 h-16 rounded-lg overflow-hidden bg-stone-100 shrink-0 relative">
                          <PortadaLibro
                            src={item.libros_catalogo?.portada_url}
                            alt={item.libros_catalogo?.titulo || 'Libro'}
                            isbn={item.libros_catalogo?.isbn}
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
                                  : item.estado === 'prestado'
                                  ? 'bg-blue-100 text-blue-800'
                                  : 'bg-amber-100 text-amber-800'
                              }`}
                            >
                              {item.estado === 'disponible'
                                ? t.estanteria.estadoDisponible
                                : item.estado === 'prestado'
                                ? t.estanteria.estadoPrestado
                                : t.estanteria.estadoNoDisponible}
                            </span>
                          </div>

                          <p className="text-[11px] text-stone-500 truncate mt-0.5">
                            {item.libros_catalogo?.autor}
                          </p>

                          <div className="flex items-center gap-1.5 mt-1.5 flex-wrap">
                            {item.libros_catalogo?.genero && (
                              <span className="text-[10px] font-medium bg-stone-100 text-stone-600 px-2 py-0.5 rounded-md">
                                {traducirGenero(item.libros_catalogo.genero)}
                              </span>
                            )}
                            {item.visible_local && (
                              <span className="text-[10px] font-medium bg-sky-50 text-sky-700 px-2 py-0.5 rounded-md inline-flex items-center gap-1">
                                <MapPin className="w-2.5 h-2.5" />
                                {t.estanteria.badgeBarrio}
                              </span>
                            )}
                            {item.libros_catalogo?.premios && (
                              <span className="text-[10px] font-medium bg-amber-50 text-amber-800 px-2 py-0.5 rounded-md inline-flex items-center gap-1">
                                <Award className="w-2.5 h-2.5" />
                                {t.estanteria.badgePremiado}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </>
        )}

        {tab === 'rankings' && (
          <RankingsTab
            userId={user.id}
            leidosIsbnsExternos={leidosIsbnsSet}
            onSeleccionarLibro={handleSeleccionarDesdeRanking}
            onSolicitado={() => cargarDatos(user.id)}
          />
        )}

        {tab === 'comparte' && (
          <ComparteTab
            userId={user.id}
            subTabInicial={subTabComparte}
            codigoClubPendiente={codigoClubPendiente}
            codigoAmigoPendiente={codigoAmigoPendiente}
            onConsumirCodigoClub={consumirCodigoClub}
            onConsumirCodigoAmigo={consumirCodigoAmigo}
            onAbrirPerfil={() => setShowPerfil(true)}
            onSolicitado={() => cargarDatos(user.id)}
          />
        )}

        {tab === 'prestamos' && (
          <PrestamosTab userId={user.id} onCambioEstado={() => cargarDatos(user.id)} />
        )}

        {tab === 'tablon' && (
          <TablonEventosTab onClose={() => setTab('estanteria')} />
        )}
      </main>

      <nav className="fixed bottom-0 inset-x-0 bg-white border-t border-stone-200 z-20 [padding-bottom:env(safe-area-inset-bottom)]">
        <div className="max-w-3xl mx-auto grid grid-cols-5 h-16">
          <button
            type="button"
            onClick={() => setTab('estanteria')}
            className={`flex flex-col items-center justify-center gap-1 text-[10px] sm:text-[11px] font-medium cursor-pointer ${
              tab === 'estanteria' ? 'text-emerald-700' : 'text-stone-500 hover:text-stone-800'
            }`}
          >
            <BookOpen className="w-5 h-5" />
            <span className="truncate max-w-full px-0.5">{t.nav.estanteria}</span>
          </button>

          <button
            type="button"
            data-tour="tour-tab-rankings"
            onClick={() => setTab('rankings')}
            className={`flex flex-col items-center justify-center gap-1 text-[10px] sm:text-[11px] font-medium cursor-pointer ${
              tab === 'rankings' ? 'text-emerald-700' : 'text-stone-500 hover:text-stone-800'
            }`}
          >
            <Trophy className="w-5 h-5" />
            <span className="truncate max-w-full px-0.5">
              {esEuskera ? 'Rankingsak' : 'Rankings'}
            </span>
          </button>

          <button
            type="button"
            data-tour="tour-tab-comparte"
            onClick={() => setTab('comparte')}
            className={`flex flex-col items-center justify-center gap-1 text-[10px] sm:text-[11px] font-medium cursor-pointer ${
              tab === 'comparte' ? 'text-emerald-700' : 'text-stone-500 hover:text-stone-800'
            }`}
          >
            <Users className="w-5 h-5" />
            <span className="truncate max-w-full px-0.5">
              {esEuskera ? 'Partekatu' : 'Comparte'}
            </span>
          </button>

          <button
            type="button"
            data-tour="tour-tab-prestamos"
            onClick={() => setTab('prestamos')}
            className={`flex flex-col items-center justify-center gap-1 text-[10px] sm:text-[11px] font-medium relative cursor-pointer ${
              tab === 'prestamos' ? 'text-emerald-700' : 'text-stone-500 hover:text-stone-800'
            }`}
          >
            <div className="relative">
              <ArrowLeftRight className="w-5 h-5" />
              {notificacionesPrestamosCount > 0 && (
                <span className="absolute -top-1.5 -right-2.5 bg-red-600 text-white text-[9px] font-bold min-w-[16px] h-4 px-1 rounded-full flex items-center justify-center shadow-xs">
                  {notificacionesPrestamosCount > 99 ? '99+' : notificacionesPrestamosCount}
                </span>
              )}
            </div>
            <span className="truncate max-w-full px-0.5">{t.nav.prestamos}</span>
          </button>

          <button
            type="button"
            data-tour="tour-tab-tablon"
            onClick={() => setTab('tablon')}
            className={`flex flex-col items-center justify-center gap-1 text-[10px] sm:text-[11px] font-medium cursor-pointer ${
              tab === 'tablon' ? 'text-emerald-700' : 'text-stone-500 hover:text-stone-800'
            }`}
          >
            <Megaphone className="w-5 h-5" />
            <span className="truncate max-w-full px-0.5">
              {esEuskera ? 'Taula' : 'Tablón'}
            </span>
          </button>
        </div>
      </nav>

      {showScanner && (
        <IsbnScanner
          userId={user.id}
          onClose={() => setShowScanner(false)}
          onBookAdded={() => cargarDatos(user.id)}
        />
      )}

      <LibroModal
        libro={libroSeleccionado}
        onClose={() => setLibroSeleccionado(null)}
        onActualizado={() => cargarDatos(user.id)}
      />

      <PerfilModal
        isOpen={showPerfil}
        userId={user.id}
        userEmail={user.email || ''}
        defaultName={aliasUsuario}
        onClose={() => setShowPerfil(false)}
        onPerfilGuardado={(nuevoAlias) => setAliasUsuario(nuevoAlias)}
      />

      <FeedbackModal
        abierto={showFeedback}
        onClose={() => setShowFeedback(false)}
        userId={user.id}
        nombreUsuario={aliasUsuario || user.email || t.common.usuarioFallback}
        pantallaActual={etiquetasPantalla[tab]}
      />

      <TourGuia
        userId={user.id}
        abiertoManual={verGuiaManual}
        onCerrarManual={() => setVerGuiaManual(false)}
        onCambiarTab={(tabDestino) => {
          if (
            tabDestino === 'estanteria' ||
            tabDestino === 'rankings' ||
            tabDestino === 'prestamos' ||
            tabDestino === 'tablon'
          ) {
            setTab(tabDestino)
          } else if (tabDestino === 'barrio') {
            setTab('tablon')
          } else if (tabDestino === 'clubes' || tabDestino === 'amigos') {
            setTab('comparte')
            setSubTabComparte(tabDestino)
          }
        }}
      />

      {showCompartirEstanteria && (
        <CompartirEstanteriaModal
          userId={user.id}
          onClose={() => setShowCompartirEstanteria(false)}
        />
      )}

      {mostrarMisionVision && (
        <div
          className="fixed inset-0 z-[60] bg-stone-950/65 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setMostrarMisionVision(false)}
        >
          <div
            className="relative w-full max-w-lg max-h-[85vh] overflow-y-auto bg-[#FFFDF9] text-[#231F1B] rounded-3xl p-6 shadow-2xl border border-[#E5DEC9] text-left"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-4 pb-4 border-b border-[#E5DEC9]">
              <div>
                <h2 className="text-lg font-bold tracking-tight text-[#231F1B]">
                  {esEuskera ? 'Misioa, ikuspegia eta balioak' : 'Misión, visión y valores'}
                </h2>
                <p className="text-xs text-[#6B6156] mt-0.5">
                  {esEuskera
                    ? 'Zergatik dagoen Exlibris eta zein irizpidek gidatzen duen plataforma.'
                    : 'Por qué existe Exlibris y qué criterio guía la plataforma.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setMostrarMisionVision(false)}
                aria-label={esEuskera ? 'Itxi' : 'Cerrar'}
                className="p-1.5 rounded-xl text-[#5C5349] hover:bg-[#F3ECE0] transition cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-4 mt-4 text-xs leading-relaxed text-[#4A4238]">
              <section className="bg-[#F6F1E7] border border-[#E5DEC9] rounded-2xl p-4">
                <h3 className="text-xs font-bold uppercase tracking-wider text-[#1F4D3B] mb-1">
                  {esEuskera ? 'Misioa' : 'Misión'}
                </h3>
                <p>
                  {esEuskera
                    ? 'Apal pribatuak liburutegi bizi eta partekatu bilakatzea, liburu fisikoak lagunen, irakurketa-kluben eta auzokideen artean konfiantzaz ibili daitezen erraztuz.'
                    : 'Convertir las estanterías privadas en bibliotecas vivas y compartidas, facilitando que los libros físicos circulen con confianza entre amigos, clubes de lectura y vecinos.'}
                </p>
              </section>

              <section className="bg-[#F6F1E7] border border-[#E5DEC9] rounded-2xl p-4">
                <h3 className="text-xs font-bold uppercase tracking-wider text-[#1F4D3B] mb-1">
                  {esEuskera ? 'Ikuspegia' : 'Visión'}
                </h3>
                <p>
                  {esEuskera
                    ? 'Gertuko irakurketa-sare erreferentziala izatea, auzo eta komunitate bakoitzak inguruan zer irakurtzen den deskubritu dezan, aleak marruskadurarik gabe partekatu eta tokiko kultura bizirik mantendu dezan.'
                    : 'Ser la red de lectura de proximidad de referencia, donde cada barrio y cada comunidad pueda descubrir qué se está leyendo a su alrededor, compartir ejemplares sin fricciones y mantener viva la cultura local.'}
                </p>
              </section>

              <section className="space-y-2.5 pt-1">
                <h3 className="text-xs font-bold uppercase tracking-wider text-[#1F4D3B]">
                  {esEuskera ? 'Balioak' : 'Valores'}
                </h3>
                {esEuskera ? (
                  <ul className="space-y-2 list-disc pl-4">
                    <li>
                      <strong className="text-[#231F1B]">Konfiantza anonimotasunaren aurrean:</strong>{' '}
                      benetako loturak lehenesten ditugu —lagunak, klubak eta gertutasuna— profil
                      anonimoen aurrean.
                    </li>
                    <li>
                      <strong className="text-[#231F1B]">Liburua objektu bizitzat:</strong> ez doa
                      salerosketaz, baizik eta mailegatzeaz, gomendatzeaz eta itzultzeaz, ale bakoitzak
                      irakurketak pilatu ditzan.
                    </li>
                    <li>
                      <strong className="text-[#231F1B]">Gertutasuna eta kultura-errotzea:</strong>{' '}
                      tokiko ehunaren, gertuko literatura-agendaren eta euskara zein gaztelania
                      bezalako hizkuntzen errespetuaren alde egiten dugu.
                    </li>
                    <li>
                      <strong className="text-[#231F1B]">Sinpletasuna zaratarik gabe:</strong>{' '}
                      katalogatzeko eta mailegatzeko tresna azkarrak, algoritmo adiktiborik eta
                      erakusleiho-metrikarik gabe.
                    </li>
                    <li>
                      <strong className="text-[#231F1B]">Jasangarritasun praktikoa:</strong> etxean
                      inprimatuta dauden liburuei bizitza gehiago ematea, inertziaz pilatu edo erosi
                      aurretik.
                    </li>
                  </ul>
                ) : (
                  <ul className="space-y-2 list-disc pl-4">
                    <li>
                      <strong className="text-[#231F1B]">Confianza frente a anonimato:</strong>{' '}
                      priorizamos vínculos reales —amigos, clubes y cercanía— frente a perfiles anónimos.
                    </li>
                    <li>
                      <strong className="text-[#231F1B]">El libro como objeto vivo:</strong> no va de
                      compraventa, sino de prestar, recomendar y devolver para que cada ejemplar sume
                      lecturas.
                    </li>
                    <li>
                      <strong className="text-[#231F1B]">Proximidad y arraigo cultural:</strong>{' '}
                      apostamos por el tejido local, la agenda literaria cercana y el respeto a
                      lenguas como el euskera y el castellano.
                    </li>
                    <li>
                      <strong className="text-[#231F1B]">Sencillez sin ruido:</strong> herramientas
                      rápidas para catalogar y prestar, sin algoritmos adictivos ni métricas de
                      escaparate.
                    </li>
                    <li>
                      <strong className="text-[#231F1B]">Sostenibilidad práctica:</strong> dar más vida
                      a los libros ya impresos en casa antes de acumular o comprar por inercia.
                    </li>
                  </ul>
                )}
              </section>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}