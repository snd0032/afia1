"use strict";
/* Les Serviteurs de la Mosquée Afia 1 — application réelle (Supabase) */
const API = window.AFIA_API || "https://ighryjxofqwpzhgspxod.supabase.co";
const KEY = window.AFIA_KEY || "sb_publishable_o3OvSry9pkHCVGQ_rz6e3A_hld3AAVg";
const TK = "afia1-token";

const $ = id => document.getElementById(id);
const F = n => (n < 0 ? "− " : "") + String(Math.abs(Math.round(+n || 0))).replace(/\B(?=(\d{3})+(?!\d))/g, " ") + " F";
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const MOIS = ["janv.","févr.","mars","avr.","mai","juin","juil.","août","sept.","oct.","nov.","déc."];
const MOISL = ["Janvier","Février","Mars","Avril","Mai","Juin","Juillet","Août","Septembre","Octobre","Novembre","Décembre"];
const pad = n => String(n).padStart(2, "0");
const now = new Date();
const TODAY = now.getFullYear() + "-" + pad(now.getMonth() + 1) + "-" + pad(now.getDate());
const YEAR = now.getFullYear(), MONTH = TODAY.slice(0, 7);
const D = iso => { if(!iso) return ""; const s = String(iso).slice(0, 10), [y, m, d] = s.split("-"); return +d + " " + MOIS[+m - 1] + " " + y; };
const mName = k => MOISL[+k.slice(5) - 1] + (k.slice(0, 4) != YEAR ? " " + k.slice(0, 4) : "");
const mLow = k => mName(k).toLowerCase();
const PAY = {wave:"Wave", om:"Orange Money", especes:"Espèces"};
const CASH = {especes:"Espèces", mobile:"Mobile money", banque:"Banque"};
const ROLE = {president:"Président", tresorier:"Trésorier", adjoint:"Trésorier adjoint", social:"Service social", sign:"Signataire"};
const years = () => [YEAR, YEAR - 1];

/* ---------- Appels au serveur ---------- */
async function api(fn, args){
  const r = await fetch(API + "/rest/v1/rpc/" + fn, {method:"POST", headers:{"apikey":KEY, "Content-Type":"application/json"}, body:JSON.stringify(args || {})});
  const t = await r.text(); let j = null; try{ j = t ? JSON.parse(t) : null; }catch(_){}
  if(!r.ok){
    const msg = (j && (j.message || j.hint)) || "Erreur du serveur.";
    if(msg === "SESSION"){ dropSession(); throw new Error("Votre session a expiré. Reconnectez-vous."); }
    throw new Error(msg);
  }
  if(j && j.error) throw new Error(j.error);
  return j;
}
let TOKEN = null; try{ TOKEN = localStorage.getItem(TK); }catch(_){}
let ME = null, PUB = null, MYD = null, MEM = [], STAFF = null, DECL = null, after = null;
function dropSession(){ TOKEN = null; ME = null; MYD = null; MEM = []; STAFF = null; DECL = null; try{ localStorage.removeItem(TK); }catch(_){} }
function setSession(j){ TOKEN = j.token; ME = j.me; try{ localStorage.setItem(TK, TOKEN); }catch(_){} }

const lvl = () => !ME ? 0 : ME.role ? 2 : 1;
const has = (...r) => !!ME && r.includes(ME.role);
const isTres = () => has("tresorier", "adjoint");
const canAdd = () => has("president", "tresorier", "adjoint");

/* ---------- Petits outils ---------- */
function err(id, msg){ const el = $(id); if(!el) return !!msg; el.textContent = msg || ""; el.hidden = !msg; return !!msg; }
function toast(msg, bad){ const t = $("toast"); t.textContent = msg; t.className = bad ? "bad" : ""; t.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => t.hidden = true, 3800); }
const amount = v => { const n = parseInt(String(v).replace(/[^\d]/g, ""), 10); return n > 0 ? n : 0; };
const radio = name => document.querySelector(`input[name="${name}"]:checked`).value;
function getAmt(name, other){ const v = radio(name); return v === "other" ? amount($(other).value) : +v; }
function wireOther(name, box, cb){ document.querySelectorAll(`input[name="${name}"]`).forEach(i => i.addEventListener("change", () => { $(box).hidden = radio(name) !== "other"; if(cb) cb(); })); }
const norm = x => String(x).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
function av(p, size){ const st = `width:${size}px;height:${size}px;font-size:${Math.round(size * .36)}px`; return p && p.photo ? `<img class="av" style="${st}" src="${esc(p.photo)}" alt="Photo de ${esc(p.name)}">` : `<span class="av" style="${st}" aria-hidden="true">${esc(String(p && p.name || "?").replace(/^Imam /, "").split(" ").map(w => w[0]).slice(0, 2).join(""))}</span>`; }
function readPhoto(input, max){
  return new Promise(res => {
    const f = input && input.files && input.files[0]; if(!f) return res(null);
    const img = new Image(), url = URL.createObjectURL(f);
    img.onload = () => { const s = Math.min(1, (max || 640) / Math.max(img.width, img.height)); const c = document.createElement("canvas"); c.width = Math.round(img.width * s); c.height = Math.round(img.height * s); c.getContext("2d").drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(url); try{ res(c.toDataURL("image/jpeg", .62)); }catch(_){ res(null); } };
    img.onerror = () => { URL.revokeObjectURL(url); res(null); };
    img.src = url;
  });
}
async function busy(form, fn){ form && form.classList.add("loading"); try{ return await fn(); } finally { form && form.classList.remove("loading"); } }
function openModal(html){ $("sheet").innerHTML = html; $("modal").classList.add("on"); const b = $("sheet").querySelector("button"); if(b) b.focus(); }
function closeModal(){ $("modal").classList.remove("on"); }
$("modal").addEventListener("click", e => { if(e.target.id === "modal" || e.target.closest("[data-close]")) closeModal(); });
document.addEventListener("keydown", e => { if(e.key === "Escape") closeModal(); });
function qr(el, text, size){ if(!el) return; el.innerHTML = ""; try{ new QRCode(el, {text, width:size, height:size, colorDark:"#063523", colorLight:"#ffffff", correctLevel:QRCode.CorrectLevel.M}); }catch(_){ el.textContent = text; } }
const yearOpts = (sel, val) => { sel.innerHTML = years().map(y => `<option value="${y}">${y}</option>`).join(""); sel.value = val || YEAR; };
const waLink = (phone, text) => { let d = String(phone || "").replace(/\D/g, ""); if(d.length === 9) d = "221" + d; return "https://wa.me/" + d + "?text=" + encodeURIComponent(text); };
function actMessage(name, phone, code){
  return `Salam ${name}. Voici votre accès à l'application de la Mosquée Afia 1 : ${location.origin}/#connexion\n\nChoisissez « Première connexion », puis tapez votre numéro de téléphone et ce code d'activation : ${code}\n\nVous choisirez ensuite votre code personnel. Ne le communiquez à personne.`;
}
function actModal(title, name, phone, code, extra){
  openModal(`<div class="okmark" aria-hidden="true">✓</div><h3 id="mTitle">${esc(title)}</h3>${extra || ""}
    <p class="lead">Code d'activation de <b>${esc(name)}</b>, valable 30 jours :</p><div class="code">${esc(code)}</div>
    <p class="lead" style="font-size:.86rem">Il ne s'affiche qu'une seule fois. Transmettez-le maintenant, de vive voix ou par WhatsApp.</p>
    <div class="row" style="justify-content:center"><a class="btn btn-wa" target="_blank" rel="noopener" href="${waLink(phone, actMessage(name, phone, code))}">Envoyer par WhatsApp</a><button class="btn-ghost" type="button" data-close>Fermer</button></div>`);
}

/* ---------- Chargement des données ---------- */
let trYear = YEAR;
async function loadPublic(){ PUB = await api("public_data", {p_year: trYear}); }
async function loadMine(){
  if(!TOKEN) return;
  try{
    MYD = await api("my_data", {tok: TOKEN}); ME = MYD.me;
    MEM = await api("members", {tok: TOKEN, p_year: YEAR});
    STAFF = ME.role ? await api("staff_data", {tok: TOKEN}) : null;
    DECL = isTres() ? await api("pending_decl", {tok: TOKEN}) : null;
  }catch(e){ if(!TOKEN){ ME = null; } else throw e; }
}
async function refresh(){
  try{ await Promise.all([loadPublic(), loadMine()]); }catch(e){ toast(e.message, true); }
  render(); route();
}

/* ---------- Navigation ---------- */
const ACCESS = {setup:0, accueil:0, transparence:0, connexion:0, espace:1, cotiser:1, membres:1, taches:2, decl:2, pourmembre:2, ajout:2, collectes:2, depenses:2, caisses:2, controle:2, materiel:2, affiches:2, journal:2};
let READY = true;
function navItems(){
  const L = lvl(), n = tasks().length, it = [["accueil","Accueil"]];
  if(L === 2) it.push(["taches","À faire" + (n ? " (" + n + ")" : "")]);
  if(L >= 1) it.push(["espace","Ma fiche"], ["cotiser","Déclarer ma cotisation"]);
  it.push(["transparence","Où va l'argent"]);
  if(L >= 1) it.push(["membres","Membres"]);
  if(isTres()){ const nd = DECL ? DECL.pending.length : 0; it.push(["decl","Cotisations à valider" + (nd ? " (" + nd + ")" : "")], ["pourmembre","Cotiser pour un membre"]); }
  if(canAdd()) it.push(["ajout","Ajouter un membre"]);
  if(L === 2) it.push(["depenses","Dépenses"], ["collectes","Collectes"], ["caisses","Caisses et banque"], ["controle","Contrôle du mois"], ["materiel","Dons matériels"], ["affiches","QR codes"], ["journal","Comptes et journal"]);
  it.push(["connexion", L ? "Mon compte" : "Connexion"]);
  return it;
}
function current(){ const h = location.hash.replace("#", ""); return h in ACCESS ? h : "accueil"; }
function route(){
  let v = READY ? current() : "setup";
  if(v === "setup" && READY) v = "accueil";
  if(ACCESS[v] > lvl()){
    after = v; v = "connexion";
    $("needLogin").hidden = false;
    $("needLogin").textContent = ACCESS[after] === 2 ? "Cette page est réservée aux responsables." : "Cette page est réservée aux membres. Connectez-vous.";
  } else if(v !== "connexion") $("needLogin").hidden = true;
  Object.keys(ACCESS).forEach(n => $("v-" + n).classList.toggle("on", n === v));
  $("nav").innerHTML = READY ? navItems().map(([h, l]) => `<a href="#${h}"${h === v ? ' aria-current="page"' : ""}>${esc(l)}</a>`).join("") : "";
  const cur = $("nav").querySelector("[aria-current]"); if(cur) cur.scrollIntoView({block:"nearest", inline:"center"});
  if(v === "affiches"){ qr($("qr1"), location.origin + "/#transparence", 170); qr($("qr2"), location.origin + "/#cotiser", 170); qr($("qr3"), location.origin + "/#connexion", 170); }
  window.scrollTo(0, 0);
}
function go(h){ if(current() === h) route(); else location.hash = h; }
window.addEventListener("hashchange", route);

/* ---------- Suivi des mois ---------- */
function monthStates(p, y){
  const paid = new Set(p.paid || []), pend = new Set(p.pending || []), out = [];
  for(let m = 1; m <= 12; m++){ const k = y + "-" + pad(m);
    out.push({k, st: paid.has(k) ? "paye" : pend.has(k) ? "attente" : k < (p.joined || "") ? "avant" : k > MONTH ? "avenir" : k === MONTH ? "encours" : "nonpaye"}); }
  return out;
}
const lateCount = p => monthStates(p, YEAR).filter(x => x.st === "nonpaye").length;
const meMember = () => ME && MEM.find(m => m.id === ME.id);
function monthBoxes(el, p, y, cb){
  const was = [...el.querySelectorAll("input:checked")].map(i => i.value);
  el.innerHTML = monthStates(p, y).map(x => { const off = x.st === "paye" || x.st === "attente";
    return `<label><input type="checkbox" value="${x.k}"${off ? " disabled" : ""}${!off && was.includes(x.k) ? " checked" : ""}>${MOISL[+x.k.slice(5) - 1]}<small>${x.st === "paye" ? "payé" : x.st === "attente" ? "en attente" : x.st === "nonpaye" ? "non payé" : x.st === "encours" ? "ce mois" : x.st === "avant" ? "avant l'arrivée" : "à venir"}</small></label>`; }).join("");
  if(cb) cb();
}
const checked = el => [...el.querySelectorAll("input:checked")].map(i => i.value).sort();

/* ---------- Tâches ---------- */
function tasks(){
  const out = []; if(!ME || !ME.role || !STAFF) return out;
  const r = ME.role;
  if(r === "sign") STAFF.expenses.forEach(x => { if(x.status === "attente" && x.ok.length < x.need && !x.by_me && !x.ok_me) out.push({t:`Approuver la dépense ${x.code} : ${x.motif}, ${F(x.amount)}`, h:"depenses"}); });
  if(r === "sign") STAFF.controls.forEach(c => { if(c.status === "attente" && !c.by_me) out.push({t:`Confirmer le contrôle de ${mLow(c.month)}`, h:"controle"}); });
  if(has("president","sign")) STAFF.deposits.forEach(d => { if(d.status === "attente" && !d.by_me && !d.ok_me) out.push({t:`Valider le dépôt à la banque de ${F(d.amount)}`, h:"caisses"}); });
  if(isTres()){
    (DECL ? DECL.pending : []).forEach(e => { if(!e.mine && !e.recorded_by_me) out.push({t:`Vérifier la cotisation déclarée par ${e.name} : ${F(e.amount)}`, h:"decl"}); });
    STAFF.expenses.forEach(x => { if(x.status === "attente" && x.ok.length >= x.need) out.push({t:`Payer la dépense ${x.code} : ${F(x.amount)}`, h:"depenses"}); });
    if(!STAFF.controls.some(c => c.month === MONTH)) out.push({t:`Faire le contrôle de ${mLow(MONTH)}`, h:"controle"});
  }
  STAFF.collectes.forEach(e => { if(e.status === "attente" && !e.by_me && !e.conf_me) out.push({t:`Valider la collecte du ${D(e.day)} : ${F(e.amount)}`, h:"collectes"}); });
  return out;
}

/* ---------- Affichage ---------- */
function render(){
  const p = ME, L = lvl();
  $("whoBox").innerHTML = p ? `${av(p, 34)}<span><b>${esc(p.name.replace(/^Imam /, ""))}</b><small>${p.role ? ROLE[p.role] : "Membre " + esc(p.code)}</small></span>` : `<span><b>Visiteur</b><small>Se connecter</small></span>`;
  if(PUB){
    const pct = Math.min(100, PUB.collected / PUB.goal * 100);
    $("gaugeBar").style.width = pct + "%";
    $("gaugePct").textContent = pct.toLocaleString("fr-FR", {maximumFractionDigits:1}) + " % de l'objectif";
    $("gaugeNow").textContent = F(PUB.collected); $("gaugeGoal").textContent = "Objectif : " + F(PUB.goal);
    $("homeFeed").innerHTML = PUB.feed.length ? PUB.feed.map(f => `<div class="item"><div><span class="who">${esc(f.t)}</span><small>${D(f.d)} · fonds ${esc(f.s)}</small></div><span class="amt num ${f.in ? "in" : "out"}">${f.in ? "+" : "−"} ${F(f.a)}</span></div>`).join("") : `<p class="lead">Aucun mouvement pour l'instant.</p>`;
    renderPublic();
  }
  const nT = tasks().length, me2 = meMember();
  $("hello").textContent = !p ? "Bienvenue. Suivez l'objectif de la collecte et consultez les comptes de la mosquée. Le paiement en ligne arrive bientôt." :
    L === 2 ? `Salam ${p.name}. Vous êtes connecté comme ${ROLE[p.role].toLowerCase()}. ${nT ? nT + " tâche" + (nT > 1 ? "s vous attendent." : " vous attend.") : "Aucune tâche en attente."}` :
    `Salam ${p.name}. ${me2 && lateCount(me2) ? "Vous avez " + lateCount(me2) + " mois à régulariser." : "Pensez à déclarer chaque cotisation versée."}`;
  const B = (h, l, g) => `<a class="btn btn-glow ${g ? "green" : ""} btn-big" href="#${h}">${l}</a>`;
  $("cta").innerHTML = L === 0 ? B("connexion", "Espace membre") + B("transparence", "Je vois où va l'argent", 1) : L === 1 ? B("cotiser", "Je déclare ma cotisation") + B("espace", "Ma fiche", 1) + B("transparence", "Où va l'argent") : B("taches", "Mes tâches" + (nT ? " (" + nT + ")" : "")) + B("cotiser", "Je déclare ma cotisation", 1) + B("transparence", "Où va l'argent");
  // Connexion
  $("logged").hidden = !p; $("fLogin").hidden = !!p || radio("lgMode") !== "login"; $("fAct").hidden = !!p || radio("lgMode") !== "act"; $("loginTabs").hidden = !!p;
  if(p) $("logged").innerHTML = `<div class="row">${av(p, 56)}<div><b>${esc(p.name)}</b><br><span class="lead">${p.role ? ROLE[p.role] + " · " : ""}membre ${esc(p.code)}</span></div></div><div class="row"><a class="btn btn-glow" href="#espace">Ma fiche</a><button class="btn-ghost" type="button" id="logoutBtn">Me déconnecter</button></div>`;
  if(L >= 1){ renderFiche(); renderCot(); renderMembers(); }
  if(L === 2) renderStaff();
}

function renderPublic(){
  const T = PUB;
  $("kpis").innerHTML = `<div class="tile"><span>Entrées ${trYear}</span><b class="num">${F(T.tin)}</b><small>cotisations, dons et collectes validés</small></div><div class="tile"><span>Dépenses payées ${trYear}</span><b class="num">${F(T.tout)}</b><small>approuvées par les signataires</small></div><div class="tile gold"><span>Solde disponible</span><b class="num">${F(T.cash.especes + T.cash.mobile + T.cash.banque)}</b><small>dans les trois caisses</small></div>`;
  const fm = Math.max(1, T.funds.Construction, T.funds.Social);
  $("fundBox").innerHTML = ["Construction", "Social"].map(k => `<div><div class="row between"><span>${k}</span><b class="num">${F(T.funds[k])}</b></div><div class="meter"><i style="width:${Math.max(0, T.funds[k]) / fm * 100}%"></i></div></div>`).join("");
  const cm = Math.max(1, T.cash.especes, T.cash.mobile, T.cash.banque);
  $("cashBox").innerHTML = Object.keys(CASH).map(k => `<div><div class="row between"><span>${CASH[k]}</span><b class="num">${F(T.cash[k])}</b></div><div class="meter g"><i style="width:${Math.max(0, T.cash[k]) / cm * 100}%"></i></div></div>`).join("");
  const M = T.months.filter(r => r.m <= MONTH || trYear < YEAR), bm = Math.max(1, ...M.map(r => Math.max(r.cot + r.don + r.col, r.out)));
  $("monthBars").innerHTML = M.map(r => `<div class="bar"><div class="pair"><i class="in" style="height:${(r.cot + r.don + r.col) / bm * 100}%"></i><i class="out" style="height:${r.out / bm * 100}%"></i></div><span>${MOIS[+r.m.slice(5) - 1].slice(0, 3)}</span></div>`).join("");
  const cell = (k, t, v) => `<td class="r num"><button class="lnk" type="button" data-md="${k}|${t}"${v ? "" : " disabled"}>${F(v)}</button></td>`;
  $("monthRows").innerHTML = M.slice().reverse().map(r => `<tr><td>${MOISL[+r.m.slice(5) - 1]}</td>${cell(r.m, "cot", r.cot)}${cell(r.m, "don", r.don)}${cell(r.m, "col", r.col)}${cell(r.m, "out", r.out)}</tr>`).join("");
  $("ctlPublic").innerHTML = T.controls.length ? T.controls.slice(0, 6).map(ctlRow).join("") : `<p class="lead">Aucun contrôle confirmé pour l'instant.</p>`;
  $("expPublic").innerHTML = T.expenses.length ? T.expenses.map(x => `<div class="item"><div><span class="who">${esc(x.code)} · ${esc(x.motif)}</span><small>Demandée le ${D(x.day)} par ${esc(x.by)} · fonds ${esc(x.fund)} · ${CASH[x.cash].toLowerCase()}</small><small>${x.ok.length ? "Approuvée par " + x.ok.map(esc).join(", ") : "Pas encore approuvée"}${x.status === "payee" ? " · preuve : " + esc(x.proof) : ""}</small></div><div class="stack" style="align-items:flex-end;gap:6px"><span class="amt out num">${F(x.amount)}</span>${pillExp(x)}</div></div>`).join("") : `<p class="lead">Aucune dépense pour l'instant.</p>`;
}
const pillExp = x => x.status === "payee" ? `<span class="pill p-ok">Payée</span>` : x.ok.length >= x.need ? `<span class="pill p-info">Approuvée, à payer</span>` : `<span class="pill p-warn">${x.ok.length} accord${x.ok.length > 1 ? "s" : ""} sur ${x.need}</span>`;
function ctlRow(c){
  const ks = ["especes", "mobile", "banque"], gap = ks.reduce((a, k) => a + ((+c.reel[k] || 0) - (+c.site[k] || 0)), 0), any = ks.some(k => +c.reel[k] !== +c.site[k]);
  return `<div class="item"><div><span class="who">${mName(c.month)}</span><small>Compté par ${esc(c.by)}${c.conf ? " · confirmé par " + esc(c.conf) : ""}</small>${c.note ? `<small>${esc(c.note)}</small>` : ""}</div>${c.status === "attente" ? `<span class="pill p-warn">En attente du signataire</span>` : !any ? `<span class="pill p-ok">Aucun écart</span>` : `<span class="pill p-bad">${gap ? "Écart de " + F(gap) : "Écart entre les caisses"}</span>`}</div>`;
}
const stPill = s => ({attente:`<span class="pill p-info">En attente de validation</span>`, validee:`<span class="pill p-ok">Validée</span>`, rejetee:`<span class="pill p-bad">Rejetée</span>`, annulee:`<span class="pill p-bad">Annulée</span>`})[s] || "";

function renderFiche(){
  const p = ME, m = meMember() || {paid:[], pending:[], joined:p.joined}, cy = +$("calYear").value || YEAR;
  if(!$("calYear").options.length) yearOpts($("calYear"));
  const ms = monthStates(m, cy), lt = lateCount(m);
  $("ficheCard").innerHTML = `<div class="mcard">${av(p, 84)}<div style="flex:1;min-width:0"><small>Les Serviteurs de la Mosquée Afia 1</small><b>${esc(p.name)}</b><span>${esc(p.code)} · membre depuis ${mLow(p.joined)} ${p.joined.slice(0, 4) == YEAR ? YEAR : ""}</span><br><span class="pill ${lt ? "p-bad" : "p-ok"}" style="margin-top:6px">${lt ? lt + " mois de retard" : "À jour"}</span>${p.role ? ` <span class="pill p-gold">${ROLE[p.role]}</span>` : ""}${p.old_member ? ` <span class="pill p-info">Carte payée avant l'application</span>` : ""}</div></div>`;
  const tot = (MYD.entries || []).filter(e => e.kind === "cotisation" && e.status === "validee" && String(e.day).startsWith(YEAR)).reduce((a, e) => a + +e.amount, 0);
  $("ficheKpis").innerHTML = `<div class="tile gold"><span>Total cotisé en ${YEAR}</span><b class="num">${F(tot)}</b></div><div class="tile"><span>Mois payés en ${cy}</span><b class="num">${ms.filter(x => x.st === "paye").length}</b></div><div class="tile"><span>Mois à régulariser</span><b class="num">${lt}</b></div>`;
  $("ficheCal").innerHTML = ms.map(x => `<div class="cell c-${x.st}"><b>${MOISL[+x.k.slice(5) - 1]}</b><span>${{paye:"Payé", attente:"En attente", nonpaye:"Non payé", encours:"À payer ce mois", avenir:"À venir", avant:"Avant l'arrivée"}[x.st]}</span></div>`).join("");
  $("ficheHist").innerHTML = (MYD.entries || []).map(e => `<div class="item"><div><span class="who">${e.kind === "adhesion" ? "Carte de membre" : "Cotisation" + (e.months ? " · " + e.months.map(mLow).join(", ") : "")}</span><small>${D(e.paid || e.day)} · ${PAY[e.method]}${e.by ? " · enregistré par " + esc(e.by) : ""} · réf. ${esc(e.rc)}</small>${e.decided_by ? `<small>${e.status === "rejetee" ? "Rejetée" : "Validée"} par ${esc(e.decided_by)} le ${D(e.decided_at)}</small>` : ""}${e.reason ? `<small>Motif : ${esc(e.reason)}</small>` : ""}${stPill(e.status)}</div><span class="amt num ${e.status === "validee" ? "in" : ""}" ${["rejetee", "annulee"].includes(e.status) ? 'style="text-decoration:line-through"' : ""}>${F(e.amount)}</span></div>`).join("") || `<p class="lead">Aucune opération pour l'instant.</p>`;
}
function renderCot(){
  if(!$("cotYear").options.length){ yearOpts($("cotYear")); $("cotDate").value = TODAY; $("cotDate").max = TODAY; }
  const m = meMember() || {paid:[], pending:[], joined:ME.joined};
  monthBoxes($("cotMonths"), m, +$("cotYear").value, cotTotal);
}
function cotTotal(){ const n = checked($("cotMonths")).length, per = getAmt("cotAmt", "cotOther"); $("cotTotal").textContent = !n ? "Cochez les mois que vous avez payés." : `${n} mois × ${per >= 1000 ? F(per) : "montant à préciser"} = ${per >= 1000 ? F(per * n) : "à préciser"}.`; }

function renderMembers(){
  const full = !!ME.role, q = norm($("memQ").value.trim()), list = MEM.filter(o => !q || norm(o.name).includes(q) || norm(o.code).includes(q));
  $("memLead").textContent = full ? "Vous voyez le suivi complet : retards, téléphones et état d'activation des comptes." : "Le total cotisé par chaque membre cette année. Le détail des retards reste privé.";
  $("memKpis").innerHTML = `<div class="tile"><span>Membres</span><b class="num">${MEM.length}</b><small>dont ${MEM.filter(o => o.role).length} responsables</small></div><div class="tile gold"><span>Cotisations ${YEAR}</span><b class="num">${F(MEM.reduce((a, o) => a + +o.total, 0))}</b></div>` + (full ? `<div class="tile"><span>Comptes activés</span><b class="num">${MEM.filter(o => o.activated).length}</b><small>sur ${MEM.length}</small></div>` : "");
  $("memberList").innerHTML = list.map(o => { const lt = full ? lateCount(o) : 0;
    const msg = `Salam ${o.name}, c'est la Mosquée Afia 1. Il vous reste ${lt} mois de cotisation à régulariser. Vous pouvez la verser au trésorier, puis la déclarer sur l'application. Qu'Allah vous récompense.`;
    return `<div class="item"><div class="row" style="flex-wrap:nowrap;align-items:flex-start">${av(o, 42)}<div><span class="who">${esc(o.name)}</span><small>${esc(o.code)}${o.role ? " · " + ROLE[o.role] : ""}${full ? " · " + esc(o.phone) : ""}${full && !o.activated ? " · compte pas encore activé" : ""}${o.old_member ? " · ancien membre" : ""}</small>${full ? `<span class="pill ${lt ? "p-bad" : "p-ok"}">${lt ? lt + " mois de retard" : "À jour"}</span>` : ""}</div></div>
      <div class="stack" style="align-items:flex-end;gap:6px"><span class="amt num in">${F(o.total)}</span>${full ? `<div class="row" style="justify-content:flex-end">${lt ? `<a class="btn btn-wa" target="_blank" rel="noopener" href="${waLink(o.phone, msg)}">Rappeler</a>` : ""}${isTres() ? `<button class="btn-ghost" type="button" data-cashgo="${o.id}">Cotiser</button>` : ""}${canAdd() && o.id !== ME.id && (!o.role || has("president")) ? `<button class="btn-ghost" type="button" data-act="${o.id}">Code d'activation</button>` : ""}</div>` : ""}</div></div>`; }).join("") || `<p class="lead">Aucun membre trouvé.</p>`;
}

let cashSel = null;
function renderStaff(){
  const S = STAFF, p = ME, tk = tasks();
  $("taskLead").textContent = tk.length ? `${tk.length} action${tk.length > 1 ? "s vous attendent" : " vous attend"}, ${p.name}.` : `Rien à faire pour l'instant, ${p.name}.`;
  $("taskList").innerHTML = tk.map(t => `<a class="card task" href="#${t.h}"><span>${esc(t.t)}</span><b aria-hidden="true">›</b></a>`).join("");
  const RB = {
    president:["Nomme et change les rôles : trésorier, adjoints, service social, signataires","Inscrit les nouveaux membres et donne les codes d'activation","Valide les dépôts à la banque, avec les signataires","Annule une écriture erronée, avec un motif visible"],
    tresorier:["Vérifie et valide ou rejette les cotisations déclarées","Cotise pour les membres sans téléphone : comptée tout de suite, à son nom","Inscrit les membres, paie les dépenses approuvées, dépose à la banque, fait le contrôle du mois","Sa propre cotisation est validée par un adjoint"],
    adjoint:["A les mêmes outils que le trésorier","Valide la cotisation du trésorier lui-même","Ne valide jamais sa propre cotisation"],
    social:["Crée les demandes d'aide sociale","Voit l'identité des personnes aidées","Valide les collectes"],
    sign:["Approuve les dépenses : 2 signataires, 3 à partir de 100 000 F","Valide les collectes, les dépôts à la banque et le contrôle du mois","Ne peut pas approuver sa propre demande, ni payer"]
  };
  $("roleBox").innerHTML = `<p><b>${ROLE[p.role]}</b>, et membre ${esc(p.code)} qui cotise comme tout le monde.</p><ul class="rl">${RB[p.role].map(x => `<li>${x}</li>`).join("")}</ul>`;
  // Cotisations à valider
  if(isTres() && DECL){
    $("declList").innerHTML = DECL.pending.map(e => { const can = !e.mine && !e.recorded_by_me;
      return `<div class="card stack"><div class="row between"><b>${esc(e.name)} · ${esc(e.code)}</b><span class="pill p-info">En attente</span></div>
      <div class="row between"><small style="color:var(--muted)">${e.months.map(mLow).join(", ")} · payé le ${D(e.paid)} · ${PAY[e.method]}${e.by ? " · enregistré par " + esc(e.by) : " · déclaré par le membre"}</small><span class="amt num">${F(e.amount)}</span></div>
      ${can ? `<div class="row"><button class="btn-glow green" type="button" data-dv="${e.id}">Paiement vérifié, je valide</button></div><label for="rj${e.id}">Motif si je rejette<input id="rj${e.id}" placeholder="Ex. Aucun paiement reçu à cette date"></label><p class="note lock" id="rjErr${e.id}" hidden></p><div class="row"><button class="btn-plain" type="button" data-dr="${e.id}">Je rejette</button></div>` : `<p class="note">${e.mine ? "C'est votre propre cotisation : un autre trésorier ou adjoint doit la valider." : "Vous l'avez enregistrée : un autre trésorier ou adjoint doit la valider."}</p>`}</div>`; }).join("") || `<p class="card lead">Aucune déclaration en attente.</p>`;
    $("declDone").innerHTML = DECL.done.map(e => `<div class="item"><div><span class="who">${esc(e.name)} · ${(e.months || []).map(mLow).join(", ")}</span><small>${e.status === "rejetee" ? "Rejetée" : "Validée"} par ${esc(e.by)} le ${D(e.at)}${e.reason ? " · " + esc(e.reason) : ""}</small></div><div class="stack" style="align-items:flex-end;gap:6px"><span class="amt num">${F(e.amount)}</span>${stPill(e.status)}</div></div>`).join("") || `<p class="lead">Aucune décision pour l'instant.</p>`;
    renderCash();
  }
  if(canAdd() && !$("ajJoin").value) $("ajJoin").value = MONTH;
  // Collectes
  $("colList").innerHTML = S.collectes.map(e => { const act = e.status === "validee" ? `<span class="pill p-ok">Validée</span>` : !e.by_me && !e.conf_me ? `<button class="btn-glow green" type="button" data-conf="${e.id}">Je valide le montant</button>` : `<span class="pill p-warn">${e.conf.length} validation${e.conf.length > 1 ? "s" : ""} sur ${S.settings.need_col}</span>`;
    return `<div class="item"><div class="row" style="align-items:flex-start;flex-wrap:nowrap">${e.photo ? `<img class="thumb" src="${esc(e.photo)}" alt="Photo de la collecte">` : ""}<div><span class="who">${esc(e.place || "Collecte")} du ${D(e.day)}</span><small>Saisi par ${esc(e.by)}${e.conf.length ? " · validé par " + e.conf.map(esc).join(", ") : ""}</small><small>${e.status === "validee" ? "Reçu " + esc(e.rc) : "Pas encore comptée dans les recettes"}</small></div></div><div class="stack" style="align-items:flex-end;gap:6px"><span class="amt num ${e.status === "validee" ? "in" : ""}">${F(e.amount)}</span>${act}</div></div>`; }).join("") || `<p class="lead">Aucune collecte.</p>`;
  if(!$("colDate").value){ $("colDate").value = TODAY; $("colDate").max = TODAY; }
  // Dépenses
  $("depSocBox").hidden = p.role !== "social";
  $("depList").innerHTML = S.expenses.slice(0, 12).map(x => { let act = "";
    if(x.status !== "payee"){
      if(x.ok.length < x.need){
        if(p.role === "sign" && x.by_me) act = `<p class="note lock">Vous avez fait cette demande : vous ne pouvez pas l'approuver.</p>`;
        else if(p.role === "sign" && x.ok_me) act = `<p class="note">Vous avez déjà donné votre accord.</p>`;
        else if(p.role === "sign") act = `<button class="btn-glow green" type="button" data-ok="${x.id}">J'approuve cette dépense</button>`;
      } else if(isTres()) act = `<label for="proof${x.id}">Numéro de la facture ou du reçu<input id="proof${x.id}" placeholder="Ex. Facture n° 0457"></label><label for="pph${x.id}">Photo de la facture (obligatoire)<input type="file" id="pph${x.id}" accept="image/*"></label><p class="note lock" id="payErr${x.id}" hidden></p><button class="btn-glow" type="button" data-pay="${x.id}">Payer et joindre la preuve</button>`;
      else act = `<p class="note">Approuvée. Le trésorier peut la payer.</p>`;
    }
    return `<div class="card stack"><div class="row between"><b>${esc(x.code)} · ${esc(x.motif)}</b>${pillExp(x)}</div><div class="row between"><small style="color:var(--muted)">Demandée le ${D(x.day)} par ${esc(x.by)} · fonds ${esc(x.fund)} · ${CASH[x.cash].toLowerCase()}${x.need === 3 ? " · 3 signatures exigées" : ""}</small><span class="amt num out">${F(x.amount)}</span></div>${x.social ? `<small style="color:var(--muted)">Personne aidée : ${x.benef ? esc(x.benef) : "identité confidentielle"}</small>` : ""}<small style="color:var(--muted)">${x.ok.length ? "Approuvée par " + x.ok.map(esc).join(", ") : "Aucune approbation pour l'instant"}</small>${x.status === "payee" ? `<div class="row" style="flex-wrap:nowrap">${x.proof_photo ? `<img class="thumb" src="${esc(x.proof_photo)}" alt="Photo de la facture">` : ""}<small style="color:var(--muted)">Payée le ${D(x.paid_day)} par ${esc(x.payer)} · preuve : ${esc(x.proof)}</small></div>` : ""}${act}</div>`; }).join("") || `<p class="card lead">Aucune dépense.</p>`;
  // Caisses
  $("cashTiles").innerHTML = Object.keys(CASH).map(k => `<div class="tile ${k === "banque" ? "gold" : ""}"><span>${CASH[k]}</span><b class="num">${F(S.cash[k])}</b></div>`).join("");
  $("fDepot").hidden = !isTres(); if(!$("dpDate").value){ $("dpDate").value = TODAY; $("dpDate").max = TODAY; }
  $("dpList").innerHTML = S.deposits.map(d => { const act = d.status === "validee" ? `<span class="pill p-ok">Validé</span>` : has("president", "sign") && !d.by_me && !d.ok_me ? `<button class="btn-glow green" type="button" data-dep="${d.id}">Je valide ce dépôt</button>` : `<span class="pill p-warn">${d.ok.length} validation${d.ok.length > 1 ? "s" : ""} sur ${S.settings.need_dep}</span>`;
    return `<div class="item"><div class="row" style="align-items:flex-start;flex-wrap:nowrap">${d.photo ? `<img class="thumb" src="${esc(d.photo)}" alt="Photo du reçu">` : ""}<div><span class="who">${d.src === "mobile" ? "Transfert du mobile money" : "Dépôt d'espèces"} vers la banque</span><small>${D(d.day)} · ${d.ref ? "réf. " + esc(d.ref) : "sans référence"} · par ${esc(d.by)}</small>${d.ok.length ? `<small>Validé par ${d.ok.map(esc).join(", ")}</small>` : ""}</div></div><div class="stack" style="align-items:flex-end;gap:6px"><span class="amt num">${F(d.amount)}</span>${act}</div></div>`; }).join("") || `<p class="lead">Aucun dépôt.</p>`;
  // Contrôle
  $("ctlSite").innerHTML = Object.keys(CASH).map(k => `<div class="tile"><span>${CASH[k]}, selon le site</span><b class="num">${F(S.cash[k])}</b></div>`).join("");
  $("fCtl").hidden = !isTres() || S.controls.some(c => c.month === MONTH && c.status === "confirme");
  $("ctlList").innerHTML = S.controls.map(c => c.status === "attente" && p.role === "sign" && !c.by_me ? ctlRow(c).replace(/<span class="pill p-warn">.*?<\/span>/, `<button class="btn-glow green" type="button" data-ctl="${c.id}">Je confirme ce contrôle</button>`) : ctlRow(c)).join("") || `<p class="lead">Aucun contrôle pour l'instant.</p>`;
  // Matériel
  $("fMat").hidden = !canAdd();
  $("matList").innerHTML = S.materials.map(m => `<div class="item"><div class="row" style="align-items:flex-start;flex-wrap:nowrap">${m.photo ? `<img class="thumb" src="${esc(m.photo)}" alt="Photo de l'objet">` : ""}<div><span class="who">${esc(m.qty)} × ${esc(m.obj)}</span><small>Offert par ${esc(m.donor)} · ${D(m.day)}</small>${m.descr ? `<small>${esc(m.descr)}</small>` : ""}</div></div><span class="pill p-gold">Au registre</span></div>`).join("") || `<p class="lead">Aucun don matériel.</p>`;
  // Journal
  $("respList").innerHTML = MEM.filter(o => o.role).map(o => `<div class="item"><div class="row" style="flex-wrap:nowrap">${av(o, 40)}<div><span class="who">${esc(o.name)}</span><small>${esc(o.code)} · ${esc(o.phone)}</small></div></div><span class="pill p-gold">${ROLE[o.role]}</span></div>`).join("");
  $("fRole").hidden = $("fVoid").hidden = p.role !== "president";
  const rw = $("roleWho").value;
  $("roleWho").innerHTML = MEM.filter(o => o.role !== "president").map(o => `<option value="${o.id}">${esc(o.name)} (${o.role ? ROLE[o.role] : "simple membre"})</option>`).join("");
  if(rw) $("roleWho").value = rw;
  $("roleLog").innerHTML = S.roles.map(r => `<div class="item"><div><span class="who">${esc(r.name)} : ${r.old ? ROLE[r.old] : "simple membre"} → ${r.new ? ROLE[r.new] : "simple membre"}</span><small>Décidé par ${esc(r.by)} · ${D(r.at)}</small></div></div>`).join("") || `<p class="lead">Aucun changement pour l'instant.</p>`;
  $("logList").innerHTML = S.journal.map(l => `<div class="item"><div><span class="who">${esc(l.who)}</span><small>${D(l.at)} · ${esc(l.what)}</small></div></div>`).join("");
}
function renderCash(){
  const q = norm($("cashQ").value.trim()), sel = cashSel && MEM.find(o => o.id === cashSel);
  $("cashPickBox").hidden = !!sel; $("cashForm").hidden = !sel;
  if(!sel){
    $("cashList").innerHTML = MEM.filter(o => !q || norm(o.name).includes(q) || norm(o.code).includes(q)).map(o => { const lt = lateCount(o);
      return `<div class="item"><button class="pick" type="button" data-pick="${o.id}"><span class="row" style="flex-wrap:nowrap">${av(o, 40)}<span><span class="who">${esc(o.name)}</span><small>${esc(o.code)}${o.role ? " · " + ROLE[o.role] : ""} · ${esc(o.phone)}</small></span></span><span class="pill ${lt ? "p-bad" : "p-ok"}">${lt ? lt + " mois de retard" : "À jour"}</span></button></div>`; }).join("") || `<p class="lead">Aucun membre ne correspond.</p>`;
    return;
  }
  if(!$("cashYear").options.length) yearOpts($("cashYear"));
  const own = sel.id === ME.id;
  $("cashWhoBox").innerHTML = `${av(sel, 46)}<div><b>${esc(sel.name)}</b><br><small style="color:var(--muted)">${esc(sel.code)} · arrivé en ${mLow(sel.joined)}${own ? " · votre propre cotisation : un adjoint devra la valider" : ""}</small></div>`;
  monthBoxes($("cashMonths"), sel, +$("cashYear").value, cashTotal);
  $("cashBtn").textContent = own ? "Envoyer ma cotisation à un adjoint" : "Enregistrer la cotisation";
}
function cashTotal(){ const n = checked($("cashMonths")).length, per = getAmt("cashAmt", "cashOther"); $("cashTotal").textContent = !n ? "Cochez au moins un mois." : `${n} mois × ${per >= 1000 ? F(per) : "montant à préciser"} = ${per >= 1000 ? F(per * n) : "à préciser"}.`; }

/* ---------- Formulaires ---------- */
document.querySelectorAll('input[name="lgMode"]').forEach(i => i.addEventListener("change", render));
$("fSetup").addEventListener("submit", async ev => {
  ev.preventDefault();
  const name = $("suName").value.trim(), phone = $("suPhone").value.trim();
  if(err("suErr", name.length < 3 ? "Écrivez le nom complet du président." : phone.replace(/\D/g, "").length < 7 ? "Écrivez un numéro valide." : "")) return;
  try{
    const r = await busy($("fSetup"), () => api("setup_president", {p_name:name, p_phone:phone}));
    READY = true; $("fSetup").hidden = true; $("suDone").hidden = false;
    $("suDone").innerHTML = `<h3>Compte du président créé</h3><p class="lead">Code d'activation de <b>${esc(name)}</b>, valable 30 jours. Il ne s'affiche qu'une seule fois :</p><div class="code">${esc(r.code)}</div><p class="lead">Le président ouvre l'application, choisit « Première connexion », tape son numéro et ce code, puis choisit son code personnel à 6 chiffres.</p><div class="row"><a class="btn btn-wa" target="_blank" rel="noopener" href="${waLink(phone, actMessage(name, phone, r.code))}">Envoyer au président par WhatsApp</a><a class="btn btn-glow" href="#connexion">Aller à la connexion</a></div>`;
  }catch(e){ err("suErr", e.message); }
});
$("fLogin").addEventListener("submit", async ev => {
  ev.preventDefault();
  if(err("lgErr", !$("lgPhone").value.trim() ? "Tapez votre numéro." : !/^\d{4,6}$/.test($("lgPin").value) ? "Tapez votre code personnel." : "")) return;
  try{
    const r = await busy($("fLogin"), () => api("login", {p_phone:$("lgPhone").value, p_pin:$("lgPin").value}));
    setSession(r); $("lgPin").value = ""; await refresh(); go(after && ACCESS[after] <= lvl() ? after : lvl() === 2 ? "taches" : "espace"); after = null;
  }catch(e){ err("lgErr", e.message); }
});
$("fAct").addEventListener("submit", async ev => {
  ev.preventDefault();
  const pin = $("acPin").value;
  if(err("acErr", !$("acPhone").value.trim() ? "Tapez votre numéro." : !$("acCode").value.trim() ? "Tapez le code d'activation." : !/^\d{4}$|^\d{6}$/.test(pin) ? "Votre code personnel : 4 chiffres (6 pour un responsable)." : pin !== $("acPin2").value ? "Les deux codes ne sont pas identiques." : "")) return;
  try{
    const r = await busy($("fAct"), () => api("activate", {p_phone:$("acPhone").value, p_code:$("acCode").value, p_pin:pin}));
    setSession(r); $("fAct").reset(); await refresh(); toast("Compte activé. Bienvenue !"); go(lvl() === 2 ? "taches" : "espace");
  }catch(e){ err("acErr", e.message); }
});
wireOther("cotAmt", "cotOtherBox", cotTotal); $("cotOther").addEventListener("input", cotTotal);
$("cotMonths").addEventListener("change", cotTotal); $("cotYear").addEventListener("change", renderCot); $("calYear").addEventListener("change", renderFiche);
$("fCot").addEventListener("submit", async ev => {
  ev.preventDefault();
  const ks = checked($("cotMonths")), per = getAmt("cotAmt", "cotOther"), paid = $("cotDate").value;
  if(err("cotErr", !ks.length ? "Cochez au moins un mois." : per < 1000 ? "La cotisation est de 1 000 F par mois au minimum." : !paid || paid > TODAY ? "Indiquez la date du paiement." : "")) return;
  try{
    const r = await busy($("fCot"), () => api("declare_cotisation", {tok:TOKEN, p_months:ks, p_per:per, p_method:radio("cotPay"), p_paid:paid}));
    await refresh();
    openModal(`<div class="okmark" aria-hidden="true">⏳</div><h3 id="mTitle">Cotisation déclarée</h3><div class="receipt"><div><span>Référence</span><b>${esc(r.rc)}</b></div><div><span>Mois</span><b>${ks.map(mLow).join(", ")}</b></div><div><span>Montant</span><b>${F(per * ks.length)}</b></div><div><span>Statut</span><b>En attente de validation</b></div></div><p class="lead" style="font-size:.86rem">Le trésorier vérifie le paiement, puis la valide ou la rejette. Suivez son statut dans « Ma fiche ».</p><button class="btn-glow" type="button" data-close>Fermer</button>`);
  }catch(e){ err("cotErr", e.message); }
});
$("memQ").addEventListener("input", renderMembers);
$("selfie").addEventListener("change", async ev => { const ph = await readPhoto(ev.target, 360); if(!ph) return; try{ await api("set_photo", {tok:TOKEN, p_photo:ph}); await refresh(); toast("Photo enregistrée."); }catch(e){ toast(e.message, true); } });
$("trYear").addEventListener("change", async () => { trYear = +$("trYear").value; await loadPublic(); renderPublic(); });
$("fRc").addEventListener("submit", async ev => {
  ev.preventDefault();
  try{ const e = await api("check_receipt", {p_rc:$("rcIn").value});
    $("rcOut").innerHTML = !e ? `<p class="note lock">Aucun reçu ne porte ce numéro.</p>` : `<div class="receipt"><div><span>Reçu n°</span><b>${esc(e.rc)}</b></div><div><span>Date</span><b>${D(e.day)}</b></div><div><span>Fonds</span><b>${esc(e.fund)}</b></div><div><span>Montant</span><b>${F(e.amount)}</b></div><div><span>État</span><b>${{validee:"Enregistré dans les comptes", attente:"En attente de validation", rejetee:"Rejeté", annulee:"Annulé"}[e.status]}${e.reason ? " : " + esc(e.reason) : ""}</b></div></div>`;
  }catch(e){ toast(e.message, true); }
});
// Cotiser pour un membre
$("cashQ").addEventListener("input", renderCash);
$("cashMonths").addEventListener("change", cashTotal); $("cashYear").addEventListener("change", renderCash);
wireOther("cashAmt", "cashOtherBox", cashTotal); $("cashOther").addEventListener("input", cashTotal);
$("cashList").addEventListener("click", ev => { const b = ev.target.closest("[data-pick]"); if(!b) return; cashSel = +b.dataset.pick; err("cashErr", ""); renderCash(); window.scrollTo(0, 0); });
$("cashBack").addEventListener("click", () => { cashSel = null; renderCash(); });
$("cashForm").addEventListener("submit", async ev => {
  ev.preventDefault();
  const o = MEM.find(x => x.id === cashSel), ks = checked($("cashMonths")), per = getAmt("cashAmt", "cashOther");
  if(err("cashErr", !o ? "Choisissez un membre." : !ks.length ? "Cochez au moins un mois." : per < 1000 ? "La cotisation est de 1 000 F par mois au minimum." : "")) return;
  try{
    const r = await busy($("cashForm"), () => api("cotiser_pour", {tok:TOKEN, p_person:o.id, p_months:ks, p_per:per, p_method:$("cashPay").value}));
    cashSel = null; $("cashQ").value = ""; await refresh();
    openModal(`<div class="okmark" aria-hidden="true">${r.pending ? "⏳" : "✓"}</div><h3 id="mTitle">${r.pending ? "Envoyée à un adjoint" : "Cotisation enregistrée"}</h3><div class="receipt"><div><span>Reçu n°</span><b>${esc(r.rc)}</b></div><div><span>Membre</span><b>${esc(o.name)}</b></div><div><span>Mois</span><b>${ks.map(mLow).join(", ")}</b></div><div><span>Montant</span><b>${F(per * ks.length)}</b></div></div><p class="lead" style="font-size:.86rem">${r.pending ? "C'est votre propre cotisation : elle sera comptée quand un adjoint l'aura validée." : "Comptée tout de suite dans les comptes, à votre nom."}</p><button class="btn-glow" type="button" data-close>Fermer</button>`);
  }catch(e){ err("cashErr", e.message); }
});
$("fDonRec").addEventListener("submit", async ev => {
  ev.preventDefault(); const a = amount($("drAmt").value);
  if(err("drErr", !a ? "Indiquez le montant du don." : "")) return;
  try{ const r = await busy($("fDonRec"), () => api("record_don", {tok:TOKEN, p_name:$("drName").value, p_amount:a, p_method:$("drPay").value, p_fund:$("drFund").value})); $("fDonRec").reset(); await refresh(); toast("Don enregistré, reçu " + r.rc + "."); }catch(e){ err("drErr", e.message); }
});
// Ajouter un membre
wireOther("ajAmt", "ajOtherBox");
function ajMode(){ const old = radio("ajType") === "ancien"; $("ajNewBox").hidden = old; $("ajOldBox").hidden = !old; $("ajBtn").textContent = old ? "Ajouter l'ancien membre, sans paiement" : "Inscrire le membre et encaisser la carte"; }
document.querySelectorAll('input[name="ajType"]').forEach(i => i.addEventListener("change", ajMode));
$("fAj").addEventListener("submit", async ev => {
  ev.preventDefault();
  const old = radio("ajType") === "ancien", name = $("ajName").value.trim(), phone = $("ajPhone").value.trim(), a = getAmt("ajAmt", "ajOther"), joined = $("ajJoin").value || MONTH;
  if(err("ajErr", name.length < 3 ? "Écrivez le nom complet du membre." : phone.replace(/\D/g, "").length < 7 ? "Écrivez un numéro de téléphone valide." : !old && a < 1000 ? "La carte de membre coûte 1 000 F au minimum." : joined > MONTH ? "Le mois d'arrivée ne peut pas être dans le futur." : "")) return;
  try{
    const photo = await readPhoto($("ajPhoto"), 360);
    const r = await busy($("fAj"), () => api("add_member", {tok:TOKEN, p_name:name, p_phone:phone, p_joined:joined, p_old:old, p_old_card:$("ajOldCard").value, p_amount:old ? null : a, p_method:old ? null : $("ajPay").value, p_photo:photo}));
    $("fAj").reset(); $("ajJoin").value = MONTH; $("ajOtherBox").hidden = true; ajMode(); await refresh();
    actModal(old ? "Ancien membre ajouté" : "Membre inscrit", name, phone, r.activation, `<div class="receipt"><div><span>Numéro de membre</span><b>${esc(r.code)}</b></div><div><span>Carte</span><b>${old ? "Déjà payée, 0 F compté" : F(a) + ", reçu " + esc(r.rc)}</b></div></div>`);
  }catch(e){ err("ajErr", e.message); }
});
// Collectes, dépenses, dépôts, contrôle, matériel, rôles, annulation
$("fCol").addEventListener("submit", async ev => {
  ev.preventDefault(); const a = amount($("colAmt").value);
  if(err("colErr", !a ? "Indiquez le montant compté." : "")) return;
  try{ const photo = await readPhoto($("colPhoto")); await busy($("fCol"), () => api("add_collecte", {tok:TOKEN, p_day:$("colDate").value || TODAY, p_amount:a, p_place:$("colPlace").value, p_photo:photo})); $("fCol").reset(); $("colDate").value = TODAY; await refresh(); toast("Collecte saisie : 2 responsables doivent la valider."); }catch(e){ err("colErr", e.message); }
});
$("depSoc").addEventListener("change", () => { $("depBenefBox").hidden = !$("depSoc").checked; });
$("fDep").addEventListener("submit", async ev => {
  ev.preventDefault(); const a = amount($("depAmt").value), soc = $("depSoc").checked;
  if(err("depErr", !a ? "Indiquez le montant." : !soc && $("depMotif").value.trim().length < 3 ? "Écrivez le motif." : soc && $("depBenef").value.trim().length < 2 ? "Indiquez la personne aidée." : "")) return;
  try{ await busy($("fDep"), () => api("add_expense", {tok:TOKEN, p_motif:$("depMotif").value, p_amount:a, p_fund:$("depFund").value, p_cash:$("depCash").value, p_social:soc, p_benef:$("depBenef").value})); $("fDep").reset(); $("depBenefBox").hidden = true; await refresh(); toast("Demande envoyée aux signataires."); }catch(e){ err("depErr", e.message); }
});
$("fDepot").addEventListener("submit", async ev => {
  ev.preventDefault(); const a = amount($("dpAmt").value);
  if(err("dpErr", !a ? "Indiquez le montant déposé." : "")) return;
  try{ const photo = await readPhoto($("dpPhoto")); await busy($("fDepot"), () => api("add_deposit", {tok:TOKEN, p_src:$("dpFrom").value, p_amount:a, p_ref:$("dpRef").value, p_day:$("dpDate").value || TODAY, p_photo:photo})); $("fDepot").reset(); $("dpDate").value = TODAY; await refresh(); toast("Dépôt enregistré : 2 validations nécessaires."); }catch(e){ err("dpErr", e.message); }
});
$("fCtl").addEventListener("submit", async ev => {
  ev.preventDefault(); const v = ["ctlEsp", "ctlMob", "ctlBank"].map(i => $(i).value.trim());
  if(err("ctlErr", v.some(x => x === "") ? "Saisissez les trois soldes réels." : "")) return;
  try{ await busy($("fCtl"), () => api("add_control", {tok:TOKEN, p_esp:amount(v[0]), p_mob:amount(v[1]), p_bank:amount(v[2])})); $("fCtl").reset(); await refresh(); toast("Contrôle envoyé au signataire."); }catch(e){ err("ctlErr", e.message); }
});
$("fMat").addEventListener("submit", async ev => {
  ev.preventDefault();
  try{ const photo = await readPhoto($("matPhoto")); await busy($("fMat"), () => api("add_material", {tok:TOKEN, p_obj:$("matObj").value, p_qty:amount($("matQty").value), p_donor:$("matWho").value, p_descr:$("matDesc").value, p_photo:photo})); $("fMat").reset(); await refresh(); toast("Don matériel enregistré."); }catch(e){ err("matErr", e.message); }
});
$("fRole").addEventListener("submit", async ev => {
  ev.preventDefault(); const o = MEM.find(x => x.id === +$("roleWho").value), role = $("roleNew").value || null;
  if(!o) return;
  openModal(`<h3 id="mTitle">Confirmez-vous ce changement ?</h3><div class="receipt"><div><span>Membre</span><b>${esc(o.name)}</b></div><div><span>Rôle actuel</span><b>${o.role ? ROLE[o.role] : "simple membre"}</b></div><div><span>Nouveau rôle</span><b>${role ? ROLE[role] : "simple membre"}</b></div></div><div class="row" style="justify-content:center"><button class="btn-ghost" type="button" data-close>Annuler</button><button class="btn-glow" type="button" data-roleok="${o.id}|${role || ""}">Oui, je confirme</button></div>`);
});
$("fVoid").addEventListener("submit", async ev => {
  ev.preventDefault();
  try{ await busy($("fVoid"), () => api("void_entry", {tok:TOKEN, p_rc:$("voidRc").value, p_reason:$("voidWhy").value})); $("fVoid").reset(); await refresh(); toast("Écriture annulée, inscrite au journal."); }catch(e){ err("voidErr", e.message); }
});

/* ---------- Boutons des listes ---------- */
async function monthDetail(k, t){
  try{
    const rows = await api("month_detail", {p_month:k, p_type:t}), tot = rows.reduce((a, r) => a + +r.v, 0), T = {cot:"Cotisations", don:"Dons", col:"Collectes", out:"Dépenses"};
    openModal(`<h3 id="mTitle">${T[t]} de ${mLow(k)} ${k.slice(0, 4)}</h3><p class="lead">${rows.length} opération${rows.length > 1 ? "s" : ""} · total <b>${F(tot)}</b></p><div class="dlist">${rows.map(r => `<div class="item"><div><span class="who">${esc(r.a)}</span><small>${esc(r.b)}</small></div><span class="amt num ${t === "out" ? "out" : "in"}">${F(r.v)}</span></div>`).join("") || `<p class="lead">Aucune opération.</p>`}</div><button class="btn-glow" type="button" data-close>Fermer</button>`);
  }catch(e){ toast(e.message, true); }
}
const declBox = e => `<div class="receipt"><div><span>Membre</span><b>${esc(e.name)}</b></div><div><span>Mois</span><b>${e.months.map(mLow).join(", ")}</b></div><div><span>Payé le</span><b>${D(e.paid)}</b></div><div><span>Moyen</span><b>${PAY[e.method]}</b></div><div><span>Montant</span><b>${F(e.amount)}</b></div></div>`;
async function act(fn, args, msg){ try{ await api(fn, Object.assign({tok:TOKEN}, args)); closeModal(); await refresh(); if(msg) toast(msg); }catch(e){ closeModal(); toast(e.message, true); } }
document.addEventListener("click", async ev => {
  if(ev.target.id === "logoutBtn"){ try{ await api("logout", {tok:TOKEN}); }catch(_){} dropSession(); await refresh(); go("accueil"); return; }
  const md = ev.target.closest("[data-md]"); if(md){ monthDetail(...md.dataset.md.split("|")); return; }
  const t = ev.target.closest("[data-cashgo],[data-act],[data-conf],[data-ok],[data-pay],[data-ctl],[data-dep],[data-dv],[data-dr],[data-dvok],[data-drok],[data-roleok]"); if(!t || !ME) return;
  const d = t.dataset;
  if(d.cashgo){ closeModal(); cashSel = +d.cashgo; go("pourmembre"); renderCash(); return; }
  if(d.act){ const o = MEM.find(x => x.id === +d.act); if(!o) return;
    openModal(`<h3 id="mTitle">Nouveau code d'activation ?</h3><p class="lead">${esc(o.name)} devra choisir un nouveau code personnel. Son ancien code ne marchera plus.</p><div class="row" style="justify-content:center"><button class="btn-ghost" type="button" data-close>Annuler</button><button class="btn-glow" type="button" id="actGo">Oui, créer le code</button></div>`);
    $("actGo").onclick = async () => { try{ const r = await api("new_activation", {tok:TOKEN, p_person:o.id}); actModal("Nouveau code créé", o.name, o.phone, r.activation); await refresh(); }catch(e){ closeModal(); toast(e.message, true); } };
    return; }
  if(d.dv){ const e = DECL.pending.find(x => x.id === +d.dv); if(!e) return; openModal(`<h3 id="mTitle">Confirmez-vous la validation ?</h3>${declBox(e)}<p class="lead">Vérifiez que vous avez bien reçu ce paiement. Une fois validée, la cotisation entre dans les comptes officiels.</p><div class="row" style="justify-content:center"><button class="btn-ghost" type="button" data-close>Annuler</button><button class="btn-glow green" type="button" data-dvok="${e.id}">Oui, je confirme</button></div>`); return; }
  if(d.dvok) return act("decide_cotisation", {p_id:+d.dvok, p_ok:true, p_reason:null}, "Cotisation validée.");
  if(d.dr){ const e = DECL.pending.find(x => x.id === +d.dr); if(!e) return; const why = $("rj" + e.id).value.trim(); if(err("rjErr" + e.id, why.length < 3 ? "Écrivez le motif du rejet : le membre le verra." : "")) return;
    t.dataset.why = why; openModal(`<h3 id="mTitle">Confirmez-vous le rejet ?</h3>${declBox(e)}<div class="receipt"><div><span>Motif</span><b>${esc(why)}</b></div></div><div class="row" style="justify-content:center"><button class="btn-ghost" type="button" data-close>Annuler</button><button class="btn-glow" type="button" data-drok="${e.id}">Oui, je rejette</button></div>`); return; }
  if(d.drok){ const why = ($("rj" + d.drok) || {}).value || ""; return act("decide_cotisation", {p_id:+d.drok, p_ok:false, p_reason:why}, "Cotisation rejetée."); }
  if(d.conf) return act("confirm_collecte", {p_id:+d.conf}, "Validation enregistrée.");
  if(d.ok) return act("approve_expense", {p_id:+d.ok}, "Approbation enregistrée.");
  if(d.dep) return act("validate_deposit", {p_id:+d.dep}, "Validation enregistrée.");
  if(d.ctl) return act("confirm_control", {p_id:+d.ctl, p_note:null}, "Contrôle confirmé.");
  if(d.roleok){ const [id, role] = d.roleok.split("|"); return act("set_role", {p_person:+id, p_role:role || null}, "Rôle changé. La personne doit se reconnecter."); }
  if(d.pay){ const id = +d.pay, proof = $("proof" + id).value.trim(), file = $("pph" + id);
    if(err("payErr" + id, proof.length < 2 ? "Indiquez le numéro de la facture." : !(file.files && file.files[0]) ? "La photo de la facture est obligatoire." : "")) return;
    const ph = await readPhoto(file); return act("pay_expense", {p_id:id, p_proof:proof, p_photo:ph}, "Dépense payée.");
  }
});

/* ---------- Démarrage ---------- */
(async () => {
  yearOpts($("trYear"));
  ajMode();
  try{ READY = (await api("setup_status")).ready; }catch(e){ toast("Connexion au serveur impossible. Vérifiez internet.", true); }
  if(!READY){ route(); return; }
  await refresh();
})();
