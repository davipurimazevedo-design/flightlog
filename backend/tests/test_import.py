"""Importação de voos a partir do CSV exportado pelo Logbook."""
from datetime import datetime

from models import Aircraft, Flight

CABECALHO = ("Data;Origem;Destino;Matricula;Modelo;"
             "Decolagem (UTC);Pouso (UTC);Tempo (HH:MM)")


def csv_de(*linhas, bom=True, sep=";"):
    """Monta um CSV igual ao que o app exporta: BOM, ';' e campos entre aspas."""
    cab = CABECALHO.replace(";", sep)
    corpo = [cab] + [sep.join(f'"{c}"' for c in l) for l in linhas]
    return ("\ufeff" if bom else "") + "\r\n".join(corpo) + "\r\n"


def linha(data="10/06/2026", origem="SBPA", destino="SBPF", matricula="AT-54",
          modelo="Piper Seneca", dep="10:30Z", arr="11:15Z", tempo="00:45"):
    return (data, origem, destino, matricula, modelo, dep, arr, tempo)


# ── Simulação ───────────────────────────────────────────────────────────────

def test_dry_run_nao_grava_nada(client_with_seed, db):
    client, _ = client_with_seed
    antes = db.query(Flight).count()

    r = client.post("/flights/import", json={"csv": csv_de(linha()), "dry_run": True})

    assert r.status_code == 200
    assert r.json()["validos"] == 1
    assert db.query(Flight).count() == antes, "simulação não pode gravar"


def test_importa_de_verdade_quando_confirmado(client_with_seed, db):
    client, _ = client_with_seed
    r = client.post("/flights/import", json={"csv": csv_de(linha()), "dry_run": False})

    assert r.json()["criados"] == 1
    voo = db.query(Flight).one()
    assert voo.origin_icao == "SBPA"
    assert voo.departure_time == datetime(2026, 6, 10, 10, 30)
    # Marca a origem para dar para distinguir do que foi digitado na mão.
    assert voo.source == "import"


# ── Validação linha a linha ────────────────────────────────────────────────

def test_linha_ruim_nao_aborta_o_lote(client_with_seed):
    """O ponto central: um erro de digitação não pode travar o logbook inteiro."""
    client, _ = client_with_seed
    conteudo = csv_de(
        linha(),                                  # ok
        linha(data="32/13/2026"),                 # data impossível
        linha(data="12/06/2026", origem="XX"),    # código inválido
        linha(data="13/06/2026", dep="25:00Z"),   # hora fora da faixa
        linha(data="14/06/2026"),                 # ok
    )

    d = client.post("/flights/import", json={"csv": conteudo, "dry_run": False}).json()

    assert d["validos"] == 2 and d["erros"] == 3
    assert d["criados"] == 2
    # Cada erro aponta a linha do arquivo, para dar para achar na planilha.
    erros = {l["linha"]: l["mensagem"] for l in d["linhas"] if l["status"] == "erro"}
    assert set(erros) == {3, 4, 5}
    assert "data" in erros[3]
    assert "origem" in erros[4]


def test_aeroporto_fora_do_catalogo_vira_erro_de_linha(client_with_seed):
    """Sem isso o INSERT estouraria a chave estrangeira e derrubaria o lote."""
    client, _ = client_with_seed
    conteudo = csv_de(linha(), linha(data="11/06/2026", destino="SBXX"))

    d = client.post("/flights/import", json={"csv": conteudo, "dry_run": False}).json()

    assert d["criados"] == 1
    assert "catálogo" in [l for l in d["linhas"] if l["status"] == "erro"][0]["mensagem"]


# ── Duplicados ─────────────────────────────────────────────────────────────

def test_detecta_duplicado_contra_o_banco(client_with_seed):
    client, _ = client_with_seed
    client.post("/flights/import", json={"csv": csv_de(linha()), "dry_run": False})

    d = client.post("/flights/import", json={"csv": csv_de(linha()), "dry_run": False}).json()

    assert d["duplicados"] == 1 and d["criados"] == 0


def test_detecta_duplicado_dentro_do_proprio_arquivo(client_with_seed):
    """Duas linhas idênticas no mesmo CSV: a segunda é duplicata da primeira."""
    client, _ = client_with_seed
    d = client.post("/flights/import",
                    json={"csv": csv_de(linha(), linha()), "dry_run": False}).json()

    assert d["validos"] == 1 and d["duplicados"] == 1
    assert d["criados"] == 1


def test_mesmo_dia_e_rota_mas_horario_diferente_nao_e_duplicado(client_with_seed):
    """Duas pernas iguais no mesmo dia acontecem de verdade (ida e volta, treino)."""
    client, _ = client_with_seed
    conteudo = csv_de(linha(dep="10:30Z", arr="11:15Z"),
                      linha(dep="14:00Z", arr="14:45Z"))

    d = client.post("/flights/import", json={"csv": conteudo, "dry_run": False}).json()

    assert d["criados"] == 2 and d["duplicados"] == 0


# ── Aeronaves ──────────────────────────────────────────────────────────────

def test_aeronave_ausente_e_reportada_e_nao_grava(client_with_seed, db):
    client, _ = client_with_seed
    conteudo = csv_de(linha(matricula="PT-XYZ", modelo="Cessna 172"))

    d = client.post("/flights/import", json={"csv": conteudo, "dry_run": False}).json()

    assert d["aeronaves_ausentes"] == ["PT-XYZ"]
    assert d["criados"] == 0
    assert db.query(Flight).count() == 0


def test_cria_aeronaves_que_faltam_quando_pedido(client_with_seed, db):
    client, _ = client_with_seed
    conteudo = csv_de(linha(matricula="PT-XYZ", modelo="Cessna 172"))

    d = client.post("/flights/import", json={
        "csv": conteudo, "dry_run": False, "criar_aeronaves": True,
    }).json()

    assert d["criados"] == 1 and d["aeronaves_criadas"] == 1
    nova = db.query(Aircraft).filter(Aircraft.registration == "PT-XYZ").one()
    assert nova.model == "Cessna 172"


# ── Formato do arquivo ─────────────────────────────────────────────────────

def test_aceita_virgula_como_separador(client_with_seed):
    """Nem toda planilha salva com ';' — o app exporta assim, outras não."""
    client, _ = client_with_seed
    d = client.post("/flights/import",
                    json={"csv": csv_de(linha(), sep=","), "dry_run": True}).json()
    assert d["validos"] == 1


def test_aceita_arquivo_sem_bom(client_with_seed):
    client, _ = client_with_seed
    d = client.post("/flights/import",
                    json={"csv": csv_de(linha(), bom=False), "dry_run": True}).json()
    assert d["validos"] == 1


def test_voo_que_cruza_a_meia_noite_pousa_no_dia_seguinte(client_with_seed, db):
    """O CSV só traz a hora do pouso; 23:30 → 01:15 só fecha no dia seguinte."""
    client, _ = client_with_seed
    conteudo = csv_de(linha(dep="23:30Z", arr="01:15Z"))

    client.post("/flights/import", json={"csv": conteudo, "dry_run": False})

    voo = db.query(Flight).one()
    assert voo.departure_time == datetime(2026, 6, 10, 23, 30)
    assert voo.arrival_time == datetime(2026, 6, 11, 1, 15)


def test_cabecalho_irreconhecivel_explica_o_que_falta(client_with_seed):
    client, _ = client_with_seed
    d = client.post("/flights/import", json={
        "csv": "foo;bar\r\n1;2\r\n", "dry_run": True,
    }).json()

    assert d["erros"] == 1
    assert "cabeçalho" in d["linhas"][0]["mensagem"]


def test_arquivo_vazio_nao_quebra(client_with_seed):
    client, _ = client_with_seed
    d = client.post("/flights/import", json={"csv": "", "dry_run": True}).json()
    assert d["total"] == 0 and d["validos"] == 0


def test_importacao_recusa_pouso_igual_a_decolagem(client_with_seed):
    """Igualdade não é travessia de meia-noite.

    Com `<=`, uma linha de planilha com os dois horários iguais virava um voo
    de 24 horas importado em silêncio. Agora é erro da linha, e as linhas boas
    do mesmo lote continuam passando.
    """
    client, _ = client_with_seed
    conteudo = csv_de(
        linha(),                                              # ok
        linha(data="11/06/2026", dep="17:35Z", arr="17:35Z"),  # pouso = decolagem
    )

    r = client.post("/flights/import", json={"csv": conteudo, "dry_run": True})

    assert r.status_code == 200
    corpo = r.json()
    assert corpo["validos"] == 1
    assert corpo["erros"] == 1
    ruim = [l for l in corpo["linhas"] if l["status"] == "erro"][0]
    assert "igual" in ruim["mensagem"].lower()
