'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { createClient } from '@/utils/supabase/client'
import { useIdioma } from '@/context/IdiomaContext'
import {
  BookOpen,
  Calendar,
  ExternalLink,
  Loader2,
  MapPin,
  Plus,
  Search,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Trash2,
  Users,
  X,
} from 'lucide-react'

interface EventoLiterario {
  id: string
  titulo: string
  categoria: 'coloquio' | 'presentacion' | 'mercadillo' | 'club_abierto'
  descripcion: string
  lugar: string
  codigo_postal: string
  fecha_evento: string
  enlace_info: string | null
  creado_por: string
  es_oficial?: boolean
  autor_nombre?: string
}

interface TablonEventosTabProps {
  codigoPostalUsuario?: string | null
  onClose?: () => void
}

type ProvinciaFiltro = 'todas' | '20' | '48' | '01'

function normalizarEnlaceSeguro(raw: string): string | null {
  const limpio = raw.trim()
  if (!limpio) return null
  const conProtocolo = /^https?:\/\//i.test(limpio) ? limpio : `https://${limpio}`
  try {
    const parsed = new URL(conProtocolo)
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.toString()
    }
    return null
  } catch {
    return null
  }
}

export default function TablonEventosTab({
  codigoPostalUsuario,
}: TablonEventosTabProps) {
  const { t, idioma } = useIdioma()
  const evT = t.tablonEventosTab
  const esEuskera = idioma === 'eu'
  const supabase = createClient()

  const categorias = useMemo<
    Record<EventoLiterario['categoria'], { label: string; bg: string; text: string }>
  >(
    () => ({
      coloquio: {
        label: evT.catColoquio,
        bg: 'bg-emerald-100',
        text: 'text-emerald-800',
      },
      presentacion: {
        label: evT.catPresentacion,
        bg: 'bg-sky-100',
        text: 'text-sky-800',
      },
      mercadillo: {
        label: evT.catMercadillo,
        bg: 'bg-amber-100',
        text: 'text-amber-800',
      },
      club_abierto: {
        label: evT.catClubAbierto,
        bg: 'bg-purple-100',
        text: 'text-purple-800',
      },
    }),
    [evT.catColoquio, evT.catPresentacion, evT.catMercadillo, evT.catClubAbierto]
  )

  const [currentUserId, setCurrentUserId] = useState<string | null>(null)
  const [eventos, setEventos] = useState<EventoLiterario[]>([])
  const [cargando, setCargando] = useState(true)

  const [provinciaFiltro, setProvinciaFiltro] = useState<ProvinciaFiltro>('todas')
  const [busquedaLugar, setBusquedaLugar] = useState<string>('')
  const [categoriaFiltro, setCategoriaFiltro] = useState<string>('todas')

  const [mostrandoForm, setMostrandoForm] = useState(false)
  const [titulo, setTitulo] = useState('')
  const [categoria, setCategoria] = useState<EventoLiterario['categoria']>('coloquio')
  const [descripcion, setDescripcion] = useState('')
  const [lugar, setLugar] = useState('')
  const [cpNuevo, setCpNuevo] = useState(codigoPostalUsuario || '')
  const [fechaEvento, setFechaEvento] = useState('')
  const [enlaceInfo, setEnlaceInfo] = useState('')
  const [guardando, setGuardando] = useState(false)

  useEffect(() => {
    if (codigoPostalUsuario && !cpNuevo) {
      setCpNuevo(codigoPostalUsuario)
    }
  }, [codigoPostalUsuario, cpNuevo])

  const cargarEventos = useCallback(async () => {
    setCargando(true)
    const {
      data: { user },
    } = await supabase.auth.getUser()
    if (user) setCurrentUserId(user.id)

    const limitePasado = new Date(Date.now() - 6 * 60 * 60 * 1000).toISOString()

    let query = supabase
      .from('eventos_literarios')
      .select('*')
      .gte('fecha_evento', limitePasado)
      .order('fecha_evento', { ascending: true })

    if (provinciaFiltro !== 'todas') {
      query = query.like('codigo_postal', `${provinciaFiltro}%`)
    }

    if (categoriaFiltro !== 'todas') {
      query = query.eq('categoria', categoriaFiltro)
    }

    const { data: eventosData } = await query

    if (!eventosData || eventosData.length === 0) {
      setEventos([])
      setCargando(false)
      return
    }

    const autoresNoOficiales = Array.from(
      new Set(eventosData.filter((e) => !e.es_oficial).map((e) => e.creado_por))
    )

    let perfiles: { id: string; nombre: string | null; nombre_usuario: string | null }[] = []
    if (autoresNoOficiales.length > 0) {
      const { data: perfilesData } = await supabase
        .from('perfiles')
        .select('id, nombre, nombre_usuario')
        .in('id', autoresNoOficiales)
      perfiles = perfilesData || []
    }

    const enriquecidos: EventoLiterario[] = eventosData.map((ev) => {
      if (ev.es_oficial) {
        return {
          ...ev,
          autor_nombre: evT.autorAdmin,
        }
      }
      const perfil = perfiles.find((p) => p.id === ev.creado_por)
      return {
        ...ev,
        autor_nombre:
          perfil?.nombre ||
          perfil?.nombre_usuario ||
          `${evT.vecinoPrefijo}${ev.creado_por.slice(0, 4)}`,
      }
    })

    setEventos(enriquecidos)
    setCargando(false)
  }, [supabase, provinciaFiltro, categoriaFiltro, evT.autorAdmin, evT.vecinoPrefijo])

  useEffect(() => {
    cargarEventos()
  }, [cargarEventos])

  const eventosFiltrados = useMemo(() => {
    const q = busquedaLugar.trim().toLowerCase()
    if (!q) return eventos
    return eventos.filter(
      (ev) =>
        ev.lugar.toLowerCase().includes(q) ||
        ev.titulo.toLowerCase().includes(q) ||
        ev.descripcion.toLowerCase().includes(q) ||
        ev.codigo_postal.includes(q)
    )
  }, [eventos, busquedaLugar])

  const publicarEvento = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!currentUserId || guardando) return
    setGuardando(true)

    try {
      const fechaIso = new Date(fechaEvento).toISOString()
      const enlaceValido = normalizarEnlaceSeguro(enlaceInfo)

      const { error } = await supabase.from('eventos_literarios').insert({
        titulo: titulo.trim(),
        categoria,
        descripcion: descripcion.trim(),
        lugar: lugar.trim(),
        codigo_postal: cpNuevo.trim(),
        fecha_evento: fechaIso,
        enlace_info: enlaceValido,
        creado_por: currentUserId,
        es_oficial: false,
      })

      if (error) throw error

      setTitulo('')
      setDescripcion('')
      setLugar('')
      setFechaEvento('')
      setEnlaceInfo('')
      setMostrandoForm(false)
      setProvinciaFiltro('todas')
      setBusquedaLugar('')
      await cargarEventos()
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : evT.errorPublicarDefecto
      alert(`${evT.errorNoPublicar}: ${msg}`)
    } finally {
      setGuardando(false)
    }
  }

  const eliminarEvento = async (id: string) => {
    if (!confirm(evT.confirmarEliminar)) return
    const { error } = await supabase.from('eventos_literarios').delete().eq('id', id)
    if (!error) {
      setEventos((prev) => prev.filter((e) => e.id !== id))
    }
  }

  const formatearFecha = (iso: string) => {
    const fecha = new Date(iso)
    const locale = esEuskera ? 'eu-ES' : 'es-ES'
    return fecha.toLocaleDateString(locale, {
      weekday: 'short',
      day: 'numeric',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    })
  }

  const hayFiltrosActivos =
    provinciaFiltro !== 'todas' ||
    categoriaFiltro !== 'todas' ||
    busquedaLugar.trim().length > 0

  return (
    <div className="space-y-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-lg font-bold text-stone-900 truncate">{evT.titulo}</h1>
          <p className="text-xs text-stone-500 mt-0.5">{evT.subtitulo}</p>
        </div>

        <button
          type="button"
          onClick={() => setMostrandoForm((prev) => !prev)}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-emerald-700 hover:bg-emerald-800 text-white rounded-xl text-xs font-semibold cursor-pointer transition shrink-0 shadow-2xs"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>{evT.publicarBoton}</span>
        </button>
      </div>

      {mostrandoForm && (
        <form
          onSubmit={publicarEvento}
          className="bg-white border border-stone-200 rounded-2xl p-4 space-y-2.5 shadow-2xs"
        >
          <p className="text-xs font-bold text-stone-800">{evT.tituloFormNuevo}</p>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <input
              type="text"
              required
              maxLength={120}
              value={titulo}
              onChange={(e) => setTitulo(e.target.value)}
              placeholder={evT.placeholderTitulo}
              className="px-3 py-2 bg-stone-50 border border-stone-200 rounded-xl text-xs text-stone-900 placeholder:text-stone-400 focus:bg-white focus:outline-none focus:border-emerald-600"
            />
            <select
              value={categoria}
              onChange={(e) => setCategoria(e.target.value as EventoLiterario['categoria'])}
              className="px-3 py-2 bg-stone-50 border border-stone-200 rounded-xl text-xs text-stone-900 focus:bg-white focus:outline-none focus:border-emerald-600"
            >
              <option value="coloquio">{evT.opcionColoquio}</option>
              <option value="presentacion">{evT.opcionPresentacion}</option>
              <option value="mercadillo">{evT.opcionMercadillo}</option>
              <option value="club_abierto">{evT.opcionClubAbierto}</option>
            </select>
          </div>

          <textarea
            rows={2}
            required
            maxLength={600}
            value={descripcion}
            onChange={(e) => setDescripcion(e.target.value)}
            placeholder={evT.placeholderDescripcion}
            className="w-full px-3 py-2 bg-stone-50 border border-stone-200 rounded-xl text-xs text-stone-900 placeholder:text-stone-400 focus:bg-white focus:outline-none focus:border-emerald-600 resize-none"
          />

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <input
              type="text"
              required
              value={lugar}
              onChange={(e) => setLugar(e.target.value)}
              placeholder={evT.placeholderLugar}
              className="sm:col-span-2 px-3 py-2 bg-stone-50 border border-stone-200 rounded-xl text-xs text-stone-900 placeholder:text-stone-400 focus:bg-white focus:outline-none focus:border-emerald-600"
            />
            <input
              type="text"
              required
              maxLength={5}
              value={cpNuevo}
              onChange={(e) => setCpNuevo(e.target.value.replace(/\D/g, ''))}
              placeholder={evT.placeholderCpNuevo}
              className="px-3 py-2 bg-stone-50 border border-stone-200 rounded-xl text-xs font-mono text-stone-900 placeholder:text-stone-400 focus:bg-white focus:outline-none focus:border-emerald-600"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <input
              type="datetime-local"
              required
              value={fechaEvento}
              onChange={(e) => setFechaEvento(e.target.value)}
              className="px-3 py-2 bg-stone-50 border border-stone-200 rounded-xl text-xs text-stone-700 focus:bg-white focus:outline-none focus:border-emerald-600"
            />
            <input
              type="text"
              value={enlaceInfo}
              onChange={(e) => setEnlaceInfo(e.target.value)}
              placeholder={evT.placeholderEnlace}
              className="px-3 py-2 bg-stone-50 border border-stone-200 rounded-xl text-xs text-stone-900 placeholder:text-stone-400 focus:bg-white focus:outline-none focus:border-emerald-600"
            />
          </div>

          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => setMostrandoForm(false)}
              className="px-3 py-1.5 bg-stone-100 hover:bg-stone-200 text-stone-700 rounded-xl text-xs font-medium cursor-pointer transition"
            >
              {evT.cancelar}
            </button>
            <button
              type="submit"
              disabled={guardando}
              className="px-4 py-1.5 bg-emerald-700 hover:bg-emerald-800 text-white rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-50 transition"
            >
              {guardando && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              <span>{guardando ? evT.publicando : evT.publicarAnuncio}</span>
            </button>
          </div>
        </form>
      )}

      <div className="bg-white border border-stone-200 rounded-2xl p-3 space-y-2.5 shadow-2xs">
        <div className="relative">
          <Search className="w-3.5 h-3.5 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={busquedaLugar}
            onChange={(e) => setBusquedaLugar(e.target.value)}
            placeholder={
              esEuskera
                ? 'Bilatu udalerria, lekua edo ekitaldia (adib. Hondarribia, Donostia...)'
                : 'Buscar por municipio, lugar o evento (ej. Hondarribia, Donostia...)'
            }
            className="w-full pl-8 pr-8 py-2 bg-stone-50 border border-stone-200 rounded-xl text-xs text-stone-900 placeholder:text-stone-400 focus:bg-white focus:outline-none focus:border-emerald-600"
          />
          {busquedaLugar && (
            <button
              type="button"
              onClick={() => setBusquedaLugar('')}
              aria-label={esEuskera ? 'Bilaketa garbitu' : 'Limpiar búsqueda'}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-stone-400 hover:text-stone-700 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 no-scrollbar">
          {(
            [
              { id: 'todas', label: esEuskera ? 'Guztiak' : 'Todos' },
              { id: '20', label: 'Gipuzkoa' },
              { id: '48', label: 'Bizkaia' },
              { id: '01', label: 'Araba' },
            ] as const
          ).map((prov) => (
            <button
              key={prov.id}
              type="button"
              onClick={() => setProvinciaFiltro(prov.id)}
              className={`px-2.5 py-1 rounded-full text-[11px] font-semibold whitespace-nowrap cursor-pointer transition ${
                provinciaFiltro === prov.id
                  ? 'bg-stone-900 text-white'
                  : 'bg-stone-100 text-stone-600 hover:bg-stone-200/80'
              }`}
            >
              {prov.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 no-scrollbar">
          {[
            { id: 'todas', label: evT.filtroTodas },
            { id: 'coloquio', label: evT.filtroColoquios },
            { id: 'presentacion', label: evT.filtroPresentaciones },
            { id: 'mercadillo', label: evT.filtroMercadillos },
            { id: 'club_abierto', label: evT.filtroLecturas },
          ].map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => setCategoriaFiltro(cat.id)}
              className={`px-2.5 py-1 rounded-full text-[11px] font-medium whitespace-nowrap cursor-pointer transition ${
                categoriaFiltro === cat.id
                  ? 'bg-emerald-700 text-white shadow-2xs'
                  : 'bg-stone-100 text-stone-600 hover:bg-stone-200/80'
              }`}
            >
              {cat.label}
            </button>
          ))}
        </div>
      </div>

      {cargando ? (
        <div className="py-10 text-center text-xs text-stone-400">{evT.cargandoAgenda}</div>
      ) : eventosFiltrados.length === 0 ? (
        <div className="bg-white border border-dashed border-stone-300 rounded-2xl p-8 text-center space-y-2.5">
          <p className="text-xs font-semibold text-stone-700">{evT.sinEventosFiltro}</p>
          {hayFiltrosActivos ? (
            <button
              type="button"
              onClick={() => {
                setProvinciaFiltro('todas')
                setCategoriaFiltro('todas')
                setBusquedaLugar('')
              }}
              className="px-3.5 py-1.5 bg-stone-900 hover:bg-stone-800 text-white rounded-xl text-xs font-semibold cursor-pointer transition"
            >
              {esEuskera ? 'Iragazkiak kendu' : 'Ver todos los eventos'}
            </button>
          ) : (
            <p className="text-[11px] text-stone-400">{evT.animarPrimerEvento}</p>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          {eventosFiltrados.map((ev) => {
            const catMeta = categorias[ev.categoria] || categorias.coloquio
            const esMio = !ev.es_oficial && ev.creado_por === currentUserId

            return (
              <article
                key={ev.id}
                className="bg-white border border-stone-200 rounded-2xl p-4 shadow-2xs space-y-2.5"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="space-y-1.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={`inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-full ${catMeta.bg} ${catMeta.text}`}
                      >
                        {ev.categoria === 'mercadillo' ? (
                          <ShoppingBag className="w-3 h-3" />
                        ) : ev.categoria === 'presentacion' ? (
                          <Sparkles className="w-3 h-3" />
                        ) : ev.categoria === 'club_abierto' ? (
                          <Users className="w-3 h-3" />
                        ) : (
                          <BookOpen className="w-3 h-3" />
                        )}
                        {catMeta.label}
                      </span>

                      <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-stone-700 bg-stone-100 px-2 py-0.5 rounded-full">
                        <Calendar className="w-3 h-3 text-emerald-700" />
                        {formatearFecha(ev.fecha_evento)}
                      </span>
                    </div>

                    <h2 className="text-sm font-bold text-stone-900 leading-snug">
                      {ev.titulo}
                    </h2>
                  </div>

                  {esMio && (
                    <button
                      type="button"
                      onClick={() => eliminarEvento(ev.id)}
                      title={evT.eliminarAnuncioTitle}
                      className="p-1.5 text-stone-400 hover:text-red-600 hover:bg-red-50 rounded-lg cursor-pointer transition shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                <p className="text-xs text-stone-600 leading-relaxed line-clamp-3">
                  {ev.descripcion}
                </p>

                <div className="pt-2 border-t border-stone-100 flex flex-wrap items-center justify-between gap-2 text-[11px] text-stone-500">
                  <span className="inline-flex items-center gap-1 font-medium text-stone-700 min-w-0">
                    <MapPin className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                    <span className="truncate">
                      {ev.lugar} · {evT.cpPrefijo} {ev.codigo_postal}
                    </span>
                  </span>

                  <div className="flex items-center gap-3 shrink-0">
                    {ev.es_oficial ? (
                      <span className="inline-flex items-center gap-1 font-semibold text-emerald-800">
                        <ShieldCheck className="w-3.5 h-3.5 text-emerald-700" />
                        <span>{evT.publicadoPorAdmin}</span>
                      </span>
                    ) : (
                      <span>
                        {evT.publicadoPorPrefijo}
                        {esMio ? evT.publicadoPorTi : ev.autor_nombre}
                      </span>
                    )}
                    {ev.enlace_info && (
                      <a
                        href={ev.enlace_info}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 font-semibold text-emerald-700 hover:underline"
                      >
                        <span>{evT.masInfo}</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    )}
                  </div>
                </div>
              </article>
            )
          })}
        </div>
      )}
    </div>
  )
}