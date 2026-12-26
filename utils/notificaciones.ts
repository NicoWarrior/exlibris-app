import { createClient } from '@/utils/supabase/client'

export type ResultadoActivacionPush =
  | { ok: true }
  | {
      ok: false
      motivo:
        | 'ssr'
        | 'ios_no_pwa'
        | 'no_soportado'
        | 'falta_vapid'
        | 'denegado'
        | 'descartado'
        | 'error_suscripcion'
        | 'error_bd'
    }

function urlBase64ToUint8Array(base64String: string) {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4)
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/')
  const rawData = window.atob(base64)
  const outputArray = new Uint8Array(rawData.length)
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i)
  }
  return outputArray
}

function esEntornoIos(): boolean {
  if (typeof navigator === 'undefined') return false
  const ua = navigator.userAgent
  const esIosClasico = /iphone|ipad|ipod/i.test(ua)
  const esIpadOs = navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1
  return esIosClasico || esIpadOs
}

function esAppInstaladaPwa(): boolean {
  if (typeof window === 'undefined') return false
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    Boolean((navigator as Navigator & { standalone?: boolean }).standalone)
  )
}

export async function activarNotificacionesPushConDetalle(
  userId: string,
  options?: { mostrarAlertas?: boolean }
): Promise<ResultadoActivacionPush> {
  const mostrarAlertas = options?.mostrarAlertas ?? true

  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return { ok: false, motivo: 'ssr' }
  }

  const esIos = esEntornoIos()
  const esPwa = esAppInstaladaPwa()

  if (esIos && !esPwa) {
    if (mostrarAlertas) {
      alert(
        'En iPhone o iPad, abre Exlibris desde Pantalla de inicio (Compartir → Añadir a pantalla de inicio) para activar notificaciones.'
      )
    }
    return { ok: false, motivo: 'ios_no_pwa' }
  }

  if (
    !('Notification' in window) ||
    !('serviceWorker' in navigator) ||
    !('PushManager' in window)
  ) {
    if (mostrarAlertas) {
      alert('Tu navegador no soporta notificaciones Push.')
    }
    return { ok: false, motivo: 'no_soportado' }
  }

  const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY
  if (!publicKey) {
    if (mostrarAlertas) {
      alert('Falta configurar NEXT_PUBLIC_VAPID_PUBLIC_KEY.')
    }
    return { ok: false, motivo: 'falta_vapid' }
  }

  if (Notification.permission === 'denied') {
    if (mostrarAlertas) {
      alert(
        esIos
          ? 'Las notificaciones están bloqueadas. Ve a Ajustes → Notificaciones (o Safari/Exlibris) para activarlas.'
          : 'Has bloqueado el permiso de notificaciones en el navegador. Actívalo en los ajustes del sitio.'
      )
    }
    return { ok: false, motivo: 'denegado' }
  }

  const permiso = await Notification.requestPermission()
  if (permiso === 'denied') {
    if (mostrarAlertas) {
      alert(
        esIos
          ? 'Permiso denegado. En iOS debes habilitarlo desde Ajustes.'
          : 'Has bloqueado el permiso de notificaciones en el navegador.'
      )
    }
    return { ok: false, motivo: 'denegado' }
  }

  if (permiso !== 'granted') {
    return { ok: false, motivo: 'descartado' }
  }

  try {
    const registro = await navigator.serviceWorker.register('/sw.js')
    await navigator.serviceWorker.ready

    let suscripcion = await registro.pushManager.getSubscription()
    if (!suscripcion) {
      suscripcion = await registro.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(publicKey),
      })
    }

    const json = suscripcion.toJSON()
    if (!json.endpoint || !json.keys?.p256dh || !json.keys?.auth) {
      return { ok: false, motivo: 'error_suscripcion' }
    }

    const supabase = createClient()
    const { error } = await supabase.from('push_subscriptions').upsert(
      {
        user_id: userId,
        endpoint: json.endpoint,
        p256dh: json.keys.p256dh,
        auth: json.keys.auth,
      },
      { onConflict: 'endpoint' }
    )

    if (error) return { ok: false, motivo: 'error_bd' }
    return { ok: true }
  } catch {
    return { ok: false, motivo: 'error_suscripcion' }
  }
}

// Mantienes compatibilidad con el resto de la app sin romper llamadas existentes
export async function activarNotificacionesPush(userId: string): Promise<boolean> {
  const res = await activarNotificacionesPushConDetalle(userId, { mostrarAlertas: true })
  return res.ok
}

export async function enviarNotificacionPush(params: {
  destinatarioId: string
  titulo: string
  cuerpo: string
  url?: string
}) {
  try {
    await fetch('/api/notificar', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
    })
  } catch {
    // No bloquear el flujo principal si falla la notificación
  }
}