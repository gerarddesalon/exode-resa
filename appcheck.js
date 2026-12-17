import { initializeAppCheck, ReCaptchaEnterpriseProvider } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-app-check.js";

/*
 * App Check — protection invisible de la base Firebase.
 *
 * Principe : Google délivre un jeton à la page du site. Les écritures venant
 * d'ailleurs (script, curl, autre site) sont refusées, sans qu'aucun agent ni
 * visiteur n'ait à se connecter.
 *
 * Mise en route (une seule fois) :
 *   1. Console Firebase > App Check > onglet Applications > enregistrer l'appli web
 *      avec reCAPTCHA Enterprise, et créer une clé de site.
 *   2. Coller cette clé ci-dessous, dans RECAPTCHA_SITE_KEY.
 *   3. Console Firebase > App Check > onglet API > Firebase Realtime Database > Appliquer.
 *
 * Tant que la clé est vide, App Check reste inactif : le site fonctionne
 * exactement comme avant, sans aucune erreur.
 */
export const RECAPTCHA_SITE_KEY = "6Lfb-kkuAAAAAE3NgjkHLtuKio5lsUNib6JHZyu3";

export function activerAppCheck(app) {
  if (!RECAPTCHA_SITE_KEY) {
    console.warn("[App Check] Clé de site reCAPTCHA absente : protection inactive.");
    return null;
  }
  try {
    return initializeAppCheck(app, {
      provider: new ReCaptchaEnterpriseProvider(RECAPTCHA_SITE_KEY),
      isTokenAutoRefreshEnabled: true
    });
  } catch (error) {
    console.warn("[App Check] Initialisation impossible :", error);
    return null;
  }
}
