"""Busca de aeródromos: ordem por relevância e ruído de plataformas.

A checagem de 19/12/2026 relatou duas coisas: digitar "bras" não sugeria
Brasília, e buscar o ICAO de um aeródromo trazia plataformas marítimas
(P-07, P-19) logo abaixo do resultado certo. Estes testes fixam o
comportamento esperado para que não volte.
"""
from models import Airport


def _aeroporto(db, icao, nome, cidade):
    ap = Airport(
        icao=icao, iata=None, name=nome, city=cidade, country="BR",
        latitude=-15.0, longitude=-47.0,
    )
    db.add(ap)
    db.commit()
    return ap


def test_busca_por_cidade_acha_o_aerodromo(client_with_seed, db):
    client, _ = client_with_seed
    _aeroporto(db, "SBBR", "Presidente Juscelino Kubitschek", "Brasília")

    r = client.get("/airports/search", params={"q": "bras"})

    assert r.status_code == 200
    assert [a["icao"] for a in r.json()] == ["SBBR"]


def test_icao_exato_vem_antes_do_resto(client_with_seed, db):
    client, _ = client_with_seed
    # Dois registros casam com "SBPA": o próprio e outro que o cita no nome.
    _aeroporto(db, "SBXX", "Campo auxiliar de SBPA", "Canoas")

    r = client.get("/airports/search", params={"q": "SBPA"})

    assert r.json()[0]["icao"] == "SBPA"


def test_plataformas_nao_seguem_o_aerodromo_exato(client_with_seed, db):
    client, _ = client_with_seed
    # Nome contém "SBPA" só para entrar no mesmo resultado da busca.
    _aeroporto(db, "SIP7", "P-07 (apoio SBPA)", "Bacia de Campos")
    _aeroporto(db, "SIP9", "P-19 (apoio SBPA)", "Bacia de Campos")

    icaos = [a["icao"] for a in client.get("/airports/search", params={"q": "SBPA"}).json()]

    assert icaos == ["SBPA"]


def test_plataforma_continua_encontravel_pelo_proprio_nome(client_with_seed, db):
    """O filtro tira o ruído de uma busca por aeródromo, não apaga a plataforma:
    quem voa offshore ainda precisa achá-la."""
    client, _ = client_with_seed
    _aeroporto(db, "SIP7", "P-07", "Bacia de Campos")

    icaos = [a["icao"] for a in client.get("/airports/search", params={"q": "P-07"}).json()]

    assert "SIP7" in icaos


class TestAeroportosUsados:
    """GET /airports/used — o que alimenta "Campo Grande → Brasília" no logbook."""

    def test_sem_voos_devolve_lista_vazia(self, client_with_seed):
        client, _ = client_with_seed
        assert client.get("/airports/used").json() == []

    def test_traz_os_aerodromos_dos_voos_com_a_cidade(self, client_with_seed, seed):
        client, _ = client_with_seed
        client.post("/flights/", json={
            "date": "2026-06-10",
            "origin_icao": "SBPA",
            "destination_icao": "SBPF",
            "aircraft_id": seed["aircraft"].id,
            "departure_time": "2026-06-10T12:00:00",
            "arrival_time": "2026-06-10T13:30:00",
        })

        corpo = client.get("/airports/used").json()

        assert [a["icao"] for a in corpo] == ["SBPA", "SBPF"]
        assert corpo[0]["city"] == "Porto Alegre"

    def test_nao_traz_aerodromo_que_nao_foi_voado(self, client_with_seed, seed, db):
        """O cache local tem aeródromos do Brasil inteiro; a lista é só a do piloto."""
        client, _ = client_with_seed
        _aeroporto(db, "SBBR", "Presidente Juscelino Kubitschek", "Brasília")
        client.post("/flights/", json={
            "date": "2026-06-10",
            "origin_icao": "SBPA",
            "destination_icao": "SBPF",
            "aircraft_id": seed["aircraft"].id,
            "departure_time": "2026-06-10T12:00:00",
            "arrival_time": "2026-06-10T13:30:00",
        })

        icaos = [a["icao"] for a in client.get("/airports/used").json()]

        assert "SBBR" not in icaos

    def test_cada_aerodromo_vem_uma_vez_so(self, client_with_seed, seed):
        """Ida e volta no mesmo par não duplicam a linha."""
        client, _ = client_with_seed
        for origem, destino in [("SBPA", "SBPF"), ("SBPF", "SBPA")]:
            client.post("/flights/", json={
                "date": "2026-06-10",
                "origin_icao": origem,
                "destination_icao": destino,
                "aircraft_id": seed["aircraft"].id,
                "departure_time": "2026-06-10T12:00:00",
                "arrival_time": "2026-06-10T13:30:00",
            })

        icaos = [a["icao"] for a in client.get("/airports/used").json()]

        assert icaos == ["SBPA", "SBPF"]

    def test_rota_used_nao_e_confundida_com_um_icao(self, client_with_seed):
        """/used é declarada antes de /{icao}; invertida, "used" viraria um código."""
        client, _ = client_with_seed
        assert isinstance(client.get("/airports/used").json(), list)


class TestHorasPorMes:
    """O gráfico de horas por mês não pode esconder os meses parados."""

    @staticmethod
    def _voo(c, seed, data, dep, arr):
        r = c.post('/flights/', json={
            'date': f'{data}T{dep}:00Z',
            'origin_icao': seed['origin'].icao,
            'destination_icao': seed['destination'].icao,
            'aircraft_id': seed['aircraft'].id,
            'departure_time': f'{data}T{dep}:00Z',
            'arrival_time': f'{data}T{arr}:00Z',
            'role': 'PIC', 'flight_rules': 'VFR', 'day_night': 'DAY',
        })
        assert r.status_code in (200, 201), r.text

    @staticmethod
    def _meses(c):
        r = c.get('/flights/detailed-stats',
                  params={'date_from': '2026-01-01', 'date_to': '2026-12-31'})
        assert r.status_code == 200, r.text
        return r.json()['hours_by_month']

    def test_mes_sem_voo_vem_zerado_e_nao_some(self, client_with_seed):
        c, seed = client_with_seed
        # Voos em janeiro e março; fevereiro ficou parado.
        self._voo(c, seed, '2026-01-10', '12:00', '14:00')
        self._voo(c, seed, '2026-03-10', '12:00', '13:00')

        meses = self._meses(c)
        # Doze barras, não duas: o ano tem doze meses mesmo quando se voa em dois.
        assert len(meses) == 12
        assert [m['month'] for m in meses][:3] == ['2026-01', '2026-02', '2026-03']
        assert meses[1]['hours'] == 0.0

    def test_zerar_os_meses_vazios_nao_mexe_no_total(self, client_with_seed):
        c, seed = client_with_seed
        self._voo(c, seed, '2026-01-10', '12:00', '14:00')
        self._voo(c, seed, '2026-03-10', '12:00', '13:00')
        assert round(sum(m['hours'] for m in self._meses(c)), 2) == 3.0

    def test_a_media_passa_a_dividir_por_doze(self, client_with_seed):
        # Era este o erro: 3h em dois meses davam média 1:30 (÷2). Com os doze
        # meses na série a média é 0:15 (÷12), que é a verdade do ano.
        c, seed = client_with_seed
        self._voo(c, seed, '2026-01-10', '12:00', '14:00')
        self._voo(c, seed, '2026-03-10', '12:00', '13:00')
        meses = self._meses(c)
        assert round(sum(m['hours'] for m in meses) / len(meses), 3) == 0.25
