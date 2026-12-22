from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session, joinedload
from sqlalchemy import func
from database import get_db
from models import Flight, Airport, Aircraft, Profile
from schemas import FlightCreate, FlightOut, ImportRequest, Stats
from auth import require_active
from typing import Optional
from datetime import datetime, timedelta
from collections import defaultdict

import importer
import math

router = APIRouter(prefix="/flights", tags=["flights"])


def _scope(q, owner: Profile | None):
    """Filtra a query por dono quando a auth está ativa; sem escopo em dev/desktop."""
    if owner:
        q = q.filter(Flight.owner_id == owner.id)
    return q


def _duration_seconds_expr(db: Session):
    """
    Expressão SQL portável para (arrival_time - departure_time) em segundos.
    SQLite não tem EXTRACT(EPOCH ...) e Postgres não tem strftime('%s', ...),
    então escolhemos a sintaxe conforme o dialeto da conexão atual.
    """
    if db.bind.dialect.name == "postgresql":
        return func.extract("epoch", Flight.arrival_time - Flight.departure_time)
    # SQLite (e compatíveis)
    return func.strftime("%s", Flight.arrival_time) - func.strftime("%s", Flight.departure_time)


def _seconds_to_hours(seconds) -> float:
    """Segundos → horas, SEMPRE float.

    Cuidado de dialeto: no Postgres, SUM(EXTRACT(epoch ...)) devolve Decimal, e
    `Decimal + float` estoura TypeError (500). Como as horas anteriores do perfil
    são float, o float() explícito aqui é o que mantém a conta portável.
    """
    return float(seconds or 0) / 3600


def haversine_nm(orig, dest) -> float:
    """Distância em milhas náuticas entre dois aeroportos (haversine).

    Estava aninhada em get_detailed_stats; subiu para o módulo para o /timeline
    reusar a mesma conta (mesmo raio, mesmo arredondamento).
    """
    R = 3440.065
    lat1, lon1 = math.radians(orig.latitude), math.radians(orig.longitude)
    lat2, lon2 = math.radians(dest.latitude), math.radians(dest.longitude)
    dlat, dlon = lat2 - lat1, lon2 - lon1
    a = math.sin(dlat/2)**2 + math.cos(lat1)*math.cos(lat2)*math.sin(dlon/2)**2
    return R * 2 * math.atan2(math.sqrt(a), math.sqrt(1 - a))


# Nenhuma perna de avião dura 24 horas. O teto existe para pegar um artefato
# concreto: o formulário somava um dia quando o pouso era IGUAL à decolagem, e
# o resultado -- exatamente 24:00 -- passava pela checagem abaixo, porque o
# pouso ficava legitimamente depois da decolagem. A causa foi corrigida no
# formulário; isto é a rede, que vale também para a importação e para o bot.
#
# Escolhido em 24h, e não num valor "razoável" como 12h, de propósito: 24h é
# impossível para qualquer aeronave, então o limite não depende de julgamento e
# não recusa registro legítimo nenhum. (Base local: 82 voos, o mais longo 04:05.)
DURACAO_MAXIMA = timedelta(hours=24)


def _validate_times(payload: FlightCreate):
    """Pouso deve ser depois da decolagem. Voos que cruzam meia-noite chegam aqui
    com o arrival_time já no dia seguinte (frontend e bot fazem esse ajuste)."""
    if payload.arrival_time <= payload.departure_time:
        raise HTTPException(
            status_code=400,
            detail="O horário de pouso deve ser depois do horário de decolagem.",
        )
    if payload.arrival_time - payload.departure_time >= DURACAO_MAXIMA:
        raise HTTPException(
            status_code=400,
            detail=(
                "Duração de 24 horas ou mais. Confira os horários: "
                "pouso igual à decolagem costuma ser a causa."
            ),
        )


def _apply_filters(q, search, aircraft_id, date_from, date_to):
    """Aplica filtros comuns de busca à query."""
    if search:
        s = search.upper().strip()
        q = q.filter(
            (Flight.origin_icao.ilike(f"%{s}%")) |
            (Flight.destination_icao.ilike(f"%{s}%"))
        )
    if aircraft_id:
        q = q.filter(Flight.aircraft_id == aircraft_id)
    if date_from:
        q = q.filter(Flight.date >= date_from)
    if date_to:
        q = q.filter(Flight.date <= date_to)
    return q


@router.get("/", response_model=list[FlightOut])
def list_flights(
    # Teto em `limit` evita queries absurdas (?limit=99999999). 10000 acomoda a
    # exportação CSV/PDF do Logbook (que pede limit=9999) sem virar vetor de DoS.
    skip: int = Query(0, ge=0),
    limit: int = Query(20, ge=1, le=10000),
    search: Optional[str] = None,
    aircraft_id: Optional[int] = None,
    date_from: Optional[datetime] = None,
    date_to: Optional[datetime] = None,
    sort_by: Optional[str] = "date",
    sort_dir: Optional[str] = "desc",
    db: Session = Depends(get_db),
    owner: Profile | None = Depends(require_active),
):
    # joinedload evita N+1: sem ele, serializar cada FlightOut (que exige `aircraft`)
    # dispararia uma query extra por voo — até 10000 no export.
    q = _scope(db.query(Flight).options(joinedload(Flight.aircraft)), owner)
    q = _apply_filters(q, search, aircraft_id, date_from, date_to)

    # Ordenação
    sort_col = {
        "date": Flight.date,
        "origin": Flight.origin_icao,
        "destination": Flight.destination_icao,
        "departure": Flight.departure_time,
        "arrival": Flight.arrival_time,
    }.get(sort_by, Flight.date)

    # Ordenação primária + decolagem descendente como critério de desempate
    if sort_dir == "asc":
        q = q.order_by(sort_col.asc(), Flight.departure_time.desc())
    else:
        q = q.order_by(sort_col.desc(), Flight.departure_time.desc())

    return q.offset(skip).limit(limit).all()


@router.get("/count")
def count_flights(
    search: Optional[str] = None,
    aircraft_id: Optional[int] = None,
    date_from: Optional[datetime] = None,
    date_to: Optional[datetime] = None,
    db: Session = Depends(get_db),
    owner: Profile | None = Depends(require_active),
):
    """Retorna total de voos e soma de minutos — usa COUNT/SUM no banco, sem carregar registros."""
    base_q = _scope(db.query(Flight), owner)
    base_q = _apply_filters(base_q, search, aircraft_id, date_from, date_to)

    # Total de voos via COUNT direto no banco
    total = base_q.with_entities(func.count(Flight.id)).scalar()

    # Soma dos segundos de voo via SUM no banco, convertido para minutos
    seconds_sum = base_q.with_entities(
        func.sum(_duration_seconds_expr(db))
    ).scalar() or 0

    total_minutes = round(float(seconds_sum or 0) / 60)   # float(): Decimal no Postgres
    return {"total": total, "total_minutes": total_minutes}


@router.get("/stats", response_model=Stats)
def get_stats(db: Session = Depends(get_db), owner: Profile | None = Depends(require_active)):
    """Estatísticas gerais — usa SQL aggregates, sem carregar voos na memória."""
    total_flights = _scope(db.query(func.count(Flight.id)), owner).scalar() or 0

    # Horas de logbooks anteriores (arrasto, por ano) — somam ao total da carreira.
    prior_hours = sum((owner.prior_hours_by_year or {}).values()) if owner else 0

    if total_flights == 0:
        return Stats(
            total_flights=0,
            total_block_hours=round(float(prior_hours), 2),
            logged_block_hours=0.0,
            prior_hours=round(float(prior_hours), 2),
            unique_airports=0,
            unique_aircraft=0,
            unique_routes=0,
        )

    # Horas totais via SUM no banco + horas anteriores
    seconds = _scope(db.query(func.sum(_duration_seconds_expr(db))), owner).scalar() or 0
    logged_block_hours = _seconds_to_hours(seconds)
    total_block_hours = round(logged_block_hours + float(prior_hours), 2)

    # Aeroportos únicos (origens + destinos)
    origins = {r[0] for r in _scope(db.query(func.distinct(Flight.origin_icao)), owner).all()}
    dests   = {r[0] for r in _scope(db.query(func.distinct(Flight.destination_icao)), owner).all()}
    unique_airports = len(origins | dests)

    # Aeronaves únicas
    unique_aircraft = _scope(db.query(func.count(func.distinct(Flight.aircraft_id))), owner).scalar() or 0

    # Rotas únicas, sem direção — ida e volta são a mesma rota. É assim que
    # /flights/map-routes agrupa; contar por direção faria o Dashboard anunciar
    # um número e o mapa desenhar outro.
    #
    # Voo local (origem == destino) não conta: não liga dois pontos. O mapa
    # aplica a mesma regra em frontend/src/lib/rotas.js.
    pares = _scope(
        db.query(func.distinct(Flight.origin_icao), Flight.destination_icao), owner
    ).all()
    unique_routes = len({tuple(sorted(par)) for par in pares if par[0] != par[1]})

    return Stats(
        total_flights=total_flights,
        total_block_hours=total_block_hours,
        logged_block_hours=round(logged_block_hours, 2),
        prior_hours=round(float(prior_hours), 2),
        unique_airports=unique_airports,
        unique_aircraft=unique_aircraft,
        unique_routes=unique_routes,
    )


@router.get("/hours-by-year")
def hours_by_year(db: Session = Depends(get_db), owner: Profile | None = Depends(require_active)):
    """Horas por ano da carreira: voos registrados (logged) + horas anteriores (prior)."""
    rows = _scope(
        db.query(Flight.date, Flight.departure_time, Flight.arrival_time), owner
    ).limit(10000).all()

    logged = defaultdict(float)
    for r in rows:
        logged[r.date.year] += (r.arrival_time - r.departure_time).total_seconds() / 3600

    prior = (owner.prior_hours_by_year or {}) if owner else {}
    years = set(logged) | {int(y) for y in prior if str(y).isdigit()}

    result = []
    for y in sorted(years):
        lg = round(logged.get(y, 0), 1)
        pr = round(float(prior.get(str(y), 0)), 1)
        result.append({"year": y, "logged": lg, "prior": pr, "total": round(lg + pr, 1)})
    return result


# Abreviacoes de mes em portugues. Tabela explicita de proposito: strftime("%b")
# depende do locale do processo, e o container do Render roda em C/POSIX, onde
# sai "Jan/26", "Feb/26" num app inteiro em portugues. Fixar aqui torna o
# rotulo independente de como o servidor foi configurado.
_MESES_PT = ("jan", "fev", "mar", "abr", "mai", "jun",
             "jul", "ago", "set", "out", "nov", "dez")


def _rotulo_mes_pt(ano_mes: str) -> str:
    """'2026-01' -> 'jan/26'."""
    ano, mes = ano_mes.split("-")
    return f"{_MESES_PT[int(mes) - 1]}/{ano[2:]}"


# Teto de barras no gráfico de horas por mês. Acima disso a série vira uma
# parede de traços ilegível, e faz mais sentido mostrar só os meses voados.
MAX_MESES_NO_GRAFICO = 36


def _meses_entre(inicio: datetime, fim: datetime) -> list[str]:
    """['2026-01', '2026-02', ...] de ponta a ponta, inclusive os vazios."""
    meses = []
    ano, mes = inicio.year, inicio.month
    while (ano, mes) <= (fim.year, fim.month):
        meses.append(f"{ano:04d}-{mes:02d}")
        mes += 1
        if mes == 13:
            ano, mes = ano + 1, 1
    return meses


def _prior_hours_in_range(owner: Profile | None, date_from: Optional[str], date_to: Optional[str]) -> float:
    """Horas anteriores (baldes ANUAIS, sem data) que cabem INTEIRAS no período.

    Um ano só entra se o filtro cobrir 01/01 a 31/12 dele — não dá para fatiar um
    balde anual em meses, então períodos parciais não somam nada. Sem filtro
    ("Tudo") entram todas, casando com o total do Dashboard (/flights/stats).
    """
    prior = (owner.prior_hours_by_year or {}) if owner else {}
    if not prior:
        return 0.0
    start = datetime.fromisoformat(date_from) if date_from else None
    end = datetime.fromisoformat(date_to) if date_to else None

    total = 0.0
    for year, hours in prior.items():
        if not str(year).isdigit():
            continue
        y = int(year)
        if start and start > datetime(y, 1, 1):
            continue
        if end and end < datetime(y, 12, 31):
            continue
        total += float(hours or 0)
    return round(total, 2)


@router.get("/detailed-stats")
def get_detailed_stats(
    date_from: Optional[str] = None,
    date_to: Optional[str] = None,
    db: Session = Depends(get_db),
    owner: Profile | None = Depends(require_active),
):
    """Estatísticas detalhadas para a página de análise, com filtro de período."""
    q = _scope(db.query(Flight), owner)
    if date_from:
        q = q.filter(Flight.date >= datetime.fromisoformat(date_from))
    if date_to:
        q = q.filter(Flight.date <= datetime.fromisoformat(date_to))

    # Horas de logbooks anteriores aplicáveis ao período (ver helper).
    prior_hours = _prior_hours_in_range(owner, date_from, date_to)

    # Cap defensivo: análise carrega os voos em memória — 5000 cobre décadas de carreira
    flights = q.order_by(Flight.date).limit(5000).all()

    if not flights:
        return {
            "summary": {
                "total_flights": 0,
                "total_hours": prior_hours,
                "prior_hours": prior_hours,
                "longest_flight": None,
                "top_route": None,
            },
            "hours_by_month": [],
            "top_airports": [],
            "hours_by_aircraft": [],
        }

    # -- horas de bloco por voo --
    def block_raw(f): return (f.arrival_time - f.departure_time).total_seconds() / 3600
    def block(f): return round(block_raw(f), 2)

    # -- Summary --
    all_hours = [block(f) for f in flights]
    # Soma SEM arredondar por voo: arredondar antes de somar acumula erro (~3 min em
    # 82 voos) e faz o total divergir do /flights/stats, que soma os segundos direto.
    total_hours = round(sum(block_raw(f) for f in flights), 2)

    longest = max(flights, key=block)
    longest_flight = {
        "route": f"{longest.origin_icao} → {longest.destination_icao}",
        "hours": block(longest),
        "date": longest.date.strftime("%d/%m/%Y"),
    }

    route_counts = defaultdict(int)
    for f in flights:
        route_counts[f"{f.origin_icao} → {f.destination_icao}"] += 1
    top_route_name = max(route_counts, key=route_counts.get)
    top_route = {"route": top_route_name, "count": route_counts[top_route_name]}

    # -- Horas por mês --
    month_hours = defaultdict(float)
    for f, h in zip(flights, all_hours):
        key = f.date.strftime("%Y-%m")
        month_hours[key] = round(month_hours[key] + h, 2)
    """
    Mês sem voo aparece zerado, não some.

    Antes a lista saía de um dicionário só com os meses que tinham voo, então
    março simplesmente não existia no eixo -- e o gráfico mentia duas vezes: o
    ano parecia ter 11 meses, e a média era calculada sobre 11 em vez de 12,
    inflando o resultado de quem tirou um mês de folga.

    O intervalo vem do filtro quando há um; sem filtro, do primeiro ao último
    voo. Assim "Ano atual" dá sempre 12 barras.
    """
    primeiro = datetime.fromisoformat(date_from) if date_from else flights[0].date
    ultimo = datetime.fromisoformat(date_to) if date_to else flights[-1].date
    meses = _meses_entre(primeiro, ultimo) if primeiro <= ultimo else []

    if not meses or len(meses) > MAX_MESES_NO_GRAFICO:
        meses = sorted(month_hours)

    hours_by_month = [
        {"month": k, "label": _rotulo_mes_pt(k), "hours": month_hours.get(k, 0.0)}
        for k in meses
    ]

    # -- Top aeroportos (pousos = destinos de cada voo) --
    airport_counts = defaultdict(int)
    for f in flights:
        airport_counts[f.destination_icao] += 1
    top_airports = [
        {"icao": k, "count": v}
        for k, v in sorted(airport_counts.items(), key=lambda x: x[1], reverse=True)[:8]
    ]

    # -- Total de milhas náuticas --
    icao_set = {f.origin_icao for f in flights} | {f.destination_icao for f in flights}
    airport_map_nm = {
        ap.icao: ap for ap in db.query(Airport).filter(Airport.icao.in_(icao_set)).all()
    }

    total_nm = 0
    for f in flights:
        orig = airport_map_nm.get(f.origin_icao)
        dest = airport_map_nm.get(f.destination_icao)
        if orig and dest and orig.latitude and dest.latitude:
            total_nm += haversine_nm(orig, dest)
    total_nm = round(total_nm)

    # -- Horas por aeronave (carrega todos de uma vez, sem N+1) --
    ac_ids = {f.aircraft_id for f in flights}
    aircraft_map = {
        ac.id: ac for ac in db.query(Aircraft).filter(Aircraft.id.in_(ac_ids)).all()
    }
    aircraft_hours = defaultdict(float)
    aircraft_names = {}
    for f, h in zip(flights, all_hours):
        ac = aircraft_map.get(f.aircraft_id)
        if ac:
            aircraft_hours[ac.registration] = round(aircraft_hours[ac.registration] + h, 2)
            aircraft_names[ac.registration] = ac.model
    hours_by_aircraft = [
        {"registration": k, "model": aircraft_names[k], "hours": v}
        for k, v in sorted(aircraft_hours.items(), key=lambda x: x[1], reverse=True)
    ]

    return {
        "summary": {
            "total_flights": len(flights),
            # Total da carreira no período: voos registrados + horas anteriores.
            "total_hours": round(total_hours + prior_hours, 2),
            "prior_hours": prior_hours,
            "total_nm": total_nm,
            "longest_flight": longest_flight,
            "top_route": top_route,
        },
        "hours_by_month": hours_by_month,
        "top_airports": top_airports,
        "hours_by_aircraft": hours_by_aircraft,
    }


@router.get("/map-routes")
def get_map_routes(
    date_from: Optional[str] = None,
    date_to: Optional[str] = None,
    db: Session = Depends(get_db),
    owner: Profile | None = Depends(require_active),
):
    """Rotas únicas (com coordenadas, aeronaves e horas) para o mapa, filtrável por período.

    Voos locais (origem == destino) vêm junto: o mapa precisa deles para marcar
    o aeródromo. Quem conta ou desenha rotas os descarta (frontend/src/lib/rotas.js).
    """
    q = _scope(db.query(Flight), owner)
    if date_from:
        q = q.filter(Flight.date >= datetime.fromisoformat(date_from))
    if date_to:
        q = q.filter(Flight.date <= datetime.fromisoformat(date_to))
    flights = q.limit(5000).all()
    if not flights:
        return []

    # Pré-carrega aeroportos e aeronaves sem N+1
    icao_set = {f.origin_icao for f in flights} | {f.destination_icao for f in flights}
    airport_map = {
        ap.icao: ap for ap in db.query(Airport).filter(Airport.icao.in_(icao_set)).all()
    }
    ac_ids = {f.aircraft_id for f in flights}
    aircraft_map = {
        ac.id: ac for ac in db.query(Aircraft).filter(Aircraft.id.in_(ac_ids)).all()
    }

    routes = {}
    for f in flights:
        # Chave normalizada: independente do sentido (menor ICAO sempre primeiro)
        pair = sorted([f.origin_icao, f.destination_icao])
        norm_key = f"{pair[0]}-{pair[1]}"

        if norm_key not in routes:
            ap1 = airport_map.get(pair[0])
            ap2 = airport_map.get(pair[1])
            if not (ap1 and ap2):
                continue
            routes[norm_key] = {
                "origin":      {"icao": ap1.icao, "name": ap1.name, "lat": ap1.latitude, "lng": ap1.longitude},
                "destination": {"icao": ap2.icao, "name": ap2.name, "lat": ap2.latitude, "lng": ap2.longitude},
                "directions":  {},   # dados por sentido
            }

        if norm_key not in routes:
            continue

        # Acumula por sentido (ex: "SBCC→SBBR")
        dir_key = f"{f.origin_icao}→{f.destination_icao}"
        if dir_key not in routes[norm_key]["directions"]:
            routes[norm_key]["directions"][dir_key] = {
                "origin_icao":      f.origin_icao,
                "destination_icao": f.destination_icao,
                "count":            0,
                "total_minutes":    0,
                "aircraft":         set(),
            }
        d = routes[norm_key]["directions"][dir_key]
        d["count"] += 1
        d["total_minutes"] += round(
            (f.arrival_time - f.departure_time).total_seconds() / 60
        )
        ac = aircraft_map.get(f.aircraft_id)
        if ac:
            d["aircraft"].add(ac.registration)

    # Converte para lista serializável
    result = []
    for r in routes.values():
        directions = []
        for dk, dv in sorted(r["directions"].items()):
            directions.append({**dv, "aircraft": sorted(dv["aircraft"])})
        total_count   = sum(d["count"] for d in directions)
        total_minutes = sum(d["total_minutes"] for d in directions)
        result.append({
            **r,
            "directions":    directions,
            "count":         total_count,
            "total_minutes": total_minutes,
        })
    return result


@router.get("/timeline")
def get_flights_timeline(
    date_from: Optional[str] = None,
    date_to: Optional[str] = None,
    db: Session = Depends(get_db),
    owner: Profile | None = Depends(require_active),
):
    """Voos do período em ORDEM CRONOLÓGICA, com coordenadas — base da retrospectiva.

    Diferente de /map-routes, que normaliza o par de ICAOs (SBBR→SBCC e SBCC→SBBR
    colapsam na mesma entrada) e descarta a data: aqui cada voo é uma perna, na ordem
    em que foi voada, para a animação desenhar rota a rota.
    """
    q = _scope(db.query(Flight), owner)
    if date_from:
        q = q.filter(Flight.date >= datetime.fromisoformat(date_from))
    if date_to:
        q = q.filter(Flight.date <= datetime.fromisoformat(date_to))
    flights = q.order_by(Flight.date.asc(), Flight.departure_time.asc()).limit(5000).all()
    if not flights:
        return {"flights": [], "skipped_no_airport": 0}

    # Pré-carrega aeroportos e aeronaves sem N+1 (mesmo padrão de /map-routes)
    icao_set = {f.origin_icao for f in flights} | {f.destination_icao for f in flights}
    airport_map = {
        ap.icao: ap for ap in db.query(Airport).filter(Airport.icao.in_(icao_set)).all()
    }
    ac_ids = {f.aircraft_id for f in flights}
    aircraft_map = {
        ac.id: ac for ac in db.query(Aircraft).filter(Aircraft.id.in_(ac_ids)).all()
    }

    legs, skipped = [], 0
    for f in flights:
        orig = airport_map.get(f.origin_icao)
        dest = airport_map.get(f.destination_icao)
        if not (orig and dest):
            # Aeroporto fora da tabela (import legado): não dá para desenhar no mapa.
            # Contamos para a tela poder avisar, em vez de sumir com o voo em silêncio.
            skipped += 1
            continue
        ac = aircraft_map.get(f.aircraft_id)
        legs.append({
            "id": f.id,
            "date": f.date.isoformat(),
            "departure_time": f.departure_time.isoformat(),
            "arrival_time": f.arrival_time.isoformat(),
            "minutes": round((f.arrival_time - f.departure_time).total_seconds() / 60),
            "nm": round(haversine_nm(orig, dest)),
            "origin": {"icao": orig.icao, "name": orig.name,
                       "lat": orig.latitude, "lng": orig.longitude},
            "destination": {"icao": dest.icao, "name": dest.name,
                            "lat": dest.latitude, "lng": dest.longitude},
            "aircraft": ({"registration": ac.registration, "model": ac.model} if ac else None),
        })

    return {"flights": legs, "skipped_no_airport": skipped}


@router.get("/pending-review", response_model=list[FlightOut])
def get_pending_review(db: Session = Depends(get_db), owner: Profile | None = Depends(require_active)):
    """Voos registrados via bot que aguardam revisão do usuário."""
    q = _scope(db.query(Flight), owner).filter(Flight.needs_review == True)
    return q.order_by(Flight.created_at.desc()).limit(100).all()


@router.patch("/{flight_id}/mark-reviewed", response_model=FlightOut)
def mark_reviewed(flight_id: int, db: Session = Depends(get_db), owner: Profile | None = Depends(require_active)):
    """Marca um voo como revisado (needs_review=False)."""
    flight = _scope(db.query(Flight), owner).filter(Flight.id == flight_id).first()
    if not flight:
        raise HTTPException(status_code=404, detail="Flight not found")
    flight.needs_review = False
    db.commit()
    db.refresh(flight)
    return flight


@router.get("/{flight_id}", response_model=FlightOut)
def get_flight(flight_id: int, db: Session = Depends(get_db), owner: Profile | None = Depends(require_active)):
    flight = _scope(db.query(Flight), owner).filter(Flight.id == flight_id).first()
    if not flight:
        raise HTTPException(status_code=404, detail="Flight not found")
    return flight


def _validate_refs(payload: FlightCreate, db: Session, owner: Profile | None):
    """Aeroportos são compartilhados; aeronave precisa pertencer ao dono (quando há auth)."""
    if not db.query(Airport).filter(Airport.icao == payload.origin_icao).first():
        raise HTTPException(status_code=404, detail=f"Airport {payload.origin_icao} not found")
    if not db.query(Airport).filter(Airport.icao == payload.destination_icao).first():
        raise HTTPException(status_code=404, detail=f"Airport {payload.destination_icao} not found")
    ac_q = db.query(Aircraft).filter(Aircraft.id == payload.aircraft_id)
    if owner:
        ac_q = ac_q.filter(Aircraft.owner_id == owner.id)
    if not ac_q.first():
        raise HTTPException(status_code=404, detail="Aircraft not found")


@router.post("/", response_model=FlightOut, status_code=201)
def create_flight(payload: FlightCreate, db: Session = Depends(get_db), owner: Profile | None = Depends(require_active)):
    _validate_times(payload)
    _validate_refs(payload, db, owner)
    flight = Flight(**payload.model_dump(), owner_id=owner.id if owner else None)
    db.add(flight)
    db.commit()
    db.refresh(flight)
    return flight


@router.put("/{flight_id}", response_model=FlightOut)
def update_flight(flight_id: int, payload: FlightCreate, db: Session = Depends(get_db), owner: Profile | None = Depends(require_active)):
    flight = _scope(db.query(Flight), owner).filter(Flight.id == flight_id).first()
    if not flight:
        raise HTTPException(status_code=404, detail="Flight not found")
    _validate_times(payload)
    _validate_refs(payload, db, owner)
    for key, value in payload.model_dump().items():
        setattr(flight, key, value)
    db.commit()
    db.refresh(flight)
    return flight


@router.delete("/{flight_id}", status_code=204)
def delete_flight(flight_id: int, db: Session = Depends(get_db), owner: Profile | None = Depends(require_active)):
    flight = _scope(db.query(Flight), owner).filter(Flight.id == flight_id).first()
    if not flight:
        raise HTTPException(status_code=404, detail="Flight not found")
    db.delete(flight)
    db.commit()


@router.post("/import")
def import_flights(
    payload: ImportRequest,
    db: Session = Depends(get_db),
    owner: Profile | None = Depends(require_active),
):
    """Importa voos do CSV que o proprio Logbook exporta.

    Roda em simulacao por padrao (dry_run=True): devolve o veredito de cada
    linha para a tela montar a previa, sem gravar nada. A tela chama de novo
    com dry_run=False para confirmar.

    Uma linha ruim nao aborta o lote: cada uma e avaliada por conta propria.
    """
    aeronaves_q = db.query(Aircraft)
    if owner:
        aeronaves_q = aeronaves_q.filter(Aircraft.owner_id == owner.id)
    por_matricula = {a.registration.strip().upper(): a.id for a in aeronaves_q.all()}

    # Chaves de duplicata dos voos que ja existem (mesma data, rota e horarios).
    existentes = {
        importer._chave_duplicata(f.date, f.origin_icao, f.destination_icao,
                                  f.departure_time, f.arrival_time)
        for f in _scope(
            db.query(Flight.date, Flight.origin_icao, Flight.destination_icao,
                     Flight.departure_time, Flight.arrival_time),
            owner,
        ).all()
    }

    icaos = {r[0] for r in db.query(Airport.icao).all()}

    resultado = importer.ler_csv(payload.csv, por_matricula, existentes, icaos)

    # Aeronaves do arquivo que ainda nao existem. Em simulacao so informamos;
    # a tela mostra a lista para o usuario decidir se quer cria-las.
    ausentes = resultado.aeronaves_ausentes

    if payload.dry_run:
        return _resposta_import(resultado, ausentes, criara=payload.criar_aeronaves)

    if ausentes and not payload.criar_aeronaves:
        # Sem aeronave nao da para gravar o voo (aircraft_id e obrigatorio).
        for linha in resultado.linhas:
            if linha.status == importer.STATUS_OK and linha.dados["aircraft_id"] is None:
                linha.status = importer.STATUS_ERRO
                linha.mensagem = (
                    f"aeronave {linha.dados['registration']} nao cadastrada "
                    "(marque a opcao de cadastrar as que faltam)"
                )
        return _resposta_import(resultado, ausentes, criara=False)

    criadas = 0
    if payload.criar_aeronaves and ausentes:
        # Modelo: o primeiro que aparecer no arquivo para aquela matricula.
        modelo_por_matricula = {}
        for linha in resultado.linhas:
            if linha.status == importer.STATUS_OK and linha.dados["aircraft_id"] is None:
                mat = linha.dados["registration"]
                modelo_por_matricula.setdefault(mat, linha.dados["model"])

        for matricula in ausentes:
            nova = Aircraft(
                registration=matricula,
                model=modelo_por_matricula.get(matricula) or "Desconhecido",
                owner_id=owner.id if owner else None,
            )
            db.add(nova)
            db.flush()           # precisa do id antes de criar os voos
            por_matricula[matricula] = nova.id
            criadas += 1

    criados = 0
    for linha in resultado.linhas:
        if linha.status != importer.STATUS_OK:
            continue
        d = linha.dados
        aeronave_id = d["aircraft_id"] or por_matricula.get(d["registration"])
        if aeronave_id is None:
            linha.status = importer.STATUS_ERRO
            linha.mensagem = f"aeronave {d['registration']} nao cadastrada"
            continue
        db.add(Flight(
            date=d["date"],
            origin_icao=d["origin_icao"],
            destination_icao=d["destination_icao"],
            aircraft_id=aeronave_id,
            departure_time=d["departure_time"],
            arrival_time=d["arrival_time"],
            source="import",
            owner_id=owner.id if owner else None,
        ))
        criados += 1

    db.commit()
    resultado.criados = criados
    resultado.aeronaves_criadas = criadas
    return _resposta_import(resultado, [], criara=payload.criar_aeronaves)


def _resposta_import(resultado, ausentes, criara: bool) -> dict:
    """Formato unico de resposta, para a previa e a confirmacao."""
    return {
        "total": len(resultado.linhas),
        "validos": resultado.validos,
        "duplicados": resultado.duplicados,
        "erros": resultado.erros,
        "criados": resultado.criados,
        "aeronaves_criadas": resultado.aeronaves_criadas,
        "aeronaves_ausentes": ausentes,
        "criara_aeronaves": criara,
        "linhas": [
            {
                "linha": l.linha,
                "status": l.status,
                "mensagem": l.mensagem,
                "voo": None if not l.dados else {
                    "date": l.dados["date"].strftime("%d/%m/%Y"),
                    "origin_icao": l.dados["origin_icao"],
                    "destination_icao": l.dados["destination_icao"],
                    "registration": l.dados["registration"],
                    "departure_time": l.dados["departure_time"].strftime("%H:%M"),
                    "arrival_time": l.dados["arrival_time"].strftime("%H:%M"),
                },
            }
            for l in resultado.linhas
        ],
    }
