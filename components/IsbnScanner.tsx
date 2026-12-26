'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { Html5Qrcode, Html5QrcodeSupportedFormats } from 'html5-qrcode'
import { createClient } from '@/utils/supabase/client'
import { useIdioma } from '@/context/IdiomaContext'
import { GENEROS_ESTANDAR, normalizarGenero } from '@/utils/generos'
import PortadaLibro from '@/components/PortadaLibro'
import {
  Camera,
  Check,
  Crosshair,
  Flashlight,
  ImagePlus,
  Keyboard,
  Loader2,
  PlusCircle,
  RefreshCw,
  ScanBarcode,
  Trash2,
  ZoomIn,
  X,
} from 'lucide-react'

interface IsbnScannerProps {
  userId: string
  onClose: () => void
  onBookAdded: () => void
}

interface FichaLibroPrevia {
  isbn: string
  titulo: string
  autor: string
  portadaUrl: string
  genero: string
  sinopsis: string | null
  encontradoEnCatalogo: boolean
}

type MotivoReporte = 'isbn_incorrecto' | 'portada_erronea' | 'otro'

const BUCKET_PORTADAS = 'portadas'
const MAX_BYTES_PORTADA = 5 * 1024 * 1024

function limpiarHtml(texto?: string | null): string | null {
  if (!texto) return null
  const limpio = texto.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim()
  return limpio || null
}

export default function IsbnScanner({ userId, onClose, onBookAdded }: IsbnScannerProps) {
  const { t, idioma } = useIdioma()
  const esEuskera = idioma === 'eu'
  const s = t.isbnScanner
  const supabase = createClient()

  const traducirGenero = (genero: string) => t.generos[genero] || genero

  const [modo, setModo] = useState<'camara' | 'manual'>('camara')
  const [isbnManual, setIsbnManual] = useState('')
  const [procesando, setProcesando] = useState(false)
  const [errorCamara, setErrorCamara] = useState<string | null>(null)
  const [linternaActiva, setLinternaActiva] = useState(false)
  const [zoomActivo, setZoomActivo] = useState(false)
  const [camarasDisponibles, setCamarasDisponibles] = useState<{ id: string; label: string }[]>([])
  const [indiceCamara, setIndiceCamara] = useState(0)
  const [mensajeCamara, setMensajeCamara] = useState<string | null>(null)
  const [fichaPrevia, setFichaPrevia] = useState<FichaLibroPrevia | null>(null)

  const [archivoPortada, setArchivoPortada] = useState<File | null>(null)
  const [previewPortadaLocal, setPreviewPortadaLocal] = useState<string | null>(null)

  const [mostrarReporte, setMostrarReporte] = useState(false)
  const [motivoReporte, setMotivoReporte] = useState<MotivoReporte>('isbn_incorrecto')
  const [enviandoReporte, setEnviandoReporte] = useState(false)
  const [reporteEnviado, setReporteEnviado] = useState(false)

  const scannerRef = useRef<Html5Qrcode | null>(null)
  const videoTrackRef = useRef<MediaStreamTrack | null>(null)
  const escaneadoRef = useRef(false)
  const inputPortadaRef = useRef<HTMLInputElement | null>(null)

  useEffect(() => {
    return () => {
      if (previewPortadaLocal) {
        URL.revokeObjectURL(previewPortadaLocal)
      }
    }
  }, [previewPortadaLocal])

  const resetearEstadoReporte = useCallback(() => {
    setMostrarReporte(false)
    setReporteEnviado(false)
    setEnviandoReporte(false)
    setMotivoReporte('isbn_incorrecto')
  }, [])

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

  const handleSeleccionarFotoPortada = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return

    if (!file.type.startsWith('image/')) {
      alert(
        esEuskera
          ? 'Hautatu irudi-fitxategi bat (JPG, PNG, WebP...).'
          : 'Selecciona un archivo de imagen válido (JPG, PNG, WebP...).'
      )
      e.target.value = ''
      return
    }

    if (file.size > MAX_BYTES_PORTADA) {
      alert(
        esEuskera
          ? 'Irudiak 5 MB baino gutxiago izan behar ditu.'
          : 'La imagen debe pesar menos de 5 MB.'
      )
      e.target.value = ''
      return
    }

    setPreviewPortadaLocal((prev) => {
      if (prev) URL.revokeObjectURL(prev)
      return URL.createObjectURL(file)
    })
    setArchivoPortada(file)
  }

  const subirPortadaStorage = useCallback(
    async (isbn: string, file: File): Promise<string> => {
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
    },
    [supabase, userId]
  )

  const mostrarAvisoTemporal = (texto: string) => {
    setMensajeCamara(texto)
    setTimeout(() => {
      setMensajeCamara((actual) => (actual === texto ? null : actual))
    }, 2500)
  }

  const detenerCamaraSegura = useCallback(async () => {
    const track = videoTrackRef.current
    if (track) {
      try {
        await track.applyConstraints({
          advanced: [{ torch: false } as MediaTrackConstraintSet],
        })
      } catch {
        // Ignorar
      }
      try {
        track.stop()
      } catch {
        // Ignorar
      }
      videoTrackRef.current = null
    }

    const qr = scannerRef.current
    scannerRef.current = null
    if (qr) {
      try {
        if (qr.isScanning) {
          await qr.stop()
        }
        qr.clear()
      } catch {
        // Ignorar si ya estaba detenido
      }
    }
  }, [])

  const handleEnviarReporteFicha = async () => {
    if (!fichaPrevia || enviandoReporte) return
    setEnviandoReporte(true)
    try {
      const { error } = await supabase.from('reportes_catalogo').insert({
        isbn: fichaPrevia.isbn,
        usuario_id: userId,
        motivo: motivoReporte,
        titulo_detectado: fichaPrevia.titulo || null,
        autor_detectado: fichaPrevia.autor || null,
      })
      if (!error) {
        setReporteEnviado(true)
        setMostrarReporte(false)
      }
    } finally {
      setEnviandoReporte(false)
    }
  }

  const guardarLibroEnEstanteria = useCallback(
  async (datos: FichaLibroPrevia, seguirEscaneando: boolean) => {
    setProcesando(true)
    try {
      const isbnLimpio = datos.isbn.replace(/[^0-9X]/gi, '').toUpperCase()
      let portadaFinal = datos.portadaUrl

      if (archivoPortada) {
        portadaFinal = await subirPortadaStorage(isbnLimpio, archivoPortada)
      }

      // Comprobamos por clave exacta en BD en lugar de fiarnos de datos.encontradoEnCatalogo
      const { data: existeEnCat, error: checkError } = await supabase
        .from('libros_catalogo')
        .select('isbn')
        .eq('isbn', isbnLimpio)
        .maybeSingle()

      if (checkError) throw checkError

      if (!existeEnCat) {
        const { error: catError } = await supabase.from('libros_catalogo').upsert(
          {
            isbn: isbnLimpio,
            titulo: datos.titulo.trim(),
            autor: datos.autor.trim(),
            portada_url: portadaFinal,
            genero: datos.genero || 'Otros',
            sinopsis: datos.sinopsis?.trim() || null,
          },
          { onConflict: 'isbn' }
        )
        if (catError) throw catError
      } else if (archivoPortada) {
        const { error: updError } = await supabase
          .from('libros_catalogo')
          .update({ portada_url: portadaFinal })
          .eq('isbn', isbnLimpio)
        if (updError) throw updError
      }

      const { data: nuevoEjemplar, error: ejError } = await supabase
        .from('ejemplares')
        .insert({
          isbn: isbnLimpio,
          propietario_id: userId,
          estado: 'disponible',
          visible_local: false,
          visible_amigos: false,
        })
        .select('id')
        .single()

      if (ejError) throw ejError

      if (nuevoEjemplar?.id) {
        const { data: membresias } = await supabase
          .from('miembros_club')
          .select('club_id')
          .eq('usuario_id', userId)

        if (membresias && membresias.length > 0) {
          const { error: clubError } = await supabase.from('ejemplares_club').insert(
            membresias.map((m) => ({
              ejemplar_id: nuevoEjemplar.id,
              club_id: m.club_id,
            }))
          )
          if (clubError) {
            console.error('Error vinculando ejemplares_club:', clubError)
          }
        }
      }

      limpiarSeleccionPortada()
      resetearEstadoReporte()
      onBookAdded()

      if (seguirEscaneando) {
        setFichaPrevia(null)
        setIsbnManual('')
        escaneadoRef.current = false
        setProcesando(false)
      } else {
        onClose()
      }
    } catch (err: unknown) {
      const e = err as { message?: string; details?: string; hint?: string; code?: string }
      console.error('Error guardando libro:', e)
      alert(s.errorGuardarLibro)
      setProcesando(false)
    }
  },
  [
    archivoPortada,
    subirPortadaStorage,
    supabase,
    userId,
    limpiarSeleccionPortada,
    resetearEstadoReporte,
    onBookAdded,
    onClose,
    s.errorGuardarLibro,
  ]
)

  const buscarFichaPorIsbn = useCallback(
    async (isbnCrudo: string) => {
      const isbn = isbnCrudo.replace(/[^0-9Xx]/g, '').toUpperCase()
      if (isbn.length !== 10 && isbn.length !== 13) {
        alert(s.isbnLongitudInvalida)
        escaneadoRef.current = false
        return
      }

      limpiarSeleccionPortada()
      resetearEstadoReporte()
      setProcesando(true)

      try {
        const { data: existente } = await supabase
          .from('libros_catalogo')
          .select('isbn, titulo, autor, portada_url, genero, sinopsis')
          .eq('isbn', isbn)
          .maybeSingle()

        let titulo = existente?.titulo || ''
        let autor = existente?.autor || ''
        let portadaUrl = existente?.portada_url || ''
        let genero = existente?.genero || 'Otros'
        let sinopsis: string | null = existente?.sinopsis || null
        const categoriasCrudas: string[] = []

        const necesitaMetadatos =
          !existente ||
          titulo.startsWith(s.libroIsbnPrefijo) ||
          titulo.startsWith('Libro ISBN ') ||
          autor === s.autorDesconocido ||
          autor === 'Autor desconocido' ||
          genero === 'Otros' ||
          !sinopsis

        if (necesitaMetadatos) {
          if (titulo.startsWith(s.libroIsbnPrefijo) || titulo.startsWith('Libro ISBN ')) {
            titulo = ''
          }
          if (autor === s.autorDesconocido || autor === 'Autor desconocido') {
            autor = ''
          }

          // 1. Google Books por ISBN exacto
          try {
            const resGoogle = await fetch(
              `https://www.googleapis.com/books/v1/volumes?q=isbn:${isbn}`
            )
            if (resGoogle.ok) {
              const dataGoogle = await resGoogle.json()
              const items = Array.isArray(dataGoogle.items) ? dataGoogle.items : []
              const itemsCoincidentes = items.filter(
                (item: {
                  volumeInfo?: { industryIdentifiers?: { identifier?: string }[] }
                }) => {
                  const ids = item?.volumeInfo?.industryIdentifiers || []
                  return ids.some(
                    (idObj) =>
                      idObj?.identifier?.replace(/[^0-9Xx]/g, '').toUpperCase() === isbn
                  )
                }
              )
              const itemsParaUsar = itemsCoincidentes.length > 0 ? itemsCoincidentes : []

              for (const item of itemsParaUsar) {
                const info = item?.volumeInfo
                if (!info) continue
                if (!titulo && info.title) titulo = info.title
                if (!autor && Array.isArray(info.authors)) {
                  autor = info.authors.join(', ')
                }
                if (!portadaUrl && info.imageLinks?.thumbnail) {
                  portadaUrl = info.imageLinks.thumbnail.replace('http://', 'https://')
                }
                if (Array.isArray(info.categories)) {
                  categoriasCrudas.push(...info.categories)
                }
                const descLimpia = limpiarHtml(info.description)
                if (descLimpia && (!sinopsis || descLimpia.length > sinopsis.length)) {
                  sinopsis = descLimpia
                }
              }
            }
          } catch {
            // Continuar
          }

          // 2. Rescate en Google Books por título + autor
          if (titulo && (!sinopsis || categoriasCrudas.length === 0)) {
            try {
              const primerAutor = autor.split(',')[0]?.trim()
              const queryBusqueda = primerAutor
                ? `intitle:${encodeURIComponent(titulo)}+inauthor:${encodeURIComponent(primerAutor)}`
                : `intitle:${encodeURIComponent(titulo)}`

              const resAlt = await fetch(
                `https://www.googleapis.com/books/v1/volumes?q=${queryBusqueda}&langRestrict=es&maxResults=5`
              )
              if (resAlt.ok) {
                const dataAlt = await resAlt.json()
                const itemsAlt = Array.isArray(dataAlt.items) ? dataAlt.items : []

                for (const item of itemsAlt) {
                  const info = item?.volumeInfo
                  if (!info) continue
                  if (!portadaUrl && info.imageLinks?.thumbnail) {
                    portadaUrl = info.imageLinks.thumbnail.replace('http://', 'https://')
                  }
                  if (Array.isArray(info.categories)) {
                    categoriasCrudas.push(...info.categories)
                  }
                  const descLimpia = limpiarHtml(info.description)
                  if (descLimpia && (!sinopsis || descLimpia.length > sinopsis.length)) {
                    sinopsis = descLimpia
                  }
                }
              }
            } catch {
              // Continuar
            }
          }

          // 3. Fallback Open Library
          if (!titulo || !autor || !sinopsis || categoriasCrudas.length === 0) {
            try {
              const resOL = await fetch(
                `https://openlibrary.org/api/books?bibkeys=ISBN:${isbn}&format=json&jscmd=data`
              )
              if (resOL.ok) {
                const dataOL = await resOL.json()
                const libroOL = dataOL[`ISBN:${isbn}`]

                if (libroOL) {
                  if (!titulo && libroOL.title) {
                    titulo = libroOL.subtitle
                      ? `${libroOL.title}: ${libroOL.subtitle}`
                      : libroOL.title
                  }
                  if (!autor && Array.isArray(libroOL.authors) && libroOL.authors.length > 0) {
                    autor = libroOL.authors
                      .map((a: { name?: string }) => a.name)
                      .filter(Boolean)
                      .join(', ')
                  }
                  if (!portadaUrl && libroOL.cover) {
                    portadaUrl = libroOL.cover.medium || libroOL.cover.large || ''
                  }
                  if (!sinopsis) {
                    const descOL =
                      typeof libroOL.description === 'string'
                        ? libroOL.description
                        : libroOL.description?.value || libroOL.notes
                    sinopsis = limpiarHtml(descOL)
                  }
                  if (Array.isArray(libroOL.subjects)) {
                    const temas = libroOL.subjects
                      .map((subj: { name?: string }) => subj.name)
                      .filter(Boolean)
                    categoriasCrudas.push(...temas)
                  }
                }
              }
            } catch {
              // Ignorar
            }
          }

          if (genero === 'Otros') {
            genero = normalizarGenero(categoriasCrudas, sinopsis, titulo)
          }
        }

        const portadaFinal =
          portadaUrl ||
          `https://covers.openlibrary.org/b/isbn/${isbn}-M.jpg?default=false`

        setFichaPrevia({
          isbn,
          titulo: titulo.trim(),
          autor: autor.trim(),
          portadaUrl: portadaFinal,
          genero,
          sinopsis,
          encontradoEnCatalogo: Boolean(titulo.trim() && autor.trim()),
        })
        setProcesando(false)
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : s.errorBuscarLibro
        alert(msg)
        escaneadoRef.current = false
        setProcesando(false)
      }
    },
    [
      supabase,
      limpiarSeleccionPortada,
      resetearEstadoReporte,
      s.isbnLongitudInvalida,
      s.libroIsbnPrefijo,
      s.autorDesconocido,
      s.errorBuscarLibro,
    ]
  )

  const buscarRef = useRef(buscarFichaPorIsbn)
  useEffect(() => {
    buscarRef.current = buscarFichaPorIsbn
  }, [buscarFichaPorIsbn])

  const forzarEnfoque = useCallback(
    async (track: MediaStreamTrack | null, avisar = false) => {
      if (!track || typeof track.getCapabilities !== 'function') return
      try {
        const caps = track.getCapabilities() as MediaTrackCapabilities & {
          focusMode?: string[]
        }
        if (caps.focusMode?.includes('single-shot')) {
          await track.applyConstraints({
            advanced: [{ focusMode: 'single-shot' } as MediaTrackConstraintSet],
          })
          await new Promise((r) => setTimeout(r, 300))
        }
        if (caps.focusMode?.includes('continuous')) {
          await track.applyConstraints({
            advanced: [{ focusMode: 'continuous' } as MediaTrackConstraintSet],
          })
        }
        if (avisar) mostrarAvisoTemporal(s.enfoqueActualizado)
      } catch {
        if (avisar) mostrarAvisoTemporal(s.autoenfoqueSistema)
      }
    },
    [s.enfoqueActualizado, s.autoenfoqueSistema]
  )

  useEffect(() => {
    if (modo !== 'camara' || fichaPrevia) return

    let montado = true
    escaneadoRef.current = false
    setErrorCamara(null)
    setLinternaActiva(false)
    setZoomActivo(false)

    const iniciarCamara = async () => {
      try {
        const html5Qr = new Html5Qrcode('reader-isbn', {
          formatsToSupport: [
            Html5QrcodeSupportedFormats.EAN_13,
            Html5QrcodeSupportedFormats.EAN_8,
            Html5QrcodeSupportedFormats.UPC_A,
            Html5QrcodeSupportedFormats.CODE_128,
          ],
          experimentalFeatures: {
            useBarCodeDetectorIfSupported: true,
          },
          verbose: false,
        })
        scannerRef.current = html5Qr

        const camaraElegida = camarasDisponibles[indiceCamara]
        const configCamara: string | MediaTrackConstraints = camaraElegida?.id
          ? camaraElegida.id
          : { facingMode: 'environment' }

        await html5Qr.start(
          configCamara,
          {
            fps: 15,
            qrbox: (viewfinderWidth, viewfinderHeight) => ({
              width: Math.min(Math.floor(viewfinderWidth * 0.88), 340),
              height: Math.min(Math.floor(viewfinderHeight * 0.36), 130),
            }),
            aspectRatio: 1.5,
            videoConstraints: camaraElegida?.id
              ? {
                  deviceId: { exact: camaraElegida.id },
                  width: { ideal: 1280 },
                  height: { ideal: 720 },
                }
              : {
                  facingMode: { ideal: 'environment' },
                  width: { ideal: 1280 },
                  height: { ideal: 720 },
                },
          },
          async (decodedText) => {
            if (escaneadoRef.current || !montado) return
            const limpio = decodedText.replace(/\D/g, '')
            if (limpio.length === 13 || limpio.length === 12 || limpio.length === 10) {
              escaneadoRef.current = true
              if (typeof navigator !== 'undefined' && navigator.vibrate) {
                try {
                  navigator.vibrate(70)
                } catch {
                  // Ignorar
                }
              }
              await detenerCamaraSegura()
              if (montado) {
                buscarRef.current(limpio)
              }
            }
          },
          () => {
            // Ignorar frames sin lectura
          }
        )

        if (!montado) {
          await detenerCamaraSegura()
          return
        }

        if (camarasDisponibles.length === 0) {
          try {
            const todas = await Html5Qrcode.getCameras()
            const noFrontales = todas.filter((c) => !/front|frontal|selfie/i.test(c.label))
            const lista = noFrontales.length > 0 ? noFrontales : todas
            if (montado && lista.length > 0) {
              setCamarasDisponibles(lista)
            }
          } catch {
            // Ignorar
          }
        }

        await new Promise((r) => setTimeout(r, 500))
        if (!montado) return

        const videoEl = document.querySelector('#reader-isbn video') as HTMLVideoElement | null
        const stream = videoEl?.srcObject as MediaStream | null
        const track = stream?.getVideoTracks()?.[0] || null
        videoTrackRef.current = track

        if (track && typeof track.getCapabilities === 'function') {
          try {
            const caps = track.getCapabilities() as MediaTrackCapabilities & {
              zoom?: { min: number; max: number }
            }
            if (caps.zoom && caps.zoom.max >= 1.6) {
              await track.applyConstraints({
                advanced: [{ zoom: 1.6 } as MediaTrackConstraintSet],
              })
              setZoomActivo(true)
            }
          } catch {
            // Ignorar
          }
          await forzarEnfoque(track, false)
        }
      } catch {
        if (montado) {
          setErrorCamara(s.errorAbrirCamara)
        }
      }
    }

    iniciarCamara()

    return () => {
      montado = false
      detenerCamaraSegura()
    }
  }, [
    modo,
    fichaPrevia,
    indiceCamara,
    camarasDisponibles,
    detenerCamaraSegura,
    forzarEnfoque,
    s.errorAbrirCamara,
  ])

  const toggleLinterna = async () => {
    const track = videoTrackRef.current
    if (!track) return
    const nuevoEstado = !linternaActiva
    try {
      await track.applyConstraints({
        advanced: [{ torch: nuevoEstado } as MediaTrackConstraintSet],
      })
      setLinternaActiva(nuevoEstado)
    } catch {
      try {
        await track.applyConstraints({ torch: nuevoEstado } as MediaTrackConstraintSet)
        setLinternaActiva(nuevoEstado)
      } catch {
        mostrarAvisoTemporal(s.errorFlashNoSoportado)
      }
    }
  }

  const toggleZoom = async () => {
    const track = videoTrackRef.current
    if (!track) return
    try {
      const caps = track.getCapabilities() as MediaTrackCapabilities & {
        zoom?: { min: number; max: number }
      }
      if (!caps.zoom || caps.zoom.max <= (caps.zoom.min || 1)) {
        mostrarAvisoTemporal(s.zoomNoDisponible)
        return
      }
      const nuevoZoom = zoomActivo ? caps.zoom.min || 1 : Math.min(1.8, caps.zoom.max)
      await track.applyConstraints({
        advanced: [{ zoom: nuevoZoom } as MediaTrackConstraintSet],
      })
      setZoomActivo(!zoomActivo)
      await forzarEnfoque(track, false)
    } catch {
      mostrarAvisoTemporal(s.zoomNoSoportado)
    }
  }

  const cambiarLente = async () => {
    if (camarasDisponibles.length <= 1) {
      mostrarAvisoTemporal(s.soloUnaCamara)
      return
    }
    await detenerCamaraSegura()
    setIndiceCamara((prev) => (prev + 1) % camarasDisponibles.length)
  }

  const handleCerrar = async () => {
    await detenerCamaraSegura()
    onClose()
  }

  const portadaActivaPrevia = previewPortadaLocal || fichaPrevia?.portadaUrl || ''
  const bloqueadoPorMatch = Boolean(fichaPrevia?.encontradoEnCatalogo)

  return (
    <div
      className="fixed inset-0 z-50 bg-black/80 flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={handleCerrar}
    >
      <div
        className="bg-white w-full sm:max-w-md rounded-t-3xl sm:rounded-2xl overflow-hidden shadow-xl border border-stone-200 max-h-[92vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-3.5 border-b border-stone-100 flex items-center justify-between">
          <div className="flex items-center gap-2 font-bold text-stone-900 text-sm">
            <ScanBarcode className="w-4 h-4 text-emerald-700" />
            <span>{fichaPrevia ? s.tituloRevisarFicha : s.tituloAnadirIsbn}</span>
          </div>
          <button
            type="button"
            onClick={handleCerrar}
            className="p-1.5 text-stone-400 hover:text-stone-700 rounded-full hover:bg-stone-100 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-4 space-y-4">
          {!procesando && !fichaPrevia && (
            <div className="grid grid-cols-2 gap-2 bg-stone-100 p-1 rounded-xl text-xs font-semibold">
              <button
                type="button"
                onClick={() => setModo('camara')}
                className={`py-2 rounded-lg flex items-center justify-center gap-1.5 transition cursor-pointer ${
                  modo === 'camara'
                    ? 'bg-white text-stone-900 shadow-xs'
                    : 'text-stone-600 hover:text-stone-900'
                }`}
              >
                <Camera className="w-3.5 h-3.5" />
                <span>{s.modoCamara}</span>
              </button>
              <button
                type="button"
                onClick={async () => {
                  await detenerCamaraSegura()
                  setModo('manual')
                }}
                className={`py-2 rounded-lg flex items-center justify-center gap-1.5 transition cursor-pointer ${
                  modo === 'manual'
                    ? 'bg-white text-stone-900 shadow-xs'
                    : 'text-stone-600 hover:text-stone-900'
                }`}
              >
                <Keyboard className="w-3.5 h-3.5" />
                <span>{s.modoEscribirIsbn}</span>
              </button>
            </div>
          )}

          {procesando ? (
            <div className="py-14 flex flex-col items-center justify-center text-center gap-2">
              <Loader2 className="w-7 h-7 animate-spin text-emerald-700" />
              <p className="text-xs font-semibold text-stone-800">{s.buscandoFicha}</p>
            </div>
          ) : fichaPrevia ? (
            <form
              onSubmit={(e) => {
                e.preventDefault()
                if (!fichaPrevia.titulo.trim() || !fichaPrevia.autor.trim()) return
                guardarLibroEnEstanteria(fichaPrevia, false)
              }}
              className="space-y-3.5 py-1"
            >
              <div className="flex gap-3.5 bg-stone-50 border border-stone-200 rounded-2xl p-3">
                <div className="w-16 h-24 rounded-lg overflow-hidden bg-stone-200 shrink-0 border border-stone-200">
                  <PortadaLibro
                    src={portadaActivaPrevia}
                    alt={fichaPrevia.titulo || s.portadaAltDefault}
                    isbn={fichaPrevia.isbn}
                    className="w-full h-full object-cover"
                    compacto
                  />
                </div>

                <div className="flex-1 min-w-0 flex flex-col justify-between">
                  <div>
                    <span className="inline-block text-[10px] font-mono bg-stone-200/80 text-stone-700 px-2 py-0.5 rounded-md">
                      {s.isbnPrefijo} {fichaPrevia.isbn}
                    </span>
                    <p className="text-xs font-bold text-stone-900 mt-1 line-clamp-2">
                      {fichaPrevia.titulo || s.tituloPendiente}
                    </p>
                    <p className="text-[11px] text-stone-500 truncate">
                      {fichaPrevia.autor || s.autorPendiente}
                    </p>
                  </div>

                  <div className="space-y-1">
                    <p
                      className={`text-[11px] font-medium ${
                        fichaPrevia.encontradoEnCatalogo
                          ? 'text-emerald-700'
                          : 'text-amber-700'
                      }`}
                    >
                      {fichaPrevia.encontradoEnCatalogo
                        ? s.fichaEncontradaAviso
                        : s.fichaNoEncontradaAviso}
                    </p>
                    {!fichaPrevia.encontradoEnCatalogo && (
                      <p className="text-[11px] text-amber-800/90 leading-snug">
                        {s.comprobarIsbnAviso ||
                          'Comprueba que los números del ISBN son correctos'}
                      </p>
                    )}

                    {bloqueadoPorMatch && (
                      <div>
                        {reporteEnviado ? (
                          <span className="text-[11px] font-medium text-emerald-700">
                            {esEuskera ? 'Fitxa salatuta' : 'Ficha reportada'}
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setMostrarReporte((v) => !v)}
                            className="text-[11px] text-stone-400 hover:text-amber-700 transition cursor-pointer"
                          >
                            {esEuskera ? 'Fitxa okerra?' : '¿Ficha incorrecta?'}
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {bloqueadoPorMatch && mostrarReporte && !reporteEnviado && (
                <div className="p-2.5 rounded-xl bg-stone-50 border border-stone-200 space-y-2 text-xs">
                  <select
                    value={motivoReporte}
                    onChange={(e) => setMotivoReporte(e.target.value as MotivoReporte)}
                    className="w-full rounded-lg border border-stone-200 bg-white px-2 py-1.5 text-xs text-stone-800"
                  >
                    <option value="isbn_incorrecto">
                      {esEuskera
                        ? 'ISBNak ez dator bat liburuarekin'
                        : 'El ISBN no corresponde al libro'}
                    </option>
                    <option value="portada_erronea">
                      {esEuskera
                        ? 'Azala edo datuak okerrak dira'
                        : 'Portada o datos desajustados'}
                    </option>
                    <option value="otro">
                      {esEuskera ? 'Beste akats bat' : 'Otro error'}
                    </option>
                  </select>
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setMostrarReporte(false)}
                      className="px-2.5 py-1 text-stone-500 hover:text-stone-800 cursor-pointer"
                    >
                      {esEuskera ? 'Utzi' : 'Cancelar'}
                    </button>
                    <button
                      type="button"
                      disabled={enviandoReporte}
                      onClick={handleEnviarReporteFicha}
                      className="px-3 py-1 rounded-lg bg-stone-900 text-white font-medium disabled:opacity-50 cursor-pointer"
                    >
                      {enviandoReporte ? '...' : esEuskera ? 'Bidali' : 'Enviar'}
                    </button>
                  </div>
                </div>
              )}

              {/* Selector de foto de portada (útil cuando no se detecta o falta portada) */}
              <div className="bg-stone-50 border border-stone-200/90 rounded-2xl p-3 space-y-2">
                <input
                  ref={inputPortadaRef}
                  type="file"
                  accept="image/*"
                  capture="environment"
                  onChange={handleSeleccionarFotoPortada}
                  className="hidden"
                />

                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <button
                    type="button"
                    onClick={() => inputPortadaRef.current?.click()}
                    className="px-3 py-1.5 rounded-xl text-xs font-semibold bg-white hover:bg-stone-100 text-stone-800 border border-stone-300 inline-flex items-center gap-1.5 cursor-pointer transition"
                  >
                    <ImagePlus className="w-3.5 h-3.5 text-emerald-700" />
                    <span>
                      {archivoPortada
                        ? esEuskera
                          ? 'Argazkia aldatu'
                          : 'Cambiar foto'
                        : esEuskera
                        ? 'Azalaren argazkia gehitu'
                        : 'Añadir foto de portada'}
                    </span>
                  </button>

                  {archivoPortada && (
                    <button
                      type="button"
                      onClick={limpiarSeleccionPortada}
                      className="px-2.5 py-1.5 rounded-xl text-[11px] font-medium text-red-600 hover:bg-red-50 inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" />
                      <span>{esEuskera ? 'Kendu' : 'Quitar foto'}</span>
                    </button>
                  )}
                </div>

                <p className="text-[11px] text-stone-500 leading-snug">
                  {archivoPortada
                    ? archivoPortada.name
                    : esEuskera
                    ? 'Kamerarekin atera edo galeriatik aukeratu ISBNak azala ez badu ekartzen.'
                    : 'Haz una foto o elige imagen si el ISBN no ha devuelto portada.'}
                </p>
              </div>

              <div>
                <label className="block text-xs font-bold text-stone-700 mb-1">
                  {s.labelTitulo}
                </label>
                <input
                  type="text"
                  required
                  readOnly={bloqueadoPorMatch}
                  value={fichaPrevia.titulo}
                  onChange={(e) =>
                    setFichaPrevia({ ...fichaPrevia, titulo: e.target.value })
                  }
                  placeholder={s.placeholderTitulo}
                  className={`w-full px-3.5 py-2 border rounded-xl text-xs focus:outline-none ${
                    bloqueadoPorMatch
                      ? 'bg-stone-100 border-stone-200 text-stone-600 cursor-not-allowed'
                      : 'bg-stone-50 border-stone-300 text-stone-900 focus:border-emerald-600'
                  }`}
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-stone-700 mb-1">
                  {s.labelAutor}
                </label>
                <input
                  type="text"
                  required
                  readOnly={bloqueadoPorMatch}
                  value={fichaPrevia.autor}
                  onChange={(e) =>
                    setFichaPrevia({ ...fichaPrevia, autor: e.target.value })
                  }
                  placeholder={s.placeholderAutor}
                  className={`w-full px-3.5 py-2 border rounded-xl text-xs focus:outline-none ${
                    bloqueadoPorMatch
                      ? 'bg-stone-100 border-stone-200 text-stone-600 cursor-not-allowed'
                      : 'bg-stone-50 border-stone-300 text-stone-900 focus:border-emerald-600'
                  }`}
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-stone-700 mb-1">
                  {s.labelGenero}
                </label>
                <select
                  value={fichaPrevia.genero}
                  onChange={(e) =>
                    setFichaPrevia({ ...fichaPrevia, genero: e.target.value })
                  }
                  className="w-full px-3.5 py-2 bg-stone-50 border border-stone-300 rounded-xl text-xs text-stone-900 focus:outline-none focus:border-emerald-600"
                >
                  {GENEROS_ESTANDAR.map((g) => (
                    <option key={g} value={g}>
                      {traducirGenero(g)}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-stone-700 mb-1">
                  {s.labelSinopsis}{' '}
                  {!fichaPrevia.sinopsis && (
                    <span className="font-normal text-amber-700">
                      {s.sinopsisNoDisponible}
                    </span>
                  )}
                </label>
                <textarea
                  rows={3}
                  value={fichaPrevia.sinopsis || ''}
                  onChange={(e) =>
                    setFichaPrevia({ ...fichaPrevia, sinopsis: e.target.value })
                  }
                  placeholder={s.placeholderSinopsis}
                  className="w-full px-3.5 py-2 bg-stone-50 border border-stone-300 rounded-xl text-xs text-stone-900 focus:outline-none focus:border-emerald-600 resize-none"
                />
              </div>

              <div className="space-y-2 pt-1">
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      limpiarSeleccionPortada()
                      resetearEstadoReporte()
                      setFichaPrevia(null)
                      escaneadoRef.current = false
                    }}
                    className="px-3 py-2.5 bg-stone-100 hover:bg-stone-200 text-stone-700 rounded-xl text-xs font-semibold cursor-pointer"
                  >
                    {s.descartar}
                  </button>
                  <button
                    type="submit"
                    className="flex-1 py-2.5 bg-emerald-700 hover:bg-emerald-800 text-white rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Check className="w-4 h-4" />
                    <span>{s.guardarEnEstanteria}</span>
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    if (!fichaPrevia.titulo.trim() || !fichaPrevia.autor.trim()) return
                    guardarLibroEnEstanteria(fichaPrevia, true)
                  }}
                  className="w-full py-2 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <PlusCircle className="w-3.5 h-3.5" />
                  <span>{s.guardarYEscanearOtro}</span>
                </button>
              </div>
            </form>
          ) : modo === 'camara' ? (
            <div className="space-y-3">
              {errorCamara ? (
                <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 text-xs text-amber-900 space-y-2">
                  <p>{errorCamara}</p>
                  <button
                    type="button"
                    onClick={() => setModo('manual')}
                    className="px-3 py-1.5 bg-amber-800 text-white rounded-lg font-semibold cursor-pointer"
                  >
                    {s.introducirIsbnManual}
                  </button>
                </div>
              ) : (
                <>
                  <div
                    onClick={() => forzarEnfoque(videoTrackRef.current, true)}
                    className="relative rounded-2xl overflow-hidden bg-black border border-stone-200 cursor-pointer"
                  >
                    <div id="reader-isbn" className="w-full" />

                    {mensajeCamara && (
                      <div className="absolute top-2.5 left-1/2 -translate-x-1/2 bg-black/80 text-white text-[11px] px-3 py-1 rounded-full z-20 whitespace-nowrap">
                        {mensajeCamara}
                      </div>
                    )}

                    <div
                      className="absolute bottom-2.5 inset-x-2.5 flex items-center justify-end gap-1.5 z-10 flex-wrap"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <button
                        type="button"
                        onClick={() => forzarEnfoque(videoTrackRef.current, true)}
                        className="px-2.5 py-1.5 rounded-lg text-[11px] font-semibold bg-black/75 text-white hover:bg-black flex items-center gap-1 transition cursor-pointer"
                      >
                        <Crosshair className="w-3.5 h-3.5" />
                        <span>{s.enfocar}</span>
                      </button>

                      <button
                        type="button"
                        onClick={cambiarLente}
                        className="px-2.5 py-1.5 rounded-lg text-[11px] font-semibold bg-black/75 text-white hover:bg-black flex items-center gap-1 transition cursor-pointer"
                      >
                        <RefreshCw className="w-3.5 h-3.5" />
                        <span>{s.lente}</span>
                      </button>

                      <button
                        type="button"
                        onClick={toggleZoom}
                        className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold flex items-center gap-1 transition cursor-pointer ${
                          zoomActivo
                            ? 'bg-emerald-600 text-white'
                            : 'bg-black/75 text-white hover:bg-black'
                        }`}
                      >
                        <ZoomIn className="w-3.5 h-3.5" />
                        <span>{zoomActivo ? s.zoomActivoEtiqueta : s.zoomInactivoEtiqueta}</span>
                      </button>

                      <button
                        type="button"
                        onClick={toggleLinterna}
                        className={`p-2 rounded-lg transition cursor-pointer ${
                          linternaActiva
                            ? 'bg-amber-400 text-stone-950'
                            : 'bg-black/75 text-white hover:bg-black'
                        }`}
                        title={s.linternaTitle}
                      >
                        <Flashlight className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  <p className="text-[11px] text-stone-500 text-center leading-relaxed">
                    {s.instruccionCamaraPre} <strong>{s.instruccionCamaraRango}</strong>{' '}
                    {s.instruccionCamaraPost} <strong>{s.instruccionCamaraEnfocar}</strong>{' '}
                    {s.instruccionCamaraO} <strong>{s.instruccionCamaraLente}</strong>
                    {s.instruccionCamaraFin}
                  </p>
                </>
              )}
            </div>
          ) : (
            <form
              onSubmit={(e) => {
                e.preventDefault()
                buscarFichaPorIsbn(isbnManual)
              }}
              className="space-y-3 py-2"
            >
              <div>
                <label className="block text-xs font-bold text-stone-700 mb-1.5">
                  {s.labelIsbnManual}
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  required
                  value={isbnManual}
                  onChange={(e) => setIsbnManual(e.target.value)}
                  placeholder={s.placeholderIsbnManual}
                  className="w-full px-3.5 py-2.5 bg-stone-50 border border-stone-300 rounded-xl text-sm text-stone-900 focus:outline-none focus:border-emerald-600"
                />
              </div>
              <button
                type="submit"
                className="w-full py-2.5 bg-emerald-700 hover:bg-emerald-800 text-white font-semibold rounded-xl text-xs cursor-pointer"
              >
                {s.buscarFichaBoton}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  )
}