# -*- coding: utf-8 -*-
"""
Monta um banco de DEMONSTRAÇÃO para as capturas de tela da landing.

Nenhum dado real de piloto entra aqui. Os aeródromos vêm da tabela de
referência (dado público: coordenadas e nomes da ANAC), mas as aeronaves, as
matrículas e TODOS os voos são inventados para esta finalidade. A landing é
pública, e o logbook de alguém não é material de divulgação.

Para refazer as imagens de frontend/public/landing/:

    cd backend
    python seed_demo.py logbook.db /tmp/demo.db
    DATABASE_URL="sqlite:////tmp/demo.db" python -m uvicorn main:app --port 8000

Depois abra o app num viewport de 375x812 e capture /, /logbook e /map.
Espere o mapa terminar de carregar os tiles -- ele leva uns 20s na primeira
vez e, sem eles, sai um retângulo vazio com pontinhos.
"""
import sqlite3, shutil, os, sys
from datetime import datetime, timedelta
from pathlib import Path

ORIGEM = Path(sys.argv[1])      # logbook.db, só para copiar os aeródromos
DESTINO = Path(sys.argv[2])
if DESTINO.exists():
    DESTINO.unlink()

sys.path.insert(0, os.getcwd())
os.environ['DATABASE_URL'] = f'sqlite:///{DESTINO.as_posix()}'
from database import Base, engine          # noqa: E402
import models                              # noqa: E402  (registra as tabelas)
Base.metadata.create_all(bind=engine)

dst = sqlite3.connect(DESTINO)
src = sqlite3.connect(ORIGEM)
src.text_factory = lambda b: b.decode('utf-8', 'replace')

ICAOS = ['SBSP','SBKP','SBPA','SBFL','SBGR','SBBR','SBCF','SBCT','SBLO','SBNF','SBUL','SBGO']
for icao in ICAOS:
    r = src.execute('select icao,iata,name,city,country,latitude,longitude from airports where icao=?', (icao,)).fetchone()
    dst.execute('insert into airports values (?,?,?,?,?,?,?)', r)

AERONAVES = [
    (1, 'PR-MAB', 'Cessna 172S Skyhawk', 'SEP'),
    (2, 'PT-VLK', 'Piper PA-28 Archer',  'SEP'),
    (3, 'PS-EAV', 'Diamond DA40 NG',     'SEP'),
]
for i, reg, modelo, cat in AERONAVES:
    dst.execute('insert into aircraft (id,registration,model,category,owner_id,created_at) values (?,?,?,?,NULL,?)',
                (i, reg, modelo, cat, datetime(2026, 1, 5).isoformat()))

# (data, origem, destino, aeronave, decolagem, pouso, função, regra, dia/noite)
VOOS = [
    ('2026-01-11','SBSP','SBKP',1,'13:20','14:05','PIC','VFR','DAY'),
    ('2026-01-11','SBKP','SBSP',1,'16:40','17:25','PIC','VFR','DAY'),
    ('2026-02-07','SBSP','SBCT',2,'12:10','14:00','PIC','IFR','DAY'),
    ('2026-02-08','SBCT','SBFL',2,'15:30','16:35','PIC','VFR','DAY'),
    ('2026-02-08','SBFL','SBSP',2,'21:10','23:05','PIC','IFR','NIGHT'),
    ('2026-03-14','SBSP','SBLO',1,'11:45','13:50','PIC','VFR','DAY'),
    ('2026-03-15','SBLO','SBSP',1,'18:20','20:25','PIC','IFR','MIXED'),
    ('2026-04-04','SBKP','SBBR',3,'10:00','12:40','PIC','IFR','DAY'),
    ('2026-04-06','SBBR','SBGO',3,'14:15','15:00','PIC','VFR','DAY'),
    ('2026-04-06','SBGO','SBUL',3,'17:05','18:10','PIC','VFR','DAY'),
    ('2026-04-07','SBUL','SBKP',3,'13:30','15:35','PIC','IFR','DAY'),
    ('2026-05-09','SBSP','SBCF',2,'09:50','11:55','PIC','IFR','DAY'),
    ('2026-05-10','SBCF','SBSP',2,'19:40','21:45','PIC','IFR','NIGHT'),
    ('2026-06-13','SBSP','SBNF',1,'13:05','14:55','PIC','VFR','DAY'),
    ('2026-06-14','SBNF','SBPA',1,'12:30','14:10','PIC','VFR','DAY'),
    ('2026-06-15','SBPA','SBCT',1,'16:00','17:50','PIC','IFR','DAY'),
    ('2026-06-15','SBCT','SBSP',1,'19:20','21:10','PIC','IFR','NIGHT'),
    ('2026-07-18','SBGR','SBBR',3,'08:40','11:05','SIC','IFR','DAY'),
    ('2026-07-19','SBBR','SBGR',3,'15:25','17:50','SIC','IFR','DAY'),
    ('2026-08-22','SBSP','SBKP',2,'14:10','14:55','PIC','VFR','DAY'),
    ('2026-09-05','SBKP','SBFL',1,'10:30','12:25','PIC','VFR','DAY'),
    ('2026-09-06','SBFL','SBKP',1,'17:15','19:10','PIC','IFR','MIXED'),
    ('2026-10-17','SBSP','SBCT',3,'11:00','12:45','PIC','IFR','DAY'),
    ('2026-10-18','SBCT','SBPA',3,'13:40','15:20','PIC','VFR','DAY'),
    ('2026-10-19','SBPA','SBSP',3,'20:05','22:30','PIC','IFR','NIGHT'),
    ('2026-11-14','SBSP','SBCF',2,'09:15','11:20','PIC','IFR','DAY'),
    ('2026-11-16','SBCF','SBBR','3','13:50','15:25','PIC','IFR','DAY'),
    ('2026-11-17','SBBR','SBSP',3,'16:30','19:15','PIC','IFR','MIXED'),
    ('2026-12-05','SBSP','SBNF',1,'12:40','14:30','PIC','VFR','DAY'),
    ('2026-12-06','SBNF','SBSP',1,'18:50','20:40','PIC','IFR','NIGHT'),
]
for n, (d, o, dest, ac, dep, arr, papel, regra, dn) in enumerate(VOOS, start=1):
    data = datetime.fromisoformat(d)
    saida = datetime.fromisoformat(f'{d}T{dep}:00')
    chegada = datetime.fromisoformat(f'{d}T{arr}:00')
    if chegada <= saida:
        chegada += timedelta(days=1)
    dst.execute(
        'insert into flights (id,date,origin_icao,destination_icao,aircraft_id,departure_time,'
        'arrival_time,airborne_time,role,flight_rules,day_night,remarks,source,needs_review,'
        'owner_id,created_at) values (?,?,?,?,?,?,?,NULL,?,?,?,NULL,"app",0,NULL,?)',
        (n, data.isoformat(), o, dest, int(ac), saida.isoformat(), chegada.isoformat(),
         papel, regra, dn, data.isoformat()))

dst.commit()
total = sum((datetime.fromisoformat(f'{d}T{a}:00') - datetime.fromisoformat(f'{d}T{p}:00')).seconds
            for d, _, _, _, p, a, *_ in VOOS) / 3600
print(f'{len(VOOS)} voos de demonstracao, {total:.1f} h, {len(ICAOS)} aerodromos')
