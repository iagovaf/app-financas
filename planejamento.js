/*
  Orçamento, contas fixas e dívidas.
  Este arquivo usa as funções e variáveis criadas no app.js.

  Conta fixa: { id, nome, categoria, valor, dia, inicio: "AAAA-MM",
                pagamentos: { "AAAA-MM": idDaMovimentacao } }
  Dívida:     { id, nome, categoria, valorParcela, parcelas, pagasAntes,
                primeiroMes: "AAAA-MM" (da próxima parcela quando foi cadastrada),
                dia, pagamentos: [idDaMovimentacao, ...] }

  Pagar uma conta ou parcela cria uma saída em Movimentações.
  Se essa saída for excluída, o pagamento deixa de valer.
*/

// ========== AJUDANTES ==========

// "Dia 31" vira dia 28, 29 ou 30 nos meses mais curtos
function dataDeVencimento(mes, dia) {
  const [ano, numeroMes] = mes.split("-").map(Number);
  const ultimoDia = new Date(ano, numeroMes, 0).getDate();
  return `${mes}-${doisDigitos(Math.min(dia, ultimoDia))}`;
}

const dataBrasileira = (data) => data.split("-").reverse().join("/");

const movimentacaoExiste = (id) => dados.movimentacoes.some((mov) => mov.id === id);

const contaPaga = (conta, mes) => movimentacaoExiste(conta.pagamentos[mes]);

function situacaoDaDivida(divida) {
  const pagamentos = divida.pagamentos.filter(movimentacaoExiste);
  const pagas = divida.pagasAntes + pagamentos.length;
  const restantes = Math.max(divida.parcelas - pagas, 0);
  const proximoMes = somarMeses(divida.primeiroMes, pagamentos.length);
  return { pagamentos, pagas, restantes, proximoMes, falta: restantes * divida.valorParcela };
}

function categoriasOrdenadas() {
  return [...dados.categorias].sort((a, b) => a.ordem - b.ordem);
}

const nomesDasCategorias = () => categoriasOrdenadas().map((c) => c.nome);

function opcoesDeCategoria(selecionada) {
  const nomes = nomesDasCategorias();
  if (selecionada && !nomes.includes(selecionada)) nomes.push(selecionada);
  return nomes
    .map((n) => `<option ${n === selecionada ? "selected" : ""}>${protegerTexto(n)}</option>`).join("");
}

function botoesEditarExcluir(tipo, id) {
  return `<button type="button" class="botao-icone" data-plano="editar-${tipo}" data-id="${id}" aria-label="Editar"><svg class="icone" aria-hidden="true"><use href="#i-editar"/></svg></button>
    <button type="button" class="botao-icone" data-plano="excluir-${tipo}" data-id="${id}" aria-label="Excluir"><svg class="icone" aria-hidden="true"><use href="#i-excluir"/></svg></button>`;
}

function lerDia(texto) {
  const dia = Number(texto);
  return Number.isInteger(dia) && dia >= 1 && dia <= 31 ? dia : null;
}

// ========== ORÇAMENTO ==========
// Cada categoria tem uma porcentagem da entrada do mês.
// Pode gastar = entrada do mês × porcentagem.

function situacaoDoOrcamento(mes) {
  const { entrou } = resumoDoMes(mes);
  return categoriasOrdenadas().map((categoria) => {
    const gasto = somar(movimentacoesDoMes(mes).filter((m) => m.categoria === categoria.nome), "saida");
    const limite = Math.floor((entrou * categoria.percentual) / 100);
    const uso = limite ? gasto / limite : 0;
    const nivel = uso > 1 ? "estourado" : uso >= 0.8 ? "perto" : "ok";
    return { ...categoria, entrou, gasto, limite, uso, nivel };
  });
}

const formatarPorcentagem = (numero) => `${numero.toLocaleString("pt-BR", { maximumFractionDigits: 2 })}%`;

// Linha "pode gastar / gastou / resta", usada no Orçamento e na Visão geral
function detalheDoOrcamento(item) {
  if (!item.percentual) return `<span class="dica">Gastou ${formatarDinheiro(item.gasto)} · sem porcentagem definida</span>`;
  if (!item.entrou) return `<span class="dica">Gastou ${formatarDinheiro(item.gasto)} · aguardando entradas no mês</span>`;

  const resta = item.limite - item.gasto;
  return `
    <div class="valores-orcamento">
      <div><span class="rotulo">Pode gastar</span><strong>${formatarDinheiro(item.limite)}</strong></div>
      <div><span class="rotulo">Gastou</span><strong>${formatarDinheiro(item.gasto)}</strong></div>
      <div><span class="rotulo">${resta < 0 ? "Passou" : "Resta"}</span>
        <strong class="${resta < 0 ? "alerta" : ""}">${formatarDinheiro(Math.abs(resta))}</strong></div>
    </div>
    <div class="trilho ${item.nivel}"><div class="preenchimento" style="width:${Math.min(item.uso * 100, 100)}%"></div></div>`;
}

function resumoDaDistribuicao(itens) {
  const total = itens.reduce((soma, item) => soma + item.percentual, 0);
  const entrou = resumoDoMes(mesSelecionado).entrou;
  return `Entrada do mês: <strong>${formatarDinheiro(entrou)}</strong> · distribuído: <strong>${formatarPorcentagem(total)}</strong>` +
    (total > 100 ? ` <span class="alerta">(passa de 100% da entrada)</span>`
      : ` · livre: <strong>${formatarPorcentagem(100 - total)}</strong>`);
}

function desenharOrcamento() {
  const itens = situacaoDoOrcamento(mesSelecionado);
  elemento("resumo-orcamento").innerHTML = resumoDaDistribuicao(itens);
  elemento("lista-orcamento").innerHTML = itens.map((item) => `
    <div class="linha-orcamento">
      <div class="topo-linha">
        <strong>${protegerTexto(item.nome)}${item.percentual ? ` · ${formatarPorcentagem(item.percentual)}` : ""}</strong>
        <div class="acoes-item">
          <button type="button" class="botao-icone" data-plano="editar-categoria" data-id="${item.id}" aria-label="Editar"><svg class="icone" aria-hidden="true"><use href="#i-editar"/></svg></button>
          ${item.id === "outras" ? "" : `<button type="button" class="botao-icone" data-plano="excluir-categoria" data-id="${item.id}" aria-label="Excluir"><svg class="icone" aria-hidden="true"><use href="#i-excluir"/></svg></button>`}
        </div>
      </div>
      ${detalheDoOrcamento(item)}
    </div>`).join("");
}

function desenharOrcamentoNaVisaoGeral() {
  const itens = situacaoDoOrcamento(mesSelecionado);
  const comLimite = itens.filter((item) => item.percentual);
  if (!comLimite.length) {
    elemento("orcamento-geral").innerHTML = mensagemVazia("Defina as porcentagens na aba Orçamento.");
    return;
  }
  const podeGastar = comLimite.reduce((soma, item) => soma + item.limite, 0);
  const gasto = comLimite.reduce((soma, item) => soma + item.gasto, 0);
  const total = resumoDoMes(mesSelecionado).entrou
    ? `Somando as categorias com porcentagem, pode gastar <strong>${formatarDinheiro(podeGastar)}</strong> e gastou <strong>${formatarDinheiro(gasto)}</strong>.`
    : "Anote as entradas do mês para ver quanto pode gastar.";

  elemento("orcamento-geral").innerHTML = `<p class="dica">${total}</p>` + comLimite.map((item) => `
    <div class="linha-orcamento">
      <strong>${protegerTexto(item.nome)} · ${formatarPorcentagem(item.percentual)}</strong>
      ${detalheDoOrcamento(item)}
    </div>`).join("");
}

function abrirCategoria(categoria) {
  const atual = categoria || { nome: "", percentual: 0 };
  abrirJanela(categoria ? "Editar categoria" : "Nova categoria", `
    <label>Nome<input type="text" name="nome" maxlength="30" value="${protegerTexto(atual.nome)}" required></label>
    <label>Porcentagem da entrada do mês (%)
      <input type="text" inputmode="decimal" name="percentual" value="${atual.percentual ? String(atual.percentual).replace(".", ",") : ""}" placeholder="Ex.: 15">
    </label>
    <p class="dica">Deixe vazio para não limitar.</p>
  `, (campos) => {
    const nome = campos.nome.trim();
    const texto = campos.percentual.trim().replace("%", "").replace(",", ".");
    const percentual = texto ? Number(texto) : 0;
    if (!nome) return "Dê um nome para a categoria.";
    if (dados.categorias.some((c) => c !== categoria && c.nome.toLowerCase() === nome.toLowerCase())) {
      return "Já existe uma categoria com esse nome.";
    }
    if (!(percentual >= 0 && percentual <= 100)) return "A porcentagem deve ser de 0 a 100.";

    if (categoria) {
      trocarCategoria(categoria.nome, nome); // lançamentos antigos acompanham o novo nome
      Object.assign(categoria, { nome, percentual });
    } else {
      const ordem = Math.max(0, ...dados.categorias.map((c) => c.ordem)) + 1;
      dados.categorias.push({ id: criarId(), nome, percentual, ordem });
    }
  });
}

function trocarCategoria(antiga, nova) {
  [...dados.movimentacoes.filter((m) => m.tipo === "saida"), ...dados.contas, ...dados.dividas]
    .filter((item) => item.categoria === antiga)
    .forEach((item) => (item.categoria = nova));
}

function excluirCategoria(categoria) {
  const destino = dados.categorias.find((c) => c.id === "outras").nome;
  if (!confirm(`Excluir "${categoria.nome}"? Os gastos dela vão para "${destino}".`)) return;
  trocarCategoria(categoria.nome, destino);
  dados.categorias = dados.categorias.filter((c) => c !== categoria);
  salvarEDesenhar();
}

// ========== CONTAS FIXAS ==========

function contasDoMes(mes) {
  return dados.contas
    .filter((conta) => conta.inicio <= mes)
    .map((conta) => ({ conta, vencimento: dataDeVencimento(mes, conta.dia), paga: contaPaga(conta, mes) }))
    .sort((a, b) => a.vencimento.localeCompare(b.vencimento));
}

function textoDoVencimento({ vencimento, paga }) {
  if (paga) return "paga";
  if (vencimento < dataDeHoje()) return `<span class="alerta">atrasada</span>`;
  if (vencimento === dataDeHoje()) return `<span class="alerta">vence hoje</span>`;
  return "a pagar";
}

function desenharContas() {
  const lista = contasDoMes(mesSelecionado);
  if (!lista.length) {
    elemento("lista-contas").innerHTML = mensagemVazia("Cadastre contas que se repetem todo mês, como aluguel e internet.");
    return;
  }
  elemento("lista-contas").innerHTML = `<ul class="lista">${lista.map((item) => `
    <li class="item">
      <div>
        <strong>${protegerTexto(item.conta.nome)}</strong>
        <span class="dica">vence ${dataBrasileira(item.vencimento)} · <span class="situacao">${textoDoVencimento(item)}</span></span>
      </div>
      <span class="valor-saida">${formatarDinheiro(item.conta.valor)}</span>
      <div class="acoes-item">
        <button type="button" class="botao pequeno ${item.paga ? "texto" : "entrada"}" data-plano="${item.paga ? "desfazer-conta" : "pagar-conta"}" data-id="${item.conta.id}">
          ${item.paga ? "Desfazer" : "Pagar"}</button>
        ${botoesEditarExcluir("conta", item.conta.id)}
      </div>
    </li>`).join("")}</ul>`;
}

function abrirConta(conta) {
  const atual = conta || { nome: "", categoria: "Moradia", valor: 0, dia: "", inicio: mesSelecionado };
  abrirJanela(conta ? "Editar conta fixa" : "Nova conta fixa", `
    <label>Nome<input type="text" name="nome" maxlength="40" value="${protegerTexto(atual.nome)}" required></label>
    ${campoValor("valor", "Valor por mês (R$)", atual.valor)}
    <label>Categoria<select name="categoria">${opcoesDeCategoria(atual.categoria)}</select></label>
    <label>Dia do vencimento<input type="number" name="dia" min="1" max="31" value="${atual.dia}" required></label>
    <label>A partir de<input type="month" name="inicio" value="${atual.inicio}" required></label>
  `, (campos) => {
    const valor = lerDinheiro(campos.valor);
    const dia = lerDia(campos.dia);
    if (!campos.nome.trim()) return "Dê um nome para a conta.";
    if (!(valor > 0)) return "Digite um valor maior que zero.";
    if (!dia) return "O dia deve ser de 1 a 31.";
    const alteracoes = { nome: campos.nome.trim(), categoria: campos.categoria, valor, dia, inicio: campos.inicio };
    if (conta) Object.assign(conta, alteracoes);
    else dados.contas.push({ id: criarId(), pagamentos: {}, ...alteracoes });
  });
}

// Usada para contas fixas e parcelas: confirma valor e data e cria a saída
function abrirPagamento(descricao, categoria, valorSugerido, aoPagar) {
  abrirJanela(`Pagar ${descricao}`, `
    ${campoValor("valor", "Valor pago (R$)", valorSugerido)}
    <label>Data do pagamento<input type="date" name="data" value="${dataDeHoje()}" max="${dataDeHoje()}" required></label>
  `, (campos) => {
    const valor = lerDinheiro(campos.valor);
    if (!(valor > 0)) return "Digite um valor maior que zero.";
    const movimentacao = { id: criarId(), tipo: "saida", categoria, descricao, valor, data: campos.data };
    dados.movimentacoes.push(movimentacao);
    aoPagar(movimentacao.id);
  });
}

// ========== DÍVIDAS E PARCELAS ==========

function desenharDividas() {
  const totalDevido = dados.dividas.reduce((total, d) => total + situacaoDaDivida(d).falta, 0);
  elemento("resumo-dividas").innerHTML = dados.dividas.length
    ? `Ainda falta pagar: <strong>${formatarDinheiro(totalDevido)}</strong>` : "";

  elemento("lista-dividas").innerHTML = !dados.dividas.length
    ? `<article class="cartao">${mensagemVazia("Nenhuma dívida ou parcelamento anotado.")}</article>`
    : dados.dividas.map((divida) => {
      const situacao = situacaoDaDivida(divida);
      const porcentagem = Math.min(Math.floor((situacao.pagas / divida.parcelas) * 100), 100);
      const vencimento = dataDeVencimento(situacao.proximoMes, divida.dia);
      const proxima = situacao.restantes
        ? `Próxima: ${dataBrasileira(vencimento)} ${vencimento < dataDeHoje() ? '<span class="alerta">atrasada</span>' : ""}`
        : "Quitada!";
      return `
        <article class="cartao caixinha">
          <div class="caixinha-topo">
            <h3>${protegerTexto(divida.nome)}</h3>
            <div>${botoesEditarExcluir("divida", divida.id)}</div>
          </div>
          <div><span class="numero">${formatarDinheiro(situacao.falta)}</span>
            <span class="dica">falta · ${situacao.pagas} de ${divida.parcelas} parcelas de ${formatarDinheiro(divida.valorParcela)}</span></div>
          <div class="trilho grande"><div class="preenchimento" style="width:${porcentagem}%"></div></div>
          <p class="dica">${proxima}</p>
          <div class="caixinha-botoes">
            ${situacao.restantes ? `<button type="button" class="botao entrada pequeno" data-plano="pagar-divida" data-id="${divida.id}">Pagar parcela</button>` : ""}
            ${situacao.pagamentos.length ? `<button type="button" class="botao secundario pequeno" data-plano="desfazer-divida" data-id="${divida.id}">Desfazer última</button>` : ""}
          </div>
        </article>`;
    }).join("");

  desenharComprometido();
}

// Quanto cada um dos próximos 6 meses já tem de contas e parcelas em aberto
function desenharComprometido() {
  const meses = [1, 2, 3, 4, 5, 6].map((n) => somarMeses(mesDeHoje(), n));
  const totais = meses.map((mes) => {
    const contas = contasDoMes(mes).filter((c) => !c.paga).reduce((t, c) => t + c.conta.valor, 0);
    const parcelas = dados.dividas.reduce((total, divida) => {
      const { proximoMes, restantes } = situacaoDaDivida(divida);
      const ultimoMes = somarMeses(proximoMes, restantes - 1);
      return restantes && mes >= proximoMes && mes <= ultimoMes ? total + divida.valorParcela : total;
    }, 0);
    return contas + parcelas;
  });
  const maior = Math.max(...totais);

  elemento("comprometido").innerHTML = maior === 0
    ? mensagemVazia("Nenhum mês comprometido.")
    : meses.map((mes, i) => `
      <div class="linha-categoria">
        <div class="legenda-linha"><span>${nomeDoMes(mes)}</span><strong>${formatarDinheiro(totais[i])}</strong></div>
        <div class="trilho"><div class="preenchimento" style="width:${(totais[i] / maior) * 100}%"></div></div>
      </div>`).join("");
}

function abrirDivida(divida) {
  const atual = divida || { nome: "", categoria: "Compras", valorParcela: 0, parcelas: "", pagasAntes: 0,
                            primeiroMes: mesDeHoje(), dia: "" };
  abrirJanela(divida ? "Editar dívida" : "Nova dívida ou parcelamento", `
    <label>Nome<input type="text" name="nome" maxlength="40" value="${protegerTexto(atual.nome)}" required></label>
    ${campoValor("valorParcela", "Valor de cada parcela (R$)", atual.valorParcela)}
    <label>Total de parcelas<input type="number" name="parcelas" min="1" max="600" value="${atual.parcelas}" required></label>
    <label>Parcelas já pagas antes de cadastrar<input type="number" name="pagasAntes" min="0" max="600" value="${atual.pagasAntes}" required></label>
    <label>Mês da primeira parcela em aberto no cadastro<input type="month" name="primeiroMes" value="${atual.primeiroMes}" required></label>
    <label>Dia do vencimento<input type="number" name="dia" min="1" max="31" value="${atual.dia}" required></label>
    <label>Categoria<select name="categoria">${opcoesDeCategoria(atual.categoria)}</select></label>
  `, (campos) => {
    const valorParcela = lerDinheiro(campos.valorParcela);
    const parcelas = Number(campos.parcelas);
    const pagasAntes = Number(campos.pagasAntes);
    const dia = lerDia(campos.dia);
    if (!campos.nome.trim()) return "Dê um nome para a dívida.";
    if (!(valorParcela > 0)) return "Digite um valor de parcela maior que zero.";
    if (!Number.isInteger(parcelas) || parcelas < 1) return "Confira o total de parcelas.";
    if (!Number.isInteger(pagasAntes) || pagasAntes < 0 || pagasAntes > parcelas) return "As parcelas pagas não podem passar do total.";
    if (!dia) return "O dia deve ser de 1 a 31.";
    const alteracoes = { nome: campos.nome.trim(), categoria: campos.categoria, valorParcela, parcelas,
                         pagasAntes, primeiroMes: campos.primeiroMes, dia };
    if (divida) Object.assign(divida, alteracoes);
    else dados.dividas.push({ id: criarId(), pagamentos: [], ...alteracoes });
  });
}

// ========== AVISOS NA VISÃO GERAL ==========

function desenharAlertas() {
  const avisos = [];

  situacaoDoOrcamento(mesSelecionado)
    .filter((item) => item.limite && item.nivel !== "ok")
    .forEach((item) => avisos.push(item.nivel === "estourado"
      ? `${protegerTexto(item.nome)}: passou do limite.`
      : `${protegerTexto(item.nome)}: já usou ${Math.round(item.uso * 100)}% do limite.`));

  contasDoMes(mesSelecionado)
    .filter((item) => !item.paga && item.vencimento <= dataDeHoje())
    .forEach((item) => avisos.push(`Conta em aberto: ${protegerTexto(item.conta.nome)} (${dataBrasileira(item.vencimento)}).`));

  dados.dividas.forEach((divida) => {
    const { restantes, proximoMes } = situacaoDaDivida(divida);
    const vencimento = dataDeVencimento(proximoMes, divida.dia);
    if (restantes && vencimento <= dataDeHoje()) {
      avisos.push(`Parcela em aberto: ${protegerTexto(divida.nome)} (${dataBrasileira(vencimento)}).`);
    }
  });

  elemento("alertas-do-mes").innerHTML = avisos.length
    ? `<div class="veredito atencao"><strong>Atenção</strong><ul class="alertas">${avisos.map((a) => `<li>${a}</li>`).join("")}</ul></div>`
    : "";
}

// ========== CLIQUES ==========

elemento("botao-nova-categoria").addEventListener("click", () => abrirCategoria());
elemento("botao-nova-conta").addEventListener("click", () => abrirConta());
elemento("botao-nova-divida").addEventListener("click", () => abrirDivida());

function salvarEDesenhar() {
  salvarDados();
  desenharTela();
}

document.querySelector("main").addEventListener("click", (evento) => {
  const botao = evento.target.closest("[data-plano]");
  if (!botao) return;
  const { plano, id } = botao.dataset;
  const conta = dados.contas.find((c) => c.id === id);
  const divida = dados.dividas.find((d) => d.id === id);
  const removerMovimentacao = (idMov) => (dados.movimentacoes = dados.movimentacoes.filter((m) => m.id !== idMov));

  const categoria = dados.categorias.find((c) => c.id === id);
  if (plano === "editar-categoria") abrirCategoria(categoria);
  if (plano === "excluir-categoria") excluirCategoria(categoria);
  if (plano === "editar-conta") abrirConta(conta);
  if (plano === "editar-divida") abrirDivida(divida);

  if (plano === "pagar-conta") {
    const mes = mesSelecionado;
    abrirPagamento(conta.nome, conta.categoria, conta.valor, (idMov) => (conta.pagamentos[mes] = idMov));
  }
  if (plano === "pagar-divida") {
    const numero = situacaoDaDivida(divida).pagas + 1;
    abrirPagamento(`${divida.nome} (${numero}/${divida.parcelas})`, divida.categoria, divida.valorParcela, (idMov) => {
      divida.pagamentos = [...situacaoDaDivida(divida).pagamentos, idMov];
    });
  }
  if (plano === "desfazer-conta" && confirm("Desfazer o pagamento? A saída será excluída.")) {
    removerMovimentacao(conta.pagamentos[mesSelecionado]);
    delete conta.pagamentos[mesSelecionado];
    salvarEDesenhar();
  }
  if (plano === "desfazer-divida" && confirm("Desfazer a última parcela paga? A saída será excluída.")) {
    divida.pagamentos = situacaoDaDivida(divida).pagamentos;
    removerMovimentacao(divida.pagamentos.pop());
    salvarEDesenhar();
  }
  if (plano === "excluir-conta" && confirm(`Excluir a conta "${conta.nome}"? Os pagamentos já anotados continuam.`)) {
    dados.contas = dados.contas.filter((c) => c.id !== id);
    salvarEDesenhar();
  }
  if (plano === "excluir-divida" && confirm(`Excluir "${divida.nome}"? Os pagamentos já anotados continuam.`)) {
    dados.dividas = dados.dividas.filter((d) => d.id !== id);
    salvarEDesenhar();
  }
});
