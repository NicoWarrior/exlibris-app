'use client'

import { useEffect, useState } from 'react'
import { MapPin, UserPlus, Users } from 'lucide-react'
import { useIdioma } from '@/context/IdiomaContext'
import ClubesTab from '@/components/ClubesTab'
import AmigosTab from '@/components/AmigosTab'
import ExplorarLocalTab from '@/components/ExplorarLocalTab'

export type SubTabComparte = 'clubes' | 'amigos' | 'barrio'

interface ComparteTabProps {
  userId: string
  subTabInicial?: SubTabComparte
  codigoClubPendiente?: string | null
  codigoAmigoPendiente?: string | null
  onConsumirCodigoClub?: () => void
  onConsumirCodigoAmigo?: () => void
  onAbrirPerfil: () => void
  onSolicitado: () => void
}

export default function ComparteTab({
  userId,
  subTabInicial = 'clubes',
  codigoClubPendiente = null,
  codigoAmigoPendiente = null,
  onConsumirCodigoClub,
  onConsumirCodigoAmigo,
  onAbrirPerfil,
  onSolicitado,
}: ComparteTabProps) {
  const { t } = useIdioma()
  const [subTab, setSubTab] = useState<SubTabComparte>(subTabInicial)

  useEffect(() => {
    setSubTab(subTabInicial)
  }, [subTabInicial])

  useEffect(() => {
    if (codigoClubPendiente) {
      setSubTab('clubes')
    } else if (codigoAmigoPendiente) {
      setSubTab('amigos')
    }
  }, [codigoClubPendiente, codigoAmigoPendiente])

  const descripciones: Record<SubTabComparte, string> = {
    clubes: t.comparteTab.descClubes,
    amigos: t.comparteTab.descAmigos,
    barrio: t.comparteTab.descBarrio,
  }

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-lg font-bold text-stone-900">{t.comparteTab.titulo}</h1>
        <p className="text-xs text-stone-500 mt-0.5">{descripciones[subTab]}</p>
      </div>

      <div
        role="tablist"
        aria-label={t.comparteTab.ariaLabel}
        className="grid grid-cols-3 gap-1.5 bg-stone-200/75 p-1 rounded-2xl text-xs font-semibold"
      >
        <button
          type="button"
          role="tab"
          aria-selected={subTab === 'clubes'}
          data-tour="tour-tab-clubes"
          onClick={() => setSubTab('clubes')}
          className={`py-2 px-2 rounded-xl transition flex items-center justify-center gap-1.5 cursor-pointer ${
            subTab === 'clubes'
              ? 'bg-white text-stone-900 shadow-2xs ring-1 ring-stone-200/80'
              : 'text-stone-600 hover:text-stone-900'
          }`}
        >
          <Users
            className={`w-3.5 h-3.5 shrink-0 ${
              subTab === 'clubes' ? 'text-emerald-700' : 'text-stone-500'
            }`}
          />
          <span className="truncate">{t.nav.clubes}</span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={subTab === 'amigos'}
          data-tour="tour-tab-amigos"
          onClick={() => setSubTab('amigos')}
          className={`py-2 px-2 rounded-xl transition flex items-center justify-center gap-1.5 cursor-pointer ${
            subTab === 'amigos'
              ? 'bg-white text-stone-900 shadow-2xs ring-1 ring-stone-200/80'
              : 'text-stone-600 hover:text-stone-900'
          }`}
        >
          <UserPlus
            className={`w-3.5 h-3.5 shrink-0 ${
              subTab === 'amigos' ? 'text-emerald-700' : 'text-stone-500'
            }`}
          />
          <span className="truncate">{t.nav.amigos}</span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={subTab === 'barrio'}
          data-tour="tour-tab-barrio"
          onClick={() => setSubTab('barrio')}
          className={`py-2 px-2 rounded-xl transition flex items-center justify-center gap-1.5 cursor-pointer ${
            subTab === 'barrio'
              ? 'bg-white text-stone-900 shadow-2xs ring-1 ring-stone-200/80'
              : 'text-stone-600 hover:text-stone-900'
          }`}
        >
          <MapPin
            className={`w-3.5 h-3.5 shrink-0 ${
              subTab === 'barrio' ? 'text-emerald-700' : 'text-stone-500'
            }`}
          />
          <span className="truncate">{t.nav.barrio}</span>
        </button>
      </div>

      <div>
        {subTab === 'clubes' && (
          <ClubesTab
            userId={userId}
            codigoInvitacionUrl={codigoClubPendiente}
            onConsumirCodigoUrl={() => onConsumirCodigoClub?.()}
            onSolicitado={onSolicitado}
          />
        )}

        {subTab === 'amigos' && (
          <AmigosTab
            userId={userId}
            codigoAmigoUrl={codigoAmigoPendiente}
            onConsumirCodigoUrl={() => onConsumirCodigoAmigo?.()}
            onSolicitado={onSolicitado}
          />
        )}

        {subTab === 'barrio' && (
          <ExplorarLocalTab
            userId={userId}
            onAbrirPerfil={onAbrirPerfil}
            onSolicitado={onSolicitado}
          />
        )}
      </div>
    </div>
  )
}