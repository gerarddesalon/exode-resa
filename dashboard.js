import { initializeApp } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-app.js";
import { getDatabase, ref, set, remove, onValue } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-database.js";
import { activerAppCheck } from "./appcheck.js";
import { lireCache, ecrireCache, initEtatConnexion, estConnecte, ajouterOperation, retirerOperation, lireFileAttente, majBandeau } from "./offline.js";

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

const DEFAULT_BANDEAU_MESSAGES = [
  "Rupture de stock sur un produit — renseignez-vous au comptoir",
  "Objet trouvé disponible à l'accueil de la buvette",
  "Fermeture prochaine de la buvette — pensez à récupérer vos commandes"
];

let currentAgent = sessionStorage.getItem('codeAgent') || '';
let commandesCache = {};
let tempsParCommande = 3;
let bandeauState = {
  actif: false,
  texte: '',
  messages: [...DEFAULT_BANDEAU_MESSAGES]
};

// Raccourci Ctrl-P pour aller directement du dashboard au panneau d'affichage
document.addEventListener('keydown', (e) => {
  if (e.ctrlKey && !e.altKey && e.key.toLowerCase() === 'p') {
    e.preventDefault();
    window.location.href = 'index.html';
  }
});

function actualiserVue() {
  if (!currentAgent) {
    document.getElementById('vue-login').style.display = 'flex';
    document.getElementById('vue-dashboard').style.display = 'none';
  } else {
    document.getElementById('vue-login').style.display = 'none';
    document.getElementById('vue-dashboard').style.display = 'flex';
    document.getElementById('badge-agent').innerText = `Agent #${currentAgent}`;
  }
}
actualiserVue();

const btnConnecter = document.getElementById('btnConnecter');
const inputLoginCode = document.getElementById('inputLoginCode');
const loginErr = document.getElementById('login-err');

async function connecterAgent() {
  const code = inputLoginCode.value.trim();
  if (!code) {
    loginErr.innerText = "Veuillez saisir votre clé d'agent.";
    return;
  }

  btnConnecter.disabled = true;
  btnConnecter.innerText = "Vérification...";
  loginErr.innerText = "";

  try {
    await set(ref(db, 'auth_check/' + code), Date.now());
    currentAgent = code;
    sessionStorage.setItem('codeAgent', code);
    inputLoginCode.value = '';
    actualiserVue();
  } catch (error) {
    if (error.code === 'PERMISSION_DENIED') {
      loginErr.innerText = "Clé d'agent invalide (refusée par Firebase).";
    } else {
      loginErr.innerText = "Erreur de connexion : " + error.message;
    }
  } finally {
    btnConnecter.disabled = false;
    btnConnecter.innerText = "Ouvrir le Dashboard";
  }
}

btnConnecter.addEventListener('click', connecterAgent);
inputLoginCode.addEventListener('keyup', (e) => { if (e.key === 'Enter') connecterAgent(); });

document.getElementById('btnDeconnecter').addEventListener('click', () => {
  currentAgent = '';
  sessionStorage.removeItem('codeAgent');
  actualiserVue();
});

function actualiserPreviewAttente() {
  let nbEnFile = 0;
  Object.keys(commandesCache).forEach(num => {
    const etat = commandesCache[num].etat;
    if (etat === 'Non traitée' || etat === 'En préparation') {
      nbEnFile++;
    }
  });
  const total = Math.round(nbEnFile * tempsParCommande);
  document.getElementById('preview-attente').innerText =
    nbEnFile === 0
      ? 'Attente affichée : masquée (0 en file)'
      : `Attente affichée : ~${total} min (${nbEnFile} en file)`;
}

onValue(configRef, (snapshot) => {
  const val = snapshot.val();
  if (val !== null && !isNaN(Number(val))) {
    tempsParCommande = Number(val);
    ecrireCache('temps', tempsParCommande);
    document.getElementById('inputTempsPrep').value = tempsParCommande;
    actualiserPreviewAttente();
  }
});

document.getElementById('btnSaveTemps').addEventListener('click', () => {
  const val = Number(document.getElementById('inputTempsPrep').value);
  if (isNaN(val) || val < 1) return;

  set(configRef, val)
    .then(() => {
      tempsParCommande = val;
      actualiserPreviewAttente();
      const msg = document.getElementById('time-msg');
      msg.innerText = "Temps mis à jour sur le panneau !";
      setTimeout(() => { msg.innerText = ""; }, 3000);
    })
    .catch(() => {
      document.getElementById('dash-err').innerText = "Accès refusé pour modifier le temps (vérifiez les règles Firebase).";
    });
});

/* --- GESTION DU BANDEAU D'INFOS & SWITCHER DE MESSAGES --- */
const inputBandeau = document.getElementById('inputBandeau');
const toggleBandeau = document.getElementById('toggleBandeau');
const statusBandeau = document.getElementById('status-bandeau');
const bandeauListEl = document.getElementById('bandeau-list');
const bandeauMsg = document.getElementById('bandeau-msg');
let bandeauMsgTimer = null;

function majBadgeBandeau(actif, texte) {
  const estVisible = Boolean(actif && texte);
  statusBandeau.innerText = estVisible ? 'En direct' : 'Masqué';
  statusBandeau.classList.toggle('bandeau-badge-live', estVisible);
  statusBandeau.classList.toggle('bandeau-badge-off', !estVisible);
}

function afficherMsgBandeau(texte, isError = false) {
  bandeauMsg.style.color = isError ? '#DC2626' : 'var(--exode-water-dark)';
  bandeauMsg.innerText = texte;
  clearTimeout(bandeauMsgTimer);
  bandeauMsgTimer = setTimeout(() => { bandeauMsg.innerText = ''; }, 3000);
}

function sauvegarderBandeau(nextActif, nextTexte, nextMessages, feedback) {
  const payload = {
    actif: Boolean(nextActif && nextTexte),
    texte: nextTexte,
    messages: nextMessages,
    agent: currentAgent
  };
  const appliquerEnLocal = () => {
    bandeauState = { actif: payload.actif, texte: payload.texte, messages: payload.messages };
    toggleBandeau.checked = payload.actif && Boolean(payload.texte);
    majBadgeBandeau(payload.actif, payload.texte);
    renderBandeauList();
    ecrireCache('bandeau', { actif: payload.actif, texte: payload.texte, messages: payload.messages });
    if (feedback) afficherMsgBandeau(feedback + ' — sera synchronisé');
    majBandeau();
  };

  if (!navigator.onLine || !estConnecte()) {
    appliquerEnLocal();
    ajouterOperation({ type: 'bandeau', payload });
    return;
  }

  set(bandeauRef, payload)
    .then(() => {
      document.getElementById('dash-err').innerText = '';
      if (feedback) afficherMsgBandeau(feedback);
    })
    .catch((error) => {
      if (error && error.code === 'PERMISSION_DENIED') {
        document.getElementById('dash-err').innerText = "Accès refusé pour modifier le bandeau (vérifiez les règles Firebase).";
        return;
      }
      appliquerEnLocal();
      ajouterOperation({ type: 'bandeau', payload });
    });
}

function renderBandeauList() {
  bandeauListEl.innerHTML = '';
  bandeauState.messages.forEach((msgText, idx) => {
    const row = document.createElement('div');
    const isSelected = msgText === bandeauState.texte;
    row.className = 'bandeau-item' + (isSelected ? ' active' : '');
    row.title = msgText;

    const radio = document.createElement('span');
    radio.className = 'bandeau-radio';

    const textSpan = document.createElement('span');
    textSpan.className = 'bandeau-item-text';
    textSpan.textContent = msgText;

    const delBtn = document.createElement('button');
    delBtn.type = 'button';
    delBtn.className = 'bandeau-item-del';
    delBtn.title = 'Supprimer ce message';
    delBtn.textContent = '×';
    delBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      const nextMessages = bandeauState.messages.filter((_, i) => i !== idx);
      const wasActiveText = msgText === bandeauState.texte;
      const nextTexte = wasActiveText ? (nextMessages[0] || '') : bandeauState.texte;
      const nextActif = wasActiveText && !nextTexte ? false : bandeauState.actif;
      sauvegarderBandeau(nextActif, nextTexte, nextMessages, 'Message supprimé.');
    });

    row.addEventListener('click', () => {
      const feedback = bandeauState.actif
        ? 'Message basculé en direct !'
        : 'Message sélectionné (activez l\'interrupteur pour afficher).';
      sauvegarderBandeau(bandeauState.actif, msgText, bandeauState.messages, feedback);
    });

    row.appendChild(radio);
    row.appendChild(textSpan);
    row.appendChild(delBtn);
    bandeauListEl.appendChild(row);
  });
}

function appliquerBandeauDashboard(data) {
  data = data || {};
  const actif = Boolean(data.actif);
  const texte = typeof data.texte === 'string' ? data.texte.trim() : '';
  const messages = Array.isArray(data.messages)
    ? data.messages.filter(m => typeof m === 'string' && m.trim()).map(m => m.trim())
    : [...DEFAULT_BANDEAU_MESSAGES];

  if (texte && !messages.includes(texte)) {
    messages.unshift(texte);
  }

  bandeauState = { actif, texte, messages };
  toggleBandeau.checked = actif && Boolean(texte);
  majBadgeBandeau(actif, texte);
  renderBandeauList();
}

onValue(bandeauRef, (snapshot) => {
  const data = snapshot.val() || {};
  if (snapshot.exists()) ecrireCache('bandeau', {
    actif: Boolean(data.actif),
    texte: typeof data.texte === 'string' ? data.texte : '',
    messages: Array.isArray(data.messages) ? data.messages : []
  });
  appliquerBandeauDashboard(data);
});

document.getElementById('btnSaveBandeau').addEventListener('click', () => {
  const texte = inputBandeau.value.trim();
  if (!texte) {
    inputBandeau.focus();
    afficherMsgBandeau("Saisissez un message à publier.", true);
    return;
  }
  const nextMessages = bandeauState.messages.includes(texte)
    ? bandeauState.messages
    : [texte, ...bandeauState.messages];
  inputBandeau.value = '';
  sauvegarderBandeau(true, texte, nextMessages, 'Message ajouté et affiché en direct !');
});

inputBandeau.addEventListener('keyup', (e) => {
  if (e.key === 'Enter') document.getElementById('btnSaveBandeau').click();
});

toggleBandeau.addEventListener('change', () => {
  if (toggleBandeau.checked) {
    const targetText = bandeauState.texte || bandeauState.messages[0] || inputBandeau.value.trim();
    if (!targetText) {
      toggleBandeau.checked = false;
      inputBandeau.focus();
      afficherMsgBandeau("Ajoutez d'abord un message à afficher.", true);
      return;
    }
    const nextMessages = bandeauState.messages.includes(targetText)
      ? bandeauState.messages
      : [targetText, ...bandeauState.messages];
    sauvegarderBandeau(true, targetText, nextMessages, 'Bandeau activé sur l\'écran !');
  } else {
    sauvegarderBandeau(false, bandeauState.texte, bandeauState.messages, 'Bandeau masqué sur l\'écran.');
  }
});

/* --- FILTRES KANBAN MOBILE --- */
let activeMobileFilter = 'all';
const mobileTabs = document.querySelectorAll('#mobileColTabs .mobile-tab');
function appliquerFiltreMobile() {
  document.querySelectorAll('.board-col[data-col]').forEach(col => {
    const show = activeMobileFilter === 'all' || col.dataset.col === activeMobileFilter;
    col.classList.toggle('mobile-hidden', !show);
  });
}
mobileTabs.forEach(tab => {
  tab.addEventListener('click', () => {
    activeMobileFilter = tab.dataset.filter;
    mobileTabs.forEach(t => t.classList.toggle('active', t === tab));
    appliquerFiltreMobile();
  });
});

/* --- PWA INSTALLATION & SERVICE WORKER --- */
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  });
}

let deferredInstallPrompt = null;
const btnInstallerApp = document.getElementById('btnInstallerApp');
const btnInstallerLogin = document.getElementById('btnInstallerLogin');

window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  deferredInstallPrompt = e;
  btnInstallerApp.classList.add('visible');
  btnInstallerLogin.classList.add('visible');
});

window.addEventListener('appinstalled', () => {
  deferredInstallPrompt = null;
  btnInstallerApp.classList.remove('visible');
  btnInstallerLogin.classList.remove('visible');
});

async function lancerInstallationPWA() {
  if (!deferredInstallPrompt) return;
  deferredInstallPrompt.prompt();
  await deferredInstallPrompt.userChoice;
  deferredInstallPrompt = null;
  btnInstallerApp.classList.remove('visible');
  btnInstallerLogin.classList.remove('visible');
}

btnInstallerApp.addEventListener('click', lancerInstallationPWA);
btnInstallerLogin.addEventListener('click', lancerInstallationPWA);

/* --- FORMAT HEURE DE MISE À JOUR --- */
function formaterHeureMaj(timestamp) {
  if (!timestamp || isNaN(Number(timestamp))) return 'Mis à jour récemment';
  const d = new Date(Number(timestamp));
  const h = d.getHours();
  const min = String(d.getMinutes()).padStart(2, '0');
  return `Mis à jour à ${h}h${min}min`;
}

/* --- GESTION DES COMMANDES KANBAN --- */
function renderCommandes() {
  const numsEnAttente = new Set(
    lireFileAttente().filter((op) => op.type === 'etat').map((op) => String(op.num))
  );
  const colNon = document.getElementById('col-non');
  const colPrep = document.getElementById('col-prep');
  const colPrete = document.getElementById('col-prete');
  colNon.innerHTML = '';
  colPrep.innerHTML = '';
  colPrete.innerHTML = '';

  let cNon = 0, cPrep = 0, cPrete = 0;

  Object.keys(commandesCache).forEach(num => {
    const cmd = commandesCache[num];
    const card = document.createElement('div');
    card.className = 'cmd-card';
    card.innerHTML = `
      <div class="card-top">
        <div>
          <div class="cmd-num">#${num}</div>
          <div class="cmd-meta">${formaterHeureMaj(cmd.updatedAt)}</div>
          ${numsEnAttente.has(String(num)) ? '<span class="cmd-pending">en attente</span>' : ''}
        </div>
        <button class="btn-remove" data-num="${num}" title="Retirer du panneau">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">
            <path d="M3 6h18"></path><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"></path><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"></path>
          </svg>
          Retirer
        </button>
      </div>
      <div class="card-actions">
        ${cmd.etat !== 'Non traitée' ? `<button class="btn-step step-non" data-num="${num}" data-etat="Non traitée">Non traitée</button>` : ''}
        ${cmd.etat !== 'En préparation' ? `<button class="btn-step step-prep" data-num="${num}" data-etat="En préparation">En préparation</button>` : ''}
        ${cmd.etat !== 'Prête' ? `<button class="btn-step step-prete" data-num="${num}" data-etat="Prête">Prête</button>` : ''}
      </div>
    `;

    card.querySelector('.btn-remove').addEventListener('click', () => retirerDuPanneau(num));
    card.querySelectorAll('.btn-step').forEach(btn => {
      btn.addEventListener('click', () => changerEtat(btn.dataset.num, btn.dataset.etat));
    });

    if (cmd.etat === 'Non traitée') { colNon.appendChild(card); cNon++; }
    else if (cmd.etat === 'En préparation') { colPrep.appendChild(card); cPrep++; }
    else if (cmd.etat === 'Prête') { colPrete.appendChild(card); cPrete++; }
  });

  if (cNon === 0) colNon.innerHTML = '<div class="col-empty">Aucune commande en attente</div>';
  if (cPrep === 0) colPrep.innerHTML = '<div class="col-empty">Aucune commande en préparation</div>';
  if (cPrete === 0) colPrete.innerHTML = '<div class="col-empty">Aucune commande prête</div>';

  document.getElementById('count-non').innerText = cNon;
  document.getElementById('count-prep').innerText = cPrep;
  document.getElementById('count-prete').innerText = cPrete;
  document.getElementById('tab-count-non').innerText = cNon;
  document.getElementById('tab-count-prep').innerText = cPrep;
  document.getElementById('tab-count-prete').innerText = cPrete;
  appliquerFiltreMobile();
  actualiserPreviewAttente();
}

/* --- MODE HORS LIGNE : dernier état connu --- */
const cacheCommandes = lireCache('commandes');
if (cacheCommandes && typeof cacheCommandes === 'object' && Object.keys(cacheCommandes).length) {
  commandesCache = cacheCommandes;
  renderCommandes();
}

const cacheTemps = lireCache('temps');
if (typeof cacheTemps === 'number' && cacheTemps > 0) {
  tempsParCommande = cacheTemps;
  document.getElementById('inputTempsPrep').value = tempsParCommande;
  actualiserPreviewAttente();
}

const cacheBandeau = lireCache('bandeau');
if (cacheBandeau) appliquerBandeauDashboard(cacheBandeau);

initEtatConnexion(db, { surConnexion: rejouerFileAttente });

onValue(commandesRef, (snapshot) => {
  commandesCache = snapshot.val() || {};
  if (snapshot.exists()) ecrireCache('commandes', commandesCache);
  renderCommandes();
});

function ajouterCommande() {
  const inputNum = document.getElementById('numCmd');
  const num = inputNum.value.trim();
  const etat = document.getElementById('etatCmd').value;
  if (!num) return;
  changerEtat(num, etat);
  inputNum.value = '';
}

document.getElementById('btnAjouter').addEventListener('click', ajouterCommande);
document.getElementById('numCmd').addEventListener('keyup', (e) => { if (e.key === 'Enter') ajouterCommande(); });

function appliquerLocalement(num, payload) {
  if (payload) {
    commandesCache[num] = payload;
  } else {
    delete commandesCache[num];
  }
  ecrireCache('commandes', commandesCache);
  renderCommandes();
  majBandeau();
}

function changerEtat(num, etat) {
  const payload = { etat, agent: currentAgent, updatedAt: Date.now() };

  if (!navigator.onLine || !estConnecte()) {
    appliquerLocalement(num, payload);
    ajouterOperation({ type: 'etat', num, payload });
    majBandeau();
    return;
  }

  set(ref(db, 'commandes/' + num), payload)
    .then(() => { document.getElementById('dash-err').innerText = ''; })
    .catch((error) => {
      if (error && error.code === 'PERMISSION_DENIED') {
        document.getElementById('dash-err').innerText = "Accès refusé : votre clé d'agent n'est pas reconnue.";
        return;
      }
      appliquerLocalement(num, payload);
      ajouterOperation({ type: 'etat', num, payload });
      majBandeau();
    });
}

function retirerDuPanneau(num) {
  if (!navigator.onLine || !estConnecte()) {
    appliquerLocalement(num, null);
    ajouterOperation({ type: 'retirer', num });
    majBandeau();
    return;
  }

  remove(ref(db, 'commandes/' + num))
    .then(() => { document.getElementById('dash-err').innerText = ''; })
    .catch((error) => {
      if (error && error.code === 'PERMISSION_DENIED') {
        document.getElementById('dash-err').innerText = "Accès refusé : impossible de retirer cette commande.";
        return;
      }
      appliquerLocalement(num, null);
      ajouterOperation({ type: 'retirer', num });
      majBandeau();
    });
}

/* --- Rejeu des actions faites hors ligne --- */
async function rejouerFileAttente() {
  if (!navigator.onLine) return;
  const ops = lireFileAttente();
  if (!ops.length) return;

  for (const op of ops) {
    try {
      if (op.type === 'etat') {
        await set(ref(db, 'commandes/' + op.num), op.payload);
      } else if (op.type === 'retirer') {
        await remove(ref(db, 'commandes/' + op.num));
      } else if (op.type === 'bandeau') {
        await set(bandeauRef, op.payload);
      }
      retirerOperation(op.id);
      majBandeau();
    } catch (error) {
      if (error && error.code === 'PERMISSION_DENIED') {
        // Action refusée par les règles : inutile de la garder
        retirerOperation(op.id);
        majBandeau();
        continue;
      }
      // Réseau encore instable : on garde le reste pour le prochain essai
      break;
    }
  }
}

window.addEventListener('online', rejouerFileAttente);
rejouerFileAttente();
