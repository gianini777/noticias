// Fórmula de preço do Mimo Épico. Sem dependências e SEM valores de custo: este arquivo vai para um site público.
// A cópia oficial fica na central (kits/3d-mimo/preco); painel e celular recebem cópias geradas.

export const ORIGENS = ["medido", "conta de luz", "estimativa", "informado"];
export const NUMEROS = ["filamento_kg", "potencia_kw", "kwh", "maquina_hora", "falha_pct", "trabalho_hora", "trabalho_min",
  "trabalho_min_extra", "lucro_pct", "frete_P", "frete_M", "frete_G"];
export const EMBALAGENS = ["embalagem_P", "embalagem_M", "embalagem_G"];
export const CAIXAS = ["caixa_P", "caixa_M", "caixa_G"];   // medidas em cm; só informam, não entram na conta
export const LADOS = { c: "Comprimento", l: "Largura", a: "Altura" };
export const PARTES = { caixa: "Caixa", protecao: "Proteção", fita: "Fita", etiqueta: "Etiqueta" };
export const CHAVES = [...NUMEROS, ...EMBALAGENS, ...CAIXAS, "shopee"];

export class ErroEntrada extends Error {
  constructor(campo, msg) { super(msg); this.campo = campo; }
}

export const centavos = (x) => Math.round(x * 100 + 1e-7) / 100;
export const reais = (x) => (x < 0 ? "-" : "") + "R$ " + Math.abs(x).toFixed(2).replace(".", ",").replace(/\B(?=(\d{3})+(?!\d))/g, ".");
export const noventa = (x) => centavos(Math.max(0, Math.ceil(x - 0.9 - 1e-7)) + 0.9);
const soma = (l) => centavos(l.reduce((a, b) => a + b, 0));

/** "84,7", "1.234,56", "84.7" -> número; vazio ou texto -> NaN. */
export function lerNumero(txt) {
  if (typeof txt === "number") return txt;
  let s = String(txt ?? "").replace(/R\$|\s/g, "");
  if (s.includes(",")) s = s.replace(/\./g, "").replace(",", ".");
  return /^-?\d+(\.\d+)?$/.test(s) ? Number(s) : NaN;
}

/** "4h49", "4:49", "4h", "49min" ou minutos -> minutos. */
export function lerTempo(txt) {
  if (typeof txt === "number") return txt;
  const s = String(txt ?? "").trim().toLowerCase().replace(/\s/g, "");
  let m = /^(\d+)(?:h|:)(\d{1,2})?(?:m|min)?$/.exec(s);
  if (m) return Number(m[2] || 0) < 60 ? Number(m[1]) * 60 + Number(m[2] || 0) : NaN;
  m = /^(\d+)(?:m|min)?$/.exec(s);
  return m ? Number(m[1]) : NaN;
}

export const tempo = (min) => { const m = Math.round(min); return m < 60 ? `${m} min` : `${Math.floor(m / 60)}h${String(m % 60).padStart(2, "0")}`; };
export const tamanhoPara = (q) => (q <= 1 ? "P" : q <= 3 ? "M" : "G");

function custo(custos, chave) {
  const c = custos?.[chave];
  if (!c || c.valor === null || c.valor === undefined) throw new ErroEntrada(chave, `Falta o custo "${chave}" em Meus custos.`);
  return c;
}
function numero(custos, chave) {
  const c = custo(custos, chave);
  if (typeof c.valor !== "number" || !Number.isFinite(c.valor) || c.valor < 0) throw new ErroEntrada(chave, `O custo "${chave}" precisa ser um número de zero para cima.`);
  return c.valor;
}
function campo(nome, v, rotulo, { zero = false, inteiro = false, max = 1e6 } = {}) {
  if (typeof v !== "number" || !Number.isFinite(v) || v < 0 || (!zero && v === 0) || v > max || (inteiro && !Number.isInteger(v)))
    throw new ErroEntrada(nome, `Confira ${rotulo}.`);
  return v;
}
/**
 * R$/kg de um filamento, dados todos os rolos dele: o maior pago entre os em uso, senão entre os fechados,
 * senão o da última compra (o preço da peça não pula quando o rolo acaba). De graça não conta: repor vai custar.
 */
export function precoKg(rolos, padrao) {
  const pagos = rolos.filter((r) => r.preco > 0), de = (s) => pagos.filter((r) => r.situacao === s);
  const ultima = de("acabou").sort((a, b) => String(b.comprado_em ?? "").localeCompare(String(a.comprado_em ?? "")) || b.id - a.id).slice(0, 1);
  const kg = [de("em uso"), de("fechado"), ultima].find((l) => l.length)?.map((r) => r.preco / r.peso_nominal_g * 1000);
  return kg ? { valor: centavos(Math.max(...kg)), origem: "preço pago" } : { valor: padrao, origem: "estimativa" };
}

/** [{filamento, gramas}] da ficha -> com nome e preço, para calcular(). */
export function coresDaPeca(por_cor, filamentos, rolos, custos) {
  return (por_cor || []).map(({ filamento, gramas }) => {
    const p = precoKg((rolos || []).filter((r) => r.filamento === filamento), numero(custos, "filamento_kg"));
    return { filamento, nome: (filamentos || []).find((f) => f.slug === filamento)?.nome ?? (filamento || "Filamento sem escolher"), gramas, preco_kg: p.valor, origem: p.origem };
  });
}

/** Soma de itens medidos com itens estimados continua sendo estimativa. */
const pior = (...o) => (o.includes("estimativa") ? "estimativa" : o.find((x) => x !== "medido") || "medido");

/** Mensagem de problema em um custo editado, ou "" se estiver certo. */
export function validarCusto(chave, valor) {
  const n = (v, max = 1e5) => typeof v === "number" && Number.isFinite(v) && v >= 0 && v <= max;
  if (NUMEROS.includes(chave)) return n(valor) ? "" : "Precisa ser um número de zero para cima.";
  if (EMBALAGENS.includes(chave)) return valor && Object.keys(valor).length === 4 && Object.keys(PARTES).every((p) => n(valor[p])) ? "" : "Preencha as 4 partes da embalagem.";
  if (CAIXAS.includes(chave)) return valor && Object.keys(valor).length === 3 && Object.keys(LADOS).every((k) => n(valor[k], 200) && valor[k] > 0) ? "" : "Preencha os 3 lados, em cm.";
  if (chave === "shopee") {
    const ok = Array.isArray(valor) && valor.length > 0 && valor.length <= 10 && valor.every((f, i) => n(f.pct, 90) && n(f.fixo)
      && (i === valor.length - 1 ? f.ate === null : n(f.ate) && f.ate > (valor[i - 1]?.ate ?? 0)));
    return ok ? "" : "Confira as faixas da Shopee.";
  }
  return "Custo desconhecido.";
}

function shopee(sobra, faixas) {
  let piso = 0;
  for (const f of faixas) {
    const p = Math.max(noventa((sobra + f.fixo) / (1 - f.pct / 100)), piso ? noventa(piso + 0.01) : 0);
    if (f.ate === null || p <= f.ate) {
      const taxa = centavos(centavos(p * f.pct / 100) + f.fixo);
      return { preco: p, taxa, pct: f.pct, fixo: f.fixo, sobra: centavos(p - taxa) };
    }
    piso = f.ate;
  }
  throw new ErroEntrada("shopee", "Confira as faixas da Shopee.");
}

/**
 * entrada: { gramas (ou por_cor, de coresDaPeca, que manda no peso), minutos (por peça), quantidade, tamanho?, lucro_pct?, outros?, outros_nome? }
 * custos: { chave: { valor, origem } }
 */
export function calcular(entrada, custos) {
  const q = campo("quantidade", entrada.quantidade ?? 1, "a quantidade", { inteiro: true, max: 1000 });
  const cores = entrada.por_cor?.length ? entrada.por_cor : null;
  for (const c of cores || []) { campo("gramas", c.gramas, `o peso de ${c.nome}, em gramas`); campo("filamento", c.preco_kg, `o preço de ${c.nome}`, { zero: true }); }
  const gramas = cores ? null : campo("gramas", entrada.gramas, "o peso, em gramas") * q;
  const peso = (g) => `${String(centavos(g)).replace(".", ",")} g`;
  const minutos = campo("minutos", entrada.minutos, "o tempo de impressão") * q;
  const outros = campo("outros", entrada.outros ?? 0, "o valor de outros", { zero: true });
  const lucroPct = campo("lucro_pct", entrada.lucro_pct ?? numero(custos, "lucro_pct"), "o lucro", { zero: true, max: 1000 });
  const tamanho = entrada.tamanho || tamanhoPara(q);
  if (!["P", "M", "G"].includes(tamanho)) throw new ErroEntrada("tamanho", "O tamanho da caixa é P, M ou G.");
  const horas = minutos / 60, de = (k) => custo(custos, k).origem;
  for (const k of [`embalagem_${tamanho}`, "shopee"]) {
    const erro = validarCusto(k, custo(custos, k).valor);
    if (erro) throw new ErroEntrada(k, erro);
  }
  const minTrab = numero(custos, "trabalho_min") + numero(custos, "trabalho_min_extra") * (q - 1);
  const emb = custos[`embalagem_${tamanho}`].valor;
  const partes = Object.entries(PARTES).map(([k, nome]) => ({ nome, valor: centavos(emb[k]) }));

  const linhas = [
    ...(cores ? cores.map((c) => ({ id: "filamento", nome: `${c.nome}, ${peso(c.gramas * q)}`, valor: centavos(c.gramas * q / 1000 * c.preco_kg), origem: c.origem }))
      : [{ id: "filamento", nome: `Filamento, ${peso(gramas)}`, valor: centavos(gramas / 1000 * numero(custos, "filamento_kg")), origem: "medido" }]),
    { id: "energia", nome: `Energia, ${tempo(minutos)}`, valor: centavos(horas * numero(custos, "potencia_kw") * numero(custos, "kwh")), origem: de("kwh") },
    { id: "maquina", nome: "Desgaste da máquina", valor: centavos(horas * numero(custos, "maquina_hora")), origem: de("maquina_hora") },
  ];
  const falhaPct = numero(custos, "falha_pct");
  linhas.push({ id: "falha", nome: `Reserva para falhas, ${falhaPct}%`, valor: centavos(soma(linhas.map((l) => l.valor)) * falhaPct / 100), origem: de("falha_pct") });
  linhas.push({ id: "embalagem", nome: `Embalagem ${tamanho}`, valor: soma(partes.map((p) => p.valor)), origem: de(`embalagem_${tamanho}`), partes });
  linhas.push({ id: "trabalho", nome: `Trabalho, ${tempo(minTrab)}`, valor: centavos(minTrab / 60 * numero(custos, "trabalho_hora")), origem: pior(de("trabalho_hora"), de("trabalho_min")) });
  if (outros) linhas.push({ id: "outros", nome: entrada.outros_nome || "Outros", valor: centavos(outros), origem: "informado" });

  const total = soma(linhas.map((l) => l.valor)), lucro = centavos(total * lucroPct / 100), alvo = centavos(total + lucro);
  return { quantidade: q, tamanho, linhas, custo: total, lucro_pct: lucroPct, lucro, alvo, minimo: total, direto: noventa(alvo),
    shopee: shopee(alvo, custos.shopee.valor), frete: centavos(numero(custos, `frete_${tamanho}`)),
    minutos_trabalho: minTrab, trabalho: linhas.find((l) => l.id === "trabalho").valor };
}

/** Venda direta por outro preço: lucro em reais, em % do custo e quanto rende a hora de trabalho. */
export function seCobrar(r, preco) {
  campo("cobrar", preco, "o preço que você quer testar");
  const lucro = centavos(preco - r.custo);
  return { preco, lucro, pct: r.custo ? Math.round(lucro / r.custo * 100) : null,
    hora: r.minutos_trabalho ? centavos((lucro + r.trabalho) / (r.minutos_trabalho / 60)) : null };
}

const semAcento = (s) => String(s ?? "").normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

/** Peças em que aparecem todas as palavras, em qualquer campo e sem ligar para acento; tipo vazio = todos. */
export function buscar(pecas, texto = "", tipo = "") {
  const palavras = semAcento(texto).split(/[\s-]+/).filter(Boolean);
  return pecas.filter((p) => (!tipo || p.tipo === tipo) && palavras.every((w) =>
    semAcento([p.nome, p.slug, p.assunto, p.tipo, p.tema, ...(p.apelidos || [])].join(" ")).includes(w)));
}

const definido = (x) => (x && x !== "a definir" ? x : "");
const ordem = (a, b) => a.localeCompare(b, "pt-BR");

/** Assunto > tema > peça, em ordem alfabética. Peça sem tema fica solta no assunto; "" (sem assunto) vai por último. */
export function arvore(pecas) {
  const nomes = (campo, l) => [...new Set(l.map((p) => definido(p[campo])))].sort((a, b) => !a - !b || ordem(a, b));
  const de = (campo, valor, l) => l.filter((p) => definido(p[campo]) === valor).sort((a, b) => ordem(a.nome || a.slug, b.nome || b.slug));
  return nomes("assunto", pecas).map((assunto) => {
    const l = de("assunto", assunto, pecas);
    return { nome: assunto, total: l.length, temas: nomes("tema", l).filter(Boolean).map((tema) => ({ nome: tema, pecas: de("tema", tema, l) })), soltas: de("tema", "", l) };
  });
}

/** O que pode ir para o cliente: nunca custo, lucro ou taxa. */
export function textoCliente(r, nome, preco = r.direto) {
  return `${nome || "Peça"}${r.quantidade > 1 ? ` (${r.quantidade} unidades)` : ""}: ${reais(preco)}\nFrete estimado: ${reais(r.frete)} (confirmo com o seu CEP)`;
}
