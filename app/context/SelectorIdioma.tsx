'use client'

import { Globe } from 'lucide-react'
import { CodigoIdioma, IDIOMAS_DISPONIBLES, useIdioma } from '@/context/IdiomaContext'

export default function SelectorIdioma() {
  const { idioma, setIdioma, t } = useIdioma()

  // Si solo hay 2 idiomas, un toggle directo ES / EU es instantáneo en móvil;
  // si en el futuro añades más de 2, cambia automáticamente a <select>.
  if (IDIOMAS_DISPONIBLES.length === 2) {
    return (
      <div
        role="group"
        aria-label={t.common.idiomaLabel}
        className="inline-flex items-center bg-stone-100 border border-stone-200/80 rounded-lg p-0.5 text-[11px] font-bold"
      >
        {IDIOMAS_DISPONIBLES.map((item) => {
          const activo = idioma === item.codigo
          return (
            <button
              key={item.codigo}
              type="button"
              onClick={() => setIdioma(item.codigo)}
              title={item.nombre}
              className={`px-1.5 py-1 rounded-md transition cursor-pointer ${
                activo
                  ? 'bg-emerald-700 text-white shadow-2xs'
                  : 'text-stone-600 hover:text-stone-900'
              }`}
            >
              {item.etiquetaCorta}
            </button>
          )
        })}
      </div>
    )
  }

  return (
    <div className="relative inline-flex items-center">
      <Globe className="w-3.5 h-3.5 text-stone-500 absolute left-2 pointer-events-none" />
      <select
        aria-label={t.common.idiomaLabel}
        value={idioma}
        onChange={(e) => setIdioma(e.target.value as CodigoIdioma)}
        className="pl-6 pr-2 py-1.5 bg-stone-100 border border-stone-200/80 rounded-lg text-[11px] font-bold text-stone-700 focus:outline-none focus:border-emerald-600 cursor-pointer"
      >
        {IDIOMAS_DISPONIBLES.map((item) => (
          <option key={item.codigo} value={item.codigo}>
            {item.etiquetaCorta}
          </option>
        ))}
      </select>
    </div>
  )
}