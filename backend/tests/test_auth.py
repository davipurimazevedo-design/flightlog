"""
Testes da camada de autenticação/isolamento por usuário.

Habilita a auth (que fica desligada por padrão em dev/testes) via monkeypatch do
módulo `config`, gera JWTs HS256 como o Supabase faria, e verifica:
- 401 sem token
- 403 para conta pending/disabled
- isolamento: cada piloto só vê os próprios voos/aeronaves
- /me retorna o perfil
- /admin exige role=admin
"""
import jwt
import pytest

import config
from datetime import datetime

from models import Flight, Profile

# >= 32 bytes: abaixo disso o PyJWT emite InsecureKeyLengthWarning a cada uso.
SECRET = "test-jwt-secret-com-32-bytes-ou-mais"


@pytest.fixture()
def auth_on(monkeypatch):
    """Liga a auth com um segredo de teste."""
    monkeypatch.setattr(config, "SUPABASE_JWT_SECRET", SECRET)
    monkeypatch.setattr(config, "AUTH_ENABLED", True)
    yield


def token_for(user_id: str, email: str = "x@y.z") -> str:
    return jwt.encode(
        {"sub": user_id, "email": email, "aud": "authenticated"},
        SECRET, algorithm="HS256",
    )


def auth_headers(user_id: str, email: str = "x@y.z") -> dict:
    return {"Authorization": f"Bearer {token_for(user_id, email)}"}


def make_profile(db, user_id, email="x@y.z", role="pilot", status="active"):
    p = Profile(id=user_id, email=email, role=role, status=status)
    db.add(p)
    db.commit()
    return p


# ── Sem token / status ────────────────────────────────────────────────────────

def test_sem_token_retorna_401(auth_on, client):
    assert client.get("/flights/").status_code == 401


def test_conta_pending_retorna_403(auth_on, client, db):
    make_profile(db, "u-pending", status="pending")
    r = client.get("/flights/", headers=auth_headers("u-pending"))
    assert r.status_code == 403


def test_conta_disabled_retorna_403(auth_on, client, db):
    make_profile(db, "u-disabled", status="disabled")
    assert client.get("/flights/", headers=auth_headers("u-disabled")).status_code == 403


# ── Isolamento entre pilotos ──────────────────────────────────────────────────

def test_pilotos_nao_veem_voos_um_do_outro(auth_on, client, db, seed):
    make_profile(db, "piloto-A", email="a@x.z")
    make_profile(db, "piloto-B", email="b@x.z")

    payload = {
        "date": "2026-06-01T10:00:00Z",
        "origin_icao": "SBPA", "destination_icao": "SBPF",
        "aircraft_id": seed["aircraft"].id,
        "departure_time": "2026-06-01T10:30:00Z",
        "arrival_time": "2026-06-01T11:15:00Z",
    }
    # A aeronave do seed não tem dono; para o teste de isolamento de voo,
    # A cria a própria aeronave e um voo com ela.
    ac = client.post("/aircraft/", json={"registration": "PA-AAA", "model": "X", "category": "SEP"},
                     headers=auth_headers("piloto-A")).json()
    payload_a = {**payload, "aircraft_id": ac["id"]}
    r = client.post("/flights/", json=payload_a, headers=auth_headers("piloto-A"))
    assert r.status_code == 201

    # A vê 1 voo; B vê 0
    assert len(client.get("/flights/", headers=auth_headers("piloto-A")).json()) == 1
    assert client.get("/flights/", headers=auth_headers("piloto-B")).json() == []


def test_piloto_nao_usa_aeronave_de_outro(auth_on, client, db):
    make_profile(db, "piloto-A", email="a@x.z")
    make_profile(db, "piloto-B", email="b@x.z")
    ac = client.post("/aircraft/", json={"registration": "PA-BBB", "model": "X", "category": "SEP"},
                     headers=auth_headers("piloto-A")).json()
    # B não enxerga a aeronave de A
    assert client.get("/aircraft/", headers=auth_headers("piloto-B")).json() == []


def test_dois_pilotos_podem_ter_mesma_matricula(auth_on, client, db):
    """A matrícula é única POR DONO — dois pilotos com o mesmo prefixo é permitido."""
    make_profile(db, "piloto-A", email="a@x.z")
    make_profile(db, "piloto-B", email="b@x.z")
    body = {"registration": "AT-54", "model": "X", "category": "MEP"}
    assert client.post("/aircraft/", json=body, headers=auth_headers("piloto-A")).status_code == 201
    assert client.post("/aircraft/", json=body, headers=auth_headers("piloto-B")).status_code == 201
    # Mas o MESMO dono não pode duplicar
    assert client.post("/aircraft/", json=body, headers=auth_headers("piloto-A")).status_code == 400


# ── /me e /admin ──────────────────────────────────────────────────────────────

def test_me_retorna_perfil(auth_on, client, db):
    make_profile(db, "u1", email="me@x.z", role="pilot", status="active")
    r = client.get("/me", headers=auth_headers("u1", "me@x.z"))
    assert r.status_code == 200
    assert r.json()["email"] == "me@x.z"
    assert r.json()["role"] == "pilot"


def test_novo_usuario_nasce_pending(auth_on, client):
    """Sem profile prévio, o primeiro acesso cria como pending."""
    r = client.get("/me", headers=auth_headers("u-novo", "novo@x.z"))
    assert r.status_code == 200
    assert r.json()["status"] == "pending"


def test_novo_usuario_recebe_full_name_do_metadata(auth_on, client):
    """O nome do cadastro (user_metadata.full_name no JWT) vira o full_name do profile."""
    tok = jwt.encode(
        {"sub": "u-nome", "email": "nome@x.z", "aud": "authenticated",
         "user_metadata": {"full_name": "Fulano de Tal"}},
        SECRET, algorithm="HS256",
    )
    r = client.get("/me", headers={"Authorization": f"Bearer {tok}"})
    assert r.status_code == 200
    assert r.json()["full_name"] == "Fulano de Tal"


def test_admin_bloqueia_piloto_comum(auth_on, client, db):
    make_profile(db, "comum", role="pilot", status="active")
    assert client.get("/admin/users", headers=auth_headers("comum")).status_code == 403


def test_prior_hours_soma_no_total(auth_on, client, db):
    """Horas anteriores por ano entram no total_block_hours (soma), mesmo sem voos."""
    p = Profile(id="u-prior", email="p@x.z", role="pilot", status="active",
                prior_hours_by_year={"2019": 10.0, "2020": 2.5})
    db.add(p); db.commit()
    r = client.get("/flights/stats", headers=auth_headers("u-prior"))
    assert r.status_code == 200
    assert r.json()["total_block_hours"] == 12.5
    # A composição vai separada para o Dashboard poder explicar a soma.
    assert r.json()["prior_hours"] == 12.5
    assert r.json()["logged_block_hours"] == 0.0


def test_stats_total_e_a_soma_das_partes(auth_on, client, db, seed):
    """total_block_hours = logged_block_hours + prior_hours, sempre.

    É essa igualdade que o Dashboard mostra ao usuário ("330:55 no total —
    202:15 registradas + 128:40 anteriores"). Se as partes deixarem de fechar
    com o total, a explicação na tela vira mentira.
    """
    p = Profile(id="u-soma", email="s@x.z", role="pilot", status="active",
                prior_hours_by_year={"2019": 100.0})
    db.add(p); db.commit()

    # Dois voos de 2h cada, do mesmo dono.
    for dia in (1, 2):
        db.add(Flight(
            date=datetime(2024, 1, dia),
            origin_icao="SBPA", destination_icao="SBPF",
            aircraft_id=seed["aircraft"].id,
            departure_time=datetime(2024, 1, dia, 10, 0),
            arrival_time=datetime(2024, 1, dia, 12, 0),
            owner_id="u-soma",
        ))
    db.commit()

    d = client.get("/flights/stats", headers=auth_headers("u-soma")).json()
    assert d["logged_block_hours"] == 4.0
    assert d["prior_hours"] == 100.0
    assert d["total_block_hours"] == 104.0
    assert round(d["logged_block_hours"] + d["prior_hours"], 2) == d["total_block_hours"]


def test_detailed_stats_prior_so_em_periodo_que_cobre_o_ano(auth_on, client, db):
    """Baldes anuais de horas anteriores só entram se o período cobrir o ano inteiro."""
    p = Profile(id="u-ds", email="ds@x.z", role="pilot", status="active",
                prior_hours_by_year={"2020": 10.0})
    db.add(p); db.commit()
    h = auth_headers("u-ds")

    # "Tudo" (sem filtro) → soma
    assert client.get("/flights/detailed-stats", headers=h).json()["summary"]["prior_hours"] == 10.0
    # Ano inteiro de 2020 → soma
    r = client.get("/flights/detailed-stats?date_from=2020-01-01&date_to=2020-12-31", headers=h)
    assert r.json()["summary"]["prior_hours"] == 10.0
    # Só um mês de 2020 → NÃO soma (não dá para fatiar balde anual)
    r2 = client.get("/flights/detailed-stats?date_from=2020-03-01&date_to=2020-03-31", headers=h)
    assert r2.json()["summary"]["prior_hours"] == 0.0
    # Ano diferente → não soma
    r3 = client.get("/flights/detailed-stats?date_from=2021-01-01&date_to=2021-12-31", headers=h)
    assert r3.json()["summary"]["prior_hours"] == 0.0


def test_detailed_stats_total_soma_voos_mais_prior(auth_on, client, db, seed):
    """total_hours das Estatísticas = voos registrados + horas anteriores (igual ao Dashboard)."""
    p = Profile(id="u-ds2", email="ds2@x.z", role="pilot", status="active",
                prior_hours_by_year={"2019": 5.0})
    db.add(p); db.commit()
    h = auth_headers("u-ds2")

    ac = client.post("/aircraft/", json={"registration": "PT-DS2", "model": "X", "category": "SEP"},
                     headers=h).json()
    r = client.post("/flights/", json={
        "date": "2026-06-01T00:00:00Z",
        "origin_icao": "SBPA", "destination_icao": "SBPF",
        "aircraft_id": ac["id"],
        "departure_time": "2026-06-01T10:00:00Z",
        "arrival_time": "2026-06-01T12:00:00Z",   # 2h voadas
    }, headers=h)
    assert r.status_code == 201, r.text   # falha alto se o voo não entrar

    s = client.get("/flights/detailed-stats", headers=h).json()["summary"]
    assert s["prior_hours"] == 5.0
    assert s["total_hours"] == 7.0   # 2h voadas + 5h anteriores


def test_atualizar_prior_hours_por_ano_via_me(auth_on, client, db):
    make_profile(db, "u-me", email="me@x.z", status="active")
    r = client.patch("/me", json={"prior_hours_by_year": {"2020": 300, "2021": 50}},
                     headers=auth_headers("u-me"))
    assert r.status_code == 200
    assert r.json()["prior_hours_by_year"] == {"2020": 300.0, "2021": 50.0}
    # sanitiza: descarta ano inválido, horas <= 0
    r2 = client.patch("/me", json={"prior_hours_by_year": {"2022": 10, "abc": 5, "2023": 0, "2024": -3}},
                      headers=auth_headers("u-me"))
    assert r2.json()["prior_hours_by_year"] == {"2022": 10.0}


def test_hours_by_year_junta_registrado_e_anterior(auth_on, client, db, seed):
    p = Profile(id="u-hy", email="hy@x.z", role="pilot", status="active",
                prior_hours_by_year={"2019": 40.0})
    db.add(p); db.commit()
    r = client.get("/flights/hours-by-year", headers=auth_headers("u-hy"))
    assert r.status_code == 200
    data = {row["year"]: row for row in r.json()}
    assert data[2019]["prior"] == 40.0 and data[2019]["logged"] == 0


def test_airports_seed_exige_admin(auth_on, client, db):
    """POST /airports/seed dispara chamadas externas — só admin pode."""
    assert client.post("/airports/seed").status_code == 401  # sem token
    make_profile(db, "comum2", role="pilot", status="active")
    assert client.post("/airports/seed", headers=auth_headers("comum2")).status_code == 403


def test_admin_libera_admin(auth_on, client, db):
    make_profile(db, "chefe", role="admin", status="active")
    r = client.get("/admin/users", headers=auth_headers("chefe"))
    assert r.status_code == 200
    assert any(u["id"] == "chefe" for u in r.json())
