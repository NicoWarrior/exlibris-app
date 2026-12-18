'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  Award,
  Bookmark,
  BookCheck,
  BookOpen,
  Check,
  Globe,
  Info,
  Languages,
  RefreshCw,
  Search,
  Sparkles,
  Users,
} from 'lucide-react'
import { createClient } from '@/utils/supabase/client'
import { useIdioma } from '@/context/IdiomaContext'
import PortadaLibro from '@/components/PortadaLibro'

type AmbitoRanking = 'mundial' | 'castellano' | 'euskera'
type CriterioRanking = 'destacados' | 'novedades' | 'en_clubes'

interface CatalogoItem {
  claveObra: string
  isbn: string
  isbnOriginal: string
  isbnsEquivalentes: string[]
  titulo: string
  autor: string
  portada_url: string | null
  genero?: string | null
  sinopsis?: string | null
  premios?: string | null
  idioma?: string | null
  destacado_ranking?: boolean | null
  creado_en?: string | null
  isbnPortada?: string | null
}

interface EjemplarClubInfo {
  id: string
  isbn: string
  estado: string
  propietario_id: string
  propietario_nombre: string
  club_id: string | null
  club_nombre: string | null
}

export interface SeleccionLibroRanking {
  isbn: string
  titulo: string
  autor: string
  portada_url: string
  genero?: string | null
  sinopsis?: string | null
  premios?: string | null
  ejemplaresClub: EjemplarClubInfo[]
}

interface RankingsTabProps {
  userId: string
  leidosIsbnsExternos?: Set<string>
  onSeleccionarLibro?: (libro: SeleccionLibroRanking) => void
  onSolicitado?: () => void
}

const ETIQUETAS_EUSKERA_CONOCIDAS = [
  'euskera',
  'euskaraz',
  'eu',
  'eus',
  'vasco',
  'euskara',
]

function normalizarIsbn(isbn: string | null | undefined): string {
  return (isbn || '').replace(/[^0-9Xx]/g, '').toUpperCase()
}

function normalizarTextoClave(valor: string | null | undefined): string {
  return (valor || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\b(el|la|los|las|un|una|unos|unas|ed|edicion|ediciones)\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

function construirClaveObra(titulo: string, autor: string, fallbackIsbn: string): string {
  const tNorm = normalizarTextoClave(titulo)
  const aNorm = normalizarTextoClave(autor)
  if (tNorm || aNorm) return `${tNorm}::${aNorm}`
  return `isbn::${fallbackIsbn}`
}

function detectarIdiomaLibro(libro: {
  titulo: string
  premios?: string | null
  sinopsis?: string | null
  idioma?: string | null
}): 'eu' | 'es' | 'otro' {
  const raw = (libro.idioma || '').trim().toLowerCase()
  if (ETIQUETAS_EUSKERA_CONOCIDAS.some((et) => raw === et || raw.startsWith(`${et}-`))) {
    return 'eu'
  }
  if (
    ['es', 'esp', 'español', 'espanol', 'castellano', 'es-es'].some(
      (et) => raw === et || raw.startsWith(`${et}-`)
    )
  ) {
    return 'es'
  }

  const texto = `${libro.titulo || ''} ${libro.premios || ''} ${libro.sinopsis || ''}`.toLowerCase()
  const pistasEuskera = [
    ' eta ',
    ' liburu',
    ' euskal',
    ' donostia',
    ' bilbo',
    ' gipuzkoa',
    ' bizkaia',
    ' nafarroa',
    ' irakur',
    ' maitasun',
    ' gaua',
    ' etxea',
    ' harria',
    'itsasoa',
    'mendi',
  ]
  if (pistasEuskera.some((p) => texto.includes(p))) {
    return 'eu'
  }

  return 'es'
}

function puntuarRelevancia(libro: CatalogoItem, ejemplaresEnClub: EjemplarClubInfo[]): number {
  let score = 0
  if (ejemplaresEnClub.some((e) => e.estado === 'disponible')) score += 60
  else if (ejemplaresEnClub.length > 0) score += 30
  if (libro.destacado_ranking) score += 40
  if (libro.premios && libro.premios.trim().length > 0) score += 25
  if (libro.sinopsis && libro.sinopsis.trim().length > 0) score += 10
  if (libro.portada_url && libro.portada_url.trim().length > 0) score += 5
  return score
}

export default function RankingsTab({
  userId,
  leidosIsbnsExternos,
  onSeleccionarLibro,
  onSolicitado,
}: RankingsTabProps) {
  const { idioma, t } = useIdioma()
  const esEuskera = idioma === 'eu'
  const supabase = useMemo(() => createClient(), [])

  const [ambito, setAmbito] = useState<AmbitoRanking>(esEuskera ? 'euskera' : 'mundial')

  useEffect(() => {
    setAmbito(esEuskera ? 'euskera' : 'mundial')
  }, [esEuskera])

  const [criterio, setCriterio] = useState<CriterioRanking>('destacados')
  const [busqueda, setBusqueda] = useState('')
  const [cargando, setCargando] = useState(true)
  const [errorCarga, setErrorCarga] = useState<string | null>(null)

  const [catalogo, setCatalogo] = useState<CatalogoItem[]>([])
  const [ejemplaresPorIsbn, setEjemplaresPorIsbn] = useState<Record<string, EjemplarClubInfo[]>>({})
  const [deseosIsbns, setDeseosIsbns] = useState<Set<string>>(new Set())
  const [leidosIsbnsInternos, setLeidosIsbnsInternos] = useState<Set<string>>(new Set())
  const [guardandoDeseoClave, setGuardandoDeseoClave] = useState<string | null>(null)

  const leidosIsbns = useMemo(() => {
    const fuente = leidosIsbnsExternos ?? leidosIsbnsInternos
    const normalizados = new Set<string>()
    fuente.forEach((isbn) => {
      const clave = normalizarIsbn(isbn)
      if (clave) normalizados.add(clave)
    })
    return normalizados
  }, [leidosIsbnsExternos, leidosIsbnsInternos])

  const txt = useMemo(
    () => ({
      titulo: esEuskera ? 'Rankings eta nobedadeak' : 'Rankings y novedades',
      subtitulo: esEuskera
        ? 'Ezagutu irakurketak eta ikusi zure klubetan eskuragarri dauden aleak.'
        : 'Descubre lecturas y comprueba si están disponibles en tus clubes.',
      mundial: esEuskera ? 'Munduan' : 'Mundial',
      castellano: esEuskera ? 'Gaztelaniaz' : 'Castellano',
      euskera: esEuskera ? 'Euskaraz' : 'Euskera',
      destacados: esEuskera ? 'Nabarmenduak' : 'Destacados',
      novedades: esEuskera ? 'Nobedadeak' : 'Novedades',
      enClubes: esEuskera ? 'Zure klubetan' : 'En tus clubes',
      criterioDesc: {
        destacados: esEuskera
          ? 'Irizpidea: irakurri gabekoak lehenetsita, zure klubetan libre dauden aleak, hautaketa editoriala eta sariak.'
          : 'Criterio: primero los no leídos; se priorizan ejemplares libres en tus clubes, selección destacada y premios.',
        novedades: esEuskera
          ? 'Irizpidea: irakurri gabekoak lehenetsita, katalogora gehitutako azken liburuen arabera ordenatuta.'
          : 'Criterio: primero los no leídos, ordenados por fecha de incorporación al catálogo de más reciente a más antiguo.',
        en_clubes: esEuskera
          ? 'Irizpidea: irakurri gabekoak lehenetsita, zure klubetako ale partekatuak libre daudenak lehenetsiz.'
          : 'Criterio: primero los no leídos, solo libros compartidos en tus clubes priorizando los disponibles.',
      },
      buscarPlaceholder: esEuskera
        ? 'Bilatu izenburua, egilea edo saria...'
        : 'Buscar título, autor o premio...',
      disponibleClub: esEuskera ? 'Klubean libre' : 'Libre en club',
      prestadoClub: esEuskera ? 'Klubean mailegatuta' : 'Prestado en club',
      enClubSingular: esEuskera ? 'klubean' : 'en tu club',
      enClubPlural: esEuskera ? 'klubetan' : 'en tus clubes',
      gordeDeseos: esEuskera ? 'Gorde zerrendan' : 'Me lo apunto',
      gordetaDeseos: esEuskera ? 'Gordeta' : 'Apuntado',
      leidoBadge: esEuskera ? 'Irakurrita' : 'Leído',
      sinResultados: esEuskera
        ? 'Ez dago libururik iragazki horiekin.'
        : 'No hay libros que coincidan con estos filtros.',
      recargando: esEuskera ? 'Rankingsak kargatzen...' : 'Cargando rankings...',
      errorGenerico: esEuskera
        ? 'Ezin izan dira rankingsak kargatu. Saiatu berriro.'
        : 'No se pudieron cargar los rankings. Inténtalo de nuevo.',
      autorDesconocido:
        t?.estanteria?.sinDatosCatalogo || (esEuskera ? 'Egile ezezaguna' : 'Autor desconocido'),
      sinTitulo: esEuskera ? 'Izenbururik gabe' : 'Sin título',
      reintentar: esEuskera ? 'Berriro saiatu' : 'Reintentar',
      premiadoBadge: esEuskera ? 'Saritua' : 'Premiado',
      destacadoBadge: esEuskera ? 'Nabarmendua' : 'Selección',
    }),
    [esEuskera, t]
  )

  const cargarRankingsYClubes = useCallback(async () => {
    if (!userId) return
    setCargando(true)
    setErrorCarga(null)

    try {
      // 1. Catálogo principal
      const { data: librosData, error: librosError } = await supabase
        .from('libros_catalogo')
        .select(
          'isbn, titulo, autor, portada_url, genero, sinopsis, premios, idioma, destacado_ranking, creado_en'
        )
        .limit(200)

      if (librosError) {
        throw librosError
      }

      // Consolidar por obra (título + autor normalizados) para unir ediciones con distinto ISBN
      const obrasMap = new Map<string, CatalogoItem>()
      const todosLosIsbnsCatalogo = new Set<string>()

      for (const l of librosData || []) {
        const isbnNorm = normalizarIsbn(l.isbn)
        if (!isbnNorm) continue
        todosLosIsbnsCatalogo.add(isbnNorm)

        const titulo = l.titulo || txt.sinTitulo
        const autor = l.autor || txt.autorDesconocido
        const claveObra = construirClaveObra(titulo, autor, isbnNorm)
        const previa = obrasMap.get(claveObra)
        const tienePortadaActual = Boolean(l.portada_url && l.portada_url.trim())
        const tienePortadaPrevia = Boolean(previa?.portada_url && previa.portada_url.trim())

        if (!previa) {
          obrasMap.set(claveObra, {
            claveObra,
            isbn: isbnNorm,
            isbnOriginal: l.isbn,
            isbnPortada: tienePortadaActual ? l.isbn : null,
            isbnsEquivalentes: [isbnNorm],
            titulo,
            autor,
            portada_url: l.portada_url || '',
            genero: l.genero || null,
            sinopsis: l.sinopsis || null,
            premios: l.premios || null,
            idioma: l.idioma || null,
            destacado_ranking: Boolean(l.destacado_ranking),
            creado_en: l.creado_en || null,
          })
        } else {
          const isbnsSet = new Set(previa.isbnsEquivalentes)
          isbnsSet.add(isbnNorm)

          const fechaPrevia = previa.creado_en ? new Date(previa.creado_en).getTime() : 0
          const fechaActual = l.creado_en ? new Date(l.creado_en).getTime() : 0

          obrasMap.set(claveObra, {
            ...previa,
            isbnsEquivalentes: Array.from(isbnsSet),
            titulo: previa.titulo !== txt.sinTitulo ? previa.titulo : titulo,
            autor: previa.autor !== txt.autorDesconocido ? previa.autor : autor,
            portada_url: tienePortadaPrevia ? previa.portada_url : l.portada_url || '',
            isbnPortada: tienePortadaPrevia
              ? previa.isbnPortada || previa.isbnOriginal
              : tienePortadaActual
              ? l.isbn
              : previa.isbnPortada || null,
            genero: previa.genero || l.genero || null,
            sinopsis: previa.sinopsis || l.sinopsis || null,
            premios: previa.premios || l.premios || null,
            idioma: previa.idioma || l.idioma || null,
            destacado_ranking: Boolean(previa.destacado_ranking || l.destacado_ranking),
            creado_en: fechaActual > fechaPrevia ? l.creado_en : previa.creado_en,
          })
        }
      }

      const catalogoUnico = Array.from(obrasMap.values())
      setCatalogo(catalogoUnico)

      // 2. Deseos y libros ya leídos del usuario
      const [{ data: deseosData }, { data: leidosData }] = await Promise.all([
        supabase.from('lista_deseos').select('isbn').eq('usuario_id', userId),
        supabase.from('libros_leidos').select('isbn').eq('usuario_id', userId),
      ])

      setDeseosIsbns(
        new Set((deseosData || []).map((d) => normalizarIsbn(d.isbn)).filter(Boolean))
      )
      setLeidosIsbnsInternos(
        new Set((leidosData || []).map((l) => normalizarIsbn(l.isbn)).filter(Boolean))
      )

      // 3. Clubes del usuario y ejemplares compartidos en esos clubes via ejemplares_club
      const { data: membresiasUsuario } = await supabase
        .from('miembros_club')
        .select('club_id')
        .eq('usuario_id', userId)

      const clubIds = Array.from(
        new Set((membresiasUsuario || []).map((m) => m.club_id).filter(Boolean))
      )

      if (clubIds.length === 0) {
        setEjemplaresPorIsbn({})
        return
      }

      const [{ data: clubesInfo }, { data: vinculosClub }] = await Promise.all([
        supabase.from('clubes').select('id, nombre').in('id', clubIds),
        supabase.from('ejemplares_club').select('ejemplar_id, club_id').in('club_id', clubIds),
      ])

      const nombresClubMap = new Map<string, string>()
      ;(clubesInfo || []).forEach((c) => {
        nombresClubMap.set(c.id, c.nombre || (esEuskera ? 'Kluba' : 'Club'))
      })

      const idsEjemplaresCompartidos = Array.from(
        new Set((vinculosClub || []).map((v) => v.ejemplar_id).filter(Boolean))
      )

      if (idsEjemplaresCompartidos.length === 0) {
        setEjemplaresPorIsbn({})
        return
      }

      const { data: ejemplaresData } = await supabase
        .from('ejemplares')
        .select('id, isbn, estado, propietario_id')
        .in('id', idsEjemplaresCompartidos)

      const ejemplaresValidos = (ejemplaresData || []).filter((ej) => {
        const clave = normalizarIsbn(ej.isbn)
        return Boolean(clave) && todosLosIsbnsCatalogo.has(clave)
      })

      const propietariosIds = Array.from(
        new Set(ejemplaresValidos.map((e) => e.propietario_id).filter(Boolean))
      )

      const { data: perfilesData } =
        propietariosIds.length > 0
          ? await supabase
              .from('perfiles')
              .select('id, nombre, nombre_usuario')
              .in('id', propietariosIds)
          : { data: [] }

      const nombresPerfilMap = new Map<string, string>()
      ;(perfilesData || []).forEach((p) => {
        nombresPerfilMap.set(
          p.id,
          p.nombre || p.nombre_usuario || (esEuskera ? 'Kidea' : 'Compañero/a')
        )
      })

      const ejemplaresById = new Map(ejemplaresValidos.map((e) => [e.id, e]))
      const mapaEjemplares: Record<string, EjemplarClubInfo[]> = {}
      const vistasClave = new Set<string>()

      ;(vinculosClub || []).forEach((v) => {
        const ej = ejemplaresById.get(v.ejemplar_id)
        const isbnClave = normalizarIsbn(ej?.isbn)
        if (!ej || !isbnClave || !v.club_id) return

        const claveUnica = `${ej.id}:${v.club_id}`
        if (vistasClave.has(claveUnica)) return
        vistasClave.add(claveUnica)

        const info: EjemplarClubInfo = {
          id: ej.id,
          isbn: isbnClave,
          estado: ej.estado || 'disponible',
          propietario_id: ej.propietario_id,
          propietario_nombre: nombresPerfilMap.get(ej.propietario_id) || '',
          club_id: v.club_id,
          club_nombre: nombresClubMap.get(v.club_id) || null,
        }

        if (!mapaEjemplares[isbnClave]) {
          mapaEjemplares[isbnClave] = []
        }
        mapaEjemplares[isbnClave].push(info)
      })

      setEjemplaresPorIsbn(mapaEjemplares)
    } catch {
      setErrorCarga(txt.errorGenerico)
    } finally {
      setCargando(false)
    }
  }, [userId, supabase, esEuskera, txt.autorDesconocido, txt.errorGenerico, txt.sinTitulo])

  useEffect(() => {
    cargarRankingsYClubes()
  }, [cargarRankingsYClubes])

  const obtenerEjemplaresObra = useCallback(
    (libro: CatalogoItem): EjemplarClubInfo[] => {
      const vistos = new Set<string>()
      const resultado: EjemplarClubInfo[] = []
      for (const isbnEq of libro.isbnsEquivalentes) {
        const lista = ejemplaresPorIsbn[isbnEq] || []
        for (const ej of lista) {
          const idUnico = `${ej.id}:${ej.club_id || ''}`
          if (vistos.has(idUnico)) continue
          vistos.add(idUnico)
          resultado.push(ej)
        }
      }
      return resultado
    },
    [ejemplaresPorIsbn]
  )

  const handleAnadirDeseo = async (libro: CatalogoItem) => {
    if (!userId || guardandoDeseoClave) return
    const yaApuntado = libro.isbnsEquivalentes.some((isbnEq) => deseosIsbns.has(isbnEq))
    if (yaApuntado) return

    setGuardandoDeseoClave(libro.claveObra)
    try {
      const ejemplaresClub = obtenerEjemplaresObra(libro)
      const primerEj =
        ejemplaresClub.find((e) => e.estado === 'disponible') || ejemplaresClub[0]

      const { error } = await supabase.from('lista_deseos').insert({
        usuario_id: userId,
        ejemplar_id: primerEj?.id || null,
        club_id: primerEj?.club_id || null,
        isbn: primerEj?.isbn || libro.isbnOriginal || libro.isbn,
        titulo: libro.titulo,
        autor: libro.autor,
        portada_url: libro.portada_url || '',
        propietario_nombre: primerEj?.propietario_nombre || null,
      })

      if (!error) {
        setDeseosIsbns((prev) => {
          const next = new Set(prev)
          libro.isbnsEquivalentes.forEach((isbnEq) => next.add(isbnEq))
          return next
        })
        onSolicitado?.()
      }
    } finally {
      setGuardandoDeseoClave(null)
    }
  }

  const librosRanking = useMemo(() => {
    const q = busqueda.trim().toLowerCase()

    const filtradosPorAmbito = catalogo.filter((libro) => {
      const idiomaDetectado = detectarIdiomaLibro(libro)
      if (ambito === 'euskera' && idiomaDetectado !== 'eu') return false
      if (ambito === 'castellano' && idiomaDetectado !== 'es') return false

      const enClubes = obtenerEjemplaresObra(libro)
      if (criterio === 'en_clubes' && enClubes.length === 0) return false

      if (q) {
        const titulo = libro.titulo.toLowerCase()
        const autor = libro.autor.toLowerCase()
        const premios = (libro.premios || '').toLowerCase()
        const genero = (libro.genero || '').toLowerCase()
        const coincideIsbn = libro.isbnsEquivalentes.some((i) => i.toLowerCase().includes(q))
        if (
          !titulo.includes(q) &&
          !autor.includes(q) &&
          !premios.includes(q) &&
          !genero.includes(q) &&
          !coincideIsbn
        ) {
          return false
        }
      }

      return true
    })

    const ordenados = [...filtradosPorAmbito].sort((a, b) => {
      const leidoA = a.isbnsEquivalentes.some((i) => leidosIsbns.has(i)) ? 1 : 0
      const leidoB = b.isbnsEquivalentes.some((i) => leidosIsbns.has(i)) ? 1 : 0
      if (leidoA !== leidoB) return leidoA - leidoB

      if (criterio === 'novedades') {
        const fechaA = a.creado_en ? new Date(a.creado_en).getTime() : 0
        const fechaB = b.creado_en ? new Date(b.creado_en).getTime() : 0
        if (fechaA !== fechaB) return fechaB - fechaA
      }

      const scoreA = puntuarRelevancia(a, obtenerEjemplaresObra(a))
      const scoreB = puntuarRelevancia(b, obtenerEjemplaresObra(b))
      if (scoreA !== scoreB) return scoreB - scoreA

      return a.titulo.localeCompare(b.titulo, esEuskera ? 'eu-ES' : 'es-ES', {
        sensitivity: 'base',
      })
    })

    return ordenados.map((libro, index) => {
      const ejemplaresClub = obtenerEjemplaresObra(libro)
      const ejemplarPrincipal =
        ejemplaresClub.find((e) => e.estado === 'disponible') || ejemplaresClub[0]

      return {
        ...libro,
        isbnModal: ejemplarPrincipal?.isbn || libro.isbnOriginal || libro.isbn,
        posicion: index + 1,
        esLeido: libro.isbnsEquivalentes.some((i) => leidosIsbns.has(i)),
        yaEnDeseos: libro.isbnsEquivalentes.some((i) => deseosIsbns.has(i)),
        ejemplaresClub,
      }
    })
  }, [
    catalogo,
    ambito,
    criterio,
    busqueda,
    obtenerEjemplaresObra,
    leidosIsbns,
    deseosIsbns,
    esEuskera,
  ])

  return (
    <div className="space-y-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h1 className="text-lg font-bold text-stone-900">{txt.titulo}</h1>
          <p className="text-xs text-stone-500 mt-0.5">{txt.subtitulo}</p>
        </div>

        <button
          type="button"
          onClick={cargarRankingsYClubes}
          disabled={cargando}
          aria-label={txt.reintentar}
          className="p-2 rounded-xl bg-white border border-stone-200 text-stone-600 hover:bg-stone-100 transition cursor-pointer shrink-0 disabled:opacity-50"
        >
          <RefreshCw className={`w-4 h-4 ${cargando ? 'animate-spin' : ''}`} />
        </button>
      </div>

      {/* Selector principal de ámbito: Mundial / Castellano / Euskera */}
      <div className="grid grid-cols-3 gap-1.5 bg-stone-200/75 p-1 rounded-2xl text-xs font-semibold">
        <button
          type="button"
          onClick={() => setAmbito('mundial')}
          className={`py-2 px-2 rounded-xl transition flex items-center justify-center gap-1.5 cursor-pointer ${
            ambito === 'mundial'
              ? 'bg-white text-stone-900 shadow-2xs'
              : 'text-stone-600 hover:text-stone-900'
          }`}
        >
          <Globe className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
          <span className="truncate">{txt.mundial}</span>
        </button>

        <button
          type="button"
          onClick={() => setAmbito('castellano')}
          className={`py-2 px-2 rounded-xl transition flex items-center justify-center gap-1.5 cursor-pointer ${
            ambito === 'castellano'
              ? 'bg-white text-stone-900 shadow-2xs'
              : 'text-stone-600 hover:text-stone-900'
          }`}
        >
          <Languages className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
          <span className="truncate">{txt.castellano}</span>
        </button>

        <button
          type="button"
          onClick={() => setAmbito('euskera')}
          className={`py-2 px-2 rounded-xl transition flex items-center justify-center gap-1.5 cursor-pointer ${
            ambito === 'euskera'
              ? 'bg-white text-stone-900 shadow-2xs'
              : 'text-stone-600 hover:text-stone-900'
          }`}
        >
          <Sparkles className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
          <span className="truncate">{txt.euskera}</span>
        </button>
      </div>

      {/* Sub-criterios y búsqueda */}
      <div className="flex flex-col sm:flex-row gap-2">
        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 no-scrollbar">
          {(
            [
              { id: 'destacados', label: txt.destacados, icon: Award },
              { id: 'novedades', label: txt.novedades, icon: Sparkles },
              { id: 'en_clubes', label: txt.enClubes, icon: Users },
            ] as const
          ).map((item) => {
            const Icon = item.icon
            const activo = criterio === item.id
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setCriterio(item.id)}
                className={`px-3 py-1.5 rounded-full text-[11px] font-semibold whitespace-nowrap inline-flex items-center gap-1.5 transition cursor-pointer ${
                  activo
                    ? 'bg-emerald-700 text-white shadow-2xs'
                    : 'bg-white text-stone-700 border border-stone-200 hover:bg-stone-100'
                }`}
              >
                <Icon className="w-3 h-3" />
                <span>{item.label}</span>
              </button>
            )
          })}
        </div>

        <div className="relative flex-1">
          <Search className="w-3.5 h-3.5 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={busqueda}
            onChange={(e) => setBusqueda(e.target.value)}
            placeholder={txt.buscarPlaceholder}
            className="w-full pl-8 pr-3 py-1.5 bg-white border border-stone-200 rounded-xl text-xs text-stone-900 placeholder:text-stone-400 focus:outline-none focus:border-emerald-600"
          />
        </div>
      </div>

      {/* Explicación del criterio activo */}
      <div className="flex items-center gap-2 px-3 py-2 rounded-xl bg-stone-100/90 border border-stone-200/70 text-[11px] text-stone-600">
        <Info className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
        <span>{txt.criterioDesc[criterio]}</span>
      </div>

      {/* Listado */}
      {cargando ? (
        <div className="bg-white border border-stone-200 rounded-2xl p-8 text-center text-xs text-stone-500">
          {txt.recargando}
        </div>
      ) : errorCarga ? (
        <div className="bg-white border border-red-200 rounded-2xl p-6 text-center space-y-2.5">
          <p className="text-xs font-medium text-red-700">{errorCarga}</p>
          <button
            type="button"
            onClick={cargarRankingsYClubes}
            className="px-3 py-1.5 rounded-xl bg-stone-900 text-white text-xs font-medium cursor-pointer"
          >
            {txt.reintentar}
          </button>
        </div>
      ) : librosRanking.length === 0 ? (
        <div className="bg-white border border-dashed border-stone-300 rounded-2xl p-10 text-center">
          <BookOpen className="w-9 h-9 text-stone-300 mx-auto mb-2.5" />
          <p className="text-xs font-semibold text-stone-700">{txt.sinResultados}</p>
        </div>
      ) : (
        <div className="space-y-2.5">
          {librosRanking.map((libro) => {
            const tieneDisponible = libro.ejemplaresClub.some((e) => e.estado === 'disponible')
            const tieneEnClub = libro.ejemplaresClub.length > 0
            const ejemplaresUnicosCount = new Set(libro.ejemplaresClub.map((e) => e.id)).size

            return (
              <div
                key={`${ambito}-${libro.claveObra}`}
                onClick={() =>
                  onSeleccionarLibro?.({
                    isbn: libro.isbnModal,
                    titulo: libro.titulo,
                    autor: libro.autor,
                    portada_url: libro.portada_url || '',
                    genero: libro.genero,
                    sinopsis: libro.sinopsis,
                    premios: libro.premios,
                    ejemplaresClub: libro.ejemplaresClub,
                  })
                }
                className={`rounded-2xl border p-3 flex items-center gap-3 hover:border-emerald-500 transition cursor-pointer ${
                  libro.esLeido
                    ? 'bg-stone-50/90 border-stone-200/75 opacity-85'
                    : 'bg-white border-stone-200/90'
                }`}
              >
                <div className="w-6 text-center font-bold text-xs text-stone-400 shrink-0">
                  #{libro.posicion}
                </div>

                <div className="w-11 h-16 rounded-lg overflow-hidden bg-stone-100 shrink-0">
                  <PortadaLibro
                    src={libro.portada_url || ''}
                    alt={libro.titulo}
                    isbn={libro.isbnPortada || libro.isbnModal}
                  />
                </div>

                <div className="flex-1 min-w-0">
                  <h2 className="font-semibold text-stone-900 text-xs leading-snug line-clamp-1">
                    {libro.titulo}
                  </h2>
                  <p className="text-[11px] text-stone-500 truncate mt-0.5">{libro.autor}</p>

                  <div className="flex items-center gap-1.5 mt-1.5 flex-wrap">
                    {libro.esLeido && (
                      <span className="text-[10px] font-semibold bg-emerald-50 text-emerald-800 border border-emerald-200/70 px-2 py-0.5 rounded-full inline-flex items-center gap-1">
                        <BookCheck className="w-2.5 h-2.5" />
                        <span>{txt.leidoBadge}</span>
                      </span>
                    )}

                    {tieneEnClub && (
                      <span
                        className={`text-[10px] font-semibold px-2 py-0.5 rounded-full inline-flex items-center gap-1 ${
                          tieneDisponible
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-amber-100 text-amber-800'
                        }`}
                      >
                        <Users className="w-2.5 h-2.5" />
                        <span>
                          {tieneDisponible ? txt.disponibleClub : txt.prestadoClub} (
                          {ejemplaresUnicosCount}{' '}
                          {ejemplaresUnicosCount === 1 ? txt.enClubSingular : txt.enClubPlural})
                        </span>
                      </span>
                    )}

                    {libro.destacado_ranking && (
                      <span className="text-[10px] font-medium bg-emerald-50 text-emerald-800 px-2 py-0.5 rounded-full inline-flex items-center gap-1">
                        <Sparkles className="w-2.5 h-2.5" />
                        <span>{txt.destacadoBadge}</span>
                      </span>
                    )}

                    {libro.premios && (
                      <span className="text-[10px] font-medium bg-amber-50 text-amber-800 px-2 py-0.5 rounded-full inline-flex items-center gap-1">
                        <Award className="w-2.5 h-2.5" />
                        <span className="truncate max-w-[140px]">{txt.premiadoBadge}</span>
                      </span>
                    )}
                  </div>
                </div>

                <div
                  className="shrink-0"
                  onClick={(e) => {
                    e.stopPropagation()
                  }}
                >
                  <button
                    type="button"
                    onClick={() => handleAnadirDeseo(libro)}
                    disabled={libro.yaEnDeseos || guardandoDeseoClave === libro.claveObra}
                    className={`px-2.5 py-1.5 rounded-xl text-[11px] font-semibold inline-flex items-center gap-1 transition cursor-pointer ${
                      libro.yaEnDeseos
                        ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                        : 'bg-stone-100 hover:bg-stone-200 text-stone-700'
                    }`}
                  >
                    {libro.yaEnDeseos ? (
                      <>
                        <Check className="w-3 h-3" />
                        <span>{txt.gordetaDeseos}</span>
                      </>
                    ) : (
                      <>
                        <Bookmark className="w-3 h-3" />
                        <span className="hidden sm:inline">{txt.gordeDeseos}</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}