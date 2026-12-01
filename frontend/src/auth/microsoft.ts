import { PublicClientApplication } from '@azure/msal-browser'
import { urlRedireccionMicrosoft } from '../ui/rutas'

let instancia: { clave: string; msal: PublicClientApplication } | null = null

async function obtener(tenantId: string, clientId: string): Promise<PublicClientApplication> {
  const clave = `${tenantId}/${clientId}`
  if (instancia?.clave === clave) return instancia.msal
  const msal = new PublicClientApplication({
    auth: {
      clientId,
      authority: `https://login.microsoftonline.com/${tenantId}`,
      redirectUri: urlRedireccionMicrosoft(),
    },
    // Los tokens de Microsoft no se conservan: solo viven mientras la pestaña esté abierta.
    cache: { cacheLocation: 'sessionStorage' },
  })
  await msal.initialize()
  instancia = { clave, msal }
  return msal
}

/** Abre la ventana de Microsoft y devuelve el id_token que el backend valida (firma, tenant y audiencia). */
export async function pedirIdTokenMicrosoft(tenantId: string, clientId: string): Promise<string> {
  const msal = await obtener(tenantId, clientId)
  const r = await msal.loginPopup({ scopes: ['openid', 'profile', 'email'], prompt: 'select_account' })
  return r.idToken
}
