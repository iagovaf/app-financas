/*
  Backup: exporta as três abas para um arquivo .json e importa de volta.
  Guarde o arquivo num lugar seguro: ele contém todos os seus dados.
*/

function exportarBackup() {
  const conteudo = JSON.stringify({ app: CHAVE_ARMAZENAMENTO, ...banco }, null, 2);
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([conteudo], { type: "application/json" }));
  link.download = `backup-financas-${dataDeHoje()}.json`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  mostrarAviso("Backup baixado");
}

// Confere o arquivo antes de usar, para um arquivo errado não quebrar o app
function backupValido(arquivo) {
  if (arquivo?.app !== CHAVE_ARMAZENAMENTO || !arquivo.perfis) return false;

  // Textos que entram no HTML sem tratamento precisam ter o formato esperado
  const formatos = {
    id: /^[a-z0-9]+$/i,
    data: /^\d{4}-\d{2}-\d{2}$/,
    prazo: /^(\d{4}-\d{2})?$/,
    inicio: /^\d{4}-\d{2}$/,
    primeiroMes: /^\d{4}-\d{2}$/,
    tipo: /^(entrada|saida)$/,
  };
  const numeros = ["valor", "valorAlvo", "guardado", "saldoInicial", "valorParcela", "parcelas", "pagasAntes", "dia", "percentual", "ordem"];

  const conferir = (item) => Object.entries(item).every(([campo, valor]) => {
    if (formatos[campo]) return formatos[campo].test(valor);
    if (numeros.includes(campo)) return Number.isFinite(valor);
    if (valor && typeof valor === "object") return conferir(valor);
    return true;
  });

  return Object.keys(PERFIS).every((chave) => {
    const perfil = arquivo.perfis[chave];
    return perfil &&
      ["movimentacoes", "caixinhas", "contas", "dividas"].every((lista) => Array.isArray(perfil[lista])) &&
      conferir(perfil);
  });
}

async function importarBackup(arquivo) {
  let conteudo;
  try {
    conteudo = JSON.parse(await arquivo.text());
  } catch (erro) {
    conteudo = null;
  }
  if (!backupValido(conteudo)) {
    alert("Esse arquivo não é um backup deste app.");
    return;
  }
  if (!confirm("Isso vai substituir os dados das TRÊS abas pelos do backup. Continuar?")) return;
  banco = montarBanco(conteudo);
  dados = banco.perfis[banco.perfilAtivo];
  salvarDados();
  desenharTela();
  mostrarAviso("Backup importado");
}

elemento("botao-exportar").addEventListener("click", exportarBackup);
elemento("botao-importar").addEventListener("click", () => elemento("arquivo-backup").click());
elemento("arquivo-backup").addEventListener("change", (evento) => {
  const [arquivo] = evento.target.files;
  if (arquivo) importarBackup(arquivo);
  evento.target.value = ""; // permite escolher o mesmo arquivo de novo
});
