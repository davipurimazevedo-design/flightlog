"""Importa o catálogo AIXM completo publicado pelo AISWEB."""

import argparse
import re
from datetime import datetime, timezone
from pathlib import Path
from xml.etree import ElementTree as ET
from zipfile import ZipFile

import config  # Carrega o .env antes de database selecionar o banco.
from database import SessionLocal
from models import Airport
from schemas import AIRPORT_CODE


NS = {
    "a": "http://www.aixm.aero/schema/5.1",
    "g": "http://www.opengis.net/gml/3.2",
    "m": "http://www.aixm.aero/schema/5.1/message",
}


def read_catalog(path: Path) -> dict[str, dict]:
    catalog = {}
    priorities = {}
    now = datetime.now(timezone.utc).isoformat(timespec="seconds")[:19]
    with ZipFile(path) as archive, archive.open("BL_.xml") as source:
        events = ET.iterparse(source, events=("start", "end"))
        _, root = next(events)
        for event, member in events:
            if event != "end" or member.tag != f"{{{NS['m']}}}hasMember":
                continue
            for airport in member.findall("a:AirportHeliport/a:timeSlice/a:AirportHeliportTimeSlice", NS):
                if airport.findtext("a:interpretation", namespaces=NS) != "BASELINE":
                    continue
                period = "g:validTime/g:TimePeriod"
                begin = airport.findtext(f"{period}/g:beginPosition", "", NS)
                end = airport.findtext(f"{period}/g:endPosition", "", NS)
                if (begin and begin > now) or (end and end <= now):
                    continue
                icao = airport.findtext("a:locationIndicatorICAO", "", NS).strip()
                code = (icao or airport.findtext("a:designator", "", NS)).strip().upper()
                name = airport.findtext("a:name", "", NS).strip()
                point = airport.find("a:ARP/a:ElevatedPoint", NS)
                if not AIRPORT_CODE.fullmatch(code) or not name or point is None:
                    continue
                if point.get("srsName") != "urn:ogc:def:crs:EPSG::4326":
                    continue
                latitude, longitude = map(float, point.findtext("g:pos", "", NS).split())
                if not (-90 <= latitude <= 90 and -180 <= longitude <= 180):
                    raise ValueError(f"Coordenadas inválidas para {code}")
                iata = airport.findtext("a:designatorIATA", "", NS).strip()
                data = dict(
                    name=name,
                    city=airport.findtext("a:servedCity/a:City/a:name", "", NS).strip() or None,
                    country="Brazil",
                    latitude=latitude,
                    longitude=longitude,
                    iata=iata if re.fullmatch(r"[A-Z]{3}", iata) else None,
                )
                priority = (bool(icao), begin)
                if code in priorities and priority < priorities[code]:
                    continue
                if priority == priorities.get(code) and catalog[code] != data:
                    raise ValueError(f"Registros conflitantes para {code}")
                priorities[code] = priority
                catalog[code] = data
            root.remove(member)
    if not catalog:
        raise ValueError("O pacote não contém aeródromos válidos")
    return catalog


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("archive", type=Path, help="ZIP Completo da emenda vigente")
    parser.add_argument("--apply", action="store_true", help="Grava no banco configurado")
    args = parser.parse_args()
    catalog = read_catalog(args.archive)
    if not args.apply:
        print(f"{len(catalog)} aeródromos válidos. Simulação sem acesso ao banco.")
        return

    with SessionLocal.begin() as db:
        existing = {airport.icao: airport for airport in db.query(Airport)}
        for code, data in catalog.items():
            airport = existing.get(code)
            if airport is None:
                db.add(Airport(icao=code, **data))
                continue
            for field, value in data.items():
                if value is not None:
                    setattr(airport, field, value)
    print(f"{len(catalog)} aeródromos sincronizados")


if __name__ == "__main__":
    main()
