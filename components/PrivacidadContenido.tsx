'use client'

import Link from 'next/link'
import { useIdioma } from '@/context/IdiomaContext'
import SelectorIdioma from '@/components/SelectorIdioma'
import { ArrowLeft, BookOpen, Scale, ShieldCheck } from 'lucide-react'

export default function PrivacidadContenido() {
  const { t } = useIdioma()
  const p = t.privacidadPage

  return (
    <div className="min-h-screen bg-stone-50 text-stone-800 pb-16">
      <header className="bg-white border-b border-stone-200 sticky top-0 z-10">
        <div className="max-w-3xl mx-auto px-4 h-14 flex items-center justify-between gap-2">
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-stone-600 hover:text-emerald-700 transition"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>{p.volver}</span>
          </Link>
          <div className="flex items-center gap-3">
            <SelectorIdioma />
            <div className="flex items-center gap-1.5 font-bold text-stone-900 text-sm">
              <BookOpen className="w-4 h-4 text-emerald-700" />
              <span>Exlibris</span>
            </div>
          </div>
        </div>
      </header>

      <main className="max-w-3xl mx-auto px-4 pt-6 space-y-8">
        <div className="bg-white border border-stone-200 rounded-2xl p-6 shadow-xs">
          <h1 className="text-xl font-bold text-stone-900">{p.titulo}</h1>
          <p className="text-xs text-stone-500 mt-1">{p.actualizacion}</p>
        </div>

        {/* BLOQUE 1: TÉRMINOS DE USO */}
        <section className="bg-white border border-stone-200 rounded-2xl p-6 shadow-xs space-y-4 text-xs leading-relaxed text-stone-700">
          <div className="flex items-center gap-2 border-b border-stone-100 pb-3">
            <Scale className="w-5 h-5 text-emerald-700 shrink-0" />
            <h2 className="text-base font-bold text-stone-900">{p.bloque1Titulo}</h2>
          </div>

          <div className="space-y-1.5">
            <h3 className="font-bold text-stone-900 text-sm">{p.s11Titulo}</h3>
            <p>
              <strong>Exlibris</strong>
              {p.s11P1Pre}
            </p>
          </div>

          <div className="space-y-1.5">
            <h3 className="font-bold text-stone-900 text-sm">{p.s12Titulo}</h3>
            <p>{p.s12P1}</p>
          </div>

          <div className="space-y-1.5">
            <h3 className="font-bold text-stone-900 text-sm">{p.s13Titulo}</h3>
            <ul className="list-disc pl-5 space-y-1">
              <li>
                <strong>{p.s13Li1Bold}</strong> {p.s13Li1Texto}
              </li>
              <li>
                <strong>{p.s13Li2Bold}</strong> {p.s13Li2Texto}
              </li>
              <li>
                <strong>{p.s13Li3Bold}</strong> {p.s13Li3Texto}
              </li>
            </ul>
          </div>

          <div className="space-y-1.5">
            <h3 className="font-bold text-stone-900 text-sm">{p.s14Titulo}</h3>
            <p>{p.s14P1}</p>
          </div>

          <div className="space-y-1.5">
            <h3 className="font-bold text-stone-900 text-sm">{p.s15Titulo}</h3>
            <p>
              {p.s15P1Pre}
              <strong>Nicolás Guerrero</strong>
              {p.s15P1Post}
            </p>
          </div>
        </section>

        {/* BLOQUE 2: POLÍTICA DE PRIVACIDAD */}
        <section className="bg-white border border-stone-200 rounded-2xl p-6 shadow-xs space-y-4 text-xs leading-relaxed text-stone-700">
          <div className="flex items-center gap-2 border-b border-stone-100 pb-3">
            <ShieldCheck className="w-5 h-5 text-emerald-700 shrink-0" />
            <h2 className="text-base font-bold text-stone-900">{p.bloque2Titulo}</h2>
          </div>

          <div className="space-y-1.5">
            <h3 className="font-bold text-stone-900 text-sm">{p.s21Titulo}</h3>
            <p>
              <strong>{p.s21RespLabel}</strong> {p.s21RespValor}
              <br />
              <strong>{p.s21ContactoLabel}</strong>{' '}
              <a
                href="mailto:nicolas.guerrero.aguirre@gmail.com"
                className="text-emerald-700 underline font-medium"
              >
                nicolas.guerrero.aguirre@gmail.com
              </a>
            </p>
          </div>

          <div className="space-y-1.5">
            <h3 className="font-bold text-stone-900 text-sm">{p.s22Titulo}</h3>
            <ul className="list-disc pl-5 space-y-1">
              <li>
                <strong>{p.s22Li1Bold}</strong> {p.s22Li1Texto}
              </li>
              <li>
                <strong>{p.s22Li2Bold}</strong> {p.s22Li2Texto}
              </li>
              <li>
                <strong>{p.s22Li3Bold}</strong> {p.s22Li3Texto}
              </li>
              <li>
                <strong>{p.s22Li4Bold}</strong> {p.s22Li4Pre}
                <code className="bg-stone-100 px-1 rounded">endpoint</code>,{' '}
                <code className="bg-stone-100 px-1 rounded">p256dh</code>,{' '}
                <code className="bg-stone-100 px-1 rounded">auth</code>
                {p.s22Li4Post}
              </li>
            </ul>
          </div>

          <div className="space-y-1.5">
            <h3 className="font-bold text-stone-900 text-sm">{p.s23Titulo}</h3>
            <p>
              {p.s23P1Pre}
              <strong>Supabase Inc.</strong>
              {p.s23SupaDesc}
              <strong>Vercel Inc.</strong>
              {p.s23VercelDesc}
              <strong>Google LLC</strong>
              {p.s23GoogleDesc}
            </p>
          </div>

          <div className="space-y-1.5">
            <h3 className="font-bold text-stone-900 text-sm">{p.s24Titulo}</h3>
            <p>
              {p.s24P1Pre}
              <strong>{p.s24PerfilBold}</strong>
              {p.s24P1Mid}
              <strong>{p.s24DerechosBold}</strong>
              {p.s24P1Mid2}
              <a
                href="mailto:nicolas.guerrero.aguirre@gmail.com"
                className="text-emerald-700 underline font-medium"
              >
                nicolas.guerrero.aguirre@gmail.com
              </a>
              {p.s24P1PostPre}
              <strong>{p.s24AepdBold}</strong>
              {p.s24P1PostMid}
              <code className="bg-stone-100 px-1 rounded">www.aepd.es</code>.
            </p>
          </div>

          <div className="space-y-1.5">
            <h3 className="font-bold text-stone-900 text-sm">{p.s25Titulo}</h3>
            <p>{p.s25P1}</p>
          </div>
        </section>
      </main>
    </div>
  )
}