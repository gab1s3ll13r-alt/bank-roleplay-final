import './style.css';

import { initializeApp } from "firebase/app";
import { getAuth, onAuthStateChanged, signInWithEmailAndPassword, createUserWithEmailAndPassword, signOut } from "firebase/auth";
import { getDatabase, ref, onValue, set, get, runTransaction, push, serverTimestamp, query, limitToLast, orderByChild } from "firebase/database";

document.querySelector('#root').innerHTML = `
    <div id="loading-screen" class="container"><p>Chargement...</p></div>
    
    <div id="selection-screen" class="container hidden">
        <h1>Bienvenue</h1>
        <button id="goto-user-login-btn">Accès Compte</button>
        <p style="margin:15px 0;">ou</p>
        <button id="goto-tpe-login-btn" class="secondary">Accès TPE</button>
        <hr style="margin: 20px 0; border: 0; border-top: 1px solid #dddfe2;">
        <button id="goto-bank-login-btn" class="secondary">Accès Banque</button>
    </div>

    <div id="user-login-screen" class="container hidden"><button id="back-to-selection-from-user-btn" style="width:auto;margin-bottom:20px;">← Retour</button><h2 id="login-title">Accès Compte</h2><input type="email" id="email" placeholder="Email"><input type="password" id="password" placeholder="Mot de passe"><button id="login-btn">Se connecter / S'inscrire</button><p id="error-message" class="error"></p></div>
    <div id="tpe-login-screen" class="container hidden"><button id="back-to-selection-from-tpe-btn" style="width:auto;margin-bottom:20px;">← Retour</button><h2>Accès TPE</h2><input type="text" id="tpe-id" placeholder="ID du terminal (ex: gabin)"><button id="tpe-login-btn">Connexion TPE</button><p id="tpe-login-error" class="error"></p></div>
    <div id="user-app-screen" class="container hidden" style="max-width:500px;">
        <div class="header"><h2>Mon Compte</h2><button id="logout-btn">Déconnexion</button></div>
        <div class="card"><div class="balance"><h3>Solde</h3><h1 id="solde">--</h1></div><p>UID: <code id="user-uid">...</code></p></div>
        <div class="card"><h3>Virement</h3><input type="text" id="transfer-recipient-uid" placeholder="UID du destinataire"><input type="number" id="transfer-amount" placeholder="Montant"><button id="transfer-btn">Envoyer</button><p id="transfer-status"></p></div>
        <button id="goto-admin-btn" class="danger hidden">Accès Banque</button>
    </div>
    <div id="tpe-app-screen" class="container hidden">
         <div class="header"><h2 id="tpe-app-title">TPE : ...</h2><button id="tpe-logout-btn">Quitter</button></div>
        <div id="tpe-ui-card">
            <div id="tpe-amount-step"><h3>Montant</h3><div id="tpe-display">0</div><div class="numpad"><button>1</button><button>2</button><button>3</button><button>4</button><button>5</button><button>6</button><button>7</button><button>8</button><button>9</button><button class="action">C</button><button>0</button><button>.</button></div><button id="tpe-validate-amount-btn">Valider</button></div>
            <div id="tpe-customer-step" class="hidden"><button id="tpe-back-to-amount-btn" style="width:auto;margin-bottom:15px;">← Retour</button><h3>Débiter le client</h3><p>Montant : <strong id="tpe-confirm-amount">0.00</strong>€</p><input type="text" id="tpe-customer-uid" placeholder="UID du client"><button id="tpe-charge-btn">Confirmer le débit</button><p id="tpe-charge-status"></p></div>
        </div>
    </div>
    <div id="admin-screen" class="container hidden" style="max-width: 800px;">
        <div class="header"><h2>Panneau Banque</h2><button id="admin-logout-btn">Déconnexion</button></div>
        <div class="card">
            <h3>Radar des Comptes</h3>
            <ul id="accounts-list"><p>Chargement...</p></ul>
        </div>
        <div class="card">
            <h3>Dernières Transactions</h3>
            <ul id="transactions-list" style="font-size: 12px; max-height: 250px; overflow-y: auto; padding-left: 0; list-style: none;"><p>Chargement...</p></ul>
        </div>
        <div class="card">
            <h3>Contrôle des soldes</h3>
            <input type="text" id="admin-target-uid" placeholder="UID de l'utilisateur"><input type="number" id="admin-amount" placeholder="Montant">
            <div style="display:flex;gap:10px;margin-top:10px;">
                <button id="admin-add-btn" style="background-color:#42b72a;">+ Ajouter</button>
                <button id="admin-remove-btn" class="danger">- Retirer</button>
            </div><p id="admin-status"></p>
        </div>
    </div>
`;

function initializeAppLogic() {
    const firebaseConfig = {
        apiKey: "AIzaSyCy1Vx8KZnZioFrDITQdp6zvILyr0Joj3U",
        authDomain: "banque-roleplay.firebaseapp.com",
        databaseURL: "https://banque-roleplay-default-rtdb.europe-west1.firebasedatabase.app",
        projectId: "banque-roleplay"
    };

    const app = initializeApp(firebaseConfig);
    const auth = getAuth(app);
    const db = getDatabase(app);

    const screens = { loading: document.getElementById('loading-screen'), selection: document.getElementById('selection-screen'), userLogin: document.getElementById('user-login-screen'), tpeLogin: document.getElementById('tpe-login-screen'), userApp: document.getElementById('user-app-screen'), tpeApp: document.getElementById('tpe-app-screen'), admin: document.getElementById('admin-screen') };
    let loginMode = 'user';
    let currentUser = null;
    let tpeSession = null, tpeAmountString = '0';
    const [tpeDisplay, tpeAmountStep, tpeCustomerStep] = [document.getElementById('tpe-display'), document.getElementById('tpe-amount-step'), document.getElementById('tpe-customer-step')];
    const loginTitle = document.getElementById('login-title');

    const showScreen = name => {
        Object.values(screens).forEach(s => s.classList.add('hidden'));
        if(screens[name]) screens[name].classList.remove('hidden');
    }
    
    const logTransaction = (type, amount, from, to) => {
        push(ref(db, 'transactions'), { type, amount, from, to, timestamp: serverTimestamp() });
    };

    document.getElementById('goto-user-login-btn').addEventListener('click', () => {
        loginMode = 'user';
        loginTitle.textContent = 'Accès Compte';
        showScreen('userLogin');
    });
    document.getElementById('goto-bank-login-btn').addEventListener('click', () => {
        loginMode = 'bank';
        loginTitle.textContent = 'Accès Banque';
        showScreen('userLogin');
    });
    
    document.getElementById('goto-tpe-login-btn').addEventListener('click', () => showScreen('tpeLogin'));
    document.getElementById('back-to-selection-from-user-btn').addEventListener('click', () => showScreen('selection'));
    document.getElementById('back-to-selection-from-tpe-btn').addEventListener('click', () => showScreen('selection'));
    document.getElementById('goto-admin-btn').addEventListener('click', () => { showScreen('admin'); loadAllAccounts(); loadTransactions(); });
    document.getElementById('admin-logout-btn').addEventListener('click', () => signOut(auth));
    document.getElementById('logout-btn').addEventListener('click', () => signOut(auth));
    document.getElementById('tpe-logout-btn').addEventListener('click', () => { tpeSession = null; showScreen('selection'); });

    onAuthStateChanged(auth, async user => {
        currentUser = user;
        screens.loading.classList.remove('hidden');
        
        if (user) {
            const adminSnap = await get(ref(db, `admins/${user.uid}`));
            const isAdmin = adminSnap.exists();

            if (loginMode === 'bank') {
                if (isAdmin) {
                    showScreen('admin');
                    loadAllAccounts();
                    loadTransactions();
                } else {
                    alert("Accès Banque non autorisé.");
                    signOut(auth);
                }
            } else { // mode 'user'
                showScreen('userApp');
                document.getElementById('user-uid').textContent = user.uid;
                onValue(ref(db, `comptes/${user.uid}`), snap => {
                    if (snap.exists()) {
                        document.getElementById('solde').textContent = (snap.val().solde || 0).toFixed(2);
                    } else {
                        set(ref(db, `comptes/${user.uid}`), { proprietaire: user.email, solde: 100 });
                    }
                });
                document.getElementById('goto-admin-btn').classList.toggle('hidden', !isAdmin);
            }
        } else {
            showScreen('selection');
            document.getElementById('goto-admin-btn').classList.add('hidden');
        }
        screens.loading.classList.add('hidden');
    });

    document.getElementById('login-btn').addEventListener('click', () => {
        const [email, pass, err, btn] = [document.getElementById('email').value, document.getElementById('password').value, document.getElementById('error-message'), document.getElementById('login-btn')];
        if (!email || !pass) { err.textContent = "Champs requis."; return; }
        err.textContent = ''; btn.disabled = true; btn.textContent = "Vérification...";
        
        signInWithEmailAndPassword(auth, email, pass)
            .catch(e => {
                if (loginMode === 'user' && (e.code === 'auth/user-not-found' || e.code === 'auth/wrong-password' || e.code === 'auth/invalid-credential')) {
                    return createUserWithEmailAndPassword(auth, email, pass);
                }
                return Promise.reject(e);
            })
            .catch(e => err.textContent = "Erreur: " + e.message)
            .finally(() => { btn.disabled = false; btn.textContent = loginMode === 'user' ? "Se connecter / S'inscrire" : "Se connecter"; });
    });

    document.getElementById('tpe-login-btn').addEventListener('click', async () => {
        const tpeId = document.getElementById('tpe-id').value.trim().toLowerCase();
        const errorP = document.getElementById('tpe-login-error');
        if (!tpeId) { errorP.textContent = "ID du terminal requis."; return; }
        errorP.textContent = "Vérification...";
        try {
            const snap = await get(ref(db, `tpe_devices/${tpeId}`));
            if (snap.exists()) {
                tpeSession = { tpeId, linkedAccountUID: snap.val().linkedAccountUID };
                document.getElementById('tpe-app-title').textContent = `TPE : ${tpeId}`;
                errorP.textContent = "";
                showScreen('tpeApp');
            } else {
                errorP.textContent = `Terminal "${tpeId}" introuvable.`;
            }
        } catch (error) {
            console.error("Erreur de connexion TPE:", error);
            if (error.code === 'PERMISSION_DENIED') {
                errorP.textContent = "Accès refusé. Avez-vous bien publié les nouvelles règles de sécurité dans la console Firebase ?";
            } else {
                errorP.textContent = "Une erreur est survenue: " + error.message;
            }
        }
    });

    document.getElementById('tpe-charge-btn').addEventListener('click', async e => {
        const customerUid = document.getElementById('tpe-customer-uid').value.trim();
        const amount = parseFloat(tpeAmountString);
        const statusP = document.getElementById('tpe-charge-status');
        if (!customerUid || amount <= 0) { statusP.textContent = "Données invalides."; return; }
        if (customerUid === tpeSession.linkedAccountUID) { statusP.textContent = "Virement à soi-même interdit."; return; }
        
        const btn = e.target; btn.disabled = true; statusP.textContent = "Vérification...";
        const customerRef = ref(db, `comptes/${customerUid}`);
        const businessRef = ref(db, `comptes/${tpeSession.linkedAccountUID}`);
        const customerSnap = await get(customerRef);

        if (!customerSnap.exists()) { statusP.textContent = "Client introuvable."; btn.disabled = false; return; }
        
        runTransaction(customerRef, data => {
            if (data && data.solde - amount >= -10) { data.solde -= amount; return data; }
            return;
        }, (error, committed) => {
            if (committed) {
                runTransaction(businessRef, data => (data ? (data.solde += amount, data) : data));
                logTransaction('paiement tpe', amount, customerUid, `tpe:${tpeSession.tpeId}`);
                statusP.textContent = `Paiement de ${amount.toFixed(2)}€ réussi !`;
                setTimeout(() => {
                     tpeCustomerStep.classList.add('hidden'); tpeAmountStep.classList.remove('hidden');
                     tpeDisplay.textContent = '0'; tpeAmountString = '0'; statusP.textContent = '';
                     document.getElementById('tpe-customer-uid').value = '';
                     btn.disabled = false;
                }, 2000);
            } else { statusP.textContent = "Solde du client insuffisant."; btn.disabled = false; }
        });
    });
    
    document.getElementById('transfer-btn').addEventListener('click', async () => {
        const [recipientUid, amount, statusP, payerUid] = [document.getElementById('transfer-recipient-uid').value.trim(), parseFloat(document.getElementById('transfer-amount').value), document.getElementById('transfer-status'), currentUser.uid];
        if (!recipientUid || !amount || amount <= 0 || recipientUid === payerUid) { statusP.textContent = "Données invalides."; return; }
        
        const payerRef = ref(db, `comptes/${payerUid}`);
        const recipientRef = ref(db, `comptes/${recipientUid}`);
        const recipientSnap = await get(recipientRef);
        if (!recipientSnap.exists()) { statusP.textContent = "Destinataire introuvable."; return; }

        runTransaction(payerRef, data => {
            if (data && data.solde - amount >= -10) { data.solde -= amount; return data; }
            return;
        }, (error, committed) => {
            if (committed) {
                runTransaction(recipientRef, data => (data ? (data.solde += amount, data) : data));
                logTransaction('virement', amount, payerUid, recipientUid);
                statusP.textContent = `Virement de ${amount.toFixed(2)}€ réussi !`;
            } else { statusP.textContent = "Solde insuffisant (découvert max -10€)."; }
        });
    });

    const loadAllAccounts = () => {
        const list = document.getElementById('accounts-list');
        onValue(ref(db, 'comptes'), snap => {
            list.innerHTML = '';
            if (!snap.exists()) { list.innerHTML = '<p>Aucun compte trouvé.</p>'; return; }
            snap.forEach(childSnap => {
                const li = document.createElement('li');
                li.innerHTML = `<span>${childSnap.val().proprietaire}<br><code>${childSnap.key}</code></span><span class="solde">${(childSnap.val().solde || 0).toFixed(2)} €</span>`;
                list.appendChild(li);
            });
        }, () => list.innerHTML = '<p class="error">Accès refusé.</p>');
    };
    
    const loadTransactions = () => {
        const list = document.getElementById('transactions-list');
        const transactionsQuery = query(ref(db, 'transactions'), orderByChild('timestamp'), limitToLast(50));
        onValue(transactionsQuery, snap => {
            list.innerHTML = '';
            if (!snap.exists()) { list.innerHTML = '<p>Aucune transaction récente.</p>'; return; }
            const transactions = [];
            snap.forEach(childSnap => transactions.push(childSnap.val()));
            transactions.reverse().forEach(tx => {
                const li = document.createElement('li');
                li.style.cssText = 'padding: 8px 0; border-bottom: 1px solid #eee;';
                li.innerHTML = `<b>${tx.type.toUpperCase()}</b>: ${tx.amount.toFixed(2)}€<br><small style="word-break: break-all;">${tx.from} → ${tx.to}<br>${new Date(tx.timestamp).toLocaleString('fr-FR')}</small>`;
                list.appendChild(li);
            });
        }, () => list.innerHTML = '<p class="error">Impossible de charger les transactions.</p>');
    };

    const handleAdminAction = (isAdding) => {
        const [targetUid, amount, statusP] = [document.getElementById('admin-target-uid').value.trim(), parseFloat(document.getElementById('admin-amount').value), document.getElementById('admin-status')];
        if (!targetUid || !amount || amount <= 0) { statusP.textContent = "Champs requis."; return; }
        statusP.textContent = "Opération en cours...";
        runTransaction(ref(db, `comptes/${targetUid}`), data => {
            if (data) { data.solde = isAdding ? data.solde + amount : data.solde - amount; return data; }
            return;
        }, (error, committed) => {
            if (committed) {
                const type = isAdding ? 'credit banque' : 'debit banque';
                logTransaction(type, amount, 'banque', targetUid);
                statusP.textContent = "Action réussie !";
            } else { statusP.textContent = "Action échouée: Utilisateur introuvable."; }
        });
    };
    document.getElementById('admin-add-btn').addEventListener('click', () => handleAdminAction(true));
    document.getElementById('admin-remove-btn').addEventListener('click', () => handleAdminAction(false));
    
    // --- Initialisation TPE NumPad (placé ici pour la clarté)
    document.querySelector('#tpe-amount-step .numpad').addEventListener('click', e => {
        if (e.target.tagName !== 'BUTTON') return;
        const key = e.target.textContent;
        if (key === 'C') tpeAmountString = '0';
        else if (tpeAmountString === '0' && key !== '.') tpeAmountString = key;
        else if (!tpeAmountString.includes('.') || key !== '.') tpeAmountString += key;
        if (tpeAmountString.length > 8) tpeAmountString = tpeAmountString.slice(0, 8);
        tpeDisplay.textContent = tpeAmountString;
    });
    document.getElementById('tpe-validate-amount-btn').addEventListener('click', () => {
        if (parseFloat(tpeAmountString) > 0) {
            document.getElementById('tpe-confirm-amount').textContent = parseFloat(tpeAmountString).toFixed(2);
            tpeAmountStep.classList.add('hidden'); tpeCustomerStep.classList.remove('hidden');
        }
    });
    document.getElementById('tpe-back-to-amount-btn').addEventListener('click', () => { tpeCustomerStep.classList.add('hidden'); tpeAmountStep.classList.remove('hidden'); });
}

initializeAppLogic();
