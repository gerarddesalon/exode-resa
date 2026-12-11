// Mode hors ligne partagé par les deux écrans.
// - conserve le dernier état connu de la base sur l'appareil (localStorage)
// - affiche « Pas de connexion » dès que le réseau ou Firebase tombe
import { ref, onValue } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-database.js";

const PREFIXE = 'exode-cache:';

export function lireCache(cle, defaut = null) {
  try {
    const brut = localStorage.getItem(PREFIXE + cle);
    if (!brut) return defaut;
    const valeur = JSON.parse(brut);
    return valeur === null || valeur === undefined ? defaut : valeur;
  } catch (err) {
    return defaut;
  }
}

export function ecrireCache(cle, valeur) {
  try {
    localStorage.setItem(PREFIXE + cle, JSON.stringify(valeur));
  } catch (err) {
    // quota dépassé ou navigation privée : le cache n'est pas indispensable
  }
}

let connecte = navigator.onLine;
let timerBandeau = null;

function afficherBandeau(visible) {
  const el = document.getElementById('offline-banner');
  if (el) {
    el.hidden = !visible;
    el.textContent = visible ? 'Pas de connexion' : '';
  }
  document.documentElement.classList.toggle('hors-ligne', visible);
}

function planifierBandeau() {
  clearTimeout(timerBandeau);
  if (connecte) {
    afficherBandeau(false);
    return;
  }
  // Petit délai pour éviter un clignotement au démarrage
  timerBandeau = setTimeout(() => afficherBandeau(true), 2000);
}

export function initEtatConnexion(db) {
  const surReseau = () => {
    connecte = navigator.onLine;
    planifierBandeau();
  };
  window.addEventListener('online', surReseau);
  window.addEventListener('offline', surReseau);

  try {
    onValue(ref(db, '.info/connected'), (snap) => {
      connecte = snap.val() === true;
      planifierBandeau();
    }, () => {
      connecte = navigator.onLine;
      planifierBandeau();
    });
  } catch (err) {
    // sans Firebase, on se rabat sur l'état du réseau
  }

  planifierBandeau();
}
