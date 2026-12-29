// Tela da calculadora, a mesma no painel e no celular. Sem valores de custo: tudo vem do adaptador.
// adaptador = { carregar() -> {custos, pecas, copia_de?}, salvarCusto(chave, valor, origem), salvarCalculo(c), mudou?() }
// copia_de: data ISO quando os dados são a última cópia guardada (sem internet).
import * as P from "./preco.js";

const NOMES = {
  filamento_kg: ["Filamento", "R$/kg"], potencia_kw: ["Consumo da impressora", "kW"], kwh: ["Energia", "R$/kWh"],
  maquina_hora: ["Desgaste da máquina", "R$/h"], falha_pct: ["Reserva para falhas", "%"], trabalho_hora: ["Seu trabalho", "R$/h"],
  trabalho_min: ["Trabalho por pedido", "min"], trabalho_min_extra: ["Trabalho por peça a mais", "min"], lucro_pct: ["Lucro sobre o custo", "%"],
  frete_P: ["Frete P", "R$"], frete_M: ["Frete M", "R$"], frete_G: ["Frete G", "R$"],
  embalagem_P: ["Embalagem P", "R$"], embalagem_M: ["Embalagem M", "R$"], embalagem_G: ["Embalagem G", "R$"], shopee: ["Taxas da Shopee", ""],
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

export async function montarTela(el, adaptador) {
  el.classList.add("preco");
  let dados = null, atual = null, ocupado = false;
  const est = { peca: "", quantidade: "1", tamanho: "", gramas: "", tempo: "", lucro: "", outros: "", outros_nome: "", cobrar: "", aberta: false };

  const falha = (e) => el.replaceChildren(h("div.pc-vazio", { role: "alert" }, h("p", {}, e.message ? e.message[0].toUpperCase() + e.message.slice(1) : "Não consegui ler os custos."), h("button", { onclick: iniciar }, "Tentar de novo")));
  async function iniciar() {
    if (!dados) el.replaceChildren(h("div.pc-vazio", {}, "Carregando custos…"));
    try { dados = await adaptador.carregar(); } catch (e) { return falha(e); }
    if (!est.peca && !est.gramas) escolher(dados.pecas.find((p) => p.gramas && p.minutos)?.slug || "");
    calculadora();
  }
  const peca = () => dados.pecas.find((p) => p.slug === est.peca);
  function escolher(slug) {
    est.peca = slug;
    const p = peca();
    est.gramas = p?.gramas ? br(p.gramas) : "";
    est.tempo = p?.minutos ? P.tempo(p.minutos) : "";
  }
  const aviso = () => dados.copia_de && h("p.pc-aviso", { role: "status" }, `Sem conexão. Custos guardados em ${quando(dados.copia_de)}.`);
  const editados = () => {
    const d = Object.values(dados.custos).map((c) => c.atualizado_em).filter(Boolean).sort((a, b) => new Date(a) - new Date(b)).at(-1);
    return d ? `Custos alterados em ${quando(d)}` : "";
  };

  function calculadora() {
    const linhas = h("div.pc-linhas"), precos = h("div.pc-precos"), msg = h("p.pc-msg", { role: "status" });
    const caixas = h("div.pc-seg", { role: "group", "aria-label": "Tamanho da caixa" });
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
    const sel = h("select", { id: "pc-peca", onchange: () => { escolher(sel.value); calculadora(); } },
      h("option", { value: "" }, "Outra peça (digitar)"), dados.pecas.map((p) => h("option", { value: p.slug, selected: p.slug === est.peca }, p.nome || p.slug)));
    const p = peca();
    const lucroPadrao = dados.custos.lucro_pct?.valor;

    function conta() {
      msg.textContent = "";
      const vazio = (t) => String(t).trim() === "";
      const ent = { gramas: P.lerNumero(est.gramas), minutos: P.lerTempo(est.tempo), quantidade: P.lerNumero(est.quantidade),
        tamanho: est.tamanho || undefined, lucro_pct: vazio(est.lucro) ? undefined : P.lerNumero(est.lucro),
        outros: vazio(est.outros) ? undefined : P.lerNumero(est.outros), outros_nome: est.outros_nome.trim() || undefined };
      const q = Number.isInteger(ent.quantidade) ? ent.quantidade : 1, tam = est.tamanho || P.tamanhoPara(q);
      caixas.replaceChildren(...["P", "M", "G"].map((t) => h("button", { type: "button", "aria-pressed": String(t === tam),
        onclick: () => { est.tamanho = t === P.tamanhoPara(q) ? "" : t; conta(); } }, t)));
      el.querySelectorAll(".pc-campo.erro").forEach((c) => c.classList.remove("erro"));
      atual = null;
      let r;
      try { r = P.calcular(ent, dados.custos); } catch (e) {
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
        h("label.pc-campo.largo", {}, h("span", {}, "Peça"), sel),
        p && p.pode_vender !== "sim" && h("p.pc-aviso.largo", {}, "Esta peça ainda não pode ser anunciada: falta confirmar a licença na ficha."),
        h("div.pc-campo", { "data-campo": "quantidade" }, h("label", { for: "pc-quantidade" }, "Quantidade"),
          h("div.pc-passo", {}, h("button", { type: "button", "aria-label": "Menos uma", onclick: passo(-1) }, "−"),
            entrada("quantidade", "", { inputmode: "numeric" }).lastChild, h("button", { type: "button", "aria-label": "Mais uma", onclick: passo(1) }, "+"))),
        h("div.pc-campo", {}, h("span", {}, "Caixa"), caixas),
        entrada("gramas", "Peso por peça, em gramas"), entrada("tempo", "Tempo por peça", { placeholder: "4h49", inputmode: "text" }),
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
      } else {
        const is = c.valor.map((f) => [f.ate === null ? null : caixa(f.ate, "até"), caixa(f.pct, "%"), caixa(f.fixo, "fixo")]);
        campos = is.map(([ate, pct, fixo]) => h("div.pc-faixa", {}, h("label.pc-campo", {}, h("span", {}, ate ? "Até R$" : "Acima disso"), ate || h("i", {}, "–")),
          h("label.pc-campo", {}, h("span", {}, "%"), pct), h("label.pc-campo", {}, h("span", {}, "+ R$ fixo"), fixo)));
        ler = () => is.map(([ate, pct, fixo]) => ({ ate: ate ? P.lerNumero(ate.value) : null, pct: P.lerNumero(pct.value), fixo: P.lerNumero(fixo.value) }));
      }
      const origem = h("select", { "aria-label": `${nome}: origem` }, P.ORIGENS.map((o) => h("option", { selected: o === c.origem }, o)));
      const msg = h("p.pc-msg", { role: "status" }), b = h("button", { type: "submit", disabled: true }, "Salvar");
      const form = h(`form.pc-custo${chave === "shopee" ? ".largo" : ""}`, {
        oninput: (e) => { b.disabled = false; msg.textContent = ""; if (e.target !== origem && origem.value === "estimativa") origem.value = "informado"; },
        onsubmit: async (e) => {
          e.preventDefault();
          const valor = ler(), erro = P.validarCusto(chave, valor);
          if (erro) return (msg.textContent = erro);
          b.disabled = true;
          try {
            const novo = await adaptador.salvarCusto(chave, valor, origem.value);
            dados.custos[chave] = { ...c, valor, origem: origem.value, ...novo };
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
