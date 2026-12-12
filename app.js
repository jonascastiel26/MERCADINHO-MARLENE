
const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];

const DBKEY = "mm_db_v1";

let db = {
  clients: [],
  entries: [],
  products: [],
  payments: [],
  events: []
};

const money = (n) =>
  (Number(n) || 0).toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL"
  });

const today = () => {
  const d = new Date();
  return [
    d.getFullYear(),
    String(d.getMonth() + 1).padStart(2, "0"),
    String(d.getDate()).padStart(2, "0")
  ].join("-");
};

const uid = () =>
  Date.now().toString(36) +
  Math.random().toString(36).slice(2, 8);

function load() {
  try {
    const saved = JSON.parse(localStorage.getItem(DBKEY) || "{}");
    db = { ...db, ...saved };

    ["clients", "entries", "products", "payments", "events"]
      .forEach(k => {
        if (!Array.isArray(db[k])) db[k] = [];
      });
  } catch (e) {
    console.error("Erro ao carregar dados:", e);
  }
}

function save() {
  try {
    localStorage.setItem(DBKEY, JSON.stringify(db));
    renderAll();
  } catch (e) {
    toast("Não foi possível salvar. Verifique o espaço disponível.");
  }
}

function toast(message) {
  const el = $("#toast");
  if (!el) return;

  el.textContent = message;
  el.classList.add("show");

  setTimeout(() => el.classList.remove("show"), 2500);
}

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, c => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  })[c]);
}

function dateBR(date) {
  return date
    ? new Date(date + "T12:00:00").toLocaleDateString("pt-BR")
    : "—";
}

function clientBy(id) {
  return db.clients.find(c => c.id === id);
}

function entriesFor(id) {
  return db.entries.filter(e => e.clientId === id);
}

/* PAGAMENTOS DISTRIBUÍDOS NAS COMPRAS MAIS ANTIGAS */

function accountFor(id) {
  const entries = entriesFor(id)
    .slice()
    .sort((a, b) =>
      (a.due || a.date).localeCompare(b.due || b.date) ||
      a.date.localeCompare(b.date)
    );

  const payments = db.payments
    .filter(p => p.clientId === id)
    .slice()
    .sort((a, b) => a.date.localeCompare(b.date));

  const remaining = entries.map(e => ({
    entry: e,
    balance: Number(e.amount) || 0
  }));

  payments.forEach(payment => {
    let amount = Number(payment.amount) || 0;

    for (const item of remaining) {
      if (amount <= 0) break;

      const used = Math.min(item.balance, amount);
      item.balance -= used;
      amount -= used;
    }
  });

  return remaining;
}

function totalFor(id) {
  return entriesFor(id).reduce(
    (sum, e) => sum + (Number(e.amount) || 0), 0
  );
}

function paidFor(id) {
  return db.payments
    .filter(p => p.clientId === id)
    .reduce((sum, p) => sum + (Number(p.amount) || 0), 0);
}

function balanceFor(id) {
  return Math.max(0, totalFor(id) - paidFor(id));
}

function dueBalance(id) {
  return accountFor(id).reduce((sum, item) => {
    return item.entry.due < today()
      ? sum + item.balance
      : sum;
  }, 0);
}

function lateFor(id) {
  return dueBalance(id) > 0;
}

/* NAVEGAÇÃO */

function showTab(tab) {
  $$(".screen").forEach(el =>
    el.classList.toggle("active", el.id === tab)
  );

  $$(".nav").forEach(el =>
    el.classList.toggle("active", el.dataset.tab === tab)
  );
}

$$(".nav").forEach(btn => {
  btn.onclick = () => showTab(btn.dataset.tab);
});

$$("[data-go]").forEach(btn => {
  btn.onclick = () => showTab(btn.dataset.go);
});

/* JANELAS */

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

$("#modal").onclick = e => {
  if (e.target.id === "modal") closeModal();
};

$("#modalContent").addEventListener("submit", e => {
  if (e.target.id !== "clientForm") return;

  e.preventDefault();

  const f = new FormData(e.target);
  const name = String(f.get("name") || "").trim();

  if (!name) {
    toast("Informe o nome completo.");
    return;
  }

  db.clients.push({
    id: uid(),
    name,
    cpf: String(f.get("cpf") || "").trim(),
    phone: String(f.get("phone") || "").trim(),
    createdAt: today()
  });

  db.events.unshift({
    id: uid(),
    type: "Cliente cadastrado",
    detail: name,
    date: today()
  });

  closeModal();
  save();
  toast("Cliente cadastrado!");
});

/* CLIENTES */

$("#newClient").onclick = () => {
  openModal(
    "Cadastrar cliente",
    `<form id="clientForm">
      <label class="field">Nome completo *
        <input name="name" required placeholder="Nome completo">
      </label>
      <label class="field">CPF (opcional)
        <input name="cpf" inputmode="numeric" placeholder="000.000.000-00">
      </label>
      <label class="field">WhatsApp (opcional)
        <input name="phone" inputmode="tel" placeholder="(92) 99999-9999">
      </label>
      <div class="formActions">
        <button type="button" class="smallbtn" id="cancel">Cancelar</button>
        <button class="primary">Salvar cliente</button>
      </div>
    </form>`
  );

  $("#cancel").onclick = closeModal;
};

$("#clientSearch").oninput = renderClients;

function renderClients() {
  const q = $("#clientSearch").value.toLowerCase();

  const list = db.clients.filter(c =>
    (c.name + " " + (c.cpf || "")).toLowerCase().includes(q)
  );

  $("#clientList").className = "stack" + (list.length ? "" : " empty");

  $("#clientList").innerHTML = list.length
    ? list.map(c => {
        const late = lateFor(c.id);
        const bal = balanceFor(c.id);

        return `
          <article class="clientCard">
            <div style="min-width:0">
              <div class="name">${escapeHtml(c.name)}</div>
              <div class="sub">
                ${escapeHtml(c.cpf || "CPF não informado")}
                · Saldo ${money(bal)}
              </div>
              <div class="cardActions">
                <button class="smallbtn" data-open="${c.id}">
                  Abrir caderninho
                </button>
                <button class="smallbtn" data-share="${c.id}">
                  Compartilhar dívida
                </button>
              </div>
            </div>
            <span class="status ${late ? "bad" : "good"}">
              ${late ? "↓ ATRASADO" : "↑ EM DIA"}
            </span>
          </article>`;
      }).join("")
    : "Nenhum cliente encontrado.";

  $$("[data-open]").forEach(btn => {
    btn.onclick = () => {
      showTab("notebook");
      $("#entryClient").value = btn.dataset.open;
      renderNotebook();
    };
  });

  $$("[data-share]").forEach(btn => {
    btn.onclick = () => shareDebt(btn.dataset.share);
  });
}

function renderClientSelect() {
  const sel = $("#entryClient");
  const previous = sel.value;

  sel.innerHTML =
    '<option value="">Selecione um cliente</option>' +
    db.clients.map(c =>
      `<option value="${c.id}">${escapeHtml(c.name)}</option>`
    ).join("");

  if (db.clients.some(c => c.id === previous)) {
    sel.value = previous;
  }
}

$("#entryClient").onchange = renderNotebook;

/* CADERNINHO */

function renderNotebook() {
  const id = $("#entryClient").value;
  const c = clientBy(id);
  const box = $("#notebookBody");

  if (!c) {
    box.className = "panel empty";
    box.textContent = "Escolha um cliente para abrir o caderninho.";
    return;
  }

  const entries = entriesFor(id)
    .slice()
    .sort((a, b) => a.date.localeCompare(b.date));

  const payments = db.payments
    .filter(p => p.clientId === id)
    .sort((a, b) => b.date.localeCompare(a.date));

  const late = lateFor(id);
  const balance = balanceFor(id);

  box.className = "panel";

  box.innerHTML = `
    <div class="eyebrow">CADERNO DE FIADO</div>
    <h2 style="font-size:21px;margin:6px 0">
      ${escapeHtml(c.name)}
    </h2>
    <div class="muted">
      CPF: ${escapeHtml(c.cpf || "Não informado")}
    </div>

    <div style="margin:13px 0">
      <span class="status ${late ? "bad" : "good"}">
        ${late ? "↓ ATRASADO" : "↑ EM DIA"}
      </span>
    </div>

    <div class="lineTop">
      <span class="muted">Saldo em aberto</span>
      <b class="money ${late ? "dangerText" : "greenText"}">
        ${money(balance)}
      </b>
    </div>

    <div class="formActions">
      <button class="primary" id="addEntry">＋ Anotar compra</button>
      <button class="smallbtn" id="addPayment">Registrar pagamento</button>
    </div>

    <div style="margin-top:17px">
      <b>Anotações de compras</b>
      ${entries.length ? entries.map(e => `
        <div class="lineItem">
          <div class="lineTop">
            <b>${escapeHtml(e.description)}</b>
            <b>${money(e.amount)}</b>
          </div>
          <div class="muted">
            Compra: ${dateBR(e.date)} · Pagar até: ${dateBR(e.due)}
          </div>
        </div>
      `).join("") : '<div class="empty">Nenhuma compra anotada.</div>'}
    </div>

    <div style="margin-top:14px">
      <button class="primary full" id="shareOne">
        ↗ Compartilhar dívida com o Mercadinho Marlene
      </button>
    </div>

    <div style="margin-top:14px">
      <b>Pagamentos registrados</b>
      ${payments.length ? payments.map(p => `
        <div class="lineItem">
          <div class="lineTop">
            <span>Pagamento</span>
            <b class="greenText">${money(p.amount)}</b>
          </div>
          <div class="muted">
            ${dateBR(p.date)}
            ${p.note ? " · " + escapeHtml(p.note) : ""}
          </div>
        </div>
      `).join("") : '<div class="empty">Nenhum pagamento registrado.</div>'}
    </div>
  `;

  $("#addEntry").onclick = () => entryForm(id);
  $("#addPayment").onclick = () => paymentForm(id);
  $("#shareOne").onclick = () => shareDebt(id);
}

function entryForm(id) {
  openModal(
    "Anotar compra fiada",
    `<form id="entryForm">
      <label class="field">Data da compra *
        <input name="date" type="date" required value="${today()}">
      </label>
      <label class="field">O que comprou? *
        <textarea name="description" rows="2" required
          placeholder="Ex.: 1 café, 2 arrozes..."></textarea>
      </label>
      <label class="field">Valor (R$) *
        <input name="amount" type="number" min="0.01" step="0.01" required>
      </label>
      <label class="field">Data de pagamento *
        <input name="due" type="date" required>
      </label>
      <div class="formActions">
        <button type="button" class="smallbtn" id="cancel">Cancelar</button>
        <button class="primary">Salvar anotação</button>
      </div>
    </form>`
  );

  $("#cancel").onclick = closeModal;

  $("#entryForm").onsubmit = e => {
    e.preventDefault();

    const f = new FormData(e.target);
    const amount = Number(f.get("amount"));

    if (amount <= 0) return toast("Informe um valor válido.");

    db.entries.push({
      id: uid(),
      clientId: id,
      date: f.get("date"),
      description: String(f.get("description")).trim(),
      amount,
      due: f.get("due")
    });

    db.events.unshift({
      id: uid(),
      type: "Compra fiada",
      detail: clientBy(id).name + " · " + f.get("description"),
      date: f.get("date")
    });

    closeModal();
    save();

    $("#entryClient").value = id;
    renderNotebook();
    toast("Compra anotada!");
  };
}

/* PAGAMENTOS */

function paymentForm(id) {
  const balance = balanceFor(id);

  if (balance <= 0) {
    toast("Este cliente não possui saldo em aberto.");
    return;
  }

  openModal(
    "Registrar pagamento",
    `<form id="paymentForm">
      <div class="hint">
        Saldo atual: <b>${money(balance)}</b>
      </div>
      <label class="field">Valor recebido (R$) *
        <input name="amount" type="number" min="0.01"
          max="${balance.toFixed(2)}" step="0.01" required>
      </label>
      <label class="field">Data do pagamento *
        <input name="date" type="date" value="${today()}" required>
      </label>
      <label class="field">Observação (opcional)
        <input name="note" placeholder="Ex.: pagamento em dinheiro">
      </label>
      <div class="formActions">
        <button type="button" class="smallbtn" id="cancel">Cancelar</button>
        <button class="primary">Confirmar pagamento</button>
      </div>
    </form>`
  );

  $("#cancel").onclick = closeModal;

  $("#paymentForm").onsubmit = e => {
    e.preventDefault();

    const f = new FormData(e.target);
    const amount = Number(f.get("amount"));

    if (amount <= 0 || amount > balanceFor(id) + 0.001) {
      toast("Valor de pagamento inválido.");
      return;
    }

    db.payments.push({
      id: uid(),
      clientId: id,
      amount,
      date: f.get("date"),
      note: String(f.get("note") || "").trim()
    });

    db.events.unshift({
      id: uid(),
      type: "Pagamento recebido",
      detail: clientBy(id).name + " · " + money(amount),
      date: f.get("date")
    });

    closeModal();
    save();

    $("#entryClient").value = id;
    renderNotebook();
    toast("Pagamento registrado!");
  };
}

/* COMPARTILHAR DÍVIDA */

function shareDebt(id) {
  const c = clientBy(id);
  if (!c) return;

  const balance = balanceFor(id);
  const lateItems = accountFor(id)
    .filter(x => x.entry.due < today() && x.balance > 0)
    .sort((a, b) => a.entry.due.localeCompare(b.entry.due));

  const msg =
    `Olá, ${c.name}! Passando para lembrar que consta um saldo em aberto no Mercadinho Marlene.\n\n` +
    `Valor em aberto: ${money(balance)}\n` +
    (lateItems.length
      ? `Vencimento pendente mais antigo: ${dateBR(lateItems[0].entry.due)}`
      : "Situação: em dia, conforme prazo combinado") +
    `\n\nQuando puder, entre em contato conosco. Agradecemos pela preferência!\nMercadinho Marlene`;

  if (navigator.share) {
    navigator.share({
      title: "Lembrete de dívida - Mercadinho Marlene",
      text: msg
    }).catch(() => {});
  } else {
    window.open(
      "https://wa.me/?text=" + encodeURIComponent(msg),
      "_blank"
    );
  }
}

/* ESTOQUE */

$("#newProduct").onclick = () => productForm();
$("#productSearch").oninput = renderStock;

function productForm(p = {}) {
  openModal(
    p.id ? "Editar produto/lote" : "Cadastrar produto ou lote",
    `<form id="productForm">
      <label class="field">Nome do produto *
        <input name="name" required
          value="${escapeHtml(p.name || "")}"
          placeholder="Ex.: Café Maratá 250g">
      </label>
      <label class="field">Quantidade *
        <input name="qty" type="number" min="0" step="1"
          required value="${p.qty ?? ""}">
      </label>
      <label class="field">Validade (opcional)
        <input name="expiry" type="date" value="${p.expiry || ""}">
      </label>
      <label class="field">Foto (opcional)
        <input name="photo" type="file" accept="image/*" capture="environment">
      </label>
      <label class="field">Código de barras/QR (opcional)
        <input name="code" value="${escapeHtml(p.code || "")}">
      </label>
      <div class="formActions">
        <button type="button" class="smallbtn" id="cancel">Cancelar</button>
        <button class="primary">Salvar lote</button>
      </div>
    </form>`
  );

  $("#cancel").onclick = closeModal;

  $("#productForm").onsubmit = async e => {
    e.preventDefault();

    const f = new FormData(e.target);
    let photo = p.photo || "";
    const file = f.get("photo");

    if (file && file.size) {
      photo = await new Promise(resolve => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = () => resolve("");
        reader.readAsDataURL(file);
      });
    }

    const obj = {
      id: p.id || uid(),
      name: String(f.get("name")).trim(),
      qty: Number(f.get("qty")),
      expiry: f.get("expiry"),
      code: String(f.get("code") || "").trim(),
      photo,
      deleted: false
    };

    if (p.id) {
      db.products = db.products.map(x =>
        x.id === p.id ? obj : x
      );
    } else {
      db.products.push(obj);

      db.events.unshift({
        id: uid(),
        type: "Reposição cadastrada",
        detail: obj.name,
        date: today()
      });
    }

    closeModal();
    save();
    toast("Produto salvo!");
  };
}

function renderStock() {
  const q = $("#productSearch").value.toLowerCase();

  const list = db.products
    .filter(p => !p.deleted && p.name.toLowerCase().includes(q))
    .sort((a, b) =>
      (a.expiry || "9999").localeCompare(b.expiry || "9999")
    );

  $("#stockList").className = "stack" + (list.length ? "" : " empty");

  $("#stockList").innerHTML = list.length
    ? list.map(p => `
      <article class="stockCard">
        <div style="display:flex;align-items:center;gap:11px;min-width:0">
          ${p.photo
            ? `<img src="${p.photo}" style="width:48px;height:48px;border-radius:10px;object-fit:cover">`
            : '<div class="prodPlaceholder">📦</div>'}
          <div style="min-width:0">
            <b>${escapeHtml(p.name)}</b>
            <div class="sub">
              ${p.qty} unidade(s) ·
              ${p.expiry ? "Validade: " + dateBR(p.expiry) : "Sem validade"}
            </div>
            <div class="sub">
              ${p.code ? "Código: " + escapeHtml(p.code) : "Lote individual"}
            </div>
          </div>
        </div>
        <div class="cardActions">
          <button class="smallbtn" data-edit="${p.id}">Editar</button>
          <button class="smallbtn" data-out="${p.id}">Dar baixa</button>
          <button class="smallbtn" data-trash="${p.id}">🗑</button>
        </div>
      </article>
    `).join("")
    : "Nenhum produto encontrado.";

  $$("[data-edit]").forEach(btn => {
    btn.onclick = () => {
      const p = db.products.find(x => x.id === btn.dataset.edit);
      if (p) productForm(p);
    };
  });

  $$("[data-out]").forEach(btn => {
    btn.onclick = () => {
      const p = db.products.find(x => x.id === btn.dataset.out);

      if (!p || p.qty <= 0) {
        toast("Produto sem estoque.");
        return;
      }

      p.qty--;

      db.events.unshift({
        id: uid(),
        type: "Baixa de estoque",
        detail: p.name,
        date: today()
      });

      save();
      toast("Quantidade atualizada.");
    };
  });

  $$("[data-trash]").forEach(btn => {
    btn.onclick = () => {
      const p = db.products.find(x => x.id === btn.dataset.trash);
      if (!p) return;

      if (confirm("Mover " + p.name + " para a lixeira?")) {
        p.deleted = true;
        save();
        toast("Produto movido para a lixeira.");
      }
    };
  });
}

/* TELA INICIAL E ALERTAS */

function renderHome() {
  const active = db.products.filter(p => !p.deleted);
  const clients = db.clients;

  $("#statClients").textContent = clients.length;

  $("#statProducts").textContent = active.reduce(
    (sum, p) => sum + Number(p.qty), 0
  );

  $("#statDebt").textContent = money(
    clients.reduce((sum, c) => sum + balanceFor(c.id), 0)
  );

  const end = new Date();
  end.setHours(23, 59, 59, 999);
  end.setDate(end.getDate() + 30);

  const exp = active
    .filter(p => {
      if (!p.expiry) return false;

      const expiry = new Date(p.expiry + "T23:59:59");
      return expiry >= new Date(today() + "T00:00:00") &&
        expiry <= end;
    })
    .sort((a, b) => a.expiry.localeCompare(b.expiry));

  const low = active.filter(p => p.qty <= 5);

  $("#expiryCount").textContent = exp.length;
  $("#lowCount").textContent = low.length;

  const item = p => `
    <div class="productAlert">
      ${p.photo
        ? `<img src="${p.photo}">`
        : '<div class="prodPlaceholder">📦</div>'}
      <div>
        <b>${escapeHtml(p.name)}</b>
        <small>Vence ${dateBR(p.expiry)}</small>
      </div>
    </div>`;

  $("#expiryList").className =
    "productAlerts" + (exp.length ? "" : " empty");

  $("#expiryList").innerHTML = exp.length
    ? exp.map(item).join("")
    : "Nenhum produto próximo do vencimento.";

  $("#lowList").className =
    "productAlerts" + (low.length ? "" : " empty");

  $("#lowList").innerHTML = low.length
    ? low.map(p => `
      <div class="productAlert">
        ${p.photo
          ? `<img src="${p.photo}">`
          : '<div class="prodPlaceholder">📦</div>'}
        <div>
          <b>${escapeHtml(p.name)}</b>
          <small>
            ${p.qty === 0 ? "ESGOTADO" : p.qty + " unidade(s) — comprar"}
          </small>
        </div>
      </div>
    `).join("")
    : "Nenhum produto com 5 unidades ou menos.";

  const late = clients.filter(c => lateFor(c.id));

  $("#lateList").className = late.length ? "stack" : "empty";

  $("#lateList").innerHTML = late.length
    ? late.map(c => `
      <div class="lineTop">
        <b>${escapeHtml(c.name)}</b>
        <b class="dangerText">${money(dueBalance(c.id))}</b>
      </div>
    `).join("")
    : "Nenhuma conta atrasada.";
}

/* HISTÓRICO */

function renderHistory() {
  const items = db.events
    .slice()
    .sort((a, b) => b.date.localeCompare(a.date));

  $("#historyList").className =
    "stack" + (items.length ? "" : " empty");

  $("#historyList").innerHTML = items.length
    ? items.map(x => `
      <div class="historyCard">
        <div>
          <b>${escapeHtml(x.type)}</b>
          <div class="sub">${escapeHtml(x.detail)}</div>
        </div>
        <span class="muted">${dateBR(x.date)}</span>
      </div>
    `).join("")
    : "As compras e pagamentos aparecerão aqui.";
}

/* ATUALIZAÇÃO GERAL */

function renderAll() {
  renderClientSelect();
  renderClients();
  renderNotebook();
  renderStock();
  renderHome();
  renderHistory();
}

/* COMPARTILHAR APLICATIVO */

$("#shareApp").onclick = () => {
  const data = {
    title: "Mercadinho Marlene",
    text: "Vamos usar o aplicativo de controle do Mercadinho Marlene.",
    url: location.href
  };

  if (navigator.share) {
    navigator.share(data).catch(() => {});
  } else if (navigator.clipboard) {
    navigator.clipboard.writeText(location.href)
      .then(() => toast("Link copiado!"));
  } else {
    toast("Compartilhamento indisponível neste navegador.");
  }
};

/* INICIALIZAÇÃO */

load();
renderAll();

if ("serviceWorker" in navigator &&
    location.protocol.startsWith("http")) {
  navigator.serviceWorker.register("./sw.js")
    .catch(err => console.log("Service Worker:", err));
}

let deferredPrompt;

window.addEventListener("beforeinstallprompt", e => {
  e.preventDefault();
  deferredPrompt = e;

  const btn = $("#installBtn");
  if (btn) btn.hidden = false;
});

const installBtn = $("#installBtn");

if (installBtn) {
  installBtn.onclick = async () => {
    if (deferredPrompt) {
      deferredPrompt.prompt();
      deferredPrompt = null;
    } else {
      toast("Use o menu do navegador e escolha Instalar aplicativo.");
    }
  };
}
