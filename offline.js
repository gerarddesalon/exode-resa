// Redeploiement Netlify - 15 decembre 2026 : relance du deploiement de la file d'attente hors ligne
// Mode hors ligne partagé par les deux écrans.
// - conserve le dernier état connu de la base sur l'appareil (localStorage)
// - met les actions en file d'attente et les rejoue à la reconnexion
// - affiche l'état de connexion dans le bandeau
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

/* --- File d'attente des actions faites hors ligne --- */

export function lireFileAttente() {
  const ops = lireCache('file-attente', []);
  return Array.isArray(ops) ? ops : [];
}

export function ajouterOperation(op) {
  const ops = lireFileAttente();
  ops.push({
    ...op,
    id: Date.now() + '-' + Math.random().toString(36).slice(2, 8),
    date: Date.now()
  });
  ecrireCache('file-attente', ops);
  return ops.length;
}

export function retirerOperation(id) {
  const ops = lireFileAttente().filter((op) => op.id !== id);
  ecrireCache('file-attente', ops);
  return ops.length;
}

export function nombreEnAttente() {
  return lireFileAttente().length;
}

/* --- État de connexion et bandeau --- */

let connecte = navigator.onLine;
let timerBandeau = null;

export function estConnecte() {
  return connecte;
}

function texteBandeau() {
  const n = nombreEnAttente();
  if (!connecte) {
    return n > 0
      ? 'Pas de connexion — ' + n + (n > 1 ? ' actions en attente' : ' action en attente')
      : 'Pas de connexion';
  }
  if (n > 0) {
    return 'Synchronisation de ' + n + (n > 1 ? ' actions…' : ' action…');
  }
  return '';
}

export function majBandeau() {
  const texte = texteBandeau();
  const el = document.getElementById('offline-banner');
  if (el) {
    el.hidden = !texte;
    el.textContent = texte;
  }
  document.documentElement.classList.toggle('hors-ligne', Boolean(texte));
}

function planifierBandeau() {
  clearTimeout(timerBandeau);
  if (connecte) {
    majBandeau();
    return;
  }
  // Petit délai pour éviter un clignotement au démarrage
  timerBandeau = setTimeout(majBandeau, 2000);
}

export function initEtatConnexion(db, options = {}) {
  let etaitConnecte = connecte;

  const surReseau = () => {
    connecte = navigator.onLine;
    planifierBandeau();
  };
  window.addEventListener('online', surReseau);
  window.addEventListener('offline', surReseau);

  try {
    onValue(ref(db, '.info/connected'), (snap) => {
      const maintenant = snap.val() === true;
      const reconnexion = maintenant && !etaitConnecte;
      connecte = maintenant;
      etaitConnecte = maintenant;
      planifierBandeau();
      if (reconnexion && typeof options.surConnexion === 'function') {
        options.surConnexion();
      }
    }, () => {
      connecte = navigator.onLine;
      planifierBandeau();
    });
  } catch (err) {
    // sans Firebase, on se rabat sur l'état du réseau
  }

  planifierBandeau();
}
