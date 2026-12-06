'use client'

import { FormEvent, useCallback, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import type { User } from '@supabase/supabase-js'
import { createClient } from '@/utils/supabase/client'
import { activarNotificacionesPush, enviarNotificacionPush } from '@/utils/notificaciones'
import { useIdioma } from '@/context/IdiomaContext'
import SelectorIdioma from '@/components/SelectorIdioma'
import IsbnScanner from '@/components/IsbnScanner'
import ClubesTab from '@/components/ClubesTab'
import ExplorarLocalTab from '@/components/ExplorarLocalTab'
import PrestamosTab from '@/components/PrestamosTab'
import LibroModal, { LibroDetalle } from '@/components/LibroModal'
import PerfilModal from '@/components/PerfilModal'
import FeedbackModal from '@/components/FeedbackModal'
import PortadaLibro from '@/components/PortadaLibro'
import InstalarAppBanner from '@/components/InstalarAppBanner'
import TourGuia from '@/components/TourGuia'
import CompartirEstanteriaModal from '@/components/CompartirEstanteriaModal'
import AmigosTab from '@/components/AmigosTab'
import {
  ArrowLeftRight,
  Award,
  Bell,
  BellRing,
  Bookmark,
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
  UserCircle2,
  Users,
  X,
  QrCode,
  UserPlus,
} from 'lucide-react'

interface LibroEstanteria {
  id: string
  estado: string
  visible_local?: boolean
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

export default function Home() {
  const [menuAbierto, setMenuAbierto] = useState(false)
  const [user, setUser] = useState<User | null>(null)
  const [mostrarVideoPortada, setMostrarVideoPortada] = useState(true)
  const [videoSilenciado, setVideoSilenciado] = useState(true)
  const [mostrarMisionVision, setMostrarMisionVision] = useState(false)

  useEffect(() => {
    if (!menuAbierto) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuAbierto(false)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [menuAbierto])

  useEffect(() => {
    if (user || !mostrarVideoPortada) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMostrarVideoPortada(false)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [user, mostrarVideoPortada])

  const { t, idioma } = useIdioma()
  const locale = idioma === 'eu' ? 'eu-ES' : 'es-ES'

  const etiquetasPantalla: Record<
    'estanteria' | 'clubes' | 'amigos' | 'barrio' | 'prestamos',
    string
  > = {
    estanteria: t.nav.estanteria,
    clubes: t.nav.clubes,
    amigos: t.nav.amigos,
    barrio: t.nav.barrio,
    prestamos: t.nav.prestamos,
  }

  const [aliasUsuario, setAliasUsuario] = useState<string>('')
  const [loading, setLoading] = useState(true)
  const [tab, setTab] = useState<'estanteria' | 'clubes' | 'amigos' | 'barrio' | 'prestamos'>(
    'estanteria'
  )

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

  const [subTabEstanteria, setSubTabEstanteria] = useState<'propios' | 'deseos'>('propios')
  const [listaDeseos, setListaDeseos] = useState<LibroDeseo[]>([])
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
    if (typeof window === 'undefined') return
    const params = new URLSearchParams(window.location.search)
    const codigoClub = params.get('unirse')?.trim().toUpperCase()
    const codigoAmigo = params.get('amigo')?.trim().toUpperCase()

    if (codigoClub) {
      setTab('clubes')
      setCodigoClubPendiente(codigoClub)
      params.delete('unirse')
    } else if (codigoAmigo) {
      setTab('amigos')
      setCodigoAmigoPendiente(codigoAmigo)
      params.delete('amigo')
    }

    if (codigoClub || codigoAmigo) {
      const nuevaQuery = params.toString()
      const nuevaUrl = `${window.location.pathname}${nuevaQuery ? `?${nuevaQuery}` : ''}`
      window.history.replaceState({}, '', nuevaUrl)
    }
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
        .select('id, isbn, estado, visible_local')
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
    },
    [supabase, t.estanteria.sinDatosCatalogo, locale]
  )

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
          activarNotificacionesPush(authUser.id).catch(() => {})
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

  const resumenContadores = useMemo(() => {
    const disponibles = misLibros.filter((l) => l.estado === 'disponible').length
    const prestados = misLibros.filter((l) => l.estado === 'prestado').length
    return { disponibles, prestados }
  }, [misLibros])

  const handleActivarNotificaciones = async () => {
    if (!user || activandoPush) return
    setActivandoPush(true)
    const ok = await activarNotificacionesPush(user.id)
    setActivandoPush(false)
    if (ok) {
      setPushActivo(true)
      alert(t.common.notificacionesActivadasAlert)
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
  }

  const abrirDetalleLibro = (item: LibroEstanteria) => {
    setLibroSeleccionado({
      ejemplarId: item.id,
      estado: item.estado,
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

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-stone-50 text-stone-600">
        {t.common.cargandoBiblioteca}
      </div>
    )
  }

  if (!user) {
    return (
      <main className="min-h-screen flex flex-col items-center justify-center bg-[#F6F1E7] px-6 py-10 text-center">
        <div className="max-w-md w-full bg-[#FFFDF9] p-8 rounded-3xl shadow-[0_12px_32px_-12px_rgba(68,53,35,0.14)] border border-[#E5DEC9] relative">
          <div className="flex justify-end mb-3">
            <SelectorIdioma />
          </div>

          <div className="w-20 h-20 rounded-full p-1.5 bg-[#F3ECE0] border border-[#DFD5C0] mx-auto mb-4 shadow-2xs flex items-center justify-center">
            <img
              src="/logo.png"
              alt="Exlibris"
              className="w-full h-full rounded-full object-cover"
            />
          </div>

          <h1 className="text-2xl font-bold tracking-tight text-[#231F1B] mb-1.5">
            Exlibris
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
            <span>o con correo y contraseña</span>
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
              Iniciar sesión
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
              Crear cuenta
            </button>
          </div>

          <form onSubmit={handleSubmitEmailAuth} className="space-y-3 text-left">
            <div>
              <label htmlFor="auth-email" className="block text-xs font-medium text-[#4A4238] mb-1">
                Correo electrónico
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
                Contraseña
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

            <button
              type="submit"
              disabled={enviandoAuth}
              className="w-full py-2.5 px-4 bg-[#231F1B] hover:bg-[#38312B] text-[#FFFDF9] font-medium rounded-xl text-xs transition cursor-pointer disabled:opacity-50"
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
              <div className="text-center pt-0.5">
                <button
                  type="button"
                  onClick={handleResetPassword}
                  disabled={enviandoAuth}
                  className="text-[11px] text-[#5C5349] hover:text-[#1F4D3B] underline underline-offset-2 cursor-pointer disabled:opacity-50"
                >
                  ¿Has olvidado tu contraseña?
                </button>
              </div>
            )}
          </form>

          <div className="mt-5 pt-4 border-t border-[#E5DEC9]/70 space-y-2.5">
            <div>
              <button
                type="button"
                onClick={() => {
                  setMostrarVideoPortada(false)
                  setMostrarMisionVision(true)
                }}
                className="text-[11px] font-medium text-[#1F4D3B] hover:text-[#173B2D] underline underline-offset-2 cursor-pointer"
              >
                Misión, visión y valores
              </button>
            </div>

            <p className="text-[11px] text-[#7D7267] leading-relaxed">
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
        </div>

        {mostrarVideoPortada && (
          <div
            className="fixed inset-0 z-50 bg-stone-950/75 backdrop-blur-xs flex items-center justify-center p-4"
            onClick={() => setMostrarVideoPortada(false)}
          >
            <div
              className="relative w-full max-w-[340px] bg-[#231F1B] rounded-3xl overflow-hidden shadow-2xl border border-[#E5DEC9]/30"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between px-3.5 py-2.5 bg-[#231F1B] text-[#FFFDF9]">
                <span className="text-xs font-semibold tracking-tight">
                  Exlibris · Tu estantería compartida
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setVideoSilenciado((prev) => !prev)}
                    className="px-2 py-1 rounded-lg text-[11px] bg-white/10 hover:bg-white/20 transition cursor-pointer"
                  >
                    {videoSilenciado ? 'Activar audio' : 'Silenciar'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setMostrarVideoPortada(false)}
                    aria-label="Cerrar vídeo"
                    className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white transition cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>

              <video
                src="/promo-exlibris.mp4"
                autoPlay
                muted={videoSilenciado}
                loop
                playsInline
                preload="metadata"
                className="w-full max-h-[72vh] object-cover bg-black"
              />
            </div>
          </div>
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
                    Misión, visión y valores
                  </h2>
                  <p className="text-xs text-[#6B6156] mt-0.5">
                    Por qué existe Exlibris y qué criterio guía la plataforma.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setMostrarMisionVision(false)}
                  aria-label="Cerrar"
                  className="p-1.5 rounded-xl text-[#5C5349] hover:bg-[#F3ECE0] transition cursor-pointer shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="space-y-4 mt-4 text-xs leading-relaxed text-[#4A4238]">
                <section className="bg-[#F6F1E7] border border-[#E5DEC9] rounded-2xl p-4">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-[#1F4D3B] mb-1">
                    Misión
                  </h3>
                  <p>
                    Convertir las estanterías privadas en bibliotecas vivas y compartidas, facilitando que los
                    libros físicos circulen con confianza entre amigos, clubes de lectura y vecinos.
                  </p>
                </section>

                <section className="bg-[#F6F1E7] border border-[#E5DEC9] rounded-2xl p-4">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-[#1F4D3B] mb-1">
                    Visión
                  </h3>
                  <p>
                    Ser la red de lectura de proximidad de referencia, donde cada barrio y cada comunidad
                    pueda descubrir qué se está leyendo a su alrededor, compartir ejemplares sin fricciones y
                    mantener viva la cultura local.
                  </p>
                </section>

                <section className="space-y-2.5 pt-1">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-[#1F4D3B]">
                    Valores
                  </h3>
                  <ul className="space-y-2 list-disc pl-4">
                    <li>
                      <strong className="text-[#231F1B]">Confianza frente a anonimato:</strong> priorizamos
                      vínculos reales —amigos, clubes y cercanía— frente a perfiles anónimos.
                    </li>
                    <li>
                      <strong className="text-[#231F1B]">El libro como objeto vivo:</strong> no va de
                      compraventa, sino de prestar, recomendar y devolver para que cada ejemplar sume
                      lecturas.
                    </li>
                    <li>
                      <strong className="text-[#231F1B]">Proximidad y arraigo cultural:</strong> apostamos
                      por el tejido local, la agenda literaria cercana y el respeto a lenguas como el
                      euskera y el castellano.
                    </li>
                    <li>
                      <strong className="text-[#231F1B]">Sencillez sin ruido:</strong> herramientas rápidas
                      para catalogar y prestar, sin algoritmos adictivos ni métricas de escaparate.
                    </li>
                    <li>
                      <strong className="text-[#231F1B]">Sostenibilidad práctica:</strong> dar más vida a
                      los libros ya impresos en casa antes de acumular o comprar por inercia.
                    </li>
                  </ul>
                </section>
              </div>
            </div>
          </div>
        )}
      </main>
    )
  }}