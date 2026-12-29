/*
  Minhas Finanças
  Como o app funciona:
    1. "banco" guarda as três abas (Iago, Ravena e Casal).
       "dados" aponta para a aba que está aberta.
    2. Quando algo muda, salvarDados() grava no localStorage.
    3. desenharTela() redesenha a interface a partir de "dados".
  Os valores em dinheiro são guardados em CENTAVOS (números inteiros),
  para evitar erros de arredondamento como 0,1 + 0,2 = 0,30000000000000004.
*/

// ========== 1. CONSTANTES ==========

const CHAVE_ARMAZENAMENTO = "minhas-financas";

const CATEGORIAS = {
  entrada: ["Salário", "Freelance", "Rendimentos", "Presente", "Outras entradas"],
};

// Categorias de saída com que cada aba começa (depois dá para mudar em Orçamento)
// [id, nome]. A de id "outras" não pode ser excluída: recebe o que sobrar.
const CATEGORIAS_INICIAIS = [
  ["moradia", "Moradia"], ["alimentacao", "Alimentação"], ["transporte", "Transporte"], ["lazer", "Lazer"],
  ["saude", "Saúde"], ["educacao", "Educação"], ["compras", "Compras"], ["assinaturas", "Assinaturas"],
  ["outras", "Outras saídas"],
];

const PERFIS = { iago: "Iago", ravena: "Ravena", casal: "Casal" };

const formatadorReal = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });

// ========== 2. DADOS (localStorage) ==========

function dadosVazios() {
  return {
    movimentacoes: [], // { id, tipo, categoria, descricao, valor, data: "AAAA-MM-DD" }
    caixinhas: [],     // { id, nome, valorAlvo, prazo: "AAAA-MM" ou "", guardado }
    meta: { valorAlvo: 0, prazo: "2027-12", saldoInicial: 0 },
    categorias: CATEGORIAS_INICIAIS.map(([id, nome], ordem) => ({ id, nome, percentual: 0, ordem })),
    contas: [],        // contas fixas (veja planejamento.js)
    dividas: [],       // dívidas e parcelamentos (veja planejamento.js)
  };
}

// Aceita dados salvos (ou de um backup) e completa o que estiver faltando
function completarPerfil(salvo) {
  const vazio = dadosVazios();
  // versões anteriores colocavam um símbolo antes do nome das caixinhas de exemplo
  salvo?.caixinhas?.forEach((c) => (c.nome = String(c.nome).replace(/^(\u{1F6DF}|\u{1F697}|\u{1F3E0}|\u2708\uFE0F?) /u, "")));
  delete salvo?.orcamentos; // formato antigo (limite em reais), trocado por porcentagem
  return { ...vazio, ...salvo, meta: { ...vazio.meta, ...salvo?.meta } };
}

function montarBanco(salvo) {
  const perfis = {};
  // A primeira versão do app não tinha abas: aqueles dados vão para a aba Iago
  const origem = salvo?.perfis || (salvo ? { iago: salvo } : {});
  Object.keys(PERFIS).forEach((chave) => (perfis[chave] = completarPerfil(origem[chave])));
  const perfilAtivo = Object.keys(PERFIS).includes(salvo?.perfilAtivo) ? salvo.perfilAtivo : "iago";
  return { perfilAtivo, perfis };
}

function carregarBanco() {
  try {
    return montarBanco(JSON.parse(localStorage.getItem(CHAVE_ARMAZENAMENTO)));
  } catch (erro) {
    console.error("Não foi possível ler os dados salvos:", erro);
    return montarBanco(null);
  }
}

function salvarDados() {
  try {
    localStorage.setItem(CHAVE_ARMAZENAMENTO, JSON.stringify(banco));
  } catch (erro) {
    mostrarAviso("Seu navegador não deixou salvar os dados");
  }
  // Com o Firebase configurado, envia também para a nuvem (veja nuvem.js)
  if (typeof enviarParaNuvem === "function") enviarParaNuvem();
}

let banco = carregarBanco();
let dados = banco.perfis[banco.perfilAtivo];

// Troca todo o conteúdo da aba aberta (usado no exemplo e no "apagar")
function substituirPerfil(novosDados) {
  dados = banco.perfis[banco.perfilAtivo] = novosDados;
}

let mesSelecionado = mesDeHoje(); // texto "AAAA-MM"

// ========== 3. FUNÇÕES AJUDANTES ==========

const elemento = (id) => document.getElementById(id);

function criarId() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}

function doisDigitos(numero) {
  return String(numero).padStart(2, "0");
}

// Usa o horário local (toISOString usaria o de Londres e poderia trocar o dia)
function dataDeHoje() {
  const agora = new Date();
  return `${agora.getFullYear()}-${doisDigitos(agora.getMonth() + 1)}-${doisDigitos(agora.getDate())}`;
}

function mesDeHoje() {
  return dataDeHoje().slice(0, 7);
}

function somarMeses(mes, quantidade) {
  const [ano, numeroMes] = mes.split("-").map(Number);
  const data = new Date(ano, numeroMes - 1 + quantidade, 1);
  return `${data.getFullYear()}-${doisDigitos(data.getMonth() + 1)}`;
}

function nomeDoMes(mes, formato = "long") {
  const [ano, numeroMes] = mes.split("-").map(Number);
  const opcoes = formato === "long" ? { month: "long", year: "numeric" } : { month: "short" };
  const nome = new Date(ano, numeroMes - 1, 1).toLocaleDateString("pt-BR", opcoes).replace(".", "");
  return nome.charAt(0).toUpperCase() + nome.slice(1);
}

// Quantos meses de "guardar" ainda cabem até o prazo (depois do mês atual).
// Se o prazo é este mês, conta 1. Se já passou, devolve 0.
function mesesAte(prazo) {
  const [anoPrazo, mesPrazo] = prazo.split("-").map(Number);
  const [anoHoje, mesHoje] = mesDeHoje().split("-").map(Number);
  const diferenca = (anoPrazo - anoHoje) * 12 + (mesPrazo - mesHoje);
  if (diferenca < 0) return 0;
  return Math.max(diferenca, 1);
}

function formatarDinheiro(centavos) {
  return formatadorReal.format(centavos / 100);
}

// Entende "1.234,56", "1234,5", "R$ 50" e "1234.56". Devolve centavos ou NaN.
function lerDinheiro(texto) {
  let limpo = String(texto).replace(/R\$|\s/g, "");
  if (limpo.includes(",")) {
    limpo = limpo.replace(/\./g, "").replace(",", ".");
  } else if (/^\d{1,3}(\.\d{3})+$/.test(limpo)) {
    limpo = limpo.replace(/\./g, ""); // "60.000" são sessenta mil
  }
  if (!/^\d+(\.\d{1,2})?$/.test(limpo)) return NaN;
  return Math.round(Number(limpo) * 100);
}

function dinheiroParaCampo(centavos) {
  return centavos ? (centavos / 100).toFixed(2).replace(".", ",") : "";
}

// Protege contra texto digitado que pareça HTML
function protegerTexto(texto) {
  const caixa = document.createElement("div");
  caixa.textContent = texto;
  return caixa.innerHTML.replace(/"/g, "&quot;");
}

function mensagemVazia(dica) {
  return `<div class="vazio"><strong>Nada por aqui ainda</strong>${dica}</div>`;
}

let temporizadorAviso;
function mostrarAviso(mensagem) {
  const aviso = elemento("aviso");
  aviso.textContent = mensagem;
  aviso.classList.add("visivel");
  clearTimeout(temporizadorAviso);
  temporizadorAviso = setTimeout(() => aviso.classList.remove("visivel"), 2500);
}

// ========== 4. CÁLCULOS ==========

function movimentacoesDoMes(mes) {
  return dados.movimentacoes.filter((mov) => mov.data.startsWith(mes));
}

function somar(lista, tipo) {
  return lista.filter((mov) => mov.tipo === tipo).reduce((total, mov) => total + mov.valor, 0);
}

function resumoDoMes(mes) {
  const lista = movimentacoesDoMes(mes);
  const entrou = somar(lista, "entrada");
  const saiu = somar(lista, "saida");
  return { entrou, saiu, sobrou: entrou - saiu, quantidade: lista.length };
}

// Dinheiro total = o que já tinha + entradas - saídas (só até hoje).
// As caixinhas NÃO são descontadas: o dinheiro nelas continua sendo seu.
function dinheiroTotal() {
  const ateHoje = dados.movimentacoes.filter((mov) => mov.data <= dataDeHoje());
  return dados.meta.saldoInicial + somar(ateHoje, "entrada") - somar(ateHoje, "saida");
}

function totalNasCaixinhas() {
  return dados.caixinhas.reduce((total, caixinha) => total + caixinha.guardado, 0);
}

// Ritmo = média do que sobrou nos últimos 3 meses anteriores que têm anotações.
// Se ainda não houver, usa o mês atual.
function ritmoAtual() {
  const mesesAnteriores = [1, 2, 3]
    .map((n) => resumoDoMes(somarMeses(mesDeHoje(), -n)))
    .filter((resumo) => resumo.quantidade > 0);
  const base = mesesAnteriores.length ? mesesAnteriores : [resumoDoMes(mesDeHoje())].filter((r) => r.quantidade > 0);
  if (!base.length) return null;
  const media = base.reduce((total, resumo) => total + resumo.sobrou, 0) / base.length;
  return { valor: Math.round(media), meses: base.length };
}

// ========== 5. DESENHAR AS TELAS ==========

function desenharTela() {
  elemento("nome-do-mes").textContent = nomeDoMes(mesSelecionado);
  desenharResumo();
  desenharCategorias();
  desenharUltimosMeses();
  desenharMovimentacoes();
  desenharCaixinhas();
  desenharMeta();
  desenharOrcamento();
  desenharOrcamentoNaVisaoGeral();
  desenharContas();
  desenharDividas();
  desenharAlertas();
  document.querySelectorAll(".perfil").forEach((botao) => {
    const ativo = botao.dataset.perfil === banco.perfilAtivo;
    botao.classList.toggle("ativo", ativo);
    botao.setAttribute("aria-pressed", ativo);
  });
}

function desenharResumo() {
  const { entrou, saiu, sobrou } = resumoDoMes(mesSelecionado);
  const indice = entrou > 0 ? Math.round((sobrou / entrou) * 100) : null;
  const classeSobra = sobrou < 0 ? "negativo" : "";

  elemento("resumo-do-mes").innerHTML = `
    <div class="cartao entrou"><span class="rotulo">Entrou</span><span class="numero">${formatarDinheiro(entrou)}</span></div>
    <div class="cartao saiu"><span class="rotulo">Saiu</span><span class="numero">${formatarDinheiro(saiu)}</span></div>
    <div class="cartao"><span class="rotulo">Sobrou</span><span class="numero ${classeSobra}">${formatarDinheiro(sobrou)}</span></div>
    <div class="cartao poupanca"><span class="rotulo">Índice de poupança</span>
      <span class="numero ${classeSobra}">${indice === null ? "—" : indice + "%"}</span>
      <span class="rotulo">${indice === null ? "sem entradas no mês" : indice < 0 ? "saiu mais do que entrou" : "do que entrou ficou com você"}</span>
    </div>`;
}

function desenharCategorias() {
  const totais = {};
  movimentacoesDoMes(mesSelecionado)
    .filter((mov) => mov.tipo === "saida")
    .forEach((mov) => (totais[mov.categoria] = (totais[mov.categoria] || 0) + mov.valor));

  const ordenados = Object.entries(totais).sort((a, b) => b[1] - a[1]);
  if (!ordenados.length) {
    elemento("grafico-categorias").innerHTML = mensagemVazia("Nenhum gasto neste mês.");
    return;
  }

  const maiorValor = ordenados[0][1];
  const totalGasto = ordenados.reduce((total, [, valor]) => total + valor, 0);

  elemento("grafico-categorias").innerHTML = ordenados.map(([categoria, valor]) => `
    <div class="linha-categoria">
      <div class="legenda-linha">
        <span>${protegerTexto(categoria)}</span>
        <span><strong>${formatarDinheiro(valor)}</strong> · ${Math.round((valor / totalGasto) * 100)}%</span>
      </div>
      <div class="trilho"><div class="preenchimento" style="width:${(valor / maiorValor) * 100}%"></div></div>
    </div>`).join("");
}

function desenharUltimosMeses() {
  const meses = [5, 4, 3, 2, 1, 0].map((n) => somarMeses(mesSelecionado, -n));
  const resumos = meses.map((mes) => ({ mes, ...resumoDoMes(mes) }));
  const maiorValor = Math.max(...resumos.map((r) => Math.max(r.entrou, r.saiu)));
  const caixa = elemento("grafico-meses");

  if (maiorValor === 0) {
    caixa.innerHTML = mensagemVazia("Anote entradas e saídas para comparar os meses.");
    return;
  }

  const altura = (valor) => (valor / maiorValor) * 100;
  const descricao = (r) => `${nomeDoMes(r.mes)}: entrou ${formatarDinheiro(r.entrou)}, saiu ${formatarDinheiro(r.saiu)}`;

  caixa.innerHTML = `
    <div class="colunas">
      ${resumos.map((r) => `
        <button type="button" class="grupo-mes ${r.mes === mesSelecionado ? "selecionado" : ""}"
                data-descricao="${descricao(r)}" title="${descricao(r)}" aria-label="${descricao(r)}">
          <span class="coluna entrada" style="height:${altura(r.entrou)}%"></span>
          <span class="coluna saida" style="height:${altura(r.saiu)}%"></span>
        </button>`).join("")}
    </div>
    <div class="nomes-meses">${resumos.map((r) => `<span>${nomeDoMes(r.mes, "short")}</span>`).join("")}</div>
    <p class="legenda">
      <span><i class="quadrado entrada"></i>Entradas</span>
      <span><i class="quadrado saida"></i>Saídas</span>
    </p>
    <p class="dica detalhe-grafico">${descricao(resumos[5])}</p>
    <details>
      <summary>Ver em tabela</summary>
      <table>
        <tr><th>Mês</th><th>Entrou</th><th>Saiu</th></tr>
        ${resumos.map((r) => `<tr><td>${nomeDoMes(r.mes, "short")}</td><td>${formatarDinheiro(r.entrou)}</td><td>${formatarDinheiro(r.saiu)}</td></tr>`).join("")}
      </table>
    </details>`;

  // Passar o mouse (ou tocar) numa coluna mostra os valores daquele mês
  caixa.querySelectorAll(".grupo-mes").forEach((grupo) => {
    const mostrar = () => (caixa.querySelector(".detalhe-grafico").textContent = grupo.dataset.descricao);
    grupo.addEventListener("mouseenter", mostrar);
    grupo.addEventListener("focus", mostrar);
    grupo.addEventListener("click", mostrar);
  });
}

function desenharMovimentacoes() {
  const lista = movimentacoesDoMes(mesSelecionado).sort((a, b) => b.data.localeCompare(a.data));
  if (!lista.length) {
    elemento("lista-movimentacoes").innerHTML = mensagemVazia("Use os botões acima para anotar uma entrada ou saída.");
    return;
  }
  elemento("lista-movimentacoes").innerHTML = `<ul class="lista">${lista.map((mov) => `
    <li class="item">
      <div>
        <strong>${protegerTexto(mov.descricao || mov.categoria)}</strong>
        <span class="dica">${mov.data.split("-").reverse().join("/")} · ${protegerTexto(mov.categoria)}</span>
      </div>
      <span class="valor-${mov.tipo}">${mov.tipo === "entrada" ? "+" : "−"} ${formatarDinheiro(mov.valor)}</span>
      <div>
        <button type="button" class="botao-icone" data-acao="editar-movimentacao" data-id="${mov.id}" aria-label="Editar"><svg class="icone" aria-hidden="true"><use href="#i-editar"/></svg></button>
        <button type="button" class="botao-icone" data-acao="excluir-movimentacao" data-id="${mov.id}" aria-label="Excluir"><svg class="icone" aria-hidden="true"><use href="#i-excluir"/></svg></button>
      </div>
    </li>`).join("")}</ul>`;
}

function textoMensalDaCaixinha(caixinha) {
  const falta = caixinha.valorAlvo - caixinha.guardado;
  if (falta <= 0) return "Meta alcançada!";
  if (!caixinha.prazo) return "Sem prazo. Defina um para ver quanto guardar por mês.";
  const meses = mesesAte(caixinha.prazo);
  if (meses === 0) return `O prazo passou. Faltam ${formatarDinheiro(falta)}.`;
  return `Guarde <strong>${formatarDinheiro(Math.ceil(falta / meses))}</strong> por mês até ${nomeDoMes(caixinha.prazo).toLowerCase()}.`;
}

function desenharCaixinhas() {
  const guardado = totalNasCaixinhas();
  const livre = dinheiroTotal() - guardado;
  elemento("resumo-caixinhas").innerHTML = dados.caixinhas.length
    ? `Guardado nas caixinhas: <strong>${formatarDinheiro(guardado)}</strong>. ` +
      (livre >= 0
        ? `Livre fora delas: <strong>${formatarDinheiro(livre)}</strong>.`
        : `<span class="alerta">As caixinhas somam ${formatarDinheiro(-livre)} a mais do que o seu dinheiro total. Confira o saldo inicial na tela da meta.</span>`)
    : "";

  if (!dados.caixinhas.length) {
    elemento("lista-caixinhas").innerHTML = `<article class="cartao">${mensagemVazia("Crie a primeira caixinha para um sonho seu.")}</article>`;
    return;
  }

  elemento("lista-caixinhas").innerHTML = dados.caixinhas.map((caixinha) => {
    const porcentagem = Math.floor((caixinha.guardado / caixinha.valorAlvo) * 100);
    return `
    <article class="cartao caixinha">
      <div class="caixinha-topo">
        <h3>${protegerTexto(caixinha.nome)}</h3>
        <div>
          <button type="button" class="botao-icone" data-acao="editar-caixinha" data-id="${caixinha.id}" aria-label="Editar"><svg class="icone" aria-hidden="true"><use href="#i-editar"/></svg></button>
          <button type="button" class="botao-icone" data-acao="excluir-caixinha" data-id="${caixinha.id}" aria-label="Excluir"><svg class="icone" aria-hidden="true"><use href="#i-excluir"/></svg></button>
        </div>
      </div>
      <div><span class="numero">${formatarDinheiro(caixinha.guardado)}</span>
        <span class="dica">de ${formatarDinheiro(caixinha.valorAlvo)} · ${porcentagem}%</span></div>
      <div class="trilho grande"><div class="preenchimento" style="width:${Math.min(porcentagem, 100)}%"></div></div>
      <p class="dica">${textoMensalDaCaixinha(caixinha)}</p>
      <div class="caixinha-botoes">
        <button type="button" class="botao entrada pequeno" data-acao="guardar" data-id="${caixinha.id}">Guardar</button>
        <button type="button" class="botao secundario pequeno" data-acao="resgatar" data-id="${caixinha.id}">Resgatar</button>
      </div>
    </article>`;
  }).join("");
}

function desenharMeta() {
  const { valorAlvo, prazo, saldoInicial } = dados.meta;
  const ano = prazo.slice(0, 4);
  document.querySelector(".nome-meta").textContent = `Meta ${ano}`;

  elemento("meta-valor").value = dinheiroParaCampo(valorAlvo);
  elemento("meta-prazo").value = prazo;
  elemento("meta-saldo-inicial").value = dinheiroParaCampo(saldoInicial);

  const painel = elemento("painel-meta");
  if (!valorAlvo) {
    painel.innerHTML = `<h2>Meta ${ano}</h2>${mensagemVazia("Preencha abaixo quanto você quer ter e até quando.")}`;
    return;
  }

  const atual = dinheiroTotal();
  const falta = Math.max(valorAlvo - atual, 0);
  const meses = mesesAte(prazo);
  const porcentagem = Math.max(Math.floor((atual / valorAlvo) * 100), 0);
  const porMes = meses > 0 ? Math.ceil(falta / meses) : null;
  const ritmo = ritmoAtual();

  let classe = "atencao";
  let veredito;
  if (falta === 0) {
    classe = "bom";
    veredito = "<strong>Você já chegou na meta!</strong>";
  } else if (meses === 0) {
    veredito = `<strong>O prazo passou.</strong> Ajuste a data abaixo para recalcular.`;
  } else if (!ritmo) {
    veredito = "Anote suas entradas e saídas para eu calcular se você chega lá.";
  } else {
    const previsao = atual + ritmo.valor * meses;
    const base = `Seu ritmo é de <strong>${formatarDinheiro(ritmo.valor)}</strong> por mês (média de ${ritmo.meses} ${ritmo.meses === 1 ? "mês" : "meses"}). Nesse ritmo você teria <strong>${formatarDinheiro(previsao)}</strong> no prazo.`;
    if (previsao >= valorAlvo) {
      classe = "bom";
      veredito = `<strong>Sim, você chega lá!</strong> ${base}`;
    } else {
      veredito = `<strong>Nesse ritmo, ainda não.</strong> ${base} Precisa de mais ${formatarDinheiro(porMes - ritmo.valor)} por mês.`;
    }
  }

  painel.innerHTML = `
    <h2>Ter ${formatarDinheiro(valorAlvo)} até ${nomeDoMes(prazo).toLowerCase()}</h2>
    <span class="numero-grande">${porcentagem}%</span>
    <div class="trilho grande"><div class="preenchimento" style="width:${Math.min(porcentagem, 100)}%"></div></div>
    <div class="grade-meta">
      <div><span class="rotulo">Você tem hoje</span><span class="numero">${formatarDinheiro(atual)}</span></div>
      <div><span class="rotulo">Falta</span><span class="numero">${formatarDinheiro(falta)}</span></div>
      <div><span class="rotulo">Guardar por mês${meses ? ` (${meses} ${meses === 1 ? "mês" : "meses"})` : ""}</span>
        <span class="numero">${porMes === null ? "—" : formatarDinheiro(porMes)}</span></div>
    </div>
    <p class="veredito ${classe}">${veredito}</p>`;
}

// ========== 6. JANELA DE FORMULÁRIOS ==========

let acaoAoSalvar = null;

// aoSalvar devolve uma mensagem de erro, ou nada se deu certo
function abrirJanela(titulo, camposHTML, aoSalvar) {
  elemento("titulo-janela").textContent = titulo;
  elemento("campos-janela").innerHTML = camposHTML;
  elemento("erro-janela").textContent = "";
  acaoAoSalvar = aoSalvar;
  elemento("janela").showModal();
}

function campoValor(nome, rotulo, centavos) {
  return `<label>${rotulo}
    <input type="text" inputmode="decimal" name="${nome}" value="${dinheiroParaCampo(centavos)}" placeholder="0,00" required>
  </label>`;
}

function abrirMovimentacao(tipo, movimentacao) {
  // Sugere hoje; se você estiver vendo outro mês, sugere o dia 1 dele
  const dataSugerida = mesSelecionado === mesDeHoje() ? dataDeHoje() : `${mesSelecionado}-01`;
  const primeira = tipo === "saida" ? nomesDasCategorias()[0] : CATEGORIAS.entrada[0];
  const mov = movimentacao || { categoria: primeira, descricao: "", valor: 0, data: dataSugerida };
  const nomeTipo = tipo === "entrada" ? "entrada" : "saída";
  const opcoes = tipo === "saida"
    ? opcoesDeCategoria(mov.categoria)
    : CATEGORIAS.entrada.map((c) => `<option ${c === mov.categoria ? "selected" : ""}>${c}</option>`).join("");

  abrirJanela(`${movimentacao ? "Editar" : "Nova"} ${nomeTipo}`, `
    ${campoValor("valor", "Valor (R$)", mov.valor)}
    <label>${tipo === "entrada" ? "Tipo" : "Categoria"}<select name="categoria">${opcoes}</select></label>
    <label>Descrição (opcional)<input type="text" name="descricao" maxlength="60" value="${protegerTexto(mov.descricao)}"></label>
    <label>Data<input type="date" name="data" value="${mov.data}" required></label>
  `, (campos) => {
    const valor = lerDinheiro(campos.valor);
    if (!(valor > 0)) return "Digite um valor maior que zero, como 150,00.";
    const nova = { id: movimentacao?.id || criarId(), tipo, categoria: campos.categoria,
                   descricao: campos.descricao.trim(), valor, data: campos.data };
    if (movimentacao) {
      dados.movimentacoes = dados.movimentacoes.map((m) => (m.id === nova.id ? nova : m));
    } else {
      dados.movimentacoes.push(nova);
    }
    mesSelecionado = nova.data.slice(0, 7); // mostra o mês do que foi salvo
  });
}

function abrirCaixinha(caixinha) {
  const atual = caixinha || { nome: "", valorAlvo: 0, prazo: "" };
  abrirJanela(caixinha ? "Editar caixinha" : "Nova caixinha", `
    <label>Qual é o sonho?<input type="text" name="nome" maxlength="40" value="${protegerTexto(atual.nome)}" placeholder="Ex.: Comprar um carro" required></label>
    ${campoValor("valorAlvo", "Valor alvo (R$)", atual.valorAlvo)}
    <label>Prazo (opcional)<input type="month" name="prazo" value="${atual.prazo}"></label>
  `, (campos) => {
    const valorAlvo = lerDinheiro(campos.valorAlvo);
    if (!campos.nome.trim()) return "Dê um nome para a caixinha.";
    if (!(valorAlvo > 0)) return "Digite um valor alvo maior que zero.";
    const alteracoes = { nome: campos.nome.trim(), valorAlvo, prazo: campos.prazo };
    if (caixinha) Object.assign(caixinha, alteracoes);
    else dados.caixinhas.push({ id: criarId(), guardado: 0, ...alteracoes });
  });
}

function abrirGuardarOuResgatar(caixinha, acao) {
  const titulo = acao === "guardar" ? "Guardar em" : "Resgatar de";
  abrirJanela(`${titulo} ${caixinha.nome}`, `
    ${campoValor("valor", "Valor (R$)", 0)}
    <p class="dica">Na caixinha agora: ${formatarDinheiro(caixinha.guardado)}</p>
  `, (campos) => {
    const valor = lerDinheiro(campos.valor);
    if (!(valor > 0)) return "Digite um valor maior que zero.";
    if (acao === "resgatar" && valor > caixinha.guardado) return "Não dá para resgatar mais do que há na caixinha.";
    caixinha.guardado += acao === "guardar" ? valor : -valor;
  });
}

// ========== 7. DADOS DE EXEMPLO ==========

function criarDadosDeExemplo() {
  const exemplo = dadosVazios();
  const diaDeHoje = Number(dataDeHoje().slice(8));

  // [tipo, categoria, descrição, valor em reais, dia do mês]
  const fixas = [
    ["entrada", "Salário", "Salário", 5200, 5],
    ["saida", "Moradia", "Aluguel", 1400, 6],
    ["saida", "Alimentação", "Mercado", 780, 8],
    ["saida", "Transporte", "Combustível e ônibus", 320, 12],
    ["saida", "Assinaturas", "Internet e streaming", 160, 15],
    ["saida", "Lazer", "Saídas no fim de semana", 350, 20],
  ];

  for (let atras = 5; atras >= 0; atras--) {
    const mes = somarMeses(mesDeHoje(), -atras);
    const extras = [
      ["entrada", "Rendimentos", "Rendimento da poupança", 90 + (5 - atras) * 12, 1],
      ["saida", atras % 2 ? "Saúde" : "Compras", atras % 2 ? "Farmácia" : "Roupas", 140 + atras * 45, 18],
    ];
    if (atras % 2 === 0) extras.push(["entrada", "Freelance", "Trabalho extra", 600 + atras * 50, 22]);

    [...fixas, ...extras].forEach(([tipo, categoria, descricao, reais, dia]) => {
      // no mês atual, nada fica com data no futuro
      const diaFinal = atras === 0 ? Math.min(dia, diaDeHoje) : dia;
      exemplo.movimentacoes.push({ id: criarId(), tipo, categoria, descricao,
        valor: reais * 100, data: `${mes}-${doisDigitos(diaFinal)}` });
    });
  }

  exemplo.caixinhas = [
    { id: criarId(), nome: "Reserva de emergência", valorAlvo: 1500000, prazo: "2027-12", guardado: 900000 },
    { id: criarId(), nome: "Comprar um carro", valorAlvo: 4000000, prazo: "2028-12", guardado: 650000 },
    { id: criarId(), nome: "Entrada do apê", valorAlvo: 6000000, prazo: "2029-12", guardado: 800000 },
    { id: criarId(), nome: "Viagem dos sonhos", valorAlvo: 800000, prazo: "", guardado: 120000 },
  ];
  exemplo.meta = { valorAlvo: 7000000, prazo: "2027-12", saldoInicial: 1500000 };
  const porcentagens = { moradia: 30, alimentacao: 15, transporte: 8, lazer: 5, saude: 5, compras: 5, assinaturas: 4 };
  exemplo.categorias.forEach((c) => (c.percentual = porcentagens[c.id] || 0));
  exemplo.contas = [
    { id: criarId(), nome: "Plano de celular", categoria: "Assinaturas", valor: 6990, dia: 10, inicio: mesDeHoje(), pagamentos: {} },
    { id: criarId(), nome: "Academia", categoria: "Saúde", valor: 11000, dia: 28, inicio: mesDeHoje(), pagamentos: {} },
  ];
  exemplo.dividas = [
    { id: criarId(), nome: "Notebook", categoria: "Compras", valorParcela: 35000, parcelas: 10, pagasAntes: 3,
      primeiroMes: somarMeses(mesDeHoje(), 1), dia: 15, pagamentos: [] },
  ];
  return exemplo;
}

// ========== 8. CLIQUES E FORMULÁRIOS ==========

document.querySelectorAll(".perfil").forEach((botao) => {
  botao.addEventListener("click", () => {
    banco.perfilAtivo = botao.dataset.perfil;
    dados = banco.perfis[banco.perfilAtivo];
    salvarDados();
    desenharTela();
  });
});

document.querySelectorAll(".aba").forEach((aba) => {
  aba.addEventListener("click", () => {
    const tela = aba.dataset.tela;
    document.querySelectorAll(".aba").forEach((a) => a.classList.toggle("ativa", a === aba));
    document.querySelectorAll(".tela").forEach((s) => (s.hidden = s.id !== `tela-${tela}`));
    elemento("seletor-mes").hidden = !["visao-geral", "movimentacoes", "orcamento", "contas"].includes(tela);
    window.scrollTo(0, 0);
  });
});

elemento("botao-mes-anterior").addEventListener("click", () => {
  mesSelecionado = somarMeses(mesSelecionado, -1);
  desenharTela();
});
elemento("botao-mes-seguinte").addEventListener("click", () => {
  mesSelecionado = somarMeses(mesSelecionado, 1);
  desenharTela();
});

elemento("botao-nova-entrada").addEventListener("click", () => abrirMovimentacao("entrada"));
elemento("botao-nova-saida").addEventListener("click", () => abrirMovimentacao("saida"));
elemento("botao-nova-caixinha").addEventListener("click", () => abrirCaixinha());
elemento("botao-cancelar").addEventListener("click", () => elemento("janela").close());

elemento("formulario-janela").addEventListener("submit", (evento) => {
  evento.preventDefault();
  const campos = Object.fromEntries(new FormData(evento.target));
  const erro = acaoAoSalvar(campos);
  if (erro) {
    elemento("erro-janela").textContent = erro;
    return;
  }
  elemento("janela").close();
  salvarDados();
  desenharTela();
  mostrarAviso("Salvo");
});

// Botões criados dinamicamente (editar, excluir, guardar...) são tratados aqui
document.querySelector("main").addEventListener("click", (evento) => {
  const botao = evento.target.closest("[data-acao]");
  if (!botao) return;
  const { acao, id } = botao.dataset;
  const movimentacao = dados.movimentacoes.find((m) => m.id === id);
  const caixinha = dados.caixinhas.find((c) => c.id === id);

  if (acao === "editar-movimentacao") abrirMovimentacao(movimentacao.tipo, movimentacao);
  if (acao === "editar-caixinha") abrirCaixinha(caixinha);
  if (acao === "guardar" || acao === "resgatar") abrirGuardarOuResgatar(caixinha, acao);

  if (acao === "excluir-movimentacao" && confirm("Excluir esta movimentação?")) {
    dados.movimentacoes = dados.movimentacoes.filter((m) => m.id !== id);
    salvarDados();
    desenharTela();
  }
  if (acao === "excluir-caixinha" && confirm(`Excluir a caixinha "${caixinha.nome}"?`)) {
    dados.caixinhas = dados.caixinhas.filter((c) => c.id !== id);
    salvarDados();
    desenharTela();
  }
});

elemento("formulario-meta").addEventListener("submit", (evento) => {
  evento.preventDefault();
  const valorAlvo = lerDinheiro(elemento("meta-valor").value);
  const textoSaldo = elemento("meta-saldo-inicial").value.trim();
  const saldoInicial = textoSaldo ? lerDinheiro(textoSaldo) : 0;
  const prazo = elemento("meta-prazo").value;

  if (!(valorAlvo > 0) || Number.isNaN(saldoInicial) || !/^\d{4}-\d{2}$/.test(prazo)) {
    mostrarAviso("Confira os valores. Exemplo: 60.000,00");
    return;
  }
  dados.meta = { valorAlvo, prazo, saldoInicial };
  salvarDados();
  desenharTela();
  document.activeElement.blur();
  mostrarAviso("Meta salva");
});

elemento("botao-exemplo").addEventListener("click", () => {
  const temDados = JSON.stringify(dados) !== JSON.stringify(dadosVazios());
  if (temDados && !confirm(`Isso vai substituir os dados da aba ${PERFIS[banco.perfilAtivo]} pelos de exemplo. Continuar?`)) return;
  substituirPerfil(criarDadosDeExemplo());
  mesSelecionado = mesDeHoje();
  salvarDados();
  desenharTela();
  mostrarAviso("Dados de exemplo carregados");
});

elemento("botao-apagar-tudo").addEventListener("click", () => {
  if (!confirm(`Apagar todos os dados da aba ${PERFIS[banco.perfilAtivo]}? Não dá para desfazer${document.body.classList.contains("online") ? " e some para os dois" : ""}.`)) return;
  substituirPerfil(dadosVazios());
  salvarDados();
  desenharTela();
  mostrarAviso("Aba apagada.");
});

// Só desenha depois que todos os arquivos .js foram carregados
document.addEventListener("DOMContentLoaded", desenharTela);
