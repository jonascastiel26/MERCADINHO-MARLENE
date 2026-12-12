const $ = (s) => document.querySelector(s),
  $$ = (s) => [...document.querySelectorAll(s)];
const DBKEY = "mm_db_v1";
let db = { clients: [], entries: [], products: [], payments: [], events: [] };
const money = (n) =>
  (Number(n) || 0).toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
  });
const today = () => new Date().toISOString().slice(0, 10);
const uid = () =>
  Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
function load() {
  try {
    db = { ...db, ...JSON.parse(localStorage.getItem(DBKEY) || "{}") };
  } catch (e) {}
}
function save() {
  localStorage.setItem(DBKEY, JSON.stringify(db));
  renderAll();
}
function toast(t) {
  let el = $("#toast");
  el.textContent = t;
  el.classList.add("show");
  setTimeout(() => el.classList.remove("show"), 2300);
}
function showTab(tab) {
  $$(".screen").forEach((x) => x.classList.toggle("active", x.id === tab));
  $$(".nav").forEach((x) =>
    x.classList.toggle("active", x.dataset.tab === tab)
  );
}
$$(".nav").forEach((b) => (b.onclick = () => showTab(b.dataset.tab)));
$$("[data-go]").forEach((b) => (b.onclick = () => showTab(b.dataset.go)));
function openModal(title, html) {
  $("#modalTitle").textContent = title;
  $("#modalContent").innerHTML = html;
  $("#modal").classList.add("open");
  $("#modal").setAttribute("aria-hidden", "false");
}
function closeModal() {
  $("#modal").classList.remove("open");
  $("#modal").setAttribute("aria-hidden", "true");
}
$("#closeModal").onclick = closeModal;
$("#modal").onclick = (e) => {
  if (e.target.id === "modal") closeModal();
};
function clientBy(id) {
  return db.clients.find((c) => c.id === id);
}
function entriesFor(id) {
  return db.entries.filter((e) => e.clientId === id);
}
function paidFor(id) {
  return db.payments
    .filter((p) => p.clientId === id)
    .reduce((s, p) => s + Number(p.amount), 0);
}
function totalFor(id) {
  return entriesFor(id).reduce((s, e) => s + Number(e.amount), 0);
}
function balanceFor(id) {
  return Math.max(0, totalFor(id) - paidFor(id));
}
function lateFor(id) {
  let now = today();
  return (
    entriesFor(id).some((e) => e.due < now && Number(e.amount) > 0) &&
    balanceFor(id) > 0
  );
}
function dueBalance(id) {
  let now = today();
  let due = entriesFor(id).filter((e) => e.due < now);
  let paid = paidFor(id);
  let sum = due.reduce((s, e) => s + Number(e.amount), 0);
  return Math.max(0, Math.min(sum, balanceFor(id)));
}
function dateBR(d) {
  return d ? new Date(d + "T12:00:00").toLocaleDateString("pt-BR") : "—";
}
function escapeHtml(s) {
  return String(s ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[
        c
      ])
  );
}
$("#newClient").onclick = () =>
  openModal(
    "Cadastrar cliente",
    `<form id="clientForm"><label class="field">Nome completo *<input name="name" required placeholder="Nome completo"></label><label class="field">CPF (opcional)<input name="cpf" inputmode="numeric" placeholder="000.000.000-00"></label><label class="field">WhatsApp (opcional)<input name="phone" inputmode="tel" placeholder="(92) 99999-9999"></label><div class="formActions"><button type="button" class="smallbtn" id="cancel">Cancelar</button><button class="primary">Salvar cliente</button></div></form>`
  );
$("#newProduct").onclick = () => productForm();
function productForm(p = {}) {
  openModal(
    p.id ? "Editar produto/lote" : "Cadastrar produto ou lote",
    `<form id="productForm"><label class="field">Nome do produto *<input name="name" required value="${escapeHtml( p.name || "" )}" placeholder="Ex.: Café Maratá 250g"></label><label class="field">Quantidade *<input name="qty" type="number" min="0" step="1" required value="${ p.qty ?? "" }"></label><label class="field">Validade (opcional)<input name="expiry" type="date" value="${ p.expiry || "" }"></label><label class="field">Foto (opcional)<input name="photo" type="file" accept="image/*" capture="environment"></label><label class="field">Código de barras/QR (opcional)<input name="code" value="${escapeHtml( p.code || "" )}" placeholder="Digite ou use leitor externo"></label><div class="formActions"><button type="button" class="smallbtn" id="cancel">Cancelar</button><button class="primary">Salvar lote</button></div></form>`
  );
  $("#productForm").onsubmit = async (e) => {
    e.preventDefault();
    let f = new FormData(e.target),
      photo = p.photo || "";
    let file = f.get("photo");
    if (file && file.size) {
      photo = await new Promise((res) => {
        let r = new FileReader();
        r.onload = () => res(r.result);
        r.readAsDataURL(file);
      });
    }
    let obj = {
      id: p.id || uid(),
      name: f.get("name").trim(),
      qty: Number(f.get("qty")),
      expiry: f.get("expiry"),
      code: f.get("code"),
      photo,
    };
    if (p.id) db.products = db.products.map((x) => (x.id === p.id ? obj : x));
    else {
      db.products.push(obj);
      db.events.unshift({
        id: uid(),
        type: "Reposição cadastrada",
        detail: obj.name,
        date: today(),
      });
    }
    closeModal();
    save();
    toast("Produto salvo!");
  };
  $("#cancel").onclick = closeModal;
}
$("#clientSearch").oninput = renderClients;
$("#productSearch").oninput = renderStock;
function renderClients() {
  let q = $("#clientSearch").value.toLowerCase();
  let list = db.clients.filter((c) =>
    (c.name + " " + c.cpf).toLowerCase().includes(q)
  );
  $("#clientList").className = "stack" + (list.length ? "" : " empty");
  $("#clientList").innerHTML = list.length
    ? list
        .map((c) => {
          let late = lateFor(c.id),
            bal = balanceFor(c.id);
          return `<article class="clientCard"><div style="min-width:0"><div class="name">${escapeHtml( c.name )}</div><div class="sub">${ c.cpf ? escapeHtml(c.cpf) : "CPF não informado" } · Saldo ${money( bal )}</div><div class="cardActions"><button class="smallbtn" data-open="${ c.id }">Abrir caderninho</button><button class="smallbtn" data-share="${ c.id }">↗ Compartilhar dívida</button></div></div><span class="status ${ late ? "bad" : "good" }">${late ? "↓ ATRASADO" : "↑ EM DIA"}</span></article>`;
        })
        .join("")
    : "Nenhum cliente encontrado.";
  $$("[data-open]").forEach(
    (b) =>
      (b.onclick = () => {
        showTab("notebook");
        $("#entryClient").value = b.dataset.open;
        renderNotebook();
      })
  );
  $$("[data-share]").forEach(
    (b) => (b.onclick = () => shareDebt(b.dataset.share))
  );
}
function renderClientSelect() {
  let sel = $("#entryClient"),
    v = sel.value;
  sel.innerHTML =
    '<option value="">Selecione um cliente</option>' +
    db.clients
      .map((c) => `<option value="${c.id}">${escapeHtml(c.name)}</option>`)
      .join("");
  if (db.clients.some((c) => c.id === v)) sel.value = v;
}
$("#entryClient").onchange = renderNotebook;
function renderNotebook() {
  let id = $("#entryClient").value,
    c = clientBy(id),
    box = $("#notebookBody");
  if (!c) {
    box.className = "panel empty";
    box.textContent = "Escolha um cliente para abrir o caderninho.";
    return;
  }
  let entries = entriesFor(id).sort((a, b) => a.date.localeCompare(b.date)),
    late = lateFor(id),
    balance = balanceFor(id);
  box.className = "panel";
  box.innerHTML = `<div class="eyebrow">CADERNO DE FIADO</div><h2 style="font-size:21px;margin:6px 0">${escapeHtml( c.name )}</h2><div class="muted">CPF: ${escapeHtml( c.cpf || "Não informado" )}</div><div style="margin:13px 0"><span class="status ${ late ? "bad" : "good" }">${ late ? "↓ ATRASADO" : "↑ EM DIA" }</span></div><div class="lineTop"><span class="muted">Saldo em aberto</span><b class="money ${ late ? "dangerText" : "greenText" }">${money( balance )}</b></div><div class="formActions"><button class="primary" id="addEntry">＋ Anotar compra</button><button class="smallbtn" id="addPayment">Registrar pagamento</button></div><div style="margin-top:17px"><b>Anotações de compras</b>${ entries.length ? entries .map( (e) => `<div class="lineItem"><div class="lineTop"><b>${escapeHtml( e.description )}</b><b>${money( e.amount )}</b></div><div class="muted">Compra: ${dateBR( e.date )} · Pagar até: ${dateBR(e.due)}</div></div>` ) .join("") : '<div class="empty">Nenhuma compra anotada ainda.</div>' }</div><div style="margin-top:14px"><button class="primary full" id="shareOne">↗ Compartilhar dívida com o Mercadinho Marlene</button></div><div style="margin-top:14px"><b>Pagamentos registrados</b>${ db.payments.filter((p) => p.clientId === id).length ? db.payments .filter((p) => p.clientId === id) .map( (p) => `<div class="lineItem"><div class="lineTop"><span>Pagamento</span><b class="greenText">${money( p.amount )}</b></div><div class="muted">${dateBR(p.date)} ${ p.note ? "· " + escapeHtml(p.note) : "" }</div></div>` ) .join("") : '<div class="empty">Nenhum pagamento registrado.</div>' }</div>`;
  $("#addEntry").onclick = () => entryForm(id);
  $("#addPayment").onclick = () => paymentForm(id);
  $("#shareOne").onclick = () => shareDebt(id);
}
function entryForm(id) {
  openModal(
    "Anotar compra fiada",
    `<form id="entryForm"><label class="field">Data da compra *<input name="date" type="date" required value="${today()}"></label><label class="field">O que comprou? *<textarea name="description" rows="2" required placeholder="Ex.: 1 café, 2 arrozes..."></textarea></label><label class="field">Valor (R$) *<input name="amount" type="number" min="0.01" step="0.01" required></label><label class="field">Data de pagamento *<input name="due" type="date" required></label><div class="formActions"><button type="button" class="smallbtn" id="cancel">Cancelar</button><button class="primary">Salvar anotação</button></div></form>`
  );
  $("#cancel").onclick = closeModal;
  $("#entryForm").onsubmit = (e) => {
    e.preventDefault();
    let f = new FormData(e.target);
    db.entries.push({
      id: uid(),
      clientId: id,
      date: f.get("date"),
      description: f.get("description").trim(),
      amount: Number(f.get("amount")),
      due: f.get("due"),
    });
    db.events.unshift({
      id: uid(),
      type: "Compra fiada",
      detail: clientBy(id).name + " · " + f.get("description"),
      date: f.get("date"),
    });
    closeModal();
    save();
    $("#entryClient").value = id;
    renderNotebook();
    toast("Compra anotada no caderninho!");
  };
}
function paymentForm(id) {
  openModal(
    "Registrar pagamento",
    `<form id="paymentForm"><div class="hint">Saldo atual: <b>${money( balanceFor(id) )}</b></div><label class="field">Valor recebido (R$) *<input name="amount" type="number" min="0.01" max="${balanceFor( id ).toFixed( 2 )}" step="0.01" required></label><label class="field">Data do pagamento *<input name="date" type="date" value="${today()}" required></label><label class="field">Observação (opcional)<input name="note" placeholder="Ex.: pagamento em dinheiro"></label><div class="formActions"><button type="button" class="smallbtn" id="cancel">Cancelar</button><button class="primary">Confirmar pagamento</button></div></form>`
  );
  $("#cancel").onclick = closeModal;
  $("#paymentForm").onsubmit = (e) => {
    e.preventDefault();
    let f = new FormData(e.target),
      amount = Number(f.get("amount"));
    if (amount > balanceFor(id) + 0.001) {
      toast("Valor maior que o saldo.");
      return;
    }
    db.payments.push({
      id: uid(),
      clientId: id,
      amount,
      date: f.get("date"),
      note: f.get("note"),
    });
    db.events.unshift({
      id: uid(),
      type: "Pagamento recebido",
      detail: clientBy(id).name + " · " + money(amount),
      date: f.get("date"),
    });
    closeModal();
    save();
    $("#entryClient").value = id;
    renderNotebook();
    toast("Pagamento registrado!");
  };
}
function shareDebt(id) {
  let c = clientBy(id);
  if (!c) return;
  let bal = balanceFor(id),
    late = lateFor(id);
  let oldest = entriesFor(id)
    .filter((e) => e.due < today())
    .sort((a, b) => a.due.localeCompare(b.due))[0];
  let msg = `Olá, ${ c.name }! Passando para lembrar que consta um saldo em aberto no Mercadinho Marlene.\\n\\nValor em aberto: ${money( bal )}\\n${ oldest ? "Vencimento pendente: " + dateBR(oldest.due) : "Situação: " + (late ? "há pagamento em atraso" : "em dia, conforme prazo combinado") }\\n\\nQuando puder, entre em contato conosco. Agradecemos pela preferência!\\nMercadinho Marlene`;
  if (navigator.share) {
    navigator
      .share({ title: "Lembrete de dívida - Mercadinho Marlene", text: msg })
      .catch(() => {});
  } else {
    let url = "https://wa.me/?text=" + encodeURIComponent(msg);
    window.open(url, "_blank");
  }
}
function renderStock() {
  let q = $("#productSearch").value.toLowerCase(),
    list = db.products
      .filter((p) => p.name.toLowerCase().includes(q))
      .sort((a, b) => (a.expiry || "9999").localeCompare(b.expiry || "9999"));
  $("#stockList").className = "stack" + (list.length ? "" : " empty");
  $("#stockList").innerHTML = list.length
    ? list
        .map(
          (p) =>
            `<article class="stockCard"><div style="display:flex;align-items:center;gap:11px;min-width:0">${ p.photo ? `<img src="${p.photo}" style="width:48px;height:48px;border-radius:10px;object-fit:cover">` : '<div class="prodPlaceholder">📦</div>' }<div style="min-width:0"><b>${escapeHtml( p.name )}</b><div class="sub">${p.qty} unidade(s) · ${ p.expiry ? "Validade: " + dateBR(p.expiry) : "Sem validade informada" }</div><div class="sub">${ p.code ? "Código: " + escapeHtml(p.code) : "Lote individual" }</div></div></div><div class="cardActions"><button class="smallbtn" data-edit="${ p.id }">Editar</button><button class="smallbtn" data-out="${ p.id }">Dar baixa</button><button class="smallbtn" data-trash="${ p.id }">🗑</button></div></article>`
        )
        .join("")
    : "Nenhum produto encontrado.";
  $$("[data-edit]").forEach(
    (b) =>
      (b.onclick = () =>
        productForm(db.products.find((p) => p.id === b.dataset.edit)))
  );
  $$("[data-out]").forEach(
    (b) =>
      (b.onclick = () => {
        let p = db.products.find((p) => p.id === b.dataset.out);
        if (p.qty > 0) {
          p.qty--;
          db.events.unshift({
            id: uid(),
            type: "Baixa de estoque",
            detail: p.name,
            date: today(),
          });
          save();
          toast("Quantidade atualizada.");
        }
      })
  );
  $$("[data-trash]").forEach(
    (b) =>
      (b.onclick = () => {
        let p = db.products.find((p) => p.id === b.dataset.trash);
        if (confirm("Mover " + p.name + " para a lixeira?")) {
          p.deleted = true;
          save();
          toast("Movido para lixeira.");
        }
      })
  );
}
function renderHome() {
  let active = db.products.filter((p) => !p.deleted),
    clients = db.clients;
  $("#statClients").textContent = clients.length;
  $("#statProducts").textContent = active.reduce(
    (s, p) => s + Number(p.qty),
    0
  );
  $("#statDebt").textContent = money(
    clients.reduce((s, c) => s + balanceFor(c.id), 0)
  );
  let end = new Date();
  end.setDate(end.getDate() + 30);
  let exp = active
    .filter(
      (p) =>
        p.expiry &&
        new Date(p.expiry + "T23:59:59") >= new Date(today() + "T00:00:00") &&
        new Date(p.expiry + "T23:59:59") <= end
    )
    .sort((a, b) => a.expiry.localeCompare(b.expiry));
  let low = active.filter((p) => p.qty <= 5);
  $("#expiryCount").textContent = exp.length;
  $("#lowCount").textContent = low.length;
  let item = (p) =>
    `<div class="productAlert">${ p.photo ? `<img src="${p.photo}">` : '<div class="prodPlaceholder">📦</div>' }<div><b>${escapeHtml(p.name)}</b><small>${ p.expiry ? "Vence " + dateBR(p.expiry) : p.qty + " unidade(s)" }</small></div></div>`;
  $("#expiryList").className = "productAlerts" + (exp.length ? "" : " empty");
  $("#expiryList").innerHTML = exp.length
    ? exp.map(item).join("")
    : "Nenhum produto próximo do vencimento.";
  $("#lowList").className = "productAlerts" + (low.length ? "" : " empty");
  $("#lowList").innerHTML = low.length
    ? low
        .map(
          (p) =>
            `<div class="productAlert">${ p.photo ? `<img src="${p.photo}">` : '<div class="prodPlaceholder">📦</div>' }<div><b>${escapeHtml(p.name)}</b><small>${ p.qty === 0 ? "ESGOTADO" : p.qty + " unidade(s) — comprar" }</small></div></div>`
        )
        .join("")
    : "Nenhum produto com 5 unidades ou menos.";
  let late = clients.filter((c) => lateFor(c.id));
  $("#lateList").className = late.length ? "stack" : "empty";
  $("#lateList").innerHTML = late.length
    ? late
        .map(
          (c) =>
            `<div class="lineTop"><b>${escapeHtml( c.name )}</b><b class="dangerText">${money(dueBalance(c.id))}</b></div>`
        )
        .join("")
    : "Nenhuma conta atrasada.";
}
function renderHistory() {
  let items = [...db.events].sort((a, b) => b.date.localeCompare(a.date));
  $("#historyList").className = "stack" + (items.length ? "" : " empty");
  $("#historyList").innerHTML = items.length
    ? items
        .map(
          (x) =>
            `<div class="historyCard"><div><b>${escapeHtml( x.type )}</b><div class="sub">${escapeHtml( x.detail )}</div></div><span class="muted">${dateBR(x.date)}</span></div>`
        )
        .join("")
    : "As compras e pagamentos aparecerão aqui.";
}
function renderAll() {
  renderClientSelect();
  renderClients();
  renderNotebook();
  renderStock();
  renderHome();
  renderHistory();
}
$("#shareApp").onclick = () => {
  let data = {
    title: "Mercadinho Marlene",
    text: "Vamos usar o aplicativo de controle do Mercadinho Marlene.",
    url: location.href,
  };
  if (navigator.share) navigator.share(data).catch(() => {});
  else if (navigator.clipboard)
    navigator.clipboard
      .writeText(location.href)
      .then(() => toast("Link copiado!"));
};
load();
renderAll();
if ("serviceWorker" in navigator && location.protocol.startsWith("http"))
  navigator.serviceWorker.register("./sw.js").catch(() => {});
let deferredPrompt;
window.addEventListener("beforeinstallprompt", (e) => {
  e.preventDefault();
  deferredPrompt = e;
  $("#installBtn").hidden = false;
});
$("#installBtn").onclick = async () => {
  if (deferredPrompt) {
    deferredPrompt.prompt();
    deferredPrompt = null;
  } else toast("Use o menu do navegador e escolha “Instalar aplicativo”.");
};
