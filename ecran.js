import { initializeApp } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-app.js";
import { getDatabase, ref, onValue } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-database.js";
import { activerAppCheck } from "./appcheck.js";
import { lireCache, ecrireCache, initEtatConnexion } from "./offline.js";

const firebaseConfig = {
  apiKey: "AIzaSyD6MboEuGyk6DkPPdDVMfQReIs7VRPJ6eE",
  databaseURL: "https://exode-a336b-default-rtdb.europe-west1.firebasedatabase.app",
  projectId: "exode-a336b",
  appId: "1:591368760991:web:1d9df63176848adef6fcaa"
};

const app = initializeApp(firebaseConfig);
activerAppCheck(app);
const db = getDatabase(app);
const commandesRef = ref(db, 'commandes');
const configRef = ref(db, 'config/tempsParCommande');
const bandeauRef = ref(db, 'config/bandeau');

let commandesCache = {};
let tempsParCommande = 3;
let previousEtats = {};
let isInitialLoad = true;

// Raccourci Ctrl-D pour aller directement du panneau au dashboard
document.addEventListener('keydown', (e) => {
  if (e.ctrlKey && !e.altKey && e.key.toLowerCase() === 'd') {
    e.preventDefault();
    window.location.href = 'dashboard.html';
  }
});

function syncBadges(container, nums, emptyText, newlyReadySet = null) {
  const existingByNum = new Map();
  Array.from(container.children).forEach(child => {
    if (child.dataset && child.dataset.num) {
      existingByNum.set(child.dataset.num, child);
    }
  });

  const activeSet = new Set(nums);
  Array.from(container.children).forEach(child => {
    if (!child.dataset || !child.dataset.num || !activeSet.has(child.dataset.num)) {
      child.remove();
    }
  });

  if (nums.length === 0) {
    const emptyEl = document.createElement('div');
    emptyEl.className = 'empty-msg';
    emptyEl.textContent = emptyText;
    container.appendChild(emptyEl);
    return;
  }

  nums.forEach((num, idx) => {
    let el = existingByNum.get(num);
    if (!el) {
      el = document.createElement('div');
      el.className = 'badge-pub';
      el.dataset.num = num;
      el.textContent = `#${num}`;
    }

    if (newlyReadySet && newlyReadySet.has(num)) {
      el.classList.remove('is-blinking');
      void el.offsetWidth;
      el.classList.add('is-blinking');
      const stopBlink = () => el.classList.remove('is-blinking');
      el.addEventListener('animationend', stopBlink, { once: true });
      setTimeout(stopBlink, 4500);
    }

    if (container.children[idx] !== el) {
      container.insertBefore(el, container.children[idx] || null);
    }
  });
}

function mettreAJourTempsAttente() {
  let nbEnAttente = 0;
  Object.keys(commandesCache).forEach(num => {
    const etat = commandesCache[num].etat;
    if (etat === 'Non traitée' || etat === 'En préparation') {
      nbEnAttente++;
    }
  });

  const waitBox = document.getElementById('wait-time-box');
  const waitEl = document.getElementById('temps-attente');
  if (nbEnAttente === 0) {
    waitBox.style.display = 'none';
  } else {
    const totalMinutes = Math.round(nbEnAttente * tempsParCommande);
    waitEl.innerText = `~ ${totalMinutes} min`;
    waitBox.style.display = 'flex';
  }
}

function mettreAJourAffichage(newlyReadySet) {
  const pubPrep = document.getElementById('liste-prep');
  const pubPrete = document.getElementById('liste-prete');

  const numsPrep = [];
  const numsPrete = [];

  Object.keys(commandesCache).forEach(num => {
    const cmd = commandesCache[num];
    if (cmd.etat === 'En préparation') {
      numsPrep.push(num);
    } else if (cmd.etat === 'Prête') {
      numsPrete.push(num);
    }
  });

  syncBadges(pubPrep, numsPrep, 'Aucune commande en cours');
  syncBadges(pubPrete, numsPrete, 'Aucune commande prête', newlyReadySet);
  mettreAJourTempsAttente();
}

/* --- MODE HORS LIGNE : dernier état connu --- */
const cacheCommandes = lireCache('commandes');
if (cacheCommandes && typeof cacheCommandes === 'object' && Object.keys(cacheCommandes).length) {
  commandesCache = cacheCommandes;
  Object.keys(commandesCache).forEach((num) => {
    previousEtats[num] = commandesCache[num] ? commandesCache[num].etat : undefined;
  });
  isInitialLoad = false;
  mettreAJourAffichage();
}

const cacheTemps = lireCache('temps');
if (typeof cacheTemps === 'number' && cacheTemps > 0) {
  tempsParCommande = cacheTemps;
  mettreAJourTempsAttente();
}

const cacheBandeau = lireCache('bandeau');
if (cacheBandeau) appliquerBandeau(cacheBandeau);

initEtatConnexion(db);

onValue(commandesRef, (snapshot) => {
  const newCache = snapshot.val() || {};
  const newlyReadySet = new Set();

  if (!isInitialLoad) {
    Object.keys(newCache).forEach(num => {
      if (newCache[num].etat === 'Prête' && previousEtats[num] !== 'Prête') {
        newlyReadySet.add(num);
      }
    });
  }

  const nextEtats = {};
  Object.keys(newCache).forEach(num => {
    nextEtats[num] = newCache[num].etat;
  });
  previousEtats = nextEtats;
  isInitialLoad = false;

  commandesCache = newCache;
  if (snapshot.exists()) ecrireCache('commandes', newCache);
  mettreAJourAffichage(newlyReadySet);
});

onValue(configRef, (snapshot) => {
  const val = snapshot.val();
  if (val !== null && !isNaN(Number(val))) {
    tempsParCommande = Number(val);
    ecrireCache('temps', tempsParCommande);
    mettreAJourTempsAttente();
  }
});

function appliquerBandeau(data) {
  data = data || {};
  const actif = Boolean(data.actif);
  const texte = typeof data.texte === 'string' ? data.texte.trim() : '';
  const bandeauEl = document.getElementById('bandeau-info');
  const tickerTextEl = document.getElementById('bandeau-texte');

  if (actif && texte) {
    const duration = Math.max(12, Math.round(texte.length * 0.18 + 8));
    tickerTextEl.textContent = texte;
    tickerTextEl.style.setProperty('--ticker-duration', `${duration}s`);
    bandeauEl.style.display = 'flex';
  } else {
    bandeauEl.style.display = 'none';
  }
}

onValue(bandeauRef, (snapshot) => {
  const data = snapshot.val() || {};
  if (snapshot.exists()) ecrireCache('bandeau', {
    actif: Boolean(data.actif),
    texte: typeof data.texte === 'string' ? data.texte : ''
  });
  appliquerBandeau(data);
});

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  });
}
