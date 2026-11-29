import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import {
  getFirestore, collection, doc, onSnapshot, setDoc, updateDoc, deleteDoc, addDoc, getDoc, serverTimestamp, arrayUnion, arrayRemove
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import {
  getAuth, GoogleAuthProvider, signInWithPopup, signOut, onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { firebaseConfig } from "./config.js?v=202611292000";

const app = initializeApp(firebaseConfig);
const db = getFirestore(app);
const auth = getAuth(app);

/* ---------- utilidades ---------- */
const $ = (s) => document.querySelector(s);
const el = (tag, props = {}, ...kids) => {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === "class") n.className = v;
    else if (k.startsWith("on")) n.addEventListener(k.slice(2), v);
    else if (v !== undefined && v !== null && v !== false) n.setAttribute(k, v);
  }
  for (const c of kids.flat()) if (c != null && c !== false) n.append(c);
  return n;
};
function toast(msg) {
  const t = $("#toast");
  t.textContent = msg; t.hidden = false;
  clearTimeout(toast._t); toast._t = setTimeout(() => (t.hidden = true), 3000);
}
const TAKEN = new Set(["gift", "donation"]);
const isTaken = (i) => TAKEN.has(i.status);
const safeUrl = (u) => (typeof u === "string" && /^https:\/\//i.test(u.trim()) ? u.trim() : null);
const slugify = (s) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase()
  .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40);
const SVG_NS = "http://www.w3.org/2000/svg";
function starSvg() {
  const s = document.createElementNS(SVG_NS, "svg"); s.setAttribute("viewBox", "0 0 16 16"); s.setAttribute("aria-hidden", "true"); s.setAttribute("class", "star");
  const p = document.createElementNS(SVG_NS, "path"); p.setAttribute("d", "M8 1.2l2.1 4.3 4.7.7-3.4 3.3.8 4.7L8 12l-4.2 2.2.8-4.7L1.2 6.2l4.7-.7z"); s.append(p); return s;
}
const initial = (s) => (s || "?").trim().charAt(0).toUpperCase();

const myToken = (() => {
  try {
    let t = localStorage.getItem("lp-token");
    if (!t) { t = crypto.randomUUID(); localStorage.setItem("lp-token", t); }
    return t;
  } catch { return "sem-storage-" + Math.random().toString(36).slice(2); }
})();

/* ---------- lojas e fotos automáticas ---------- */
const KNOWN_STORES = {
  amazon: "Amazon", magazineluiza: "Magalu", magalu: "Magalu", mercadolivre: "Mercado Livre", produto: "Mercado Livre",
  americanas: "Americanas", casasbahia: "Casas Bahia", pontofrio: "Ponto", extra: "Extra", tokstok: "Tok&Stok",
  camicado: "Camicado", leroymerlin: "Leroy Merlin", shopee: "Shopee", carrefour: "Carrefour", etna: "Etna",
  mobly: "Mobly", madeiramadeira: "MadeiraMadeira", havan: "Havan", zarahome: "Zara Home", submarino: "Submarino",
  shoptime: "Shoptime", fastshop: "Fast Shop", kabum: "KaBuM!", aliexpress: "AliExpress", shein: "Shein",
};
function storeName(url) {
  try {
    const parts = new URL(url).hostname.replace(/^www\./, "").split(".");
    const key = parts.find((p) => KNOWN_STORES[p]) || parts[0];
    return KNOWN_STORES[key] || key.charAt(0).toUpperCase() + key.slice(1);
  } catch { return "Loja"; }
}
const IMG_HOSTS = /(media-amazon\.com|ssl-images-amazon|mlcdn\.com\.br|mlstatic\.com|imgs\.casasbahia|imgs\.pontofrio|imgs\.extra|images-americanas|cdn\.shopify|vteximg|vtexassets|shopeesz|susercontent)/i;
const looksLikeImage = (u) => /\.(jpe?g|png|webp|gif|avif)(\?|#|$)/i.test(u) || IMG_HOSTS.test(u);

// Favorito "Adicionar ao Enxoval": roda na página do produto (no navegador de quem monta a lista),
// lê nome e foto e abre o painel da lista já preenchido.
function bookmarkletFor(id) {
  const base = location.origin + location.pathname;
  const code = `(function(){var m=function(p){var e=document.querySelector('meta[property="'+p+'"],meta[name="'+p+'"]');return e&&e.content};` +
    `var li=document.querySelector('#landingImage,#imgBlkFront');` +
    `var img=(li&&(li.getAttribute('data-old-hires')||li.src))||m('og:image')||'';` +
    `var pt=document.querySelector('#productTitle');` +
    `var t=((pt&&pt.textContent)||m('og:title')||(document.querySelector('h1')||{}).textContent||document.title||'').replace(/\\s+/g,' ').replace(/ (em até|\\|) .*$/i,'').trim();` +
    `window.open('${base}?add=1&n='+encodeURIComponent(t.slice(0,120))+'&i='+encodeURIComponent(img)+'&u='+encodeURIComponent(location.href.split('#')[0])+'#${id}','_blank')})();`;
  return "javascript:" + encodeURIComponent(code);
}
// Item vindo do favorito, aguardando o painel do dono abrir.
let pendingAdd = (() => {
  const q = new URLSearchParams(location.search);
  if (!q.get("add")) return null;
  const v = { name: q.get("n") || "", image: safeUrl(q.get("i") || "") || "", url: safeUrl(q.get("u") || "") || "" };
  history.replaceState(null, "", location.pathname + location.hash);
  return v;
})();
function applyPendingAdd() {
  if (!pendingAdd || !isOwner() || !$("#fName")) return;
  if (adminTab !== "items") { adminTab = "items"; renderAdmin(); return; }
  const v = pendingAdd; pendingAdd = null;
  editingId = null;
  $("#fName").value = v.name;
  $("#fImage").value = v.image;
  $("#fStores").value = v.url;
  showPreview();
  $("#adminPanel").scrollIntoView({ behavior: "smooth" });
  $("#fRoom").focus();
  toast("Produto carregado. Escolha o cômodo e clique em “Adicionar à lista”.");
}

// Busca a foto do produto a partir do link da loja (serviço gratuito Microlink, ~50 consultas/dia).
const imgCache = new Map();
async function fetchProductImage(pageUrl) {
  const u = safeUrl(pageUrl);
  if (!u) return null;
  if (imgCache.has(u)) return imgCache.get(u);
  try {
    const r = await fetch("https://api.microlink.io/?url=" + encodeURIComponent(u));
    const j = await r.json();
    let img = j?.status === "success" ? safeUrl(j.data?.image?.url || "") : null;
    // Lojas que bloqueiam devolvem logo, página de erro ou pixel: descarta.
    if (img && (/logo|error|sprite|placeholder|\.svg(\?|$)|fls-na\.|\/batch\//i.test(img) || !looksLikeImage(img))) img = null;
    imgCache.set(u, img);
    return img;
  } catch { return null; }
}

/* ---------- estado ---------- */
let user = null;
let lists = [];          // todas as listas (página inicial)
let listsLoaded = false;
let listId = null;       // lista aberta
let list = null;         // dados da lista aberta
let items = [];
let itemsLoaded = false;
let filter = "all";
let editingId = null;
let unsubList = null, unsubItems = null;

const myEmail = () => (user?.email || "").toLowerCase();
// Dono: quem criou a lista (só ele apaga a lista e gerencia editores).
const isListOwner = () => !!user && !!list && list.owner === user.uid;
// Pode editar: dono ou e-mail convidado como editor.
const isOwner = () => isListOwner() || (!!user && !!list && Array.isArray(list.editors) && list.editors.includes(myEmail()));

/* ---------- rotas: #<id-da-lista> ---------- */
function route() {
  const id = decodeURIComponent(location.hash.slice(1));
  if (unsubList) { unsubList(); unsubList = null; }
  if (unsubItems) { unsubItems(); unsubItems = null; }
  editingId = null; filter = "all"; lastInvite = null; adminTab = "items";
  document.querySelectorAll(".chip").forEach((x) => x.setAttribute("aria-pressed", String(x.dataset.f === "all")));
  if (id && /^[a-z0-9-]{2,40}$/.test(id)) openList(id);
  else openHome();
  scrollTo(0, 0);
}
addEventListener("hashchange", route);

function setHeader(eyebrow, title, subtitle) {
  $("#eyebrow").textContent = eyebrow;
  $("#title").textContent = title;
  $("#subtitle").textContent = subtitle;
  document.title = title;
}

/* ---------- página inicial ---------- */
onSnapshot(collection(db, "lists"), (snap) => {
  listsLoaded = true;
  lists = snap.docs.map((d) => ({ id: d.id, ...d.data() }))
    .sort((a, b) => (a.title || "").localeCompare(b.title || "", "pt"));
  if (!listId) renderHome();
}, (err) => {
  console.error(err);
  if (!listId) $("#list").replaceChildren(el("div", { class: "status" }, "Não foi possível carregar as listas agora. Recarregue a página."));
});

function openHome() {
  listId = null; list = null; items = [];
  setHeader("Listas de presentes", "Enxoval", "Escolha de quem é a lista que você quer ver.");
  $("#backLink").hidden = true;
  $("#note").hidden = true;
  $("#filters").hidden = true;
  $("#progress").hidden = true;
  $("#milestone").hidden = true;
  $("#adminPanel").hidden = true;
  $("#adminLink").textContent = "Criar minha lista";
  renderCreate();
  renderHome();
}

function renderHome() {
  if (listId) return;
  const box = $("#list");
  if (!listsLoaded) { box.replaceChildren(el("div", { class: "status" }, "Carregando as listas…")); return; }
  if (!lists.length) {
    box.replaceChildren(el("div", { class: "empty" }, "Ainda não há nenhuma lista. Clique em “Criar minha lista”, no fim da página, para fazer a primeira."));
    return;
  }
  box.replaceChildren(el("div", { class: "lists" }, lists.map((l) =>
    el("a", { class: "list-card", href: "#" + l.id },
      user && l.owner === user.uid ? el("span", { class: "mine" }, "Sua lista")
        : user && (l.editors || []).includes((user.email || "").toLowerCase()) ? el("span", { class: "mine" }, "Você edita") : null,
      el("h3", {}, l.title || l.id),
      l.subtitle ? el("p", {}, l.subtitle) : null,
      el("span", { class: "go" }, "Ver lista →")
    ))));
}

function renderCreate() {
  const p = $("#createPanel");
  if (listId || !user) { p.hidden = true; return; }
  p.hidden = false;
  const form = el("form", { class: "admin", style: "padding:0;border:0" },
    el("div", { class: "row", style: "justify-content:space-between;align-items:center" },
      el("span", { class: "eyebrow" }, "Criar uma lista"),
      el("button", { type: "button", class: "btn ghost", onclick: () => signOut(auth) }, "Sair")),
    el("p", { class: "lead" }, `Você entrou como ${user.email}. Só esta conta poderá editar a lista que criar.`),
    el("div", { class: "two" },
      el("label", { class: "field" }, "Nome da lista", el("input", { type: "text", id: "cTitle", required: true, maxlength: 80, placeholder: "Enxoval da Ana e do Pedro" })),
      el("label", { class: "field" }, "Endereço da lista", el("input", { type: "text", id: "cSlug", required: true, maxlength: 40, placeholder: "ana-e-pedro", pattern: "[a-z0-9-]{2,40}" }))
    ),
    el("p", { class: "hint", id: "cHint" }, "O link ficará: " + location.origin + location.pathname + "#…"),
    el("label", { class: "field" }, "Texto de apoio (opcional)", el("input", { type: "text", id: "cSub", maxlength: 200, placeholder: "Nosso primeiro lar! Obrigado por fazer parte." })),
    el("div", { class: "row" }, el("button", { class: "btn primary", type: "submit" }, "Criar lista"))
  );
  let slugTouched = false;
  form.querySelector("#cTitle").addEventListener("input", (e) => {
    if (!slugTouched) form.querySelector("#cSlug").value = slugify(e.target.value);
    updateHint();
  });
  form.querySelector("#cSlug").addEventListener("input", (e) => {
    slugTouched = true; e.target.value = slugify(e.target.value) || e.target.value.toLowerCase(); updateHint();
  });
  function updateHint() { form.querySelector("#cHint").textContent = "O link ficará: " + location.origin + location.pathname + "#" + (form.querySelector("#cSlug").value || "…"); }
  form.addEventListener("submit", createList);
  p.replaceChildren(form);
}

async function createList(e) {
  e.preventDefault();
  const title = $("#cTitle").value.trim();
  const id = slugify($("#cSlug").value);
  if (!title || id.length < 2) { toast("Preencha o nome e o endereço da lista."); return; }
  try {
    const existing = await getDoc(doc(db, "lists", id));
    if (existing.exists()) { toast("Esse endereço já está em uso. Escolha outro."); return; }
    await setDoc(doc(db, "lists", id), {
      title, subtitle: $("#cSub").value.trim(), owner: user.uid, createdAt: serverTimestamp(),
    });
    toast("Lista criada! Agora adicione os itens.");
    location.hash = id;
  } catch (err) { console.error(err); toast("Não foi possível criar a lista."); }
}

/* ---------- uma lista ---------- */
function openList(id) {
  listId = id; loadCollapsed(); list = null; items = []; itemsLoaded = false;
  $("#createPanel").hidden = true;
  $("#backLink").hidden = false;
  $("#note").hidden = false;
  $("#filters").hidden = false;
  $("#adminLink").textContent = "Editar esta lista";
  setHeader("Lista de presentes", "Carregando…", "");
  $("#list").replaceChildren(el("div", { class: "status" }, "Carregando a lista…"));

  const timer = setTimeout(() => {
    if (!itemsLoaded) $("#list").replaceChildren(el("div", { class: "status" }, "Não foi possível carregar a lista agora. Verifique a conexão e recarregue a página."));
  }, 10000);

  unsubList = onSnapshot(doc(db, "lists", id), (s) => {
    if (!s.exists()) {
      clearTimeout(timer);
      setHeader("Lista de presentes", "Lista não encontrada", "Confira o link ou volte para ver todas as listas.");
      $("#note").hidden = true; $("#filters").hidden = true; $("#progress").hidden = true; $("#milestone").hidden = true;
      $("#list").replaceChildren(el("div", { class: "empty" }, el("a", { href: "#", class: "btn primary", style: "text-decoration:none" }, "Ver todas as listas")));
      return;
    }
    list = s.data();
    setHeader("Lista de presentes", list.title || id, list.subtitle || "Escolha um item, compre onde preferir e marque aqui para ninguém repetir.");
    renderAdmin(); render();
  });

  unsubItems = onSnapshot(collection(db, "lists", id, "items"), (snap) => {
    itemsLoaded = true; clearTimeout(timer);
    items = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    items.sort((a, b) => (a.room || "").localeCompare(b.room || "", "pt") || (b.favorite === true) - (a.favorite === true) || (a.order ?? 0) - (b.order ?? 0));
    render();
  }, (err) => {
    clearTimeout(timer); console.error(err);
    $("#list").replaceChildren(el("div", { class: "status" }, "Erro ao carregar a lista."));
  });
}

function render() {
  if (!listId || !list || !itemsLoaded) return;
  const total = items.length;
  const taken = items.filter(isTaken).length;
  $("#progress").hidden = total === 0;
  $("#barFill").style.width = total ? (taken / total) * 100 + "%" : "0";
  $("#progressText").textContent = `${taken} de ${total} presentes já garantidos`;
  renderMilestone(total ? Math.floor((taken / total) * 100) : 0);
  updateCollapseAll();
  renderBudget();

  const box = $("#list");
  if (total === 0) {
    box.replaceChildren(el("div", { class: "empty" }, isOwner()
      ? "Sua lista está vazia. Adicione os itens no painel acima."
      : "Esta lista ainda não tem itens. Volte daqui a pouco!"));
    return;
  }
  const visible = items.filter((i) => filter === "all" || (filter === "fav" ? i.favorite === true : filter === "free" ? !isTaken(i) : isTaken(i)));
  if (!visible.length) {
    box.replaceChildren(el("div", { class: "empty" }, filter === "free" ? "Todos os itens já foram garantidos. Obrigado!" : filter === "fav" ? "Nenhum item marcado como favorito." : "Nenhum item reservado ainda."));
    return;
  }
  const rooms = new Map();
  for (const i of visible) {
    const r = i.room || "Outros";
    if (!rooms.has(r)) rooms.set(r, []);
    rooms.get(r).push(i);
  }
  box.replaceChildren(...[...rooms].map(([room, arr]) => {
    const free = arr.filter((i) => !isTaken(i)).length;
    const closed = isCollapsed(room);
    const gridId = "room-" + slugify(room || "outros");
    return el("section", { class: "room" + (closed ? " collapsed" : "") },
      el("button", { type: "button", class: "room-head", "aria-expanded": String(!closed), "aria-controls": gridId,
        title: closed ? "Mostrar itens" : "Esconder itens", onclick: () => toggleRoom(room) },
        el("h2", {}, room),
        el("small", {}, `${free} disponíve${free === 1 ? "l" : "is"}` + (closed ? ` · ${arr.length} ${arr.length === 1 ? "item" : "itens"}` : "")),
        el("span", { class: "chev", "aria-hidden": "true" })),
      el("div", { id: gridId, class: "grid" + (view === "dense" ? " dense" : ""), hidden: closed }, closed ? [] : sortItems(arr).map(card)));
  }));
}

function card(i) {
  const taken = isTaken(i);
  const stores = (i.stores || []).map((s) => {
    const u = safeUrl(s.url);
    return u ? el("a", { href: u, target: "_blank", rel: "noopener noreferrer" }, s.label || storeName(u)) : null;
  }).filter(Boolean);

  const media = el("div", { class: "media" });
  const imgUrl = safeUrl(i.image);
  const favBadge = () => i.favorite === true ? el("span", { class: "fav-badge", title: "Favorito: item muito importante para nós" }, starSvg(), el("span", { class: "fav-txt" }, "Favorito")) : null;
  const noImg = () => { media.classList.add("noimg"); media.replaceChildren(initial(i.name)); if (taken) media.append(el("span", { class: "badge" }, "Reservado")); const fb = favBadge(); if (fb) media.append(fb); };
  if (imgUrl) {
    const im = el("img", { src: imgUrl, alt: i.name || "", loading: "lazy", referrerpolicy: "no-referrer" });
    im.addEventListener("error", noImg);
    media.append(im);
    if (taken) media.append(el("span", { class: "badge" }, "Reservado"));
    const fb = favBadge(); if (fb) media.append(fb);
  } else noImg();

  const foot = el("div", { class: "card-foot" });
  if (taken) {
    const who = i.by || "Alguém";
    foot.append(i.status === "donation"
      ? el("span", { class: "pill home" }, `Doação de ${who}`)
      : el("span", { class: "pill gift" }, `Presente de ${who}`));
  } else {
    foot.append(el("button", { class: "btn primary", onclick: () => openMark(i) }, "Quero dar pra ele"));
  }
  const tools = [];
  if (taken && (i.token === myToken || isOwner())) tools.push(el("button", { class: "linkbtn", onclick: () => unmark(i) }, "Desfazer"));
  if (isOwner()) tools.push(
    el("button", { class: "linkbtn", onclick: () => startEdit(i) }, "Editar"),
    el("button", { class: "linkbtn", onclick: () => removeItem(i) }, "Excluir"));
  if (tools.length) foot.append(el("div", { class: "tools" }, tools));

  return el("article", { class: "card" + (taken ? " taken" : "") + (i.favorite === true ? " fav" : "") },
    media,
    el("div", { class: "body" },
      el("h3", { title: i.name || "" }, i.name || "Item"),
      i.price ? el("div", { class: "meta" }, el("span", { class: "price" }, i.price)) : null,
      i.note ? el("p", { class: "note-txt" }, i.note) : null,
      stores.length ? el("div", { class: "stores", "aria-label": "Onde comprar" }, stores) : null,
      foot));
}

// Visualização: "big" (desktop 3 colunas / celular 1) ou "dense" (desktop 6 / celular 2). Lembrada por visitante.
// Categorias recolhidas (por lista, lembradas por visitante).
let collapsed = new Set();
const collapseKey = () => "lp-collapsed-" + listId;
function loadCollapsed() {
  try { collapsed = new Set(JSON.parse(localStorage.getItem(collapseKey()) || "[]")); } catch { collapsed = new Set(); }
}
function saveCollapsed() { try { localStorage.setItem(collapseKey(), JSON.stringify([...collapsed])); } catch {} }
const isCollapsed = (room) => collapsed.has(room || "Outros");
function toggleRoom(room) {
  const r = room || "Outros";
  collapsed.has(r) ? collapsed.delete(r) : collapsed.add(r);
  saveCollapsed(); render(); updateCollapseAll();
}
function allRooms() { return [...new Set(items.map((i) => i.room || "Outros"))]; }
function updateCollapseAll() {
  const b = $("#collapseAll");
  if (!b) return;
  const rooms = allRooms();
  const allClosed = rooms.length > 0 && rooms.every((r) => collapsed.has(r));
  b.textContent = allClosed ? "Abrir todas" : "Recolher todas";
  b.setAttribute("aria-pressed", String(allClosed));
}
$("#collapseAll").addEventListener("click", () => {
  const rooms = allRooms();
  const allClosed = rooms.every((r) => collapsed.has(r));
  collapsed = allClosed ? new Set() : new Set(rooms);
  saveCollapsed(); render(); updateCollapseAll();
});

// Ordenação da vitrine (dentro de cada cômodo). Lembrada por visitante.
const SORTS = ["default", "price-asc", "price-desc", "az"];
let sortBy = (() => { try { const v = localStorage.getItem("lp-sort"); return SORTS.includes(v) ? v : "default"; } catch { return "default"; } })();
function sortItems(arr) {
  if (sortBy === "default") return arr;
  const out = [...arr];
  if (sortBy === "az") return out.sort((a, b) => (a.name || "").localeCompare(b.name || "", "pt", { sensitivity: "base" }));
  const dir = sortBy === "price-asc" ? 1 : -1;
  return out.sort((a, b) => {
    const pa = parsePrice(a.price), pb = parsePrice(b.price);
    if (pa == null && pb == null) return (a.name || "").localeCompare(b.name || "", "pt");
    if (pa == null) return 1;   // sem preço sempre no fim
    if (pb == null) return -1;
    return (pa - pb) * dir;
  });
}
$("#sortSel").value = sortBy;
$("#sortSel").addEventListener("change", (e) => {
  sortBy = SORTS.includes(e.target.value) ? e.target.value : "default";
  try { localStorage.setItem("lp-sort", sortBy); } catch {}
  render();
});

let view = (() => { try { return localStorage.getItem("lp-view") === "dense" ? "dense" : "big"; } catch { return "big"; } })();
function applyView() {
  document.querySelectorAll(".view-btn").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.v === view)));
  document.querySelectorAll(".grid").forEach((g) => g.classList.toggle("dense", view === "dense"));
}
document.querySelectorAll(".view-btn").forEach((b) => b.addEventListener("click", () => {
  view = b.dataset.v;
  try { localStorage.setItem("lp-view", view); } catch {}
  applyView();
}));
applyView();

document.querySelectorAll(".chip").forEach((c) => c.addEventListener("click", () => {
  filter = c.dataset.f;
  document.querySelectorAll(".chip").forEach((x) => x.setAttribute("aria-pressed", String(x === c)));
  render();
}));

/* ---------- marcar presente / doação ---------- */
let marking = null;
function openMark(i) {
  marking = i;
  $("#markTitle").textContent = i.name;
  $("#kindGift").checked = true;
  try { $("#markName").value = localStorage.getItem("lp-name") || ""; } catch { $("#markName").value = ""; }
  $("#markDialog").showModal();
}
$("#markDialog").addEventListener("close", async () => {
  if ($("#markDialog").returnValue !== "ok" || !marking) return;
  const i = marking; marking = null;
  const kind = document.querySelector('input[name="kind"]:checked').value;
  const name = $("#markName").value.trim().slice(0, 60);
  try { localStorage.setItem("lp-name", name); } catch {}
  try {
    await updateDoc(doc(db, "lists", listId, "items", i.id), { status: kind, by: name, token: myToken, markedAt: serverTimestamp() });
    toast(kind === "donation" ? "Marcado como doação. Obrigado!" : "Marcado como presente. Obrigado!");
  } catch (e) { console.error(e); toast("Não foi possível marcar. Tente de novo."); }
});
async function unmark(i) {
  try {
    await updateDoc(doc(db, "lists", listId, "items", i.id), { status: "free", by: "", token: "", markedAt: null });
    toast("Marcação desfeita.");
  } catch (e) { console.error(e); toast("Não foi possível desfazer."); }
}

/* ---------- login ---------- */
$("#adminLink").addEventListener("click", async () => {
  if (!user) {
    try { await signInWithPopup(auth, new GoogleAuthProvider()); }
    catch (e) { console.error(e); toast("Login cancelado ou bloqueado pelo navegador."); return; }
  }
  const target = listId ? $("#adminPanel") : $("#createPanel");
  target.scrollIntoView({ behavior: "smooth" });
});
onAuthStateChanged(auth, (u) => {
  user = u;
  renderCreate(); renderAdmin(); render(); renderHome();
});
$("#backLink").addEventListener("click", (e) => { e.preventDefault(); history.pushState(null, "", location.pathname); route(); });
addEventListener("popstate", route);

/* ---------- painel do dono da lista ---------- */
/* ---------- resumo de valores (só para quem edita) ---------- */
// Entende "R$ 1.299,90", "1299.90", "300", "R$ 89,9". Retorna null se não houver número.
function parsePrice(txt) {
  if (typeof txt !== "string") return null;
  let t = txt.replace(/[^\d.,]/g, "");
  if (!/\d/.test(t)) return null;
  if (t.includes(",")) t = t.replace(/\./g, "").replace(",", ".");
  else if (/\.\d{3}$/.test(t) || (t.match(/\./g) || []).length > 1) t = t.replace(/\./g, "");
  const n = parseFloat(t);
  return Number.isFinite(n) ? n : null;
}
const brl = (n) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

function renderBudget() {
  const box = $("#budget");
  if (!box) return;
  let total = 0, got = 0, noPrice = 0;
  for (const i of items) {
    const v = parsePrice(i.price);
    if (v == null) { noPrice++; continue; }
    total += v;
    if (isTaken(i)) got += v;
  }
  const left = total - got;
  const pct = total ? Math.round((got / total) * 100) : 0;
  const stat = (label, value, cls) => el("div", { class: "stat " + (cls || "") }, el("span", { class: "stat-label" }, label), el("strong", {}, value));
  box.replaceChildren(
    el("div", { class: "stats" },
      stat("Falta para ter tudo", brl(left), "main"),
      stat("Valor total da lista", brl(total)),
      stat(`Já garantido (${pct}%)`, brl(got), "ok")),
    el("div", { class: "budget-bar", role: "img", "aria-label": `${pct}% do valor já garantido` }, el("i", { style: `width:${pct}%` })),
    el("p", { class: "hint" }, (noPrice ? `${noPrice} ${noPrice === 1 ? "item está" : "itens estão"} sem preço e não ${noPrice === 1 ? "entra" : "entram"} na conta. ` : "") + "Só quem edita a lista vê estes valores."));
}

// Painel em duas abas: "Itens" (cadastro) e "Configurações" (a lista em si).
let adminTab = "items";
function paneCard(title, desc, ...content) {
  return el("section", { class: "pane-card" },
    el("div", { class: "pane-head" }, el("h3", {}, title), desc ? el("p", { class: "hint" }, desc) : null),
    ...content);
}
function renderAdmin() {
  const p = $("#adminPanel");
  if (!listId || !user || !list) { p.hidden = true; return; }
  p.hidden = false;
  const logout = el("button", { class: "btn ghost", type: "button", onclick: () => signOut(auth) }, "Sair");
  if (!isOwner()) {
    p.replaceChildren(el("p", { class: "lead" }, `A conta ${user.email} não tem permissão para editar esta lista. Se você foi convidado, entre com o e-mail que recebeu o convite.`),
      el("div", { class: "row" }, el("a", { href: "#", class: "btn ghost", style: "text-decoration:none" }, "Todas as listas"), logout));
    return;
  }

  const tabBtn = (id, label) => el("button", { type: "button", class: "tab", role: "tab", "aria-selected": String(adminTab === id),
    onclick: () => { adminTab = id; renderAdmin(); } }, label);
  const head = el("div", { class: "panel-head" },
    el("div", { class: "panel-title" },
      el("span", { class: "eyebrow" }, isListOwner() ? "Painel da sua lista" : "Você edita esta lista"),
      el("span", { class: "who" }, user.email)),
    logout);
  const tabs = el("div", { class: "tabs", role: "tablist" },
    tabBtn("items", "Itens"), tabBtn("settings", "Configurações da lista"));

  p.replaceChildren(head, el("div", { id: "budget", class: "budget" }), tabs, adminTab === "settings" ? settingsPane() : itemsPane());
  renderBudget();
  if (adminTab === "settings") {
    $("#sTitle").value = list.title || "";
    $("#sSub").value = list.subtitle || "";
  } else {
    const editing = editingId ? items.find((x) => x.id === editingId) : null;
    if (editing) {
      $("#fName").value = editing.name || "";
      $("#fRoom").value = editing.room || "";
      $("#fPrice").value = editing.price || "";
      $("#fNote").value = editing.note || "";
      $("#fFav").checked = editing.favorite === true;
      $("#fImage").value = editing.image || "";
      $("#fStores").value = (editing.stores || []).map((x) => x.url).join("\n");
    }
    showPreview();
    applyPendingAdd();
  }
}

function itemsPane() {
  const editing = editingId ? items.find((x) => x.id === editingId) : null;
  const rooms = [...new Set(items.map((i) => i.room).filter(Boolean))];
  const f = el("form", { class: "item-form" },
    el("div", { class: "two" },
      el("label", { class: "field" }, "Nome do item", el("input", { type: "text", id: "fName", required: true, maxlength: 120 })),
      el("label", { class: "field" }, "Cômodo / categoria", el("input", { type: "text", id: "fRoom", list: "roomList", placeholder: "Cozinha", maxlength: 60 })),
      el("label", { class: "field" }, "Preço aproximado", el("input", { type: "text", id: "fPrice", placeholder: "R$ 120", maxlength: 40 }))),
    el("datalist", { id: "roomList" }, rooms.map((r) => el("option", { value: r }))),
    el("label", { class: "field" }, "Links das lojas (um por linha)",
      el("textarea", { id: "fStores", rows: 3, placeholder: "https://www.amazon.com.br/...\nhttps://www.magazineluiza.com.br/..." })),
    el("div", { class: "preview" },
      el("img", { id: "fPreview", alt: "", hidden: true }),
      el("label", { class: "field", style: "flex:1" }, "Foto do produto",
        el("input", { type: "url", id: "fImage", placeholder: "Cole o link da imagem ou use “Buscar foto”", maxlength: 1000 }))),
    el("label", { class: "field" }, "Detalhes (cor, tamanho, voltagem…)", el("input", { type: "text", id: "fNote", maxlength: 300 })),
    el("label", { class: "fav-check" }, el("input", { type: "checkbox", id: "fFav" }), starSvg(), el("span", {}, el("b", {}, "Favorito"), " — mostrar este item como muito importante")),
    el("div", { class: "row" },
      el("button", { type: "button", class: "btn ghost", onclick: () => autoImage(true) }, "Buscar foto pelo link"),
      editing ? el("button", { type: "button", class: "btn ghost", onclick: () => { editingId = null; renderAdmin(); } }, "Cancelar edição") : null,
      el("button", { class: "btn primary", type: "submit" }, editing ? "Salvar alterações" : "Adicionar à lista")));
  f.addEventListener("submit", saveItem);
  f.querySelector("#fStores").addEventListener("change", () => autoImage(false));
  f.querySelector("#fImage").addEventListener("input", showPreview);

  const bm = el("a", { class: "btn primary", href: bookmarkletFor(listId), style: "text-decoration:none;cursor:grab;align-self:flex-start",
    onclick: (e) => { e.preventDefault(); toast("Arraste este botão para a barra de favoritos."); } }, "➕ Adicionar ao Enxoval");
  const shop = paneCard("Direto da loja", "Com foto automática. Funciona no computador.",
    el("ol", { class: "steps" },
      el("li", {}, "Arraste o botão abaixo para a barra de favoritos (Ctrl+Shift+B mostra a barra)."),
      el("li", {}, "Abra o produto na Amazon, Magalu, Casas Bahia ou outra loja."),
      el("li", {}, "Clique no favorito: nome, foto e link chegam preenchidos aqui.")),
    bm);

  const imp = paneCard("Importar vários de uma vez", "Um item por linha: nome e links, separados por | ou colados de uma planilha.",
    el("p", { class: "hint" }, el("code", {}, "Jogo de panelas | https://www.amazon.com.br/...")),
    el("label", { class: "field" }, "Cômodo / categoria destes itens", el("input", { type: "text", id: "iRoom", list: "roomList", placeholder: "Cozinha", maxlength: 60 })),
    el("textarea", { id: "iText", rows: 5, "aria-label": "Itens para importar" }),
    el("p", { class: "hint" }, "Amazon, Magalu e Casas Bahia costumam bloquear a foto automática na importação. Para elas, use “Direto da loja” ou edite o item depois."),
    el("div", { class: "row" }, el("button", { class: "btn primary", type: "button", id: "iBtn", onclick: importItems }, "Importar itens")));

  return el("div", { class: "pane pane-items" },
    el("div", { class: "pane-main" },
      paneCard(editing ? `Editando: ${editing.name}` : "Adicionar item", editing ? null : `${items.length} ${items.length === 1 ? "item" : "itens"} na lista`, f)),
    el("div", { class: "pane-side" }, shop, imp));
}

function settingsPane() {
  const link = location.origin + location.pathname + "#" + listId;
  const basics = paneCard("Nome e texto", "Aparecem no topo da lista e na página inicial.",
    el("div", { class: "two" },
      el("label", { class: "field" }, "Nome da lista", el("input", { type: "text", id: "sTitle", maxlength: 80 })),
      el("label", { class: "field" }, "Texto de apoio", el("input", { type: "text", id: "sSub", maxlength: 200 }))),
    el("div", { class: "share" },
      el("span", { class: "hint" }, "Link para compartilhar"),
      el("code", { id: "shareLink" }, link),
      el("button", { class: "linkbtn", type: "button", onclick: async () => {
        try { await navigator.clipboard.writeText(link); toast("Link copiado."); } catch { toast("Selecione o link e copie com Ctrl+C."); }
      } }, "Copiar")),
    el("div", { class: "row" }, el("button", { class: "btn primary", type: "button", onclick: saveSettings }, "Salvar")));

  const del = paneCard("Apagar esta lista", `Apaga a lista e os ${items.length} itens dela, inclusive as marcações dos convidados. Não dá para desfazer.`,
    el("label", { class: "field" }, `Para confirmar, digite o endereço da lista: ${listId}`,
      el("input", { type: "text", id: "dConfirm", autocomplete: "off" })),
    el("div", { class: "row" },
      el("button", { class: "btn primary", type: "button", id: "dBtn", style: "background:var(--berry-dark)", onclick: deleteList }, "Apagar lista definitivamente")));
  del.classList.add("danger");

  return el("div", { class: "pane pane-settings" },
    basics, renderMilestonesAdmin(),
    isListOwner() ? renderEditors() : null,
    isListOwner() ? del : null);
}

function showPreview() {
  const u = safeUrl($("#fImage")?.value || "");
  const pv = $("#fPreview");
  if (!pv) return;
  if (u) { pv.src = u; pv.hidden = false; } else { pv.hidden = true; pv.removeAttribute("src"); }
}

const linesToUrls = (txt) => txt.split(/\s+/).map((x) => x.trim()).filter((x) => safeUrl(x));

async function autoImage(force) {
  const imgInput = $("#fImage");
  if (!force && imgInput.value.trim()) return;
  const first = linesToUrls($("#fStores").value)[0];
  if (!first) { if (force) toast("Cole primeiro o link de uma loja."); return; }
  toast("Buscando a foto do produto…");
  const img = await fetchProductImage(first);
  if (img) { imgInput.value = img; showPreview(); toast("Foto encontrada."); }
  else toast("A loja não liberou a foto. Cole o link da imagem manualmente.");
}

async function saveItem(e) {
  e.preventDefault();
  const urls = linesToUrls($("#fStores").value).slice(0, 6);
  let image = safeUrl($("#fImage").value) || "";
  if (!image && urls[0]) image = (await fetchProductImage(urls[0])) || "";
  const data = {
    name: $("#fName").value.trim(),
    room: $("#fRoom").value.trim() || "Outros",
    price: $("#fPrice").value.trim(),
    note: $("#fNote").value.trim(),
    favorite: $("#fFav").checked,
    image,
    stores: urls.map((u) => ({ label: storeName(u), url: u })),
  };
  if (!data.name) return;
  try {
    if (editingId) {
      await updateDoc(doc(db, "lists", listId, "items", editingId), data);
      editingId = null; toast("Item atualizado.");
    } else {
      await addDoc(collection(db, "lists", listId, "items"), { ...data, status: "free", by: "", token: "", order: Date.now() });
      toast(image ? "Item adicionado." : "Item adicionado sem foto.");
    }
    renderAdmin();
  } catch (err) { console.error(err); toast("Não foi possível salvar."); }
}

async function importItems() {
  const room = $("#iRoom").value.trim() || "Outros";
  const rows = $("#iText").value.split("\n").map((l) => l.trim()).filter(Boolean)
    .map((l) => l.split(l.includes("\t") ? "\t" : "|").map((c) => c.trim()))
    .filter((c) => c[0] && !/^nome$/i.test(c[0]));
  if (!rows.length) { toast("Cole pelo menos uma linha com o nome do item."); return; }
  const btn = $("#iBtn"); btn.disabled = true;
  let ok = 0, noPhoto = 0;
  for (const [idx, c] of rows.entries()) {
    btn.textContent = `Importando ${idx + 1} de ${rows.length}…`;
    const [name, ...rest] = c;
    const urls = rest.filter((u) => safeUrl(u));
    let image = urls.find(looksLikeImage) || "";
    const storeUrls = urls.filter((u) => u !== image).slice(0, 6);
    if (!image && storeUrls[0]) image = (await fetchProductImage(storeUrls[0])) || "";
    if (!image) noPhoto++;
    try {
      await addDoc(collection(db, "lists", listId, "items"), {
        name: name.slice(0, 120), room, price: "", note: "", image,
        stores: storeUrls.map((u) => ({ label: storeName(u), url: u })),
        status: "free", by: "", token: "", order: Date.now() + idx,
      });
      ok++;
    } catch (e) { console.error(e); }
  }
  btn.disabled = false; btn.textContent = "Importar itens";
  toast(`${ok} de ${rows.length} itens importados${noPhoto ? ` (${noPhoto} sem foto, dá para editar depois)` : ""}.`);
  if (ok === rows.length) $("#iText").value = "";
}

function startEdit(i) {
  editingId = i.id; adminTab = "items"; renderAdmin();
  $("#adminPanel").scrollIntoView({ behavior: "smooth" });
}

const pendingDelete = new Set();
async function removeItem(i) {
  if (!pendingDelete.has(i.id)) {
    pendingDelete.add(i.id);
    toast(`Clique em “Excluir” de novo para apagar “${i.name}”.`);
    setTimeout(() => pendingDelete.delete(i.id), 4000);
    return;
  }
  pendingDelete.delete(i.id);
  try { await deleteDoc(doc(db, "lists", listId, "items", i.id)); toast("Item excluído."); }
  catch (e) { console.error(e); toast("Não foi possível excluir."); }
}

/* ---------- editores convidados ---------- */
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
let lastInvite = null;
function inviteText(email) {
  const link = location.origin + location.pathname + "#" + listId;
  return `Oi! Você foi convidado(a) para ajudar a montar a lista de presentes "${list.title || listId}".\n\n` +
    `1. Abra: ${link}\n2. Clique em "Editar esta lista", no fim da página\n3. Entre com o Google usando este e-mail: ${email}\n\nPronto, você já pode adicionar e editar os itens.`;
}
function renderEditors() {
  const editors = Array.isArray(list.editors) ? list.editors : [];
  const box = paneCard(`Pessoas que podem editar (${editors.length + 1})`, "Quem você convidar pode incluir, editar e excluir itens e mudar o nome e as imagens da lista. Só você pode apagar a lista e gerenciar essas pessoas.",
      el("ul", { class: "editors" },
        el("li", {}, el("span", {}, user.email), el("small", {}, "dono")),
        editors.map((e) => el("li", {}, el("span", {}, e),
          el("button", { class: "linkbtn", type: "button", onclick: () => removeEditor(e) }, "Remover")))),
      el("div", { class: "invite-row" },
        el("input", { type: "email", id: "eEmail", placeholder: "email@gmail.com", autocomplete: "off", "aria-label": "E-mail de quem vai editar" }),
        el("button", { class: "btn primary", type: "button", onclick: addEditor }, "Convidar")),
      lastInvite ? inviteBox(lastInvite) : null);
  return box;
}
function inviteBox(email) {
  const text = inviteText(email);
  const subject = `Convite para editar a lista "${list.title || listId}"`;
  return el("div", { class: "invite" },
    el("p", { class: "hint" }, el("b", {}, `${email} já tem acesso. `), "Agora envie o convite:"),
    el("textarea", { rows: 6, readonly: true, id: "inviteText" }, text),
    el("div", { class: "row", style: "justify-content:flex-start" },
      el("a", { class: "btn primary", style: "text-decoration:none", href: `mailto:${encodeURIComponent(email)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(text)}` }, "Enviar por e-mail"),
      el("a", { class: "btn ghost", style: "text-decoration:none", target: "_blank", rel: "noopener", href: `https://wa.me/?text=${encodeURIComponent(text)}` }, "Enviar no WhatsApp"),
      el("button", { class: "btn ghost", type: "button", onclick: async () => {
        try { await navigator.clipboard.writeText(text); toast("Convite copiado."); }
        catch { const t = $("#inviteText"); t.select(); toast("Selecionei o texto. Use Ctrl+C para copiar."); }
      } }, "Copiar convite")));
}
async function addEditor() {
  const email = $("#eEmail").value.trim().toLowerCase();
  if (!EMAIL_RE.test(email)) { toast("Digite um e-mail válido."); return; }
  if (email === myEmail()) { toast("Você já é o dono da lista."); return; }
  if ((list.editors || []).includes(email)) { lastInvite = email; renderAdmin(); return; }
  if ((list.editors || []).length >= 10) { toast("Limite de 10 pessoas por lista."); return; }
  try {
    lastInvite = email;
    await updateDoc(doc(db, "lists", listId), { editors: arrayUnion(email) });
    toast("Acesso liberado. Envie o convite.");
  } catch (e) { console.error(e); lastInvite = null; toast("Não foi possível adicionar."); }
}
async function removeEditor(email) {
  try {
    if (lastInvite === email) lastInvite = null;
    await updateDoc(doc(db, "lists", listId), { editors: arrayRemove(email) });
    toast(`${email} não pode mais editar.`);
  } catch (e) { console.error(e); toast("Não foi possível remover."); }
}

async function deleteList() {
  if (!isListOwner()) return;
  if ($("#dConfirm").value.trim() !== listId) { toast(`Digite “${listId}” para confirmar.`); return; }
  const id = listId;
  const btn = $("#dBtn"); btn.disabled = true; btn.textContent = "Apagando…";
  try {
    // Itens primeiro: as regras conferem o dono pela lista, que precisa existir ainda.
    for (const i of [...items]) await deleteDoc(doc(db, "lists", id, "items", i.id));
    await deleteDoc(doc(db, "lists", id));
    toast("Lista apagada.");
    history.pushState(null, "", location.pathname);
    route();
  } catch (e) {
    console.error(e);
    btn.disabled = false; btn.textContent = "Apagar lista definitivamente";
    toast("Não foi possível apagar a lista. Tente de novo.");
  }
}

/* ---------- imagens por porcentagem do enxoval ---------- */
const safeImg = (u) => (typeof u === "string" && (/^https:\/\//i.test(u) || /^data:image\/(jpeg|png|webp);base64,/i.test(u)) ? u : null);
const milestones = () => (Array.isArray(list?.milestones) ? list.milestones : [])
  .filter((m) => safeImg(m.image) && m.pct >= 0 && m.pct <= 100).sort((a, b) => a.pct - b.pct);

function renderMilestone(pct) {
  const fig = $("#milestone");
  const reached = milestones().filter((m) => m.pct <= pct).pop();
  if (!listId || !reached) { fig.hidden = true; return; }
  if ($("#msImg").getAttribute("src") !== reached.image) $("#msImg").src = reached.image;
  $("#msCap").textContent = reached.caption || `${reached.pct}% do enxoval garantido!`;
  fig.hidden = false;
}

// Reduz a foto (max. 800px, JPEG) para caber no banco gratuito.
function compressImage(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const scale = Math.min(1, 800 / Math.max(img.width, img.height));
      const c = document.createElement("canvas");
      c.width = Math.round(img.width * scale); c.height = Math.round(img.height * scale);
      c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      let q = 0.8, out = c.toDataURL("image/jpeg", q);
      while (out.length > 140000 && q > 0.35) { q -= 0.1; out = c.toDataURL("image/jpeg", q); }
      resolve(out);
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error("imagem invalida")); };
    img.src = url;
  });
}

let msPending = null; // imagem escolhida aguardando "Adicionar"
let msOpen = false;
function renderMilestonesAdmin() {
  const ms = milestones();
  const box = paneCard(`Imagens do progresso (${ms.length})`, "Uma imagem para cada porcentagem da lista garantida. O topo mostra a do maior marco alcançado. Ex.: 0% a casa vazia, 50% a cozinha montada, 100% a foto do casal.",
      ms.length ? el("ul", { class: "ms-list" }, ms.map((m) => el("li", {},
        el("span", { class: "pct" }, m.pct + "%"),
        el("img", { src: m.image, alt: "" }),
        el("span", { class: "cap" }, m.caption || "Sem legenda"),
        el("button", { class: "linkbtn", type: "button", onclick: () => removeMilestone(m) }, "Remover")))) : null,
      el("div", { class: "ms-add" },
        el("label", { class: "field" }, "Porcentagem", el("input", { type: "number", id: "msPct", min: 0, max: 100, step: 1, placeholder: "50" })),
        el("label", { class: "field" }, "Legenda (opcional)", el("input", { type: "text", id: "msCaption", maxlength: 80, placeholder: "Metade do caminho!" }))),
      el("label", { class: "field" }, "Imagem: envie do computador ou celular…", el("input", { type: "file", id: "msFile", accept: "image/*" })),
      el("label", { class: "field" }, "…ou cole o link de uma imagem", el("input", { type: "url", id: "msUrl", placeholder: "https://…" })),
      el("div", { class: "row" }, el("button", { class: "btn primary", type: "button", id: "msBtn", onclick: addMilestone }, "Adicionar imagem")));
  box.querySelector("#msFile").addEventListener("change", async (e) => {
    const f = e.target.files && e.target.files[0]; msPending = null;
    if (!f) return;
    try { msPending = await compressImage(f); toast("Imagem pronta. Clique em “Adicionar imagem”."); }
    catch { toast("Não consegui ler essa imagem. Tente outra."); }
  });
  return box;
}

async function addMilestone() {
  const raw = $("#msPct").value;
  const pct = Math.round(Number(raw));
  if (raw === "" || !Number.isFinite(pct) || pct < 0 || pct > 100) { toast("Digite uma porcentagem de 0 a 100."); return; }
  const image = msPending || safeUrl($("#msUrl").value) || null;
  if (!image) { toast("Escolha um arquivo ou cole o link de uma imagem."); return; }
  const others = milestones().filter((m) => m.pct !== pct);
  if (others.length >= 8) { toast("Máximo de 8 imagens por lista."); return; }
  const next = [...others, { pct, image, caption: $("#msCaption").value.trim().slice(0, 80) }].sort((a, b) => a.pct - b.pct);
  const btn = $("#msBtn"); btn.disabled = true;
  try {
    msOpen = true;
    await updateDoc(doc(db, "lists", listId), { milestones: next });
    msPending = null;
    toast(`Imagem de ${pct}% salva.`);
  } catch (e) { console.error(e); toast("Não foi possível salvar. Tente uma imagem menor."); btn.disabled = false; }
}

async function removeMilestone(m) {
  try {
    msOpen = true;
    await updateDoc(doc(db, "lists", listId), { milestones: milestones().filter((x) => x.pct !== m.pct) });
    toast(`Imagem de ${m.pct}% removida.`);
  } catch (e) { console.error(e); toast("Não foi possível remover."); }
}

async function saveSettings() {
  try {
    await updateDoc(doc(db, "lists", listId), { title: $("#sTitle").value.trim() || listId, subtitle: $("#sSub").value.trim() });
    toast("Lista atualizada.");
  } catch (e) { console.error(e); toast("Não foi possível salvar."); }
}

route();
