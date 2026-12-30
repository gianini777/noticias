// Tela da calculadora, a mesma no painel e no celular. Sem valores de custo: tudo vem do adaptador.
// adaptador = { carregar() -> {custos, pecas, filamentos?, rolos?, copia_de?}, salvarCusto(chave, valor, origem), salvarCalculo(c), mudou?() }
// copia_de: data ISO quando os dados são a última cópia guardada (sem internet).
import * as P from "./preco.js";

const NOMES = {
  filamento_kg: ["Filamento", "R$/kg"], potencia_kw: ["Consumo da impressora", "kW"], kwh: ["Energia", "R$/kWh"],
  maquina_hora: ["Desgaste da máquina", "R$/h"], falha_pct: ["Reserva para falhas", "%"], trabalho_hora: ["Seu trabalho", "R$/h"],
  trabalho_min: ["Trabalho por pedido", "min"], trabalho_min_extra: ["Trabalho por peça a mais", "min"], lucro_pct: ["Lucro sobre o custo", "%"],
  frete_P: ["Frete P", "R$"], frete_M: ["Frete M", "R$"], frete_G: ["Frete G", "R$"],
  embalagem_P: ["Embalagem P", "R$"], embalagem_M: ["Embalagem M", "R$"], embalagem_G: ["Embalagem G", "R$"],
  caixa_P: ["Caixa P", "cm"], caixa_M: ["Caixa M", "cm"], caixa_G: ["Caixa G", "cm"], shopee: ["Taxas da Shopee", ""],
};
const br = (n) => (n === null || n === undefined ? "" : String(n).replace(".", ","));
const quando = (iso) => new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });

/** h("div.classe", {atributos}, filhos...). Texto entra sempre como texto, nunca como HTML. */
function h(tag, at = {}, ...filhos) {
  const [nome, ...cls] = tag.split("."), e = document.createElement(nome);
  if (cls.length) e.className = cls.join(" ");
  for (const [k, v] of Object.entries(at)) k.startsWith("on") ? e.addEventListener(k.slice(2), v) : v !== false && v !== undefined && e.setAttribute(k, v === true ? "" : v);
  e.append(...filhos.flat().filter((f) => f !== null && f !== undefined && f !== false));
  return e;
}

/**
 * Lista desenhada na página. O <select> do sistema fecha sozinho quando a janela perde o foco, e o painel
 * perde o foco a cada toque (touch_guard). Esta só fecha ao escolher, tocar fora ou apertar Esc.
 */
function lista(rotulo, opcoes, valor, aoMudar) {
  const texto = h("span", {}), botao = h("button", { type: "button", "aria-haspopup": "listbox", "aria-label": rotulo }, texto, h("i", { "aria-hidden": "true" }, "▾"));
  const itens = opcoes.map(([v, t]) => h("button", { type: "button", role: "option", onclick: () => { por(v); abrir(false); botao.focus(); aoMudar?.(v); } }, t));
  const menu = h("div.pc-opcoes", { role: "listbox", "aria-label": rotulo, hidden: true }, itens);
  const el = h("div.pc-lista", { onkeydown: (e) => {
    if (e.key === "Escape") { abrir(false); botao.focus(); }
    const d = { ArrowDown: 1, ArrowUp: -1 }[e.key];
    if (!d) return;
    e.preventDefault();
    abrir(true);
    const i = itens.indexOf(document.activeElement);
    itens[i < 0 ? Math.max(0, opcoes.findIndex(([v]) => v === el.valor)) : (i + d + itens.length) % itens.length].focus();
  } }, botao, menu);
  function por(v) {
    el.valor = v;
    texto.textContent = opcoes.find(([o]) => o === v)?.[1] ?? "";
    itens.forEach((b, i) => b.setAttribute("aria-selected", String(opcoes[i][0] === v)));
  }
  function abrir(sim) { menu.hidden = !sim; botao.setAttribute("aria-expanded", String(sim)); if (sim) menu.scrollTop = (itens.find((b) => b.getAttribute("aria-selected") === "true")?.offsetTop ?? 0) - 96; }
  botao.addEventListener("click", () => abrir(menu.hidden));
  el.por = por; el.fechar = () => abrir(false);
  por(valor); abrir(false);
  return el;
}
const mini = (p) => (/^data:image\/webp;base64,[\w+/=]+$/.test(p?.miniatura || "") ? h("img.pc-mini", { src: p.miniatura, alt: "" })
  : h("span.pc-mini", { "aria-hidden": "true" }, p ? (p.nome || p.slug)[0].toUpperCase() : "+"));
const categorias = (p) => [p.assunto, p.tema].filter((x) => x && x !== "a definir").join(" › ") || "sem categoria";

/**
 * Escolha da peça: árvore assunto > tema > peça, busca e filtro por tipo. Com busca ou filtro, a árvore abre sozinha no que achou.
 * filtro = { texto, tipo, abertos: Set de ramos } sobrevive ao fechar.
 */
function seletor(pecas, slug, filtro, aoEscolher) {
  const p = pecas.find((x) => x.slug === slug);
  const botao = h("button.pc-peca", { type: "button", "aria-haspopup": "dialog", "aria-label": `Peça: ${p ? p.nome || p.slug : "outra"}. Trocar`, onclick: () => abrir(menu.hidden) }, mini(p),
    h("span", {}, h("b", {}, p ? p.nome || p.slug : "Outra peça"), h("small", {}, p ? categorias(p) : "digite peso e tempo")), h("i", { "aria-hidden": "true" }, "▾"));
  const busca = h("input", { type: "search", placeholder: "Buscar: nome, tema, apelido…", "aria-label": "Buscar peça", autocomplete: "off", enterkeyhint: "search",
    oninput: () => { filtro.texto = busca.value; listar(); }, onkeydown: (e) => { if (e.key === "Enter" && filtro.texto.trim()) { e.preventDefault(); ramos.querySelector("[data-slug]")?.click(); } } });
  busca.value = filtro.texto;
  const chips = h("div.pc-chips", { role: "group", "aria-label": "Tipo" }), ramos = h("div.pc-arvore"), conta = h("small", { role: "status" });
  const menu = h("div.pc-opcoes.pc-catalogo", { role: "dialog", "aria-label": "Escolher peça", hidden: true }, busca, chips, conta, ramos);
  const el = h("div.pc-lista", { onkeydown: (e) => { if (e.key === "Escape") { abrir(false); botao.focus(); } } }, botao, menu);
  const tipos = [...new Set(pecas.map((x) => x.tipo).filter((x) => x && x !== "a definir"))].sort((a, b) => a.localeCompare(b, "pt-BR"));
  if (!tipos.includes(filtro.tipo)) filtro.tipo = "";

  const folha = (x) => h("button.pc-peca", { type: "button", "data-slug": x.slug, "aria-current": x.slug === slug && "true", onclick: () => aoEscolher(x.slug) }, mini(x),
    h("span", {}, h("b", {}, x.nome || x.slug), h("small", {}, x.tipo && x.tipo !== "a definir" ? x.tipo : "sem tipo"),
      h("small", {}, [x.gramas && x.minutos ? `${br(x.gramas)} g, ${P.tempo(x.minutos)}` : "sem peso e tempo", !x.arquivos_3d && "sem arquivo 3D"].filter(Boolean).join(" · "))));
  function ramo(chave, nome, total, tudoAberto, filhos) {
    const d = h("details", { "data-ramo": chave, open: tudoAberto || filtro.abertos.has(chave) }, h("summary", { onclick: () => {  // o clique vem antes de abrir ou fechar
      if (!tudoAberto) d.open ? filtro.abertos.delete(chave) : filtro.abertos.add(chave);
    } }, h("b", {}, nome), h("small", {}, String(total))), filhos);
    return d;
  }
  function listar() {
    chips.querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.tipo === filtro.tipo)));
    const l = P.buscar(pecas, filtro.texto, filtro.tipo), filtrando = Boolean(filtro.texto.trim() || filtro.tipo);
    conta.textContent = l.length ? `${l.length} ${l.length > 1 ? "peças" : "peça"}` : "Nenhuma peça assim. Tente outra palavra ou toque em Todos.";
    ramos.replaceChildren(...P.arvore(l).map((a) => ramo(a.nome, a.nome || "Sem assunto", a.total, filtrando, [
      ...a.temas.map((m) => ramo(`${a.nome}/${m.nome}`, m.nome, m.pecas.length, filtrando, h("div.pc-pecas", {}, m.pecas.map(folha)))),
      a.soltas.length ? h("div.pc-pecas", {}, a.soltas.map(folha)) : ""])),
    h("button.pc-peca", { type: "button", onclick: () => aoEscolher("") }, mini(null), h("span", {}, h("b", {}, "Outra peça"), h("small", {}, "digite peso e tempo"))));
  }
  chips.append(...["", ...tipos].map((t) => h("button", { type: "button", "data-tipo": t, onclick: () => { filtro.tipo = t; listar(); ramos.scrollTop = 0; } }, t || "Todos")));
  function abrir(sim) {
    menu.hidden = !sim;
    botao.setAttribute("aria-expanded", String(sim));
    if (!sim) return;
    const def = (x) => (x && x !== "a definir" ? x : "");
    if (p) filtro.abertos.add(def(p.assunto)).add(`${def(p.assunto)}/${def(p.tema)}`);  // já abre onde está a peça escolhida
    listar();
    const atual = ramos.querySelector("[aria-current]");
    ramos.scrollTop = atual ? atual.offsetTop - ramos.offsetTop - 120 : 0;
  }
  el.fechar = () => abrir(false);
  return el;
}
document.addEventListener("pointerdown", (e) => document.querySelectorAll(".pc-lista").forEach((l) => l.contains(e.target) || l.fechar?.()));

export async function montarTela(el, adaptador) {
  el.classList.add("preco");
  let dados = null, atual = null, ocupado = false;
  const filtro = { texto: "", tipo: "", abertos: new Set() };
  // cores: uma por filamento; com uma só, as gramas são as do campo de peso. filamento "" = sem escolher
  const est = { cores: [{ filamento: "", gramas: "" }], peca: "", quantidade: "1", tamanho: "", gramas: "", tempo: "", lucro: "", outros: "", outros_nome: "", cobrar: "", aberta: false };

  const falha = (e) => el.replaceChildren(h("div.pc-vazio", { role: "alert" }, h("p", {}, e.message ? e.message[0].toUpperCase() + e.message.slice(1) : "Não consegui ler os custos."), h("button", { onclick: iniciar }, "Tentar de novo")));
  async function iniciar() {
    if (!dados) el.replaceChildren(h("div.pc-vazio", {}, "Carregando custos…"));
    try { dados = { filamentos: [], rolos: [], ...await adaptador.carregar() }; } catch (e) { return falha(e); }
    if (!est.peca && !est.gramas) escolher(dados.pecas.find((p) => p.gramas && p.minutos)?.slug || "");
    else if (peca() && intactas()) escolher(est.peca);  // a ficha pode ter mudado; o que foi digitado fica
    calculadora();
  }
  const peca = () => dados.pecas.find((p) => p.slug === est.peca);
  let daFicha = "";  // peso, tempo e cores como vieram da ficha, para saber se alguém editou
  const medidas = () => JSON.stringify([est.tempo, est.cores.length > 1 ? "" : est.gramas, est.cores.map((c) => (est.cores.length > 1 ? c : c.filamento))]);
  const intactas = () => medidas() === daFicha;
  function escolher(slug) {
    est.peca = slug;
    const p = peca(), cores = p?.por_cor?.length ? p.por_cor : null;
    const gramas = cores?.length === 1 ? cores[0].gramas : p?.gramas;  // com uma cor, valem as gramas dela, como no chat
    est.gramas = gramas ? br(gramas) : "";
    est.tempo = p?.minutos ? P.tempo(p.minutos) : "";
    est.cores = cores ? cores.map((c) => ({ filamento: c.filamento, gramas: br(c.gramas) })) : [{ filamento: "", gramas: "" }];
    daFicha = medidas();
  }
  /** Peça de uma cor sem filamento escolhido segue na conta simples, pelo custo "Filamento". */
  function porCor() {
    const varias = est.cores.length > 1;
    if (!varias && !est.cores[0].filamento) return undefined;
    return P.coresDaPeca(est.cores.map((c) => ({ filamento: c.filamento, gramas: P.lerNumero(varias ? c.gramas : est.gramas) })), dados.filamentos, dados.rolos, dados.custos);
  }
  function opcoesDeFilamento() {
    const kg = dados.custos.filamento_kg?.valor, preco = (v) => `${P.reais(v)}/kg`;
    const fora = est.cores.map((c) => c.filamento).filter((s) => s && !dados.filamentos.some((f) => f.slug === s));
    return [["", `Sem escolher (${kg === undefined ? "" : `${preco(kg)}, `}${dados.custos.filamento_kg?.origem ?? "sem custo"})`],
      ...dados.filamentos.map((f) => {
        const p = P.precoKg(dados.rolos.filter((r) => r.filamento === f.slug), kg);
        return [f.slug, `${f.nome}${f.cor_peca && !f.nome.includes(f.cor_peca) ? `, sai ${f.cor_peca}` : ""}: ${preco(p.valor)}${p.origem === "estimativa" ? " (estimativa)" : ""}`];
      }), ...[...new Set(fora)].map((s) => [s, `${s} (fora do catálogo)`])];
  }
  const aviso = () => dados.copia_de && h("p.pc-aviso", { role: "status" }, `Sem conexão. Custos guardados em ${quando(dados.copia_de)}.`);
  const editados = () => {
    const d = Object.values(dados.custos).map((c) => c.atualizado_em).filter(Boolean).sort((a, b) => new Date(a) - new Date(b)).at(-1);
    return d ? `Custos alterados em ${quando(d)}` : "";
  };

  function calculadora() {
    const linhas = h("div.pc-linhas"), precos = h("div.pc-precos"), msg = h("p.pc-msg", { role: "status" });
    const caixas = h("div.pc-seg", { role: "group", "aria-label": "Tamanho da caixa" });
    // segurar P, M ou G mostra a caixa; soltar esconde e não troca a escolha
    const ficha = h("div.pc-ficha", { role: "status", hidden: true });
    let espera = 0, segurou = false;
    const soltar = () => { clearTimeout(espera); ficha.hidden = true; };
    function segurar(t) {
      soltar();
      segurou = false;
      espera = setTimeout(() => {
        segurou = true;
        const m = dados.custos[`caixa_${t}`], e = dados.custos[`embalagem_${t}`], f = dados.custos[`frete_${t}`];
        ficha.replaceChildren(h("b", {}, m ? `Caixa ${t}: ${["c", "l", "a"].map((k) => br(m.valor[k])).join(" × ")} cm` : `Caixa ${t}: sem medidas cadastradas`),
          h("span", {}, `Usada para ${{ P: "1 peça", M: "2 a 3 peças", G: "4 peças ou mais" }[t]}${m ? ` (medida: ${m.origem})` : ""}`),
          h("span", {}, `Embalagem ${P.reais(Object.values(e.valor).reduce((a, b) => a + b, 0))}, frete ${P.reais(f.valor)}`));
        ficha.hidden = false;
      }, 350);
    }
    for (const ev of ["pointerup", "pointercancel", "pointerleave"]) caixas.addEventListener(ev, soltar);
    caixas.addEventListener("contextmenu", (e) => e.preventDefault());
    const entrada = (chave, rotulo, at = {}) => {
      const i = h("input", { id: `pc-${chave}`, autocomplete: "off", inputmode: "decimal", ...at, oninput: () => { est[chave] = i.value; conta(); } });
      i.value = est[chave];
      return h("label.pc-campo", { "data-campo": chave }, h("span", {}, rotulo), i);
    };
    const passo = (d) => () => {
      const n = P.lerNumero(est.quantidade), i = el.querySelector("#pc-quantidade");
      est.quantidade = i.value = String(Math.max(1, (Number.isInteger(n) ? n : 1) + d));
      conta();
    };
    const sel = seletor(dados.pecas, est.peca, filtro, (v) => { escolher(v); calculadora(); });
    const p = peca(), varias = est.cores.length > 1, opcoes = opcoesDeFilamento();
    const peso = entrada("gramas", varias ? "Peso, soma das cores" : "Peso por peça, em gramas", { readonly: varias });
    const filamentos = !varias && opcoes.length < 2 ? null : h("div.pc-campo.largo.pc-cores", {}, h("span", {}, varias ? "Filamentos e gramas de cada um" : "Filamento"), est.cores.map((c, n) => {
      const l = lista(varias ? `Filamento ${n + 1}` : "Filamento", opcoes, c.filamento, (v) => { c.filamento = v; conta(); });
      if (!varias) return l;
      const g = h("input", { autocomplete: "off", inputmode: "decimal", "aria-label": `Gramas do filamento ${n + 1}`, oninput: () => { c.gramas = g.value; conta(); } });
      g.value = c.gramas;
      return h("div.pc-cor", {}, l, g);
    }));
    const lucroPadrao = dados.custos.lucro_pct?.valor;

    function conta() {
      msg.textContent = "";
      const vazio = (t) => String(t).trim() === "";
      if (varias) {
        const t = P.centavos(est.cores.reduce((a, c) => a + P.lerNumero(c.gramas), 0));
        est.gramas = peso.lastChild.value = Number.isFinite(t) ? br(t) : "";
      }
      const ent = { gramas: P.lerNumero(est.gramas), minutos: P.lerTempo(est.tempo), quantidade: P.lerNumero(est.quantidade),
        tamanho: est.tamanho || undefined, lucro_pct: vazio(est.lucro) ? undefined : P.lerNumero(est.lucro),
        outros: vazio(est.outros) ? undefined : P.lerNumero(est.outros), outros_nome: est.outros_nome.trim() || undefined };
      const q = Number.isInteger(ent.quantidade) ? ent.quantidade : 1, tam = est.tamanho || P.tamanhoPara(q);
      caixas.replaceChildren(...["P", "M", "G"].map((t) => h("button", { type: "button", "aria-pressed": String(t === tam),
        onpointerdown: () => segurar(t), onclick: () => { if (segurou) return (segurou = false); est.tamanho = t === P.tamanhoPara(q) ? "" : t; conta(); } }, t)));
      el.querySelectorAll(".pc-campo.erro").forEach((c) => c.classList.remove("erro"));
      atual = null;
      let r;
      try { const cores = porCor(); if (cores) ent.por_cor = cores; r = P.calcular(ent, dados.custos); } catch (e) {
        if (!(e instanceof P.ErroEntrada)) throw e;
        const nome = { minutos: "tempo", lucro_pct: "lucro" }[e.campo] || e.campo;
        el.querySelector(`[data-campo="${nome}"]`)?.classList.add("erro");
        linhas.replaceChildren(h("p.pc-erro", { role: "alert" }, e.message));
        return precos.replaceChildren();
      }
      atual = { ent, r };
      linhas.replaceChildren(...r.linhas.map((l) => {
        const cels = [h("span", {}, l.nome), h(`em.pc-origem${l.origem === "estimativa" ? ".pc-est" : ""}`, {}, l.origem), h("b", {}, P.reais(l.valor))];
        if (!l.partes) return h("div.pc-linha", {}, cels);
        const d = h("details", { open: est.aberta, ontoggle: () => { est.aberta = d.open; } }, h("summary.pc-linha", {}, cels),
          l.partes.map((x) => h("div.pc-linha.pc-parte", {}, h("span", {}, x.nome), h("b", {}, P.reais(x.valor)))));
        return d;
      }), h("div.pc-linha.pc-total", {}, h("span", {}, "Custo"), h("b", {}, P.reais(r.custo))),
      h("div.pc-linha", {}, h("span", {}, `Lucro, ${br(r.lucro_pct)}%`), h("b", {}, P.reais(r.lucro))));

      precos.replaceChildren(
        h("div.pc-preco.forte", {}, h("span", {}, "Direto"), h("b", {}, P.reais(r.direto))),
        h("div.pc-preco", {}, h("span", {}, "Shopee"), h("b", {}, P.reais(r.shopee.preco)),
          h("small", {}, `taxa ${P.reais(r.shopee.taxa)} (${br(r.shopee.pct)}% + ${P.reais(r.shopee.fixo)}); sobram ${P.reais(r.shopee.sobra)}`)),
        h("div.pc-preco", {}, h("span", {}, "Mínimo"), h("b", {}, P.reais(r.minimo)), h("small", {}, "sem lucro")),
        h("div.pc-preco", {}, h("span", {}, "Frete estimado"), h("b", {}, P.reais(r.frete)), h("small", {}, "à parte, não entra no preço")));
      testar();
    }
    const resposta = h("p.pc-teste", { role: "status" });
    function testar() {
      resposta.className = "pc-teste";
      resposta.textContent = "";
      if (!atual || est.cobrar.trim() === "") return;
      try {
        const s = P.seCobrar(atual.r, P.lerNumero(est.cobrar));
        if (s.lucro < 0) resposta.classList.add("ruim");
        resposta.textContent = `${s.lucro < 0 ? "Prejuízo de" : "Lucro de"} ${P.reais(Math.abs(s.lucro))}${s.pct === null ? "" : ` (${s.pct}% do custo)`}${s.hora === null ? "" : `. Sua hora rende ${P.reais(s.hora)}`}`;
      } catch (e) { resposta.classList.add("ruim"); resposta.textContent = e.message; }
    }
    const cobrar = h("input", { id: "pc-cobrar", autocomplete: "off", inputmode: "decimal", placeholder: "R$", oninput: () => { est.cobrar = cobrar.value; testar(); } });
    cobrar.value = est.cobrar;

    async function salvar(ev) {
      if (!atual) return (msg.textContent = "Corrija os campos antes de salvar.");
      if (ocupado) return;
      const { ent, r } = atual, b = ev.currentTarget;
      ocupado = b.disabled = true;
      try {
        await adaptador.salvarCalculo({ peca: est.peca || null, entrada: ent, resultado: r, custos: dados.custos });
        msg.textContent = "Cálculo salvo.";
      } catch (e) { msg.textContent = `Não salvou: ${e.message}`; } finally { ocupado = b.disabled = false; }
    }
    async function copiar() {
      if (!atual) return (msg.textContent = "Corrija os campos antes de copiar.");
      const n = P.lerNumero(est.cobrar), t = P.textoCliente(atual.r, peca()?.nome, n > 0 ? n : undefined);
      try { await navigator.clipboard.writeText(t); msg.textContent = `Copiado:\n${t}`; } catch { msg.textContent = `Não consegui copiar. O texto é:\n${t}`; }
    }

    el.replaceChildren(...[
      h("section.pc-cartao.pc-entradas", {},
        h("div.pc-campo.largo", {}, h("span", {}, "Peça"), sel),
        p && p.pode_vender !== "sim" && h("p.pc-aviso.largo", {}, "Esta peça ainda não pode ser anunciada: falta confirmar a licença na ficha."),
        h("div.pc-campo", { "data-campo": "quantidade" }, h("label", { for: "pc-quantidade" }, "Quantidade"),
          h("div.pc-passo", {}, h("button", { type: "button", "aria-label": "Menos uma", onclick: passo(-1) }, "−"),
            entrada("quantidade", "", { inputmode: "numeric" }).lastChild, h("button", { type: "button", "aria-label": "Mais uma", onclick: passo(1) }, "+"))),
        h("div.pc-campo.pc-caixa", {}, h("span", {}, "Caixa (segure para ver)"), caixas, ficha),
        peso, entrada("tempo", "Tempo por peça", { placeholder: "4h49", inputmode: "text" }), filamentos,
        entrada("lucro", "Lucro, %", { placeholder: br(lucroPadrao) }), entrada("outros", "Outros, R$", { placeholder: "0" }),
        h("div.largo", {}, entrada("outros_nome", "O que é esse outro custo", { inputmode: "text", placeholder: "tinta, ímã…", maxlength: 60 }))),
      h("section.pc-cartao", {}, h("h3", {}, "Do que é feito o preço"), linhas),
      h("section.pc-cartao", {}, aviso(), precos,
        h("label.pc-campo.pc-cobrar", {}, h("span", {}, "E se eu cobrar, na venda direta"), cobrar), resposta,
        h("div.pc-acoes", {}, h("button.pc-principal", { onclick: copiar }, "Copiar para o cliente"),
          h("button", { onclick: salvar }, "Salvar cálculo"), h("button", { onclick: meusCustos }, "Meus custos")),
        msg, h("small.pc-data", {}, editados())),
    ].filter(Boolean));
    conta();
    adaptador.mudou?.();
  }

  function meusCustos() {
    const cartao = (chave) => {
      const c = dados.custos[chave], [nome, unidade] = NOMES[chave];
      if (!c) return h("div.pc-custo", {}, h("b", {}, nome), h("p.pc-erro", {}, "Falta no banco."));
      const caixa = (v, rotulo) => { const i = h("input", { inputmode: "decimal", autocomplete: "off", "aria-label": `${nome}: ${rotulo}` }); i.value = br(v); return i; };
      let campos, ler;
      if (P.NUMEROS.includes(chave)) {
        const i = caixa(c.valor, unidade);
        campos = [h("label.pc-campo", {}, h("span", {}, unidade), i)];
        ler = () => P.lerNumero(i.value);
      } else if (P.EMBALAGENS.includes(chave)) {
        const is = Object.entries(P.PARTES).map(([k, r]) => [k, r, caixa(c.valor[k], r)]);
        campos = is.map(([, r, i]) => h("label.pc-campo", {}, h("span", {}, r), i));
        ler = () => Object.fromEntries(is.map(([k, , i]) => [k, P.lerNumero(i.value)]));
      } else if (P.CAIXAS.includes(chave)) {
        const is = Object.entries(P.LADOS).map(([k, r]) => [k, r, caixa(c.valor[k], r)]);
        campos = h("div.pc-faixa", {}, is.map(([, r, i]) => h("label.pc-campo", {}, h("span", {}, r), i)));
        ler = () => Object.fromEntries(is.map(([k, , i]) => [k, P.lerNumero(i.value)]));
      } else {
        const is = c.valor.map((f) => [f.ate === null ? null : caixa(f.ate, "até"), caixa(f.pct, "%"), caixa(f.fixo, "fixo")]);
        campos = is.map(([ate, pct, fixo]) => h("div.pc-faixa", {}, h("label.pc-campo", {}, h("span", {}, ate ? "Até R$" : "Acima disso"), ate || h("i", {}, "–")),
          h("label.pc-campo", {}, h("span", {}, "%"), pct), h("label.pc-campo", {}, h("span", {}, "+ R$ fixo"), fixo)));
        ler = () => is.map(([ate, pct, fixo]) => ({ ate: ate ? P.lerNumero(ate.value) : null, pct: P.lerNumero(pct.value), fixo: P.lerNumero(fixo.value) }));
      }
      const msg = h("p.pc-msg", { role: "status" }), b = h("button", { type: "submit", disabled: true }, "Salvar");
      const origem = lista(`${nome}: origem`, P.ORIGENS.map((o) => [o, o]), c.origem, () => { b.disabled = false; msg.textContent = ""; });
      origem.classList.add("sobe");
      const form = h(`form.pc-custo${chave === "shopee" ? ".largo" : ""}`, {
        oninput: () => { b.disabled = false; msg.textContent = ""; if (origem.valor === "estimativa") origem.por("informado"); },
        onsubmit: async (e) => {
          e.preventDefault();
          const valor = ler(), erro = P.validarCusto(chave, valor);
          if (erro) return (msg.textContent = erro);
          b.disabled = true;
          try {
            const novo = await adaptador.salvarCusto(chave, valor, origem.valor);
            dados.custos[chave] = { ...c, valor, origem: origem.valor, ...novo };
            msg.textContent = "Salvo. Vale no chat, no painel e no celular.";
            data.textContent = editados();
          } catch (x) { b.disabled = false; msg.textContent = `Não salvou: ${x.message}`; }
        } }, h("b", {}, nome), c.nota && h("small", {}, c.nota), h("div.pc-campos", {}, campos), h("div.pc-fim", {}, origem, b), msg);
      return form;
    };
    const data = h("small.pc-data", {}, editados());
    el.replaceChildren(h("section.pc-cartao.pc-meus", {},
      h("div.pc-topo", {}, h("button", { onclick: iniciar }, "Voltar ao cálculo"), h("h3", {}, "Meus custos"), data), aviso() || "",
      h("div.pc-grade", {}, P.CHAVES.map(cartao))));
    adaptador.mudou?.();
  }

  await iniciar();
  return { recarregar: () => (el.querySelector(".pc-meus") || el.contains(document.activeElement) ? null : iniciar()) };
}
