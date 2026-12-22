"""
Testes do endpoint /flights/

Cobre:
- CRUD básico
- Validações (aeronave/aeroporto inexistente)
- Filtros
- Endpoints do bot: pending-review e mark-reviewed
- Stats e count
"""


# ── CRUD ──────────────────────────────────────────────────────────────────────

def test_criar_voo(client_with_seed, sample_flight_payload):
    client, _ = client_with_seed
    r = client.post("/flights/", json=sample_flight_payload)
    assert r.status_code == 201
    data = r.json()
    assert data["origin_icao"] == "SBPA"
    assert data["destination_icao"] == "SBPF"
    assert data["source"] == "app"
    assert data["needs_review"] is False
    assert "id" in data


def test_criar_voo_com_campos_completos(client_with_seed, sample_flight_payload):
    """role/flight_rules/day_night são gravados e retornados."""
    client, _ = client_with_seed
    payload = {**sample_flight_payload, "role": "SIC", "flight_rules": "IFR", "day_night": "NIGHT"}
    r = client.post("/flights/", json=payload)
    assert r.status_code == 201
    d = r.json()
    assert d["role"] == "SIC" and d["flight_rules"] == "IFR" and d["day_night"] == "NIGHT"


def test_criar_voo_campos_default(client_with_seed, sample_flight_payload):
    """Sem informar, assume PIC/VFR/DAY."""
    client, _ = client_with_seed
    d = client.post("/flights/", json=sample_flight_payload).json()
    assert d["role"] == "PIC" and d["flight_rules"] == "VFR" and d["day_night"] == "DAY"


def test_criar_voo_aeroporto_inexistente_retorna_404(client_with_seed, seed):
    client, seed = client_with_seed
    payload = {
        "date": "2026-06-01T10:00:00Z",
        "origin_icao": "XXXX",
        "destination_icao": "SBPF",
        "aircraft_id": seed["aircraft"].id,
        "departure_time": "2026-06-01T10:30:00Z",
        "arrival_time": "2026-06-01T11:15:00Z",
    }
    assert client.post("/flights/", json=payload).status_code == 404


def test_criar_voo_aeronave_inexistente_retorna_404(client_with_seed):
    client, _ = client_with_seed
    payload = {
        "date": "2026-06-01T10:00:00Z",
        "origin_icao": "SBPA",
        "destination_icao": "SBPF",
        "aircraft_id": 9999,
        "departure_time": "2026-06-01T10:30:00Z",
        "arrival_time": "2026-06-01T11:15:00Z",
    }
    assert client.post("/flights/", json=payload).status_code == 404


def test_criar_voo_icao_invalido_retorna_422(client_with_seed, sample_flight_payload):
    """Códigos inválidos são rejeitados antes da consulta ao banco."""
    client, _ = client_with_seed
    for ruim in ("1234", "XX", "SBBRX", "S1BR"):
        payload = {**sample_flight_payload, "origin_icao": ruim}
        assert client.post("/flights/", json=payload).status_code == 422, f"aceitou ICAO '{ruim}'"


def test_criar_voo_mesmo_aeroporto_permitido(client_with_seed, sample_flight_payload):
    """Voo local (origem == destino) é VÁLIDO — treinamento decola e pousa no mesmo lugar."""
    client, _ = client_with_seed
    payload = {**sample_flight_payload, "destination_icao": sample_flight_payload["origin_icao"]}
    assert client.post("/flights/", json=payload).status_code == 201


def test_criar_voo_pouso_antes_da_decolagem_retorna_400(client_with_seed, sample_flight_payload):
    """Pouso <= decolagem é inválido (voo de meia-noite já chega ajustado pelo cliente)."""
    client, _ = client_with_seed
    payload = {
        **sample_flight_payload,
        "departure_time": "2026-06-01T11:15:00Z",
        "arrival_time":   "2026-06-01T10:30:00Z",
    }
    assert client.post("/flights/", json=payload).status_code == 400


def test_criar_voo_pouso_igual_decolagem_retorna_400(client_with_seed, sample_flight_payload):
    client, _ = client_with_seed
    payload = {
        **sample_flight_payload,
        "departure_time": "2026-06-01T10:30:00Z",
        "arrival_time":   "2026-06-01T10:30:00Z",
    }
    assert client.post("/flights/", json=payload).status_code == 400


def test_buscar_voo_por_id(client_with_seed, sample_flight_payload):
    client, _ = client_with_seed
    flight_id = client.post("/flights/", json=sample_flight_payload).json()["id"]
    r = client.get(f"/flights/{flight_id}")
    assert r.status_code == 200
    assert r.json()["id"] == flight_id


def test_buscar_voo_inexistente_retorna_404(client_with_seed):
    client, _ = client_with_seed
    assert client.get("/flights/9999").status_code == 404


def test_listar_voos(client_with_seed, sample_flight_payload):
    client, _ = client_with_seed
    client.post("/flights/", json=sample_flight_payload)
    r = client.get("/flights/")
    assert r.status_code == 200
    assert len(r.json()) >= 1


def test_atualizar_voo(client_with_seed, sample_flight_payload):
    client, _ = client_with_seed
    flight_id = client.post("/flights/", json=sample_flight_payload).json()["id"]
    r = client.put(f"/flights/{flight_id}", json={**sample_flight_payload, "remarks": "Atualizado"})
    assert r.status_code == 200
    assert r.json()["remarks"] == "Atualizado"


def test_atualizar_voo_inexistente_retorna_404(client_with_seed, sample_flight_payload):
    client, _ = client_with_seed
    assert client.put("/flights/9999", json=sample_flight_payload).status_code == 404


def test_deletar_voo(client_with_seed, sample_flight_payload):
    client, _ = client_with_seed
    flight_id = client.post("/flights/", json=sample_flight_payload).json()["id"]
    assert client.delete(f"/flights/{flight_id}").status_code == 204
    assert client.get(f"/flights/{flight_id}").status_code == 404


def test_deletar_voo_inexistente_retorna_404(client_with_seed):
    client, _ = client_with_seed
    assert client.delete("/flights/9999").status_code == 404


# ── Endpoints do bot Telegram ─────────────────────────────────────────────────

def test_pending_review_vazio(client_with_seed):
    client, _ = client_with_seed
    r = client.get("/flights/pending-review")
    assert r.status_code == 200
    assert r.json() == []


def test_pending_review_retorna_voos_do_bot(client_with_seed, sample_flight_payload):
    """Voo com needs_review=True deve aparecer no pending-review."""
    client, _ = client_with_seed
    payload = {**sample_flight_payload, "source": "telegram", "needs_review": True}
    client.post("/flights/", json=payload)

    r = client.get("/flights/pending-review")
    assert r.status_code == 200
    assert len(r.json()) == 1
    assert r.json()[0]["needs_review"] is True
    assert r.json()[0]["source"] == "telegram"


def test_pending_review_nao_retorna_voos_ja_revisados(client_with_seed, sample_flight_payload):
    client, _ = client_with_seed
    payload = {**sample_flight_payload, "source": "telegram", "needs_review": False}
    client.post("/flights/", json=payload)
    assert client.get("/flights/pending-review").json() == []


def test_mark_reviewed(client_with_seed, sample_flight_payload):
    """Depois de mark-reviewed, needs_review deve ser False e sair do pending-review."""
    client, _ = client_with_seed
    payload = {**sample_flight_payload, "source": "telegram", "needs_review": True}
    flight_id = client.post("/flights/", json=payload).json()["id"]

    r = client.patch(f"/flights/{flight_id}/mark-reviewed")
    assert r.status_code == 200
    assert r.json()["needs_review"] is False

    pending = client.get("/flights/pending-review").json()
    assert all(f["id"] != flight_id for f in pending)


def test_mark_reviewed_inexistente_retorna_404(client_with_seed):
    client, _ = client_with_seed
    assert client.patch("/flights/9999/mark-reviewed").status_code == 404


# ── Stats e count ─────────────────────────────────────────────────────────────

def test_stats_sem_voos(client_with_seed):
    client, _ = client_with_seed
    r = client.get("/flights/stats")
    assert r.status_code == 200
    data = r.json()
    assert data["total_flights"] == 0
    assert data["total_block_hours"] == 0


def test_stats_com_voo(client_with_seed, sample_flight_payload):
    client, _ = client_with_seed
    client.post("/flights/", json=sample_flight_payload)
    data = client.get("/flights/stats").json()
    assert data["total_flights"] == 1
    assert data["total_block_hours"] > 0      # 45 min = 0.75h
    assert data["unique_airports"] == 2
    assert data["unique_aircraft"] == 1
    assert data["unique_routes"] == 1


def test_stats_rota_de_volta_nao_conta_como_rota_nova(client_with_seed, sample_flight_payload):
    """Ida e volta são a MESMA rota.

    É assim que /flights/map-routes agrupa. Se stats contasse por direção, o
    Dashboard anunciaria "2 rotas" e o mapa desenharia uma linha só.
    """
    client, _ = client_with_seed
    ida = dict(sample_flight_payload)
    volta = dict(sample_flight_payload)
    volta["origin_icao"], volta["destination_icao"] = ida["destination_icao"], ida["origin_icao"]

    client.post("/flights/", json=ida)
    client.post("/flights/", json=volta)

    data = client.get("/flights/stats").json()
    assert data["total_flights"] == 2
    assert data["unique_routes"] == 1


def test_voo_local_nao_conta_como_rota_mas_marca_o_aerodromo(client_with_seed, sample_flight_payload):
    """Decolar e pousar no mesmo lugar não liga dois pontos: não é rota.

    O voo continua contando em tudo o mais, e /flights/map-routes ainda o
    devolve, porque é dele que sai o ponto do aeródromo no mapa.
    """
    client, _ = client_with_seed
    local = dict(sample_flight_payload)
    local["destination_icao"] = local["origin_icao"]
    assert client.post("/flights/", json=local).status_code in (200, 201)

    data = client.get("/flights/stats").json()
    assert data["total_flights"] == 1
    assert data["total_block_hours"] > 0
    assert data["unique_airports"] == 1
    assert data["unique_routes"] == 0
    assert len(client.get("/flights/map-routes").json()) == 1

    client.post("/flights/", json=sample_flight_payload)
    assert client.get("/flights/stats").json()["unique_routes"] == 1


def test_stats_sem_voos_traz_rotas_zeradas(client_with_seed):
    client, _ = client_with_seed
    assert client.get("/flights/stats").json()["unique_routes"] == 0


def test_count_retorna_total_e_minutos(client_with_seed, sample_flight_payload):
    client, _ = client_with_seed
    client.post("/flights/", json=sample_flight_payload)
    data = client.get("/flights/count").json()
    assert data["total"] == 1
    assert data["total_minutes"] == 45        # 10:30 → 11:15 = 45 min


# ── Filtros ───────────────────────────────────────────────────────────────────

def test_map_routes_filtra_por_periodo(client_with_seed, sample_flight_payload):
    """map-routes respeita date_from/date_to."""
    client, _ = client_with_seed
    client.post("/flights/", json=sample_flight_payload)  # voo em 2026-06-01
    # Dentro do intervalo → 1 rota
    r = client.get("/flights/map-routes", params={"date_from": "2026-01-01", "date_to": "2026-12-31"})
    assert r.status_code == 200
    assert len(r.json()) == 1
    # Fora do intervalo → vazio
    assert client.get("/flights/map-routes", params={"date_from": "2020-01-01", "date_to": "2020-12-31"}).json() == []


def test_filtro_por_busca_icao(client_with_seed, sample_flight_payload):
    client, _ = client_with_seed
    client.post("/flights/", json=sample_flight_payload)
    r = client.get("/flights/?search=SBPA")
    assert r.status_code == 200
    assert len(r.json()) >= 1


def test_filtro_por_aeronave_id(client_with_seed, sample_flight_payload, seed):
    client, seed = client_with_seed
    client.post("/flights/", json=sample_flight_payload)
    r = client.get(f"/flights/?aircraft_id={seed['aircraft'].id}")
    assert r.status_code == 200
    assert all(f["aircraft_id"] == seed["aircraft"].id for f in r.json())


# ── Limites de entrada (robustez p/ produção) ─────────────────────────────────

def test_listar_voos_limit_absurdo_retorna_422(client_with_seed):
    """`limit` acima do teto é rejeitado (evita DoS com ?limit=99999999)."""
    client, _ = client_with_seed
    assert client.get("/flights/?limit=99999999").status_code == 422
    assert client.get("/flights/?limit=0").status_code == 422
    assert client.get("/flights/?skip=-1").status_code == 422


def test_listar_voos_limit_da_exportacao_ainda_funciona(client_with_seed, sample_flight_payload):
    """O limit=9999 usado pela exportação CSV/PDF continua válido."""
    client, _ = client_with_seed
    client.post("/flights/", json=sample_flight_payload)
    assert client.get("/flights/?limit=9999").status_code == 200


def test_criar_voo_remarks_gigante_retorna_422(client_with_seed, sample_flight_payload):
    """remarks acima de 2000 chars é rejeitado (evita bloat/DoS de payload)."""
    client, _ = client_with_seed
    payload = {**sample_flight_payload, "remarks": "x" * 2001}
    assert client.post("/flights/", json=payload).status_code == 422


def test_indice_composto_owner_date_existe(db):
    """A listagem filtra por dono e ordena por data — precisa do índice composto."""
    from sqlalchemy import inspect
    indexes = inspect(db.bind).get_indexes("flights")
    assert any(ix["column_names"] == ["owner_id", "date"] for ix in indexes), \
        f"índice (owner_id, date) ausente: {[ix['column_names'] for ix in indexes]}"


# ── Portabilidade de dialeto ──────────────────────────────────────────────────

def test_seconds_to_hours_aceita_decimal_do_postgres():
    """Regressão: no Postgres, SUM(EXTRACT(epoch ...)) volta como Decimal, e somar
    isso com as horas anteriores (float) estourava TypeError → 500 no /flights/stats
    (Dashboard em branco). Os testes rodam em SQLite (float), então aqui forçamos o
    tipo que só aparece em produção.
    """
    from decimal import Decimal
    from routers.flights import _seconds_to_hours

    horas = _seconds_to_hours(Decimal("5400"))   # 1h30
    assert horas == 1.5
    assert isinstance(horas, float)
    # O que quebrava: somar com as horas anteriores (float). Agora é float + float.
    assert round(horas + 128.67, 2) == 130.17
    # Caminho vazio (sem voos) continua válido
    assert _seconds_to_hours(None) == 0.0


# ── /flights/timeline (base da retrospectiva) ─────────────────────────────────

def _flight_on(payload, day, dep="10:00", arr="11:30"):
    """Clona o payload base mudando a data/horários (Zulu)."""
    return {**payload,
            "date": f"{day}T00:00:00Z",
            "departure_time": f"{day}T{dep}:00Z",
            "arrival_time": f"{day}T{arr}:00Z"}


def test_timeline_em_ordem_cronologica_com_coordenadas(client_with_seed, sample_flight_payload):
    """A retrospectiva desenha rota a rota: depende da ORDEM e das coordenadas.
    (/map-routes não serve: normaliza o par de ICAOs e descarta a data.)"""
    client, _ = client_with_seed
    for day in ["2026-06-10", "2026-06-01", "2026-06-05"]:   # fora de ordem de proposito
        assert client.post("/flights/", json=_flight_on(sample_flight_payload, day)).status_code == 201

    body = client.get("/flights/timeline").json()
    assert [f["date"][:10] for f in body["flights"]] == ["2026-06-01", "2026-06-05", "2026-06-10"]

    leg = body["flights"][0]
    assert leg["origin"]["icao"] == "SBPA" and leg["destination"]["icao"] == "SBPF"
    assert leg["origin"]["lat"] and leg["origin"]["lng"]       # coordenadas para o mapa
    assert leg["destination"]["lat"] and leg["destination"]["lng"]
    assert leg["minutes"] == 90
    assert leg["nm"] > 0                                       # haversine aplicada
    assert leg["aircraft"]["registration"] == "AT-54"
    assert body["skipped_no_airport"] == 0


def test_timeline_respeita_filtro_de_periodo(client_with_seed, sample_flight_payload):
    client, _ = client_with_seed
    for day in ["2025-12-20", "2026-03-15"]:
        client.post("/flights/", json=_flight_on(sample_flight_payload, day))

    r = client.get("/flights/timeline?date_from=2026-01-01&date_to=2026-12-31")
    assert [f["date"][:10] for f in r.json()["flights"]] == ["2026-03-15"]


def test_timeline_periodo_vazio_nao_quebra(client_with_seed):
    """Período sem voos devolve shape completo (a tela mostra estado amigável)."""
    client, _ = client_with_seed
    body = client.get("/flights/timeline?date_from=1990-01-01&date_to=1990-12-31").json()
    assert body == {"flights": [], "skipped_no_airport": 0}


def test_rotulo_de_mes_em_portugues():
    """Os gráficos são de um app em português; "Jan/26" e "Feb/26" vinham do
    strftime("%b"), que segue o locale do processo (C/POSIX no Render)."""
    from routers.flights import _rotulo_mes_pt

    assert _rotulo_mes_pt("2026-01") == "jan/26"
    assert _rotulo_mes_pt("2026-02") == "fev/26"
    assert _rotulo_mes_pt("2025-05") == "mai/25"
    assert _rotulo_mes_pt("2025-08") == "ago/25"
    assert _rotulo_mes_pt("2025-09") == "set/25"
    assert _rotulo_mes_pt("2025-10") == "out/25"
    assert _rotulo_mes_pt("2025-12") == "dez/25"


def test_detailed_stats_rotula_meses_em_portugues(client_with_seed, sample_flight_payload):
    """O rótulo chega em português pela API, não só na função isolada."""
    client, _ = client_with_seed
    assert client.post("/flights/", json=sample_flight_payload).status_code == 201

    meses = client.get("/flights/detailed-stats").json()["hours_by_month"]
    assert meses, "esperava ao menos um mês"
    for m in meses:
        assert m["label"][:3] in ("jan", "fev", "mar", "abr", "mai", "jun",
                                  "jul", "ago", "set", "out", "nov", "dez"), m["label"]


# ── Duração impossível ────────────────────────────────────────────────────────

def test_recusa_voo_de_24_horas(client_with_seed, sample_flight_payload):
    """O artefato concreto do bug do formulário.

    "Registrar volta" herdava o MESMO horário em decolagem e pouso, e a
    correção de meia-noite (escrita com `<=`) somava um dia. O resultado era um
    voo de exatamente 24:00 que passava pela checagem de ordem, porque o pouso
    ficava mesmo depois da decolagem.
    """
    payload = dict(sample_flight_payload)
    payload["departure_time"] = "2026-12-16T17:35:00Z"
    payload["arrival_time"] = "2026-12-17T17:35:00Z"   # exatamente 24h depois

    r = client_with_seed[0].post("/flights/", json=payload)
    assert r.status_code == 400
    assert "24 horas" in r.json()["detail"]


def test_aceita_voo_longo_porem_possivel(client_with_seed, sample_flight_payload):
    """O teto é 24h de propósito, não um valor "razoável": não pode recusar
    registro legítimo. 23h59 é absurdo na prática, mas é decisão do piloto."""
    payload = dict(sample_flight_payload)
    payload["departure_time"] = "2026-12-16T00:00:00Z"
    payload["arrival_time"] = "2026-12-16T23:59:00Z"

    assert client_with_seed[0].post("/flights/", json=payload).status_code in (200, 201)


def test_recusa_pouso_igual_a_decolagem(client_with_seed, sample_flight_payload):
    payload = dict(sample_flight_payload)
    payload["departure_time"] = "2026-12-16T17:35:00Z"
    payload["arrival_time"] = "2026-12-16T17:35:00Z"

    r = client_with_seed[0].post("/flights/", json=payload)
    assert r.status_code == 400
