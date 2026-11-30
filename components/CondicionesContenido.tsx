'use client'

import Link from 'next/link'
import { useIdioma } from '@/context/IdiomaContext'
import SelectorIdioma from '@/components/SelectorIdioma'
import { ArrowLeft, BookOpen } from 'lucide-react'

export default function CondicionesContenido() {
  const { t } = useIdioma()
  const c = t.condicionesPage

  return (
    <main className="min-h-screen bg-stone-50 text-stone-800 py-10 px-4">
      <div className="max-w-2xl mx-auto bg-white border border-stone-200 rounded-3xl p-6 sm:p-10 shadow-2xs space-y-6">
        <div className="flex items-center justify-between gap-2 border-b border-stone-100 pb-4">
          <div className="flex items-center gap-2 text-emerald-800 font-bold text-sm">
            <BookOpen className="w-5 h-5" />
            <span>Exlibris</span>
          </div>
          <div className="flex items-center gap-3">
            <SelectorIdioma />
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-stone-600 hover:text-stone-900"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>{c.volver}</span>
            </Link>
          </div>
        </div>

        <header className="space-y-1">
          <h1 className="text-xl sm:text-2xl font-bold text-stone-900">{c.titulo}</h1>
          <p className="text-xs text-stone-400">{c.actualizacion}</p>
        </header>

        <section className="space-y-4 text-xs sm:text-sm text-stone-600 leading-relaxed">
          <div className="space-y-1.5">
            <h2 className="font-bold text-stone-900 text-sm">{c.s1Titulo}</h2>
            <p>{c.s1Texto}</p>
          </div>

          <div className="space-y-1.5">
            <h2 className="font-bold text-stone-900 text-sm">{c.s2Titulo}</h2>
            <p>{c.s2Texto}</p>
          </div>

          <div className="space-y-1.5">
            <h2 className="font-bold text-stone-900 text-sm">{c.s3Titulo}</h2>
            <p>{c.s3Texto}</p>
          </div>

          <div className="space-y-1.5">
            <h2 className="font-bold text-stone-900 text-sm">{c.s4Titulo}</h2>
            <p>{c.s4Texto}</p>
          </div>

          <div className="space-y-1.5">
            <h2 className="font-bold text-stone-900 text-sm">{c.s5Titulo}</h2>
            <p>
              {c.s5Pre}
              <Link href="/privacidad" className="text-emerald-700 font-semibold underline">
                {c.s5Link}
              </Link>
              {c.s5Post}
            </p>
          </div>
        </section>
      </div>
    </main>
  )
}