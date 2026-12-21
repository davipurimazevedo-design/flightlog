import re
from pydantic import BaseModel, Field, field_validator
from datetime import datetime
from typing import Optional

AIRPORT_CODE = re.compile(r"[A-Z]{2}[A-Z0-9]{2}")


class AircraftCreate(BaseModel):
    registration: str = Field(min_length=1, max_length=20)
    model: str = Field(min_length=1, max_length=60)
    category: str = "SEP"

    @field_validator("registration", "model")
    @classmethod
    def not_blank(cls, v: str) -> str:
        v = v.strip()
        if not v:
            raise ValueError("não pode ser vazio")
        return v


class AircraftOut(AircraftCreate):
    id: int
    created_at: datetime

    model_config = {"from_attributes": True}


class AirportOut(BaseModel):
    icao: str
    iata: Optional[str]
    name: str
    city: Optional[str]
    country: Optional[str]
    latitude: float
    longitude: float

    model_config = {"from_attributes": True}


class AirportCity(BaseModel):
    """Só o necessário para escrever "Campo Grande → Brasília" numa lista.

    O logbook mostra dezenas de voos por tela e precisa do nome da cidade de
    cada ponta. Mandar o AirportOut inteiro (coordenadas, IATA, país) seria
    carregar o triplo de bytes para usar um campo.
    """
    icao: str
    city: Optional[str]
    name: str

    model_config = {"from_attributes": True}


class FlightCreate(BaseModel):
    date: datetime
    origin_icao: str
    destination_icao: str
    aircraft_id: int
    departure_time: datetime
    arrival_time: datetime
    remarks: Optional[str] = Field(default=None, max_length=2000)
    role: Optional[str] = "PIC"            # PIC | SIC | Dual | Solo
    flight_rules: Optional[str] = "VFR"    # VFR | IFR
    day_night: Optional[str] = "DAY"       # DAY | NIGHT
    source: Optional[str] = "app"
    needs_review: Optional[bool] = False

    # NOTA: origem == destino é PERMITIDO de propósito — voo local (treinamento,
    # tráfego) decola e pousa no mesmo aeródromo. O logbook do Davi tem vários.
    @field_validator("origin_icao", "destination_icao")
    @classmethod
    def upper_icao(cls, v: str) -> str:
        v = v.strip().upper()
        if not AIRPORT_CODE.fullmatch(v):
            raise ValueError("Código deve ter duas letras seguidas de duas letras ou números (ex: SBBR, SJ7B)")
        return v



class FlightOut(BaseModel):
    id: int
    date: datetime
    origin_icao: str
    destination_icao: str
    aircraft_id: int
    departure_time: datetime
    arrival_time: datetime
    remarks: Optional[str]
    role: Optional[str]
    flight_rules: Optional[str]
    day_night: Optional[str]
    source: str
    needs_review: bool
    created_at: datetime
    aircraft: AircraftOut

    model_config = {"from_attributes": True}


class Stats(BaseModel):
    total_flights: int
    # Total da carreira = horas registradas no app + horas de logbooks anteriores.
    # Os dois componentes vão junto para o Dashboard poder explicar a soma: sem
    # isso, o total divergia do Logbook (que só conta o registrado) sem aviso.
    total_block_hours: float
    logged_block_hours: float
    prior_hours: float
    unique_airports: int
    unique_aircraft: int
    # Pares origem-destino distintos, SEM direção: SBBR->SBCG e SBCG->SBBR são
    # a mesma rota. É o número que o cartão do mapa mostra ("49 rotas"), e é a
    # mesma contagem que /flights/map-routes agrupa — se contasse por direção,
    # o Dashboard diria um número e o mapa desenharia outro.
    unique_routes: int


class ImportRequest(BaseModel):
    """Pedido de importação de voos a partir do CSV exportado pelo Logbook."""

    # O conteúdo do arquivo vai como texto: o limite evita que alguém mande um
    # arquivo de centenas de MB e ocupe a memória do processo inteiro.
    csv: str = Field(max_length=2_000_000)

    # Padrão é simulação: a tela mostra a prévia antes de qualquer gravação.
    dry_run: bool = True

    # Cadastra as aeronaves do arquivo que ainda não existem. Desligado por
    # padrão — criar registro sem o usuário pedir é efeito colateral.
    criar_aeronaves: bool = False
