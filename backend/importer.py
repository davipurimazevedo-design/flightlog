"""
Importação de voos a partir do CSV que o próprio app exporta.

Um parser só, aqui no backend: a tela de importação chama este mesmo código em
modo simulação para montar a pré-visualização e depois para gravar. Dois
parsers (um no navegador para a prévia, outro aqui para gravar) divergiriam
com o tempo, e a prévia passaria a mentir sobre o que vai acontecer.

Regras de projeto:

- Uma linha ruim NÃO aborta o lote. Cada linha é avaliada por conta própria e
  recebe seu próprio veredito; um logbook de centenas de voos com dois erros de
  digitação precisa importar os outros.
- Duplicado não é erro: é uma linha que já existe no banco (mesma data, mesma
  origem, mesmo destino e mesmos horários) e por isso é pulada.
- Nada é gravado em modo simulação.
"""
from __future__ import annotations

import csv
import io
from dataclasses import dataclass, field
from datetime import datetime, timedelta

from schemas import AIRPORT_CODE

# Cabeçalho exportado por Logbook.jsx (exportCSV). A comparação é frouxa de
# propósito — acentos e maiúsculas variam conforme o Excel salva o arquivo.
COLUNAS = ("data", "origem", "destino", "matricula", "modelo",
           "decolagem", "pouso", "tempo")

STATUS_OK = "ok"
STATUS_DUPLICADO = "duplicado"
STATUS_ERRO = "erro"


@dataclass
class LinhaImportada:
    linha: int                      # número da linha no arquivo, contando o cabeçalho
    status: str
    mensagem: str = ""
    dados: dict | None = None       # o voo pronto, quando status == ok


@dataclass
class ResultadoImportacao:
    linhas: list[LinhaImportada] = field(default_factory=list)
    aeronaves_ausentes: list[str] = field(default_factory=list)
    criados: int = 0
    aeronaves_criadas: int = 0

    @property
    def validos(self) -> int:
        return sum(1 for l in self.linhas if l.status == STATUS_OK)

    @property
    def duplicados(self) -> int:
        return sum(1 for l in self.linhas if l.status == STATUS_DUPLICADO)

    @property
    def erros(self) -> int:
        return sum(1 for l in self.linhas if l.status == STATUS_ERRO)


def _normaliza(texto: str) -> str:
    """Tira acento, espaço e caixa do nome da coluna, para casar cabeçalhos."""
    import unicodedata
    sem_acento = unicodedata.normalize("NFKD", texto or "")
    sem_acento = "".join(c for c in sem_acento if not unicodedata.combining(c))
    return sem_acento.strip().lower()


def _acha_coluna(cabecalho: list[str], prefixo: str) -> int | None:
    """Índice da coluna cujo nome começa com o prefixo ('decolagem (utc)')."""
    for i, nome in enumerate(cabecalho):
        if _normaliza(nome).startswith(prefixo):
            return i
    return None


def _detecta_separador(texto: str) -> str:
    """O app exporta com ';' (Excel pt-BR), mas outras planilhas usam ','."""
    primeira = texto.split("\n", 1)[0]
    return ";" if primeira.count(";") >= primeira.count(",") else ","


def _parse_data(valor: str) -> datetime:
    """DD/MM/AAAA, como o app exporta. AAAA-MM-DD também passa, por tolerância."""
    v = (valor or "").strip()
    for formato in ("%d/%m/%Y", "%Y-%m-%d"):
        try:
            return datetime.strptime(v, formato)
        except ValueError:
            continue
    raise ValueError(f"data inválida: {valor!r} (esperado DD/MM/AAAA)")


def _parse_hora(valor: str) -> tuple[int, int]:
    """'18:50Z' ou '18:50' → (18, 50). O Z é ruído: todo horário aqui é Zulu."""
    v = (valor or "").strip().upper().rstrip("Z").strip()
    try:
        h, m = v.split(":")
        hora, minuto = int(h), int(m)
    except (ValueError, AttributeError):
        raise ValueError(f"horário inválido: {valor!r} (esperado HH:MM)")
    if not (0 <= hora <= 23 and 0 <= minuto <= 59):
        raise ValueError(f"horário fora da faixa: {valor!r}")
    return hora, minuto


def _chave_duplicata(data: datetime, origem: str, destino: str,
                     partida: datetime, chegada: datetime) -> tuple:
    return (data.date(), origem, destino, partida, chegada)


def ler_csv(texto: str, aeronaves_por_matricula: dict[str, int],
            chaves_existentes: set[tuple],
            icaos_conhecidos: set[str] | None = None) -> ResultadoImportacao:
    """Lê o CSV e devolve o veredito de cada linha, sem tocar no banco.

    `aeronaves_por_matricula` mapeia matrícula (maiúscula) → id.
    `chaves_existentes` são as chaves de duplicata dos voos que já estão lá.
    `icaos_conhecidos`, quando informado, é o catálogo de aeródromos: um código
    fora dele vira erro de linha aqui, em vez de estourar a chave estrangeira
    no meio da gravação e derrubar o lote inteiro.
    """
    resultado = ResultadoImportacao()

    texto = (texto or "").lstrip("\ufeff")   # BOM que o app escreve para o Excel
    if not texto.strip():
        return resultado

    leitor = csv.reader(io.StringIO(texto), delimiter=_detecta_separador(texto))
    linhas = [l for l in leitor if any((c or "").strip() for c in l)]
    if not linhas:
        return resultado

    cabecalho = linhas[0]
    indices = {nome: _acha_coluna(cabecalho, nome) for nome in COLUNAS}

    obrigatorias = ("data", "origem", "destino", "matricula", "decolagem", "pouso")
    faltando = [n for n in obrigatorias if indices[n] is None]
    if faltando:
        resultado.linhas.append(LinhaImportada(
            linha=1, status=STATUS_ERRO,
            mensagem=("cabeçalho não reconhecido; faltam as colunas: "
                      + ", ".join(faltando)
                      + ". Use o CSV exportado pelo próprio Logbook."),
        ))
        return resultado

    def campo(linha: list[str], nome: str) -> str:
        i = indices[nome]
        if i is None or i >= len(linha):
            return ""
        return (linha[i] or "").strip()

    # Chaves vistas DENTRO do próprio arquivo: duas linhas iguais no mesmo CSV
    # também são duplicata, e a segunda não pode entrar.
    vistas = set(chaves_existentes)
    ausentes: set[str] = set()

    for numero, linha in enumerate(linhas[1:], start=2):
        try:
            data = _parse_data(campo(linha, "data"))

            origem = campo(linha, "origem").upper()
            destino = campo(linha, "destino").upper()
            for rotulo, codigo in (("origem", origem), ("destino", destino)):
                if not AIRPORT_CODE.fullmatch(codigo):
                    raise ValueError(
                        f"{rotulo} inválida: {codigo!r} "
                        "(duas letras seguidas de duas letras ou números, ex: SBBR)"
                    )
                if icaos_conhecidos is not None and codigo not in icaos_conhecidos:
                    raise ValueError(
                        f"{rotulo} {codigo} não está no catálogo de aeródromos"
                    )

            hp, mp = _parse_hora(campo(linha, "decolagem"))
            hc, mc = _parse_hora(campo(linha, "pouso"))
            partida = data.replace(hour=hp, minute=mp)
            chegada = data.replace(hour=hc, minute=mc)
            # Pousou ANTES de decolar: o voo cruzou a meia-noite. O CSV so
            # traz a hora, nao a data do pouso, entao o dia seguinte e a unica
            # leitura possivel.
            #
            # A comparacao e `<` estrita. Com `<=`, como estava, uma linha com
            # pouso IGUAL a decolagem virava um voo de 24 horas importado em
            # silencio. Igualdade nao e travessia de meia-noite: e planilha
            # errada, e vira erro da linha para o piloto corrigir.
            if chegada == partida:
                raise ValueError("pouso igual a decolagem")
            if chegada < partida:
                chegada += timedelta(days=1)

            matricula = campo(linha, "matricula").upper()
            if not matricula:
                raise ValueError("matrícula em branco")

            aeronave_id = aeronaves_por_matricula.get(matricula)
            if aeronave_id is None:
                ausentes.add(matricula)

            chave = _chave_duplicata(data, origem, destino, partida, chegada)
            if chave in vistas:
                resultado.linhas.append(LinhaImportada(
                    linha=numero, status=STATUS_DUPLICADO,
                    mensagem=f"já existe um voo {origem} → {destino} em "
                             f"{data.strftime('%d/%m/%Y')} nesses horários",
                ))
                continue

            vistas.add(chave)
            resultado.linhas.append(LinhaImportada(
                linha=numero, status=STATUS_OK,
                dados={
                    "date": data,
                    "origin_icao": origem,
                    "destination_icao": destino,
                    "registration": matricula,
                    "model": campo(linha, "modelo") or None,
                    "aircraft_id": aeronave_id,
                    "departure_time": partida,
                    "arrival_time": chegada,
                },
            ))
        except ValueError as e:
            resultado.linhas.append(
                LinhaImportada(linha=numero, status=STATUS_ERRO, mensagem=str(e))
            )

    resultado.aeronaves_ausentes = sorted(ausentes)
    return resultado
