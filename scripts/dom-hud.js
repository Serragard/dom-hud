/* HUD de Dom. Barre de combat pour Foundry VTT (v13+) et D&D 5e (5.x).
 * Lit les fiches en direct. Les jets, dégâts et concentration restent gérés par le système et Midi-QOL.
 * Les actions de base s'inspirent de BG3 Inspired Hotbar (MIT, BragginRites). */
(() => {
"use strict";
const ID = "dom-hud";
if (globalThis.DomHud) return;
const esc = s => foundry.utils.escapeHTML?.(String(s ?? "")) ?? String(s ?? "").replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const sg = n => (n < 0 ? "−" : "+") + Math.abs(n || 0);
const RO = ["Cantrips", "I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX"];
// symboles déjà présents dans Foundry et D&D 5e : statuts du système et Font Awesome
const FA = { "campfire": "fa-utensils", "camping-tent": "fa-campground", "cog": "fa-gear", "bordered-shield": "fa-shield-heart", "dice": "fa-dice" };
const statut = id => CONFIG.statusEffects.find(e => e.id === id)?.img ?? { concentrating: "systems/dnd5e/icons/svg/statuses/concentrating.svg", dead: "systems/dnd5e/icons/svg/statuses/dead.svg" }[id];
const ic = n => FA[n] ? `<i class="fa-solid ${FA[n]}" inert></i>` : `<img class="st" src="${esc(statut(n === "death-skull" ? "dead" : "concentrating"))}" alt="" draggable="false">`;
const TYPES = { action: ["act", "Action"], bonus: ["bonus", "Bonus"], reaction: ["reaction", "Réaction"] };
const TEMPS = { action: "1 action", bonus: "1 action bonus", reaction: "1 réaction", legendary: "Action légendaire", lair: "Action de repaire", minute: "minute", hour: "heure", day: "jour", special: "Spécial" };
const STYLES = { cuir: "#26344f", acier: "#45435a", violon: "#6b2a18", toile: "#4a5034", noir: "#2b2826" };
const MOTIFS = { cuir: "Cuir", violon: "Bois", acier: "Métal brossé", toile: "Toile", noir: "Fumée", ecailles: "Écailles de dragon", pierre: "Pierre", parchemin: "Parchemin" };
const CLASSES = { wizard: "cuir", sorcerer: "cuir", artificer: "cuir", rogue: "cuir", cleric: "acier", paladin: "acier", fighter: "acier", bard: "violon", warlock: "violon", barbarian: "violon", monk: "toile", druid: "toile", ranger: "toile" };
const FOND = [["Original", ""], ["Noir", "#2b2826"], ["Rouge sang", "#5a1a18"], ["Bleu nuit", "#26344f"], ["Vert forêt", "#2c4630"], ["Violet", "#43305c"], ["Brun", "#553823"], ["Gris acier", "#4a4d57"], ["Sarcelle", "#1f4a4c"], ["Ocre", "#66501f"]];
const ONGLETS = [["x", "Ma barre"], ["s", "Sorts"], ["a", "Armes"], ["c", "Capacités"], ["p", "Potions"], ["pa", "Parchemins"], ["o", "Objets"], ["j", "Jets"]];
const AUTO = [["a", "Armes", e => e.g === "a"], ["ct", "Cantrips", e => e.g === "s" && !e.l && !e.np], ["s", "Sorts préparés", e => e.g === "s" && e.l && !e.np], ["c", "Capacités", e => e.g === "c"], ["p", "Potions", e => e.g === "p"], ["pa", "Parchemins", e => e.g === "pa"], ["o", "Objets", e => e.g === "o"]];
const BASE = ["grapple", "shove", "dodge", "dash", "disengage", "hide", "help", "ready", "search"];
const DEFAUT_AUTO = { a: 1, ct: 1, s: 1, c: 1, p: 1 };
const PAGE = 28;

let token = null, actor = null, el = null, tip = null, panneau = null, tire = null, minuterie = 0, sources = null, avant = null;
const vues = new Map();        // état d'affichage par acteur : onglet, page, niveau
const depense = new Map();     // actions utilisées ce tour, par acteur
const vue = () => { if (!vues.has(actor.uuid)) vues.set(actor.uuid, { tab: "x", lv: null, pg: 0, tous: false, fil: null }); return vues.get(actor.uuid); };
const drapeau = (a, k) => a.flags?.[ID]?.[k];
const marquer = (k, v) => actor.update({ [`flags.${ID}.${k}`]: v });
const pnj = a => a.type === "npc";
const zoom = () => game.settings.get(ID, "taille");
const cases = () => game.settings.get(ID, "largeur");

/* ---------- lecture des fiches ---------- */
const norm = s => String(s ?? "").normalize("NFD").replace(/[^a-zA-Z]/g, "").toLowerCase();
const activites = it => { const a = it.system.activities; return a ? (a.contents ?? Object.values(a)).filter(x => x && x.canUse !== false) : []; };
const temps = (it, acts) => { const t = acts.map(a => a.activation?.type).filter(Boolean); return t.find(x => TYPES[x]) ?? it.system.activation?.type ?? t[0] ?? "special"; };
const cibleRessource = (a, it, acts) => {
  for (const x of acts) for (const c of x.consumption?.targets ?? []) {
    if (c.type !== "itemUses" || !c.target) continue;
    const r = a.items.get(c.target) ?? a.items.find(i => i.system.identifier === c.target);
    if (r && r.id !== it.id) return r;
  }
  return null;
};
const restant = (a, it, acts) => {
  const s = it.system;
  if (it.type === "spell" && !Number(s.uses?.max)) return null;
  if (Number(s.uses?.max)) {
    if (s.uses.autoDestroy && s.quantity > 1) return Number(s.uses.value ?? 0) + (s.quantity - 1) * Number(s.uses.max);
    return Number(s.uses.value ?? 0);
  }
  const r = cibleRessource(a, it, acts);
  if (r && Number(r.system.uses?.max)) return Number(r.system.uses.value ?? 0);
  const u = acts.find(x => Number(x.uses?.max));
  if (u) return Number(u.uses.value ?? 0);
  if (it.type === "consumable" || (it.type === "weapon" && s.quantity > 1)) return Number(s.quantity ?? 0);
  return null;
};
// actions de base du compendium Chris's Premades (comme BG3), pour les fiches qui ne les ont pas
let communes = [];
const chargerCommunes = async () => {
  let v = ""; try { v = game.settings.get("dnd5e", "rulesVersion"); } catch { /* réglage absent */ }
  const P = game.packs.get(v === "modern" ? "chris-premades.CPRActions2024" : "chris-premades.CPRActions") ?? game.packs.get("chris-premades.CPRActions"); if (!P) return;
  communes = (await P.getDocuments()).map(d => ({ d, n: norm(d.name).replace(/action$/, "") })).filter(x => BASE.includes(x.n)); maj();
};
const lire = a => {
  const L = [], base = new Map(), traits = [];
  for (const it of a.items) {
    const s = it.system, n = norm(it.name).replace(/action$/, "");
    if (["class", "subclass", "race", "background", "facility", "container", "loot"].includes(it.type) && !activites(it).length) continue;
    const acts = activites(it);
    if (it.type === "feat" && BASE.includes(n)) { base.set(n, { it, acts, g: "b", t: temps(it, acts), r: null }); continue; }
    if (!acts.length) { if (it.type === "feat" || pnj(a) && it.type === "feat") traits.push({ it, acts, g: "t", t: "", r: null }); continue; }
    const e = { it, acts, t: temps(it, acts), r: restant(a, it, acts) };
    if (it.type === "spell") {
      e.g = "s"; e.l = s.level ?? 0;
      e.m = s.method ?? s.preparation?.mode ?? "spell";
      const p = s.prepared ?? (s.preparation?.prepared ? 1 : 0);
      e.np = !pnj(a) && ["spell", "prepared"].includes(e.m) && !Number(p);
      e.rit = s.properties?.has?.("ritual");
      e.src = sourceDe(a, it);
      if (e.src?.lie) { e.r = e.src.c?.v ?? null; e.np = !pnj(a) && !e.src.pret; e.rit = false; }
    } else if (it.type === "weapon") { e.g = pnj(a) ? "c" : "a"; e.np = !pnj(a) && s.equipped === false && /^(simple|martial)/.test(s.type?.value ?? ""); }
    else if (it.type === "consumable" && s.type?.value === "potion") e.g = "p";
    else if (it.type === "consumable" && s.type?.value === "scroll") e.g = "pa";
    else if (it.type === "feat") e.g = "c";
    else e.g = "o";
    if (!pnj(a)) { e.sac = etatObjet(e.src?.lie ? e.src.o : it); if (e.sac) e.np = true; }
    e.k = s.properties?.has?.("concentration") || acts.some(x => x.duration?.concentration);
    L.push(e);
  }
  // un cantrip en double et non préparé ne sert à rien : on garde seulement le bon
  for (const e of L) if (e.g === "s" && !e.l && e.np && !e.src?.lie && !L.some(x => x !== e && x.g === "s" && !x.np && x.it.name === e.it.name)) e.np = false;
  for (const { d, n } of communes) if (!base.has(n)) { const acts = activites(d); base.set(n, { it: d, acts, g: "b", t: temps(d, acts), r: null, pack: true }); }
  const tri = (x, y) => (x.l ?? 0) - (y.l ?? 0) || (x.np ? 1 : 0) - (y.np ? 1 : 0) || (x.it.sort ?? 0) - (y.it.sort ?? 0) || x.it.name.localeCompare(y.it.name);
  return { L: L.sort(tri), base: BASE.map(k => base.get(k)).filter(Boolean), traits };
};
// objet rangé dans le sac (pas équipé) ou pas encore harmonisé
const etatObjet = it => {
  const s = it.system, t = s.type?.value ?? "";
  if (!(it.type === "equipment" || it.type === "weapon" && /^(simple|martial)/.test(t) || it.type === "consumable" && ["wand", "rod"].includes(t))) return null;
  const sac = s.equipped === false, harm = s.attunement === "required" && !s.attuned;
  return sac || harm ? { sac, harm } : null;
};
const phraseEtat = x => x.sac && x.harm ? "Pas équipé et pas harmonisé" : x.sac ? "Pas équipé, dans le sac" : "Pas harmonisé";
// sort qui vient d'un objet magique : l'objet, les charges qui restent et quand elles reviennent
const RECUP = { lr: "repos long", sr: "repos court", day: "chaque jour", dawn: "à l’aube", dusk: "au crépuscule", initiative: "à l’initiative", turn: "chaque tour", round: "chaque round" };
const sourceDe = (a, it) => {
  const la = it.system.linkedActivity;
  if (!la?.item) { const n = it.name.match(/^(.+?)\s*:\s/)?.[1], o = n && a.items.find(i => !["spell", "feat", "class", "subclass", "race", "background"].includes(i.type) && i.name.startsWith(n)); return o ? { o } : null; }
  const o = la.item, os = o.system, C = [], ajout = (u, c) => { if (Number(u?.max)) C.push({ v: Math.floor(Number(u.value ?? 0) / (Number(c) || 1)), m: Math.floor(Number(u.max) / (Number(c) || 1)), p: RECUP[u.recovery?.[0]?.period] }); };
  for (const t of la.consumption?.targets ?? []) {
    if (t.type === "activityUses") ajout(la.uses, t.value);
    else if (t.type === "itemUses") ajout((t.target && a.items.get(t.target) || o).system.uses, t.value);
  }
  if (!C.length) ajout(la.uses, 1);
  return { o, lie: true, pret: os.equipped !== false && !(os.attunement === "required" && !os.attuned), c: C.sort((x, y) => x.v - y.v)[0] ?? null };
};
// actions légendaires, mythiques et de repaire : une ligne par capacité, avec son coût
const LEG = { legendary: "légendaire", mythic: "mythique", lair: "repaire" };
const legendaires = D => D.L.flatMap(e => Object.keys(LEG).flatMap(t => {
  const A = e.acts.filter(x => x.activation?.type === t); if (!A.length) return [];
  const mixte = A.length < e.acts.length, n = e.it.name.replace(/^lair\s*:\s*/i, "");
  return [{ ...e, acts: A, t, leg: true, act: mixte ? A[0].id : null, nom: mixte && A[0]._source?.name && !/^midi/i.test(A[0].name) ? `${n}, ${A[0].name}` : n, cout: t === "lair" ? 0 : Math.max(...A.map(x => Number(x.activation.value) || 1)) }];
})).sort((x, y) => (x.t === "lair") - (y.t === "lair") || x.cout - y.cout);
const seulLeg = e => e.g !== "s" && e.acts.length && e.acts.every(x => LEG[x.activation?.type]);
const reserve = r => Number(r?.max) ? Math.max(0, Number(r.value ?? (r.max - (r.spent ?? 0))) || 0) : null;
const emplacements = a => {
  const S = {}, sp = a.system.spells ?? {};
  for (const [k, v] of Object.entries(sp)) { const m = k.match(/^spell(\d)$/); if (m && Number(v.max)) S[m[1]] = [Number(v.value) || 0, Number(v.max)]; }
  return S;
};
const pacte = a => { const p = a.system.spells?.pact; return p && Number(p.max) ? [Number(p.value) || 0, Number(p.max), p.level] : null; };
const ressources = (a, D) => {
  const vu = new Map();
  for (const e of D.L) { const r = cibleRessource(a, e.it, e.acts); if (r && Number(r.system.uses?.max)) vu.set(r.id, r); }
  return [...vu.values()].slice(0, 3).map(r => [r.name, Number(r.system.uses.value) || 0, Number(r.system.uses.max)]);
};
const vide = (e, S, P) => {
  if (e.r === 0) return true;
  if (e.src?.lie) return false;
  if (e.g === "s" && e.l && ["spell", "prepared", "pact"].includes(e.m) && !(e.rit && e.np)) {
    if (!Object.keys(S).length && !P) return false;
    return !Object.entries(S).some(([n, [v]]) => Number(n) >= e.l && v > 0) && !(P && P[0] > 0 && P[2] >= e.l);
  }
  return false;
};
const utilise = t => !!depense.get(actor.uuid)?.has(t);

/* ---------- ma barre ---------- */
const barre = D => {
  const f = drapeau(actor, "barre");
  const ids = Array.isArray(f) ? [...f] : [];   // vide au premier usage : le joueur la remplit lui-même
  const par = new Map(D.L.map(e => [e.it.id, e]));
  if (Array.isArray(f) && drapeau(actor, "nouveautes") === true) {
    const connus = new Set(drapeau(actor, "connus") ?? []), coches = drapeau(actor, "auto") ?? DEFAUT_AUTO;
    if (connus.size) for (const e of D.L) if (!connus.has(e.it.id) && !ids.includes(e.it.id) && AUTO.some(([k, , t]) => coches[k] && t(e))) { const j = ids.findIndex(i => !i || !par.has(i)); if (j < 0) ids.push(e.it.id); else ids[j] = e.it.id; }
  }
  while (ids.length % PAGE || !ids.length) ids.push("");
  return ids.map(i => par.get(i) ?? null);
};
const ecrireBarre = async (T, plus = {}) => {
  const ids = Array.from(T, e => e?.it.id ?? "");
  while (ids.length > PAGE && ids.slice(-PAGE).every(i => !i)) ids.splice(-PAGE);
  await actor.update({ [`flags.${ID}`]: { barre: ids, connus: lire(actor).L.map(e => e.it.id), ...plus } });
};

/* ---------- affichage ---------- */
const TT = e => TYPES[e.t]?.[0] ?? "libre";
const img = e => `<img src="${esc(e.it.img)}" alt="" draggable="false" loading="lazy">`;
const cell = (e, c, x = "") => {
  const n = e.r != null ? e.r : e.l ? RO[e.l] : "";
  const off = vide(e, c.S, c.P) || (c.v.fil && e.t !== c.v.fil), u = utilise(e.t);
  return `<button class="c ${TT(e)} ${off ? "off" : u ? "usg" : ""} ${e.sac ? "sac" : e.np ? "np" : ""}" ${x} data-i="${e.it.id}" aria-label="${esc(e.it.name)}${e.src ? `, ${esc(e.src.o.name)}` : ""}${e.sac ? `, ${phraseEtat(e.sac)}` : ""}">${img(e)}${e.src ? `<i class="src"><img src="${esc(e.src.o.img)}" alt="" draggable="false"></i>` : ""}${e.sac ? `<i class="rng ${e.sac.sac ? "" : "har"}"><i class="fa-solid ${e.sac.sac ? "fa-backpack" : "fa-sun"}" inert></i></i>` : e.k ? `<em>${ic("concentration-orb")}</em>` : ""}${n !== "" && !(e.r === 1 && ["p", "pa", "o"].includes(e.g)) ? `<b${e.src && e.r != null ? ` class="ch"` : ""}>${n}</b>` : ""}<s></s></button>`;
};
const pp = (m, k) => m > 10 ? `<span>${k} / ${m}</span>` : `<span class="pp">${Array.from({ length: m }, (_, j) => `<i class="${j < k ? "on" : ""}"></i>`).join("")}</span>`;
const concentres = () => [...(actor.concentration?.effects ?? [])].map(e => {
  const d = e.getFlag("dnd5e", "item"), it = (typeof d?.id === "string" && actor.items.get(d.id)) || [...actor.concentration.items].find(i => i && e.name.includes(i.name)), nom = it?.name ?? d?.data?.name ?? e.name;
  return { id: e.id, nom, img: it?.img ?? d?.data?.img ?? e.img, it };
});
const signets = (c, outils = "") => {
  const { D, S, P, v } = c, niv = [...new Set([...D.L.filter(e => e.g === "s").map(e => e.l), ...(D.L.some(e => e.g === "s") ? Object.keys(S).map(Number) : [])])].sort((x, y) => x - y);
  const conc = concentres();
  const lg = pnj(actor) ? legendaires(D) : [], la = actor.system.resources?.legact;
  const leg = pnj(actor) ? [["Actions légendaires", actor.system.resources?.legact, "legact"], ["Résistances légendaires", actor.system.resources?.legres, "legres"]].filter(r => Number(r[1]?.max) && !(lg.length && r[2] === "legact")) : [];
  return `<div class="sig">${pnj(actor) ? `<button class="bk mat ${v.tab === "x" ? "on" : ""}" data-g="x">Actions</button>${D.traits.length ? `<button class="bk mat ${v.tab === "t" ? "on" : ""}" data-g="t">Traits</button>` : ""}${lg.length ? `<button class="bk mat ${v.tab === "g" ? "on" : ""}" data-g="g" title="${Number(la?.max) ? `Actions légendaires : ${reserve(la)} sur ${la.max}` : "Actions légendaires et de repaire"}">${lg.some(e => e.t !== "lair") ? "Légendaires" : "Repaire"}${Number(la?.max) ? pp(Number(la.max), reserve(la)) : ""}</button>` : ""}` : ""}
  ${niv.map(l => `<button class="bk mat ${v.tab === "s" && v.lv === l ? "on" : ""} ${l && S[l] && !S[l][0] ? "vide" : ""}" data-l="${l}" title="${l ? `Sorts de niveau ${l}${S[l] ? ` : ${S[l][0]} emplacements sur ${S[l][1]}` : ""}` : "Cantrips"}">${RO[l]}${l && S[l] ? pp(S[l][1], S[l][0]) : ""}</button>`).join("")}
  ${P ? `<span class="info" title="Emplacements de pacte, niveau ${P[2]}">Pacte ${RO[P[2]] ?? ""} ${pp(P[1], P[0])}</span>` : ""}
  ${ressources(actor, D).map(r => `<span class="info">${esc(r[0])} ${pp(r[2], r[1])}</span>`).join("")}
  ${leg.map(([n, r]) => `<span class="info">${n} ${pp(Number(r.max), Number(r.value ?? (r.max - (r.spent ?? 0))) || 0)}</span>`).join("")}
  ${conc.map(x => `<span class="eff"><button class="cc" data-conc="${x.id}" aria-label="Concentration : ${esc(x.nom)}"><img src="${esc(x.img)}" alt=""><em>${ic("concentration-orb")}</em></button><button class="x" data-a="stop" data-cid="${x.id}" title="Arrêter la concentration sur ${esc(x.nom)}" aria-label="Arrêter la concentration">✕</button></span>`).join("")}
  ${ligneEffets()}
  ${outils ? `<span class="outils">${outils}</span>` : ""}</div>`;
};
const effets = () => { const C = new Set(concentres().map(x => x.nom)); return (actor.appliedEffects ?? []).filter(e => (e.isTemporary || e.statuses.size) && !e.statuses.has("concentrating") && !C.has(e.name) && e.img); };
const ligneEffets = () => { const E = effets(); return E.length ? `<span class="eff">${E.slice(0, 12).map(e => `<button data-ef="${e.uuid}" aria-label="${esc(e.name)}"><img src="${esc(e.img)}" alt=""></button>`).join("")}${E.length > 12 ? `+${E.length - 12}` : ""}</span>` : ""; };
const eco = v => `<span class="eco">${Object.entries(TYPES).map(([k, [c, n]]) => `<button class="${c} ${utilise(k) ? "use" : ""} ${v.fil === k ? "on" : ""}" data-f="${k}" title="Montrer seulement ce type">${n}</button>`).join("")}</span>`;
const portrait = () => {
  const s = actor.system, hp = s.attributes.hp, val = hp.value ?? 0, max = hp.effectiveMax ?? hp.max ?? 0, dc = s.attributes.spell?.dc ?? s.attributes.spelldc ?? s.abilities?.[s.attributes.spellcasting]?.dc;
  const mort = val <= 0 && max > 0, d = s.attributes.death, src = actor.img || token?.document.texture.src || "icons/svg/mystery-man.svg";
  return `<div class="perso"><button class="${mort ? "ko" : ""}" data-a="portrait" style="background-image:url('${esc(src.replace(/ /g, "%20").replace(/['()\\]/g, x => "%" + x.charCodeAt(0).toString(16)))}')" title="${mort && !pnj(actor) ? "Lancer une Death Save" : `Ouvrir la fiche${game.user.isGM ? " (clic droit : montrer l'image aux joueurs, sans le nom)" : ""}`}" aria-label="${mort && !pnj(actor) ? "Lancer une Death Save" : "Ouvrir la fiche"}">${mort ? `<span class="mort">${ic("death-skull")}${pnj(actor) ? "Vaincu" : "Death Save"}</span>` : ""}</button>
  <span class="ecu ca"><small>CA</small><span>${s.attributes.ac?.value ?? "–"}</span></span>${dc ? `<span class="ecu dc"><small>DC</small><span>${dc}</span></span>` : ""}
  ${pnj(actor) ? "" : `<strong>${esc(actor.name.split(" ")[0])}</strong>`}
  ${mort && !pnj(actor) && game.user.isGM && d ? `<div class="dsv" title="Death Saves, visible par le MJ seulement"><span>✓ ${d.success}</span><span>✗ ${d.failure}</span></div>` : ""}
  <div class="pv" title="Points de vie"><b style="width:${max ? Math.clamp(val / max * 100, 0, 100) : 0}%"></b>${Number(hp.temp) ? `<i class="tmp"></i>` : ""}<span>${val} / ${max}${Number(hp.temp) ? ` +${hp.temp}` : ""}</span></div></div>`;
};
const fleches = (v, n) => { v.pg = Math.clamp(v.pg, 0, n - 1); return n > 1 ? `<button class="fl" data-a="pgm" ${v.pg ? "" : "disabled"} aria-label="Page précédente">‹</button>${v.pg + 1} / ${n}<button class="fl" data-a="pgp" ${v.pg < n - 1 ? "" : "disabled"} aria-label="Page suivante">›</button>` : ""; };
const jets = v => {
  const A = actor.system.abilities ?? {}, K = CONFIG.DND5E.abilities, sk = actor.system.skills ?? {};
  const sv = a => typeof a.save === "object" ? a.save?.value ?? 0 : a.save ?? a.mod;
  if (v.pg) return `<div class="jets sk">${Object.entries(sk).map(([k, s]) => `<button class="${s.value >= 1 ? "m" : ""}" title="${esc(CONFIG.DND5E.skills[k]?.label ?? k)}" data-jet="skill" data-k="${k}"><span>${esc(CONFIG.DND5E.skills[k]?.label ?? k)}</span><b>${sg(s.total)}</b></button>`).join("")}</div>`;
  return `<div class="jets">${["str", "dex", "con", "int", "wis", "cha"].filter(k => A[k]).map(k => `<div><h5>${esc((K[k]?.abbreviation ?? k).toUpperCase())}</h5><button data-jet="test" data-k="${k}">${sg(A[k].mod)}<small>Test</small></button><button class="${A[k].proficient ? "m" : ""}" data-jet="save" data-k="${k}">${sg(sv(A[k]))}<small>Save</small></button></div>`).join("")}</div>`;
};
const combattant = () => game.combat?.started ? game.combat.combatants.find(c => c.tokenId === token?.id || (c.actorId === actor.id && !pnj(actor))) : null;
const boutons = () => {
  const c = combattant(), monTour = c && game.combat.combatant?.id === c.id;
  return `<div class="dr"><button class="fin g" data-a="fin" ${monTour ? "" : "disabled"} style="${monTour ? "" : "opacity:.45;cursor:default"}" title="${monTour ? "Passer au suivant" : "Ce n'est pas son tour"}">Fin du tour</button>
  ${pnj(actor) ? "" : `<button data-a="rc" title="Repos court" aria-label="Repos court">${ic("campfire")}</button><button data-a="rl" title="Repos long" aria-label="Repos long">${ic("camping-tent")}</button>`}
  <button class="g" data-a="reg" title="Apparence" aria-label="Apparence">${ic("cog")}</button></div>`;
};
const largeur = () => { const s = ui.sidebar?.element, r = (s?.[0] ?? s)?.getBoundingClientRect?.(); return r && r.width && r.left > innerWidth / 2 ? r.left : innerWidth; };
const vueJoueur = c => {
  const { D, v } = c, z = zoom(), petit = innerWidth <= 820, u = (petit ? 40 : 44) * z + 4, zt = Math.max(.8, z);
  const n = Math.clamp(Math.floor((largeur() - 16 - (petit ? 46 : 132 * z + 10 + 62 + 12 + 82 * zt)) / u), 5, cases()), r = n < 9 ? 3 : 2, per = n * r;
  let L = [];
  if (v.tab === "x") { L = barre(D).map((e, j) => ({ e, j })); let d = L.length; while (d && !L[d - 1].e) d--; const t = Math.max(per, Math.ceil(d / per) * per); while (L.length < t) L.push({ e: null, j: L.length }); L = L.slice(0, t); }
  else if (v.tab !== "j") L = D.L.filter(e => v.tab === "s" ? e.g === "s" && (v.lv == null || e.l === v.lv) && (v.tous || !e.np) : e.g === v.tab).map(e => ({ e }));
  const np = v.tab === "j" ? 2 : Math.max(1, Math.ceil(L.length / per)), fl = fleches(v, np), V = L.slice(v.pg * per, v.pg * per + per);
  const sig = (a, t) => `<button class="bk mat" data-a="${a}">${t}</button>`;
  const outils = (v.tab === "s" && D.L.some(e => e.g === "s" && e.np) ? sig("tous", v.tous ? "Préparés seulement" : "Tout le grimoire") : "") + (v.tab === "x" ? sig("auto", "Remplir") : "") + (v.tab === "j" ? sig(v.pg ? "pgm" : "pgp", v.pg ? "Sauvegardes et tests" : "Skills") : fl);
  const la = ONGLETS.filter(([g]) => g === "x" || g === "j" || D.L.some(e => e.g === g));
  if (!la.some(([g]) => g === v.tab)) v.tab = "x";
  return portrait() + `<div class="pan">${signets(c, outils)}<div class="corps mat"><div class="ctr" style="width:calc(var(--u)*${n} + ${4 * (n - 1)}px)"><div class="ong">${la.map(([g, t]) => `<button data-g="${g}" class="${v.tab === g ? "on" : ""}">${t}</button>`).join("")}</div>
  ${v.tab === "j" ? jets(v) : `<div class="gr" style="--n:${n};--rg2:${r}">${V.map(({ e, j }) => e ? cell(e, c, `draggable="true" ${j != null ? `data-j="${j}"` : ""}`) : `<span class="c v" data-j="${j}"></span>`).join("")}${v.tab === "x" ? "" : `<span class="c v"></span>`.repeat(Math.max(0, per - V.length))}</div>`}
  <div class="bas">${D.base.map(e => cell(e, c)).join("")}${eco(v)}</div></div>${boutons()}</div>${reglages(D)}</div>`;
};
const brut = h => { const d = document.createElement("div"); d.innerHTML = String(h ?? "").replace(/@UUID\[[^\]]*\]\{([^}]*)\}/g, "$1").replace(/@UUID\[[^\]]*\]/g, "").replace(/@\w+\[([^\]|]*)[^\]]*\](\{([^}]*)\})?/g, (_, a, b, c) => c || a).replace(/\[\[[^\]]*\]\](\{([^}]*)\})?/g, "$2").replace(/&(?:amp;)?Reference\[(?:[^\]=]*=)?\"?([^\]\s\"]*)[^\]]*\](\{([^}]*)\})?/gi, (_, a, b, c) => c || a); return d.textContent.replace(/\s+/g, " ").trim(); };
const resume = e => {
  const P = [];
  for (const a of e.acts.slice(0, 2)) {
    const lb = a.labels ?? {};
    if (a.type === "attack" && lb.toHit) P.push(`${String(lb.toHit).replace(/\s+/g, "")}`);
    const dm = (lb.damages ?? lb.damage ?? []); const t = Array.isArray(dm) ? dm.map(x => x.label ?? x.formula).filter(Boolean).join(" et ") : "";
    if (a.save?.dc?.value) P.push(`DC ${a.save.dc.value} ${[...(a.save.ability ?? [])].map(k => (CONFIG.DND5E.abilities[k]?.abbreviation ?? k).toUpperCase()).join("/")}`);
    if (t) P.push(t);
  }
  const txt = e.it.system.identified === false ? "" : brut(e.it.system.description?.value);
  const s = [...new Set(P)].join(", ");
  return s || (txt.length > 110 ? txt.slice(0, 108).replace(/\s\S*$/, "") + "…" : txt);
};
const recharge = it => { const r = it.system.uses?.recovery?.find?.(x => x.period === "recharge"); return r ? ` (${r.formula && r.formula !== "6" ? `${r.formula}-6` : "6"})` : ""; };
// recharge sur un d6 : le bouton s'allume au début du tour du monstre, une seule fois par tour
const aLancer = new Map();
const videRecharge = it => !!recharge(it) && Number(it.system.uses?.max) > 0 && !(Number(it.system.uses.value) > 0);
const preparerRecharges = a => { if (a) aLancer.set(a.uuid, new Set([...a.items].filter(videRecharge).map(i => i.id))); };
const puceRecharge = it => {
  if (!videRecharge(it)) return "";
  const n = recharge(it).trim().slice(1, -1), ok = !combattant() || aLancer.get(actor.uuid)?.has(it.id);
  return ok ? `<span class="rch" data-rc="${it.id}" role="button">${ic("dice")}Lancer la recharge (${n})</span>` : `<span class="rch non">Recharge à son prochain tour (${n})</span>`;
};
const lancerRecharge = async id => {
  const it = actor.items.get(id), d = aLancer.get(actor.uuid); if (!it || !videRecharge(it) || combattant() && !d?.has(id)) return;
  d?.delete(id); maj(); await it.system.uses.rollRecharge(); maj();
};
const vueMonstre = c => {
  const { D, v } = c, s = actor.system, K = CONFIG.DND5E, A = s.abilities ?? {}, per = 8;
  const lgd = legendaires(D), rl = reserve(s.resources?.legact);
  if (!["x", "s", "t", "g"].includes(v.tab) || v.tab === "g" && !lgd.length) v.tab = "x";
  const L = v.tab === "t" ? D.traits : v.tab === "g" ? lgd : D.L.filter(e => v.tab === "s" ? e.g === "s" && (v.lv == null || e.l === v.lv) : e.g !== "s" && !seulLeg(e));
  const np = Math.max(1, Math.ceil(L.length / per)), fl = fleches(v, np), V = L.slice(v.pg * per, v.pg * per + per);
  const sv = a => typeof a.save === "object" ? a.save?.value ?? 0 : a.save ?? a.mod;
  const mv = s.attributes.movement ?? {}, noms = { walk: "", fly: "vol ", swim: "nage ", climb: "escalade ", burrow: "fouissement " };
  const vit = Object.entries(noms).filter(([k]) => Number(mv[k])).map(([k, n]) => `${n}${mv[k]} ${mv.units === "m" ? "m" : "pi"}`).join(", ") || "0 pi";
  const liste = (t, d) => { const x = s.traits?.[t]; const n = [...(x?.value ?? [])].map(k => (d[k]?.label ?? d[k] ?? k)); if (x?.custom) n.push(x.custom); return n.join(", "); };
  const se = s.attributes.senses ?? {}, sr = se.ranges ?? se, sens = Object.entries(K.senses ?? {}).filter(([k]) => Number(sr[k])).map(([k, n]) => `${n?.label ?? n} ${sr[k]} pi`).join(", ");
  const sk = Object.entries(s.skills ?? {}).filter(([, x]) => x.value > 0);
  const lignes = [["Skills", sk.map(([k, x]) => `<button data-jet="skill" data-k="${k}">${esc(K.skills[k]?.label ?? k)} ${sg(x.total)}</button>`).join(", ")], ["Vulnérabilités", esc(liste("dv", K.damageTypes))], ["Résistances", esc(liste("dr", K.damageTypes))], ["Immunités", esc([liste("di", K.damageTypes), liste("ci", K.conditionTypes)].filter(Boolean).join(", "))], ["Sens", esc(sens)]].filter(x => x[1]);
  const ty = s.details?.type, cr = s.details?.cr;
  const sous = [ty?.label ?? K.creatureTypes[ty?.value]?.label ?? "", K.actorSizes[s.traits?.size]?.label, s.details?.alignment].filter(Boolean).join(", ");
  return portrait() + `<div class="pan">${signets(c)}<div class="corps bloc mat"><div class="fi"><h2>${esc(token?.name ?? actor.name)}<span><button data-a="prev" title="Monstre précédent" aria-label="Monstre précédent">‹</button><button data-a="next" title="Monstre suivant" aria-label="Monstre suivant">›</button></span></h2><p class="ty">${esc(sous)}</p><hr>
  <p><b>CA</b> ${s.attributes.ac?.value ?? "–"} &nbsp;<b>PV</b> ${s.attributes.hp.max}${s.attributes.hp.formula ? ` (${esc(s.attributes.hp.formula)})` : ""} &nbsp;<b>Vitesse</b> ${vit}</p><hr class="cache">
  <div class="ab cache">${["str", "dex", "con", "int", "wis", "cha"].filter(k => A[k]).map(k => { const n = (K.abilities[k]?.abbreviation ?? k).toUpperCase(); return `<div><b>${n}</b><button data-jet="test" data-k="${k}" title="Test de ${n}">${A[k].value} (${sg(A[k].mod)})</button><button class="${A[k].proficient ? "pro" : ""}" data-jet="save" data-k="${k}" title="Sauvegarde de ${n}">${ic("bordered-shield")}${sg(sv(A[k]))}</button></div>`; }).join("")}</div><hr class="cache">
  <div class="cache">${lignes.map(([a, b]) => `<p><b>${a}</b> ${b}</p>`).join("")}${cr != null ? `<p><b>CR</b> ${{ 0.125: "1/8", 0.25: "1/4", 0.5: "1/2" }[cr] ?? cr}</p>` : ""}</div></div>
  <div class="ac"><div class="ong"><button class="on">${v.tab === "x" ? "Actions" : v.tab === "t" ? "Traits" : v.tab === "g" ? (lgd.some(e => e.t !== "lair") ? `Actions légendaires${rl != null ? ` : ${rl} sur ${s.resources.legact.max}` : ""}` : "Actions de repaire") : v.lv ? `Sorts de niveau ${RO[v.lv]}` : "Cantrips"}</button><span class="outils">${fl}</span></div>
  <div class="li" style="${V.length < 5 ? "--lc:1" : cases() > 18 && largeur() > 180 + 1280 * Math.max(.8, zoom()) ? "--lc:3" : ""}">${V.map(e => `<button data-i="${e.it.id}" ${e.act ? `data-act="${e.act}"` : ""} class="${videRecharge(e.it) ? "rech " : ""}${vide(e, c.S, c.P) || (v.fil && !e.leg && e.t !== v.fil) || (e.cout && rl != null && e.cout > rl) ? "off" : ""}"><span class="c ${TT(e)}">${img(e)}<s></s></span><span><span class="dit"><strong>${esc(e.nom ?? e.it.name)}${e.cout > 1 ? ` (coûte ${e.cout})` : e.t === "lair" ? " (repaire)" : e.t === "mythic" ? " (mythique)" : ""}${recharge(e.it)}${e.r != null ? ` [${e.r}]` : ""}.</strong> ${esc(resume(e))}${e.k ? " <em>Concentration.</em>" : ""}</span>${puceRecharge(e.it)}</span></button>`).join("")}</div>
  <div class="bas">${D.base.map(e => cell(e, c)).join("")}${eco(v)}</div></div>${boutons()}</div>${reglages(D)}</div>`;
};
const sombre = h => { let c = [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)); const l = .3 * c[0] + .59 * c[1] + .11 * c[2]; if (l > 88) c = c.map(v => v * 88 / l); return `rgb(${c.map(Math.round)})`; };
const styleDe = a => { if (pnj(a)) return "noir"; const k = Object.values(a.classes ?? {}).sort((x, y) => (y.system.levels ?? 0) - (x.system.levels ?? 0))[0]; return CLASSES[k?.system.identifier] ?? "cuir"; };
const motifDe = a => { const m = (pnj(a) ? game.settings.get(ID, "motifMonstres") : drapeau(a, "motif")) || ""; return MOTIFS[m] ? m : ""; };
const couleur = () => (pnj(actor) ? game.settings.get(ID, "couleurMonstres") : drapeau(actor, "couleur")) || "";
const reglages = D => {
  const base = STYLES[styleDe(actor)], c = couleur();
  if (panneau === "auto") { const k = drapeau(actor, "auto") ?? DEFAUT_AUTO; return `<div class="reg"><span>Remplir ma barre avec</span><div class="cho">${AUTO.filter(([, , f]) => D.L.some(f)).map(([id, n, f]) => `<label><input type="checkbox" data-au="${id}" ${k[id] ? "checked" : ""}>${n} <small>${D.L.filter(f).length}</small></label>`).join("")}</div><label style="display:flex;gap:7px;align-items:center"><input type="checkbox" data-nv ${drapeau(actor, "nouveautes") === true ? "checked" : ""} style="width:18px;height:18px;margin:0">Ajouter les nouveautés</label><div class="bt"><button data-a="remplir">Remplir</button><button data-a="vider">Vider</button><button data-a="annuler" ${avant?.id === actor.uuid ? "" : "disabled"}>Annuler</button></div></div>`; }
  if (panneau === "reg") return `<div class="reg"><span>Couleur du fond</span><div class="cou">${FOND.map(([n, x]) => `<button data-c="${x}" title="${n}" aria-label="${n}" class="mat ${c === x ? "on" : ""}" style="--col:${x || base}"></button>`).join("")}</div><span>Texture du fond</span><div class="cou tex">${Object.entries(MOTIFS).map(([k, n]) => { const o = k === styleDe(actor), t = `${n}${o ? " (originale)" : ""}`; return `<button data-mo="${o ? "" : k}" data-m="${k}" title="${t}" aria-label="${t}" class="mat ${(motifDe(actor) || styleDe(actor)) === k ? "on" : ""}"></button>`; }).join("")}</div><label>Autre couleur<input data-coul type="color" value="${c || base}"></label><label>Police<select data-police><option value="">Originale</option>${polices().map(f => `<option value="${esc(f)}" style="font-family:'${esc(f)}'" ${f === game.settings.get(ID, "police") ? "selected" : ""}>${esc(f)}</option>`).join("")}</select></label><label><span>Taille : <span class="zv">${Math.round(zoom() * 100)} %</span></span><input data-taille type="range" min="0.7" max="1.6" step="0.05" value="${zoom()}"></label><label><span>Largeur : <span class="lv">${cases()} cases</span></span><input data-large type="range" min="13" max="30" step="1" value="${cases()}"></label></div>`;
  return "";
};
const polices = () => { const F = foundry.applications?.settings?.menus?.FontConfig ?? globalThis.FontConfig; try { return Object.keys(F.getAvailableFontChoices()).filter(f => !/awesome|modesto-?icon/i.test(f)).sort(); } catch { return Object.keys(CONFIG.fontDefinitions ?? {}).sort(); } };
const poser = () => { const f = game.settings.get(ID, "police"); for (const k of ["--f", "--ft"]) f ? el.style.setProperty(k, `"${f}", sans-serif`) : el.style.removeProperty(k);  el.classList.toggle("etroit", pnj(actor) && innerWidth > 820 && largeur() < 166 + 740 * Math.max(.8, zoom())); el.style.setProperty("--wl", cases() / 14); el.style.setProperty("--z", zoom()); el.style.setProperty("--zt", Math.max(.8, zoom())); el.style.setProperty("--lg", `${largeur() - 24}px`); el.style.setProperty("--cx", `${Math.round(largeur() / 2)}px`); };
const dessiner = () => {
  minuterie = 0;
  if (!el) return;
  if (!actor || !token || !canvas.ready) { el.hidden = true; el.replaceChildren(); document.body.classList.remove("dom-hud-on"); cacherFiche(); return; }
  try {
    const t0 = performance.now(), D = sources = lire(actor), c = { D, v: vue(), S: emplacements(actor), P: pacte(actor) };
    const s = styleDe(actor); el.dataset.s = s; el.dataset.m = motifDe(actor); el.style.setProperty("--col", sombre(couleur() || STYLES[s])); poser();
    el.innerHTML = pnj(actor) ? vueMonstre(c) : vueJoueur(c);
    const neuf = el.hidden; el.hidden = false; document.body.classList.add("dom-hud-on"); if (!neuf) el.style.animation = "none"; else el.style.animation = "";
    DomHud.ms = performance.now() - t0;
  } catch (err) { console.error("HUD de Dom |", err); el.hidden = true; document.body.classList.remove("dom-hud-on"); }
};
const maj = () => { if (!minuterie) minuterie = setTimeout(dessiner, 40); };
const choisir = () => {
  const C = canvas.tokens?.controlled ?? [], t = C.length === 1 && C[0].actor?.isOwner && ["character", "npc"].includes(C[0].actor.type) ? C[0] : null;
  if (t !== token) { panneau = null; cacherFiche(); }
  token = t; actor = t?.actor ?? null; maj();
};

/* ---------- fiche au survol ---------- */
let survol = 0;
const cacherFiche = () => { survol++; if (tip) tip.hidden = true; };
const porteeDe = e => { const s = e.it.system, lb = e.it.labels ?? {}, a = e.acts[0]; return lb.range || a?.labels?.range || (s.range?.reach ? `Allonge ${s.range.reach} pi` : ""); };
const montrerFiche = async (cible, e) => {
  const moi = ++survol, it = e.it, s = it.system, cache = s.identified === false && !game.user.isGM, lb = it.labels ?? {}, a = e.acts[0];
  const L = [], act = s.activation ?? a?.activation;
  const tps = TEMPS[act?.type] ? (["minute", "hour", "day"].includes(act.type) ? `${act.value ?? 1} ${TEMPS[act.type]}${(act.value ?? 1) > 1 ? "s" : ""}` : TEMPS[act.type]) : "";
  if (tps && e.g !== "t") L.push([e.g === "s" ? "Temps d’incantation" : "Utilisation", tps]);
  if (!cache) {
    const p = porteeDe(e); if (p) L.push(["Portée", p]);
    if (e.g === "s") {
      const c = ["vocal", "somatic", "material"].filter(k => s.properties?.has?.(k)).map(k => k[0].toUpperCase()).join(", ");
      if (c) L.push(["Composantes", c + (s.materials?.value ? ` (${brut(s.materials.value)})` : "")]);
      const d = lb.duration || ""; if (d) L.push(["Durée", (e.k && !/concentration/i.test(d) ? "Concentration, " : "") + d]);
    } else if (it.type === "weapon" || a?.type === "attack") { const r = resume(e); if (r) L.push(["Attaque", r]); }
  }
  if (e.src) {
    L.unshift(["Vient de", e.src.o.name]); const c = e.src.c;
    if (c) L.splice(1, 0, [c.m > 1 ? "Charges" : "Charge", `${c.v} sur ${c.m}${c.p ? `, revient : ${c.p}` : ""}`]);
  }
  const sous = e.g === "s" ? `${e.l ? `Niveau ${e.l}, ` : ""}${CONFIG.DND5E.spellSchools[s.school]?.label ?? ""}${e.l ? "" : " cantrip"}${e.rit ? " (rituel)" : ""}` : cache ? "Objet non identifié" : [CONFIG.Item.typeLabels?.[it.type] ? game.i18n.localize(CONFIG.Item.typeLabels[it.type]) : "", CONFIG.DND5E.itemRarity?.[s.rarity]].filter(Boolean).join(", ");
  tip.innerHTML = `<div class="te"><div><h4>${esc(it.name)}</h4><i>${esc(sous)}</i></div>${img(e)}</div><hr>${L.map(([l, v]) => `<p><b>${l} :</b> ${esc(v)}</p>`).join("")}<div class="tx"></div>${e.np ? `<p class="al">${e.sac ? `${e.src?.lie ? `${esc(e.src.o.name)} : ` : ""}${phraseEtat(e.sac)}` : it.type === "weapon" ? "Pas équipé" : e.rit ? "Pas préparé, possible en rituel" : "Pas préparé"}</p>` : ""}`;
  const placer = () => {
    tip.hidden = false; const r = cible.getBoundingClientRect(), w = tip.offsetWidth, h = tip.offsetHeight, tx = tip.querySelector(".tx");
    tx.classList.toggle("long", tx.scrollHeight > tx.clientHeight + 4 && tx.scrollTop + tx.clientHeight < tx.scrollHeight - 4);
    let x = r.left + r.width / 2 - w / 2, y = r.top - h - 10; if (y < 8) { y = 8; x = r.right + 12 + w < innerWidth ? r.right + 12 : r.left - w - 12; }
    const f = e.cote?.getBoundingClientRect(); if (f && (f.right + 10 + w < innerWidth || f.left - 10 - w > 0)) { x = f.right + 10 + w < innerWidth ? f.right + 10 : f.left - 10 - w; y = Math.clamp(r.top, 8, Math.max(8, innerHeight - h - 8)); }
    tip.style.left = `${Math.clamp(x, 8, Math.max(8, innerWidth - w - 8))}px`; tip.style.top = `${y}px`;
  };
  await new Promise(r => setTimeout(r, 140));
  if (moi !== survol) return;
  placer();
  const src = cache ? s.unidentified?.description ?? "" : s.description?.value ?? "";
  if (!src) return;
  const TE = foundry.applications?.ux?.TextEditor?.implementation ?? globalThis.TextEditor;
  const h = await TE.enrichHTML(src, { relativeTo: it, rollData: it.getRollData?.() ?? {}, secrets: game.user.isGM, async: true });
  if (moi !== survol) return;
  tip.querySelector(".tx").innerHTML = h; placer();
};

const montrerEffet = async (cible, f) => {
  const moi = ++survol; await new Promise(r => setTimeout(r, 140)); if (moi !== survol) return;
  const d = f.duration?.label, src = f.description || CONFIG.DND5E.conditionTypes?.[[...f.statuses][0]]?.description || "";
  tip.innerHTML = `<div class="te"><div><h4>${esc(f.name)}</h4><i>Effet actif</i></div><img src="${esc(f.img)}" alt="" style="background:#2a1d14"></div><hr>${d && !/^(none|aucune?)$/i.test(d) ? `<p><b>Durée :</b> ${esc(d)}</p>` : ""}${f.parent && f.parent !== actor ? `<p><b>Source :</b> ${esc(f.parent.name)}</p>` : ""}<div class="tx">${esc(brut(src))}</div>`;
  tip.hidden = false; const r = cible.getBoundingClientRect(); tip.style.left = `${Math.clamp(r.left - 40, 8, innerWidth - tip.offsetWidth - 8)}px`; tip.style.top = `${Math.max(8, r.top - tip.offsetHeight - 10)}px`;
};

/* ---------- équiper un objet rangé dans le sac ---------- */
const CORPS = [
  ["au cou", 1, /amulet|necklace|pendant|pendentif|coll?ier|periapt|m[ée]daill/i], ["sur le dos", 1, /cloak|\bcape\b|mantle|manteau/i],
  ["aux pieds", 1, /boots|slippers|shoes|sandals|bottes|souliers|sandales/i], ["aux mains", 1, /gloves|gauntlets|\bgants\b|gantelets/i],
  ["aux poignets", 1, /bracers|bracelet|brassard/i], ["sur la tête", 1, /\bhelm|\bhat\b|\bcap\b|crown|circlet|headband|casque|chapeau|couronne|bandeau/i],
  ["sur les yeux", 1, /goggles|lenses|eyes of|lunettes/i], ["à la taille", 1, /\bbelt\b|girdle|ceinture/i]
];
const genreObjet = it => {
  const t = it.system.type?.value ?? "", n = it.name;
  if (it.type === "weapon") return /^(simple|martial)/.test(t) && !/unarmed|mains nues/i.test(n) ? { k: "arme", h: it.system.properties?.has?.("two") ? 2 : 1 } : null;
  if (it.type !== "equipment") return null;
  if (t === "shield") return { k: "bouclier", h: 1 };
  if (["light", "medium", "heavy"].includes(t)) return { k: "sur toi comme armure", max: 1 };
  if (t === "ring" || /\bring of\b|\banneau\b|\bbague\b/i.test(n)) return { k: "aux doigts", max: 2 };
  const c = CORPS.find(x => x[2].test(n)); return c ? { k: c[0], max: c[1] } : null;
};
// ce qui occupe déjà la place : les échanges possibles, et si les deux objets peuvent rester
const conflits = (a, it) => {
  const g = genreObjet(it); if (!g) return { deja: [], choix: [], ok: true };
  const P = a.items.filter(i => i.id !== it.id && i.system.equipped === true && i.system.quantity !== 0).map(i => ({ i, g: genreObjet(i) })).filter(x => x.g);
  if (!g.h) { const D = P.filter(x => x.g.k === g.k).map(x => x.i), ok = D.length < g.max; return { deja: ok ? [] : D, choix: ok ? [] : D.map(i => [i]), ok, ou: g.k }; }
  const T = P.filter(x => x.g.h), W = T.filter(x => x.g.k === "arme"), S = T.filter(x => x.g.k === "bouclier"), pris = T.reduce((n, x) => n + x.g.h, 0), libre = x => pris - x.g.h + g.h <= 2;
  const bou = g.k === "bouclier", ok = pris + g.h <= 2 && !(bou && S.length);
  if (ok && (bou || !W.length)) return { deja: [], choix: [], ok };
  let C = bou && S.length ? S.filter(libre) : ok ? W : T.filter(libre); C = C.map(x => [x.i]);
  if (!C.length) C = [T.map(x => x.i)];
  return { deja: T.map(x => x.i), choix: C, ok, ou: "dans les mains" };
};
const liste = L => L.map(i => i.name).join(L.length > 2 ? ", " : " et ");
const equiper = async (e, ev) => {
  const it = e.src?.lie ? e.src.o : e.it, a = it.parent, c = conflits(a, it); dernier = { a, t: Date.now() };
  const enCombat = !!game.combat?.started && game.combat.combatants.some(x => x.actor?.uuid === a.uuid), cout = enCombat && genreObjet(it)?.k === "arme" && game.settings.get(ID, "armeBonus"), prise = cout && depense.get(a.uuid)?.has("bonus");
  const B = c.choix.map((L, j) => ({ action: `r${j}`, label: `À la place de ${liste(L)}`, default: !j }));
  B.push({ action: "plus", label: !c.deja.length ? "Équiper" : c.ok ? "Les deux, un dans chaque main" : "Équiper sans rien ranger", default: !B.length }, { action: "sans", label: "Utiliser sans équiper" }, { action: "non", label: "Annuler" });
  const r = await foundry.applications.api.DialogV2.wait({ classes: ["dom-equip"], window: { title: "Équiper" }, position: { width: 420 }, rejectClose: false, buttons: B,
    content: `<p><strong>${esc(it.name)}</strong> est dans ton sac.</p>${c.deja.length ? `<p>Tu as déjà ${c.ou} : <strong>${esc(liste(c.deja))}</strong>.</p>` : ""}${e.sac.harm ? "<p>Il faudra aussi l’harmoniser pendant un repos court.</p>" : ""}${cout ? `<p>${prise ? "<strong>Ton action bonus est déjà utilisée ce tour-ci.</strong>" : "Équiper une arme prend ton <strong>action bonus</strong>."}</p>` : ""}` });
  if (r === "sans") return e.it.use({ event: ev, legacy: false });
  if (!r || r === "non") return;
  const L = r === "plus" ? [] : c.choix[Number(r.slice(1))] ?? [];
  await a.updateEmbeddedDocuments("Item", [{ _id: it.id, "system.equipped": true }, ...L.map(i => ({ _id: i.id, "system.equipped": false }))]);
  if (cout) { if (!depense.has(a.uuid)) depense.set(a.uuid, new Set()); depense.get(a.uuid).add("bonus"); maj(); }
  ui.notifications.info(`${it.name} : équipé.${L.length ? ` Rangé dans le sac : ${liste(L)}.` : ""}${cout ? " Action bonus utilisée." : ""}`);
};

/* ---------- gestes ---------- */
const trouver = id => sources && [...sources.L, ...sources.base, ...sources.traits].find(e => e.it.id === id);
const voisin = async n => {
  const T = canvas.tokens.placeables.filter(t => t.actor?.type === "npc" && t.actor.isOwner), o = game.combat?.turns?.map(c => c.tokenId) ?? [], rang = t => { const i = o.indexOf(t.id); return i < 0 ? 999 : i; };
  T.sort((a, b) => rang(a) - rang(b) || a.name.localeCompare(b.name) || a.id.localeCompare(b.id)); if (!T.length) return;
  const t = T[(T.indexOf(token) + n + T.length) % T.length]; t.control({ releaseOthers: true }); canvas.animatePan({ x: t.center.x, y: t.center.y, duration: 250 });
};
const GESTES = {
  portrait(ev) { const hp = actor.system.attributes.hp.value ?? 0; if (hp <= 0 && !pnj(actor)) return actor.rollDeathSave({ event: ev, legacy: false }); return actor.sheet.render(true); },
  stop(ev) { const e = actor.effects.get(ev.target.closest("[data-cid]")?.dataset.cid); return actor.endConcentration(e); },
  fin() { const c = combattant(); if (c && game.combat.combatant?.id === c.id) return game.combat.nextTurn(); },
  rc() { return actor.shortRest(); }, rl() { return actor.longRest(); },
  reg() { panneau = panneau === "reg" ? null : "reg"; }, auto() { panneau = panneau === "auto" ? null : "auto"; },
  tous() { const v = vue(); v.tous = !v.tous; v.pg = 0; }, pgm() { vue().pg--; }, pgp() { vue().pg++; },
  prev() { return voisin(-1); }, next() { return voisin(1); },
  async remplir() { const k = drapeau(actor, "auto") ?? DEFAUT_AUTO, L = AUTO.filter(([id]) => k[id]).flatMap(([, , f]) => sources.L.filter(f)).filter(e => !e.np); avant = { id: actor.uuid, b: barre(sources) }; panneau = null; vue().pg = 0; await ecrireBarre(L); },
  async vider() { avant = { id: actor.uuid, b: barre(sources) }; vue().pg = 0; await ecrireBarre([]); },
  async annuler() { if (avant?.id !== actor.uuid) return; const b = avant.b; avant = null; vue().pg = 0; await ecrireBarre(b); }
};
const montrerImage = async () => {
  const image = actor?.img || token?.document.texture.src; if (!image || !game.user.isGM) return;
  const video = foundry.helpers.media.VideoHelper.hasVideoExtension(image), st = "display:block;margin:0 auto 8px;max-width:100%;max-height:320px;object-fit:contain";
  const oui = await foundry.applications.api.DialogV2.confirm({
    window: { title: "Montrer l'image", icon: "fa-solid fa-eye" }, position: { width: 380 }, rejectClose: false,
    content: `${video ? `<video src="${esc(image)}" style="${st}" autoplay loop muted></video>` : `<img src="${esc(image)}" alt="" style="${st}">`}<p style="text-align:center">Montrer cette image à tous les joueurs connectés? Le nom reste caché.</p>`,
    yes: { label: "Montrer", icon: "fa-solid fa-eye" }, no: { label: "Annuler", default: true }
  });
  if (!oui) return;
  game.socket.emit("shareImage", { image, title: "", caption: "", showTitle: false });
  ui.notifications.info("Image montrée aux joueurs, sans le nom.");
};
const JETS = { test: (k, ev) => actor.rollAbilityCheck({ ability: k, event: ev }), save: (k, ev) => actor.rollSavingThrow({ ability: k, event: ev }), skill: (k, ev) => actor.rollSkill({ skill: k, event: ev }) };
const clic = async ev => {
  const b = ev.target.closest("button"); if (!b || b.disabled || !actor) return; ev.preventDefault(); ev.stopPropagation();
  const pr = ev.target.closest(".rch"); if (pr) { cacherFiche(); return pr.dataset.rc ? lancerRecharge(pr.dataset.rc) : undefined; }
  const d = b.dataset, v = vue();
  if (d.i) { const e = trouver(d.i); cacherFiche(); if (d.act) return e?.acts.find(x => x.id === d.act)?.use({ event: ev }); if (e?.g === "t") return e.it.displayCard?.() ?? e.it.use({ event: ev }); if (e?.pack) { const [n] = await actor.createEmbeddedDocuments("Item", [game.items.fromCompendium(e.it)]); return n?.use({ event: ev, legacy: false }); } if (e?.sac?.sac) return equiper(e, ev); return e?.it.use({ event: ev, legacy: false }); }
  if (d.jet) return JETS[d.jet](d.k, ev);
  if (d.g) { v.tab = d.g; v.lv = null; v.pg = 0; }
  if (d.l) { v.tab = "s"; v.lv = Number(d.l); v.pg = 0; }
  if (d.f) v.fil = v.fil === d.f ? null : d.f;
  if (d.c != null) await mettreCouleur(d.c);
  if (d.mo != null) await (pnj(actor) ? game.settings.set(ID, "motifMonstres", d.mo) : marquer("motif", d.mo));
  if (d.a) await GESTES[d.a]?.(ev);
  cacherFiche(); maj();
};
const mettreCouleur = c => pnj(actor) ? game.settings.set(ID, "couleurMonstres", c) : marquer("couleur", c);
const brancher = () => {
  el = document.createElement("section"); el.id = "dom-hud"; el.hidden = true; el.setAttribute("aria-label", "HUD du personnage"); tip = document.createElement("div"); tip.id = "dom-tip"; tip.hidden = true; document.body.append(el, tip);
  el.addEventListener("click", clic);
  for (const t of ["pointerdown", "mousedown", "dblclick"]) el.addEventListener(t, e => e.stopPropagation());
  el.addEventListener("contextmenu", async e => {
    e.preventDefault(); e.stopPropagation(); if (e.target.closest('[data-a="portrait"]')) { cacherFiche(); return montrerImage(); } const f = e.target.closest("[data-ef]"); if (f) { cacherFiche(); const x = effets().find(y => y.uuid === f.dataset.ef); if (x?.isOwner) await x.deleteDialog(); return; } const c = e.target.closest(".c[data-i],[data-i]"); if (!c) return;
    if (c.dataset.j != null) { const T = barre(sources); T[c.dataset.j] = null; cacherFiche(); await ecrireBarre(T); } else trouver(c.dataset.i)?.it.sheet.render(true);
  });
  el.addEventListener("pointerover", e => { const c = e.target.closest("[data-i]"); if (!c || tire) return; if (c.contains(e.relatedTarget)) return; const x = trouver(c.dataset.i); if (x) montrerFiche(c.querySelector(".c") ?? c, x); });
  el.addEventListener("pointerover", e => { const b = e.target.closest("[data-ef]"); if (!b || b.contains(e.relatedTarget)) return; const f = effets().find(x => x.uuid === b.dataset.ef); if (f) montrerEffet(b, f); });
  el.addEventListener("pointerover", e => { const b = e.target.closest("[data-conc]"); if (!b || b.contains(e.relatedTarget)) return; const x = concentres().find(y => y.id === b.dataset.conc)?.it, f = x && (trouver(x.id) ?? { it: x, acts: activites(x), g: "s", l: x.system.level ?? 0, k: true, t: "" }); if (f) montrerFiche(b, f); });
  el.addEventListener("pointerout", e => { const b = e.target.closest("[data-ef],[data-conc]"); if (b && !b.contains(e.relatedTarget)) cacherFiche(); });
  el.addEventListener("pointerout", e => { const c = e.target.closest("[data-i]"); if (c && !c.contains(e.relatedTarget)) cacherFiche(); });
  el.addEventListener("wheel", e => { const tx = tip.querySelector(".tx"); if (tip.hidden || !tx || tx.scrollHeight <= tx.clientHeight) return; tx.scrollTop += e.deltaY * .5; tx.classList.toggle("long", tx.scrollTop + tx.clientHeight < tx.scrollHeight - 4); }, { passive: true });
  el.addEventListener("input", e => { const t = e.target; if ("taille" in t.dataset) { el.querySelector(".zv").textContent = `${Math.round(t.value * 100)} %`; } if ("large" in t.dataset) el.querySelector(".lv").textContent = `${t.value} cases`; if ("coul" in t.dataset) el.style.setProperty("--col", sombre(t.value)); });
  el.addEventListener("change", async e => {
    const t = e.target;
    if ("taille" in t.dataset) await game.settings.set(ID, "taille", Number(t.value));
    if ("large" in t.dataset) await game.settings.set(ID, "largeur", Number(t.value));
    if ("coul" in t.dataset) await mettreCouleur(t.value);
    if ("police" in t.dataset) await game.settings.set(ID, "police", t.value);
    if (t.dataset.au) await marquer("auto", { ...DEFAUT_AUTO, ...(drapeau(actor, "auto") ?? {}), [t.dataset.au]: t.checked ? 1 : 0 });
    if ("nv" in t.dataset) await marquer("nouveautes", t.checked);
    maj();
  });
  el.addEventListener("dragstart", e => { if (porte) return e.preventDefault(); const c = e.target.closest("[draggable]"), x = c && trouver(c.dataset.i); if (!x) return; tire = { id: x.it.id, j: c.dataset.j }; cacherFiche();
    e.dataTransfer.setData("text/plain", JSON.stringify(x.it.toDragData())); });
  const cible = e => e.target.closest(".gr .c[data-j]") || e.target.closest('.ong [data-g="x"]');
  el.addEventListener("dragover", e => { if (!pnj(actor) && cible(e)) e.preventDefault(); });
  el.addEventListener("drop", async e => {
    const c = cible(e); if (!c || pnj(actor)) return; e.preventDefault(); e.stopPropagation();
    let id = tire?.id; const de = tire?.j; tire = null;
    if (!id) { try { const o = JSON.parse(e.dataTransfer.getData("text/plain")), i = o.type === "Item" && await fromUuid(o.uuid); if (i?.parent?.uuid === actor.uuid) id = i.id; } catch { /* rien à déposer */ } }
    const x = id && trouver(id); if (!x) return; const T = barre(sources);
    if (c.dataset.j == null) { if (de != null || T.some(y => y?.it.id === id)) return; const j = T.findIndex(y => !y); if (j < 0) T.push(x); else T[j] = x; }
    else { const j = Number(c.dataset.j), autre = T[j] ?? null, vieux = T.findIndex(y => y?.it.id === id); if (de != null) T[de] = autre; else if (vieux >= 0) T[vieux] = null; T[j] = x; }
    await ecrireBarre(T);
  });
  // Shift enfoncé en cours de glissement : l'icône est enlevée si on la lâche ailleurs que sur une case
  addEventListener("dragover", e => { if (tire?.j != null && !pnj(actor)) { tire.ote = e.shiftKey; tire.qui = actor.uuid; } if (!tire?.ote) return; e.preventDefault(); e.dataTransfer.dropEffect = "move"; if (!el.contains(e.target)) e.stopPropagation(); }, true);
  addEventListener("drop", async e => {
    if (!tire?.ote || (el.contains(e.target) && cible(e))) return; e.preventDefault(); e.stopPropagation();
    const { j, id, qui } = tire; tire = null; if (actor?.uuid !== qui) return;
    const T = barre(sources); if (T[j]?.it.id !== id) return; T[j] = null; await ecrireBarre(T);
  }, true);
  addEventListener("dragend", () => { tire = null; });
  // Shift + glisser : les navigateurs ne démarrent pas de glissement quand Shift est enfoncé, alors on suit la souris nous-mêmes
  let porte = null;
  const lacher = () => { if (!porte) return; porte.ombre?.remove(); porte = null; tire = null; el.querySelector(".c.ote")?.classList.remove("ote"); };
  el.addEventListener("pointerdown", e => { const c = e.shiftKey && !e.button && e.target.closest(".gr .c[data-i][data-j]"); if (c && !pnj(actor)) porte = { id: c.dataset.i, j: Number(c.dataset.j), qui: actor.uuid, x: e.clientX, y: e.clientY, c }; }, true);
  addEventListener("pointermove", e => {
    if (!porte) return; if (!(e.buttons & 1)) return lacher();
    if (!porte.ombre) {
      if (Math.hypot(e.clientX - porte.x, e.clientY - porte.y) < 6) return;
      const o = porte.ombre = document.createElement("img"); o.id = "dom-ombre"; o.src = porte.c.querySelector("img")?.src ?? ""; o.alt = ""; document.body.append(o);
      porte.c.classList.add("ote"); tire = { id: porte.id, j: porte.j }; cacherFiche();
    }
    porte.ombre.style.left = `${e.clientX}px`; porte.ombre.style.top = `${e.clientY}px`; e.stopPropagation();
  }, true);
  addEventListener("pointerup", async e => {
    if (!porte) return; const { id, j, qui, ombre } = porte; lacher(); if (!ombre) return; e.stopPropagation();
    const stop = v => { v.stopPropagation(); v.preventDefault(); }; addEventListener("click", stop, { capture: true, once: true }); setTimeout(() => removeEventListener("click", stop, true), 50);
    if (actor?.uuid !== qui) return; const T = barre(sources); if (T[j]?.it.id !== id) return;
    const c = document.elementFromPoint(e.clientX, e.clientY)?.closest("#dom-hud .gr .c[data-j]");
    if (c) { const k = Number(c.dataset.j); if (k === j) return; const x = T[j]; T[j] = T[k] ?? null; T[k] = x; } else T[j] = null;
    await ecrireBarre(T);
  }, true);
  addEventListener("pointercancel", lacher); addEventListener("resize", maj);
};

/* ---------- menu des réactions de Midi-QOL ---------- */
const PHRASES = [
  ["is critically hit by", "reçoit un coup critique de"], ["is hit by", "est touché par"], ["is targeted by", "est ciblé par"], ["is missed by", "est manqué par"],
  ["is healed by", "est soigné par"], ["is damaged by", "est blessé par"], ["is about to be attacked by", "va être attaqué par"], ["is attacked by", "est attaqué par"],
  ["must save because of", "doit faire une sauvegarde contre"], ["failed a save because of", "a raté sa sauvegarde contre"], ["succeeded on a save because of", "a réussi sa sauvegarde contre"],
];
const phrase = t => { const m = t.match(/^(.*?)(?: and can use a reaction| et peut utiliser une réaction)\s*\.?$/i); if (!m) return null; const p = PHRASES.find(([en]) => m[1].includes(` ${en} `)); return (p ? m[1].replace(p[0], p[1]) : m[1]).replace(/ which fumbled$/, ", qui a fait un échec critique") + "."; };
const traduire = n => { for (const x of n.childNodes) { if (x.nodeType !== 3) { traduire(x); continue; } const t = phrase(x.data.trim()); if (t) x.data = t; } };
const habiller = (h, a, titre) => {
  const s = styleDe(a), col = (pnj(a) ? game.settings.get(ID, "couleurMonstres") : drapeau(a, "couleur")) || STYLES[s], f = game.settings.get(ID, "police");
  h.classList.add("dom-reac"); h.dataset.s = s; h.dataset.m = motifDe(a); h.style.setProperty("--col", sombre(col));
  if (f) for (const k of ["--f", "--ft"]) h.style.setProperty(k, `"${f}", sans-serif`);
  const t = h.querySelector(".window-header .window-title"); if (t && !t.parentElement.querySelector(".dr-t")) t.insertAdjacentHTML("beforebegin", `<span class="dr-t">${esc(titre)}</span>`);
};
const habillerReaction = app => {
  const h = app.element, a = app.data?.actor, B = app.data?.buttons, corps = h?.querySelector(".dialog-buttons"); if (!a || !B || !corps) return;
  habiller(h, a, "Réaction");
  const texte = corps.previousElementSibling; traduire(texte); texte.classList.add("dr-tx");
  const total = Number(app.data.timeout) || 0, passe = Math.max(0, (Date.now() - app.startTime) / 1000);
  const haut = document.createElement("div"); haut.className = "dr-h"; haut.innerHTML = `<img src="${esc(a.img)}" alt="" draggable="false"><div><strong>${esc(a.token?.name ?? a.name)}</strong></div>`;
  texte.before(haut); haut.lastElementChild.append(texte);
  if (total) haut.insertAdjacentHTML("afterend", `<div class="dr-b" title="Temps pour répondre"><i style="animation-duration:${total}s;animation-delay:-${passe}s"></i></div>`);
  corps.removeAttribute("style");
  for (const b of corps.querySelectorAll(".dialog-button")) {
    const act = fromUuidSync(B[b.dataset.button]?.key ?? "", { strict: false }), it = act?.item; if (!it) continue;
    const l = it.type === "spell" ? it.system.level ?? 0 : null, r = restant(a, it, [act]), nom = act._source?.name && !/^midi/i.test(act.name) && act.name !== it.name ? act.name : "";
    const sous = [nom, l == null ? "" : l ? `Sort de niveau ${l}` : "Cantrip", r == null ? "" : `${r} utilisation${r > 1 ? "s" : ""}`].filter(Boolean).join(", ");
    b.innerHTML = `<img src="${esc(it.img)}" alt="" draggable="false"><span><strong>${esc(it.name)}</strong>${sous ? `<small>${esc(sous)}</small>` : ""}</span>`;
    b.addEventListener("pointerover", e => { if (e.pointerType === "touch" || b.contains(e.relatedTarget)) return; montrerFiche(b, { it, acts: [act], g: l == null ? "c" : "s", l: l ?? 0, k: it.system.properties?.has?.("concentration"), rit: false, t: "reaction", cote: h }); });
    b.addEventListener("pointerout", e => { if (!b.contains(e.relatedTarget)) cacherFiche(); });
    b.addEventListener("click", cacherFiche);
  }
  const non = document.createElement("button"); non.type = "button"; non.className = "dr-n"; non.textContent = "Ne pas réagir"; non.addEventListener("click", () => app.close()); corps.append(non);
};

/* ---------- chat : replie seulement les très longues descriptions ---------- */
const LONG = 800, ouvertes = new Map();
const replierLongs = (msg, html) => {
  if (!game.settings.get(ID, "replier")) return;
  for (const d of html.querySelectorAll?.(".description.collapsible") ?? []) {
    if (d.textContent.replace(/\s+/g, " ").trim().length <= LONG) continue;
    d.classList.toggle("collapsed", !ouvertes.get(msg.id));
    html.addEventListener("click", () => setTimeout(() => ouvertes.set(msg.id, !d.classList.contains("collapsed"))));
  }
};
/* ---------- choix des cibles de Midi-QOL ---------- */
const habillerCibles = app => {
  const h = app.element, act = app.data?.activity, it = act?.item, a = act?.actor ?? app.data?.actor, form = h?.querySelector('[data-application-part="main"]'); if (!a || !it || !form) return;
  habiller(h, a, "Cibles"); h.classList.add("dom-cible");
  const liste = form.querySelector(".midi-qol-target-confirmation-list"), B = [...liste.querySelectorAll(".midi-qol-box")], max = app.data.maxTargets;
  for (const n of [...form.childNodes]) if (n !== liste) n.remove();
  const n = B.length, borne = Number.isFinite(max) && max > 0, moi = canvas.tokens.placeables.find(t => t.actor?.uuid === a.uuid)?.document.disposition ?? a.prototypeToken?.disposition ?? 0;
  liste.insertAdjacentHTML("beforebegin", `<div class="dr-h"><img src="${esc(it.img)}" alt="" draggable="false"><div><strong>${esc(it.name)}</strong><div class="dr-tx${borne && n > max ? " trop" : ""}">${n ? `${n} cible${n > 1 ? "s" : ""}${borne ? ` (maximum ${max})` : ""}` : "Aucune cible"}</div></div></div>`);
  for (const b of B) {
    const im = b.querySelector("img"), d = fromUuidSync(im?.id ?? "", { strict: false }); if (!d) continue;
    const nom = b.querySelector("strong")?.textContent.trim() ?? "", ami = moi && d.disposition === moi && d.actor?.uuid !== a.uuid, soi = d.actor?.uuid === a.uuid;
    b.innerHTML = `<img src="${esc(im.getAttribute("src"))}" alt="" draggable="false"><span><strong>${esc(nom)}</strong>${soi ? "<small>Toi</small>" : ami ? "<small>Allié</small>" : ""}</span><button type="button" title="Enlever" aria-label="Enlever ${esc(nom)}">✕</button>`;
    b.classList.toggle("ami", !!(ami || soi));
    b.querySelector("button").addEventListener("click", e => { e.preventDefault(); e.stopPropagation(); d.object?.setTarget(false, { user: game.user, releaseOthers: false }); });
  }
  liste.insertAdjacentHTML("afterend", `<p class="dr-i">${n ? "Shift + clic sur un jeton pour l’ajouter." : "Clique le jeton à cibler. Shift + clic pour en ajouter d’autres."}</p>`);
  for (const [k, l] of [["roll", "Lancer"], ["cancel", "Annuler"], ["clearTargets", "Tout enlever"]]) { const b = h.querySelector(`.form-footer [data-action="${k}"]`); if (b) { b.textContent = l; b.setAttribute("type", "button"); } }
};
// Automated Animations joue dès que le gabarit est posé : on attend « Lancer », et rien ne joue si le sort est annulé
const attendreCibles = () => new Promise(fin => {
  let app = null, oui = false, minuterie = null;
  const clic = e => { if (e.target.closest?.('[data-action="roll"]')) oui = true; };
  const a = Hooks.on("renderTargetConfirmationDialog", x => { if (app) return; app = x; clearTimeout(minuterie); x.element.addEventListener("click", clic, true); });
  const b = Hooks.on("closeTargetConfirmationDialog", x => { if (x === app) finir(oui); });
  const finir = r => { clearTimeout(minuterie); Hooks.off("renderTargetConfirmationDialog", a); Hooks.off("closeTargetConfirmationDialog", b); fin(r); };
  minuterie = setTimeout(() => finir(true), 2000);
});
const retenirAnimations = () => {
  if (!game.modules.get("midi-qol")?.active || !game.modules.get("autoanimations")?.active) return;
  for (const h of Hooks.events.createMeasuredTemplate ?? []) {
    if (!/flags\?\.dnd5e\?\.origin/.test(String(h.fn)) || !/templateAnimation/.test(String(h.fn))) continue;
    const jouer = h.fn;
    h.fn = async (gabarit, options, qui) => {
      const t = game.settings.get("midi-qol", "TargetConfirmation");
      if (qui === game.user.id && gabarit.flags?.dnd5e?.origin && t?.enabled && (t.hasAoE || t.always) && !(await attendreCibles())) return;
      return jouer(gabarit, options, qui);
    };
  }
};
/* ---------- toutes les fenêtres de demande (sorts, jets, questions) ---------- */
let dernier = null;
const demandeur = app => {
  let a = null; try { a = app.activity?.actor ?? app.item?.actor ?? app.config?.subject?.actor ?? app.config?.subject; } catch { /* fenêtre sans contexte */ }
  if (a?.documentName === "Actor") return a;
  if (!game.user.isGM && game.user.character) return game.user.character;
  return dernier && Date.now() - dernier.t < 120000 ? dernier.a : actor;
};
const FEN_EXCLUES = "style,table,iframe,canvas,nav.tabs,.tabs,.editor,prose-mirror,.dom-reac";
const habillerDemande = (app, h) => {
  h = h instanceof HTMLElement ? h : h?.[0] ?? app.element?.[0] ?? app.element; if (!h?.querySelector || h.classList.contains("dom-reac") && !h.classList.contains("dom-fen")) return;
  const connue = h.matches(".activity-usage,.roll-configuration") || h.querySelector(".cpr-dialog"), simple = app instanceof foundry.applications.api.DialogV2 || (globalThis.Dialog && app instanceof Dialog) || /ChoiceDialog/.test(app.constructor.name);
  if (!connue && (!simple || h.querySelector(FEN_EXCLUES) || h.scrollHeight > 640)) return;
  const a = demandeur(app); habiller(h, a?.documentName === "Actor" ? a : { type: "npc" }, app.title ?? h.querySelector(".window-title")?.textContent ?? "");
  h.classList.add("dom-fen");
};
// ouvre la fenêtre pour les zones et quand rien n'est ciblé; une seule fois par poste, pour respecter un choix fait ensuite
const activerCibles = async () => {
  if (!game.modules.get("midi-qol")?.active || !game.settings.get(ID, "cibles") || game.settings.get(ID, "ciblesPosees")) return;
  const t = game.settings.get("midi-qol", "TargetConfirmation") ?? {};
  await game.settings.set("midi-qol", "TargetConfirmation", { ...t, enabled: true, hasAoE: true, noneTargeted: true, gridPosition: { x: 1, y: 0 } });
  await game.settings.set(ID, "ciblesPosees", true);
};

// noms de dégâts retirés de D&D 5e 5.x mais encore demandés par Chris's Premades (« DND5E.DamageLightning »)
const nomsDegats = () => { const T = game.i18n.translations.DND5E ??= {}; for (const [k, v] of Object.entries(CONFIG.DND5E.damageTypes ?? {})) { const c = `Damage${k.charAt(0).toUpperCase()}${k.slice(1)}`; if (!game.i18n.has(`DND5E.${c}`)) T[c] = game.i18n.localize(v.label ?? k); } };

/* ---------- mises à jour ---------- */
const concerne = d => { let p = d; while (p) { if (p.uuid === actor?.uuid) return true; p = p.parent; } return false; };
const ecouter = () => {
  Hooks.on("controlToken", () => setTimeout(choisir, 0));
  Hooks.on("canvasReady", choisir); Hooks.on("canvasTearDown", () => { token = actor = null; maj(); });
  Hooks.on("deleteToken", () => setTimeout(choisir, 0));
  for (const h of ["updateActor", "createItem", "updateItem", "deleteItem", "createActiveEffect", "updateActiveEffect", "deleteActiveEffect"]) Hooks.on(h, d => { if (actor && concerne(d)) maj(); });
  for (const h of ["updateToken"]) Hooks.on(h, d => { if (d.id === token?.id && !token.document.actorLink) maj(); });
  const nouveau = c => { const a = c?.combatant?.actor; if (a) { depense.delete(a.uuid); preparerRecharges(a); } maj(); };
  Hooks.on("combatTurnChange", c => nouveau(c)); Hooks.on("combatStart", c => { depense.clear(); aLancer.clear(); maj(); }); Hooks.on("deleteCombat", () => { depense.clear(); aLancer.clear(); maj(); });
  Hooks.on("createChatMessage", m => {
    if (!game.combat?.started) return; const f = m.flags?.dnd5e?.activity, u = f?.uuid; if (!u) return;
    const act = fromUuidSync(u, { strict: false }), a = act?.actor ?? m.getAssociatedActor?.(), t = act?.activation?.type; if (!a || !TYPES[t]) return;
    if (!depense.has(a.uuid)) depense.set(a.uuid, new Set()); depense.get(a.uuid).add(t); if (a.uuid === actor?.uuid) maj();
  });
  Hooks.on("renderReactionDialog", app => { try { habillerReaction(app); } catch (e) { console.warn("HUD de Dom |", e); } });
  Hooks.on("renderTargetConfirmationDialog", app => { try { habillerCibles(app); } catch (e) { console.warn("HUD de Dom |", e); } });
  const demande = (app, h) => { try { habillerDemande(app, h); } catch (e) { console.warn("HUD de Dom |", e); } };
  Hooks.on("renderApplicationV2", demande); Hooks.on("renderDialog", demande);
  Hooks.on("dnd5e.renderChatMessage", replierLongs);
  Hooks.on("dnd5e.preUseActivity", act => { if (act?.actor) dernier = { a: act.actor, t: Date.now() }; });
  Hooks.on("closeReactionDialog", () => cacherFiche());
  Hooks.on("collapseSidebar", () => setTimeout(maj, 260));
};
const reglagesFoundry = () => {
  game.settings.register(ID, "taille", { name: "Taille du HUD", scope: "client", config: true, type: new foundry.data.fields.NumberField({ required: true, min: .7, max: 1.6, step: .05, initial: 1 }), onChange: maj });
  game.settings.register(ID, "largeur", { name: "Largeur du HUD", hint: "Nombre maximal de cases par rangée.", scope: "client", config: true, type: new foundry.data.fields.NumberField({ required: true, integer: true, min: 13, max: 30, step: 1, initial: 14 }), onChange: maj });
  game.settings.register(ID, "cibles", { name: "Choix des cibles", hint: "Ouvre la fenêtre de Midi-QOL pour confirmer les cibles d’une zone, ou quand rien n’est ciblé. Chaque joueur peut ensuite la changer dans les réglages de Midi-QOL.", scope: "world", config: true, type: Boolean, default: true, requiresReload: true });
  game.settings.register(ID, "replier", { name: "Replier les longs textes du chat", hint: "Les descriptions de plus de 800 caractères arrivent fermées. Clique sur le titre de la carte pour lire le texte.", scope: "client", config: true, type: Boolean, default: true, onChange: () => ui.chat?.render() });
  game.settings.register(ID, "ciblesPosees", { scope: "client", config: false, type: Boolean, default: false });
  game.settings.register(ID, "police", { name: "Police du HUD", scope: "client", config: false, type: String, default: "", onChange: maj });
  game.settings.register(ID, "armeBonus", { name: "Équiper une arme prend une action bonus", hint: "En combat, le HUD marque l’action bonus comme utilisée quand un joueur équipe une arme.", scope: "world", config: true, type: Boolean, default: true });
  game.settings.register(ID, "motifMonstres", { scope: "client", config: false, type: String, default: "", onChange: maj });
  game.settings.register(ID, "couleurMonstres", { name: "Couleur du fond des monstres", hint: "Vide : noir.", scope: "client", config: false, type: String, default: "", onChange: maj });
};
globalThis.DomHud = { version: "1.0.16", maj, get actor() { return actor; }, get element() { return el; }, lire, ms: 0 };
const demarrer = () => { if (game.system.id !== "dnd5e") return; brancher(); ecouter(); if (game.combat?.started) preparerRecharges(game.combat.combatant?.actor); choisir(); chargerCommunes().catch(e => console.warn("HUD de Dom |", e)); nomsDegats(); retenirAnimations(); Hooks.once("aa.initialize", retenirAnimations); activerCibles().catch(e => console.warn("HUD de Dom |", e)); };
if (globalThis.game?.ready) { reglagesFoundry(); demarrer(); } else { Hooks.once("init", reglagesFoundry); Hooks.once("ready", demarrer); }
})();
