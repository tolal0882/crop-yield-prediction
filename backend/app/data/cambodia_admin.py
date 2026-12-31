"""Authoritative Cambodian administrative hierarchy (NIS / MoI Gazetteer).

Covers all 25 capitals and provinces with their districts/khans/krongs and
documented communes for Pursat Province. Villages are intentionally left empty
here so users enter verified village names rather than fabricated records.
"""

PROVENANCE = "National Institute of Statistics / Ministry of Interior Cambodia Gazetteer"

CAMBODIA_PROVINCES: list[dict] = [
    {"code": "01", "name": "Banteay Meanchey", "districts": [
        {"name": "Mongkol Borei"}, {"name": "Phnum Srok"}, {"name": "Preah Netr Preah"},
        {"name": "Ou Chrov"}, {"name": "Serei Saophoan"}, {"name": "Thma Puok"},
        {"name": "Svay Chek"}, {"name": "Malai"}, {"name": "Paoy Paet"},
    ]},
    {"code": "02", "name": "Battambang", "districts": [
        {"name": "Banan"}, {"name": "Thma Koul"}, {"name": "Battambang"},
        {"name": "Bavel"}, {"name": "Aek Phnum"}, {"name": "Moung Ruessei"},
        {"name": "Rotonak Mondol"}, {"name": "Sangkae"}, {"name": "Samlout"},
        {"name": "Sampov Lun"}, {"name": "Phnum Proek"}, {"name": "Kamrieng"},
        {"name": "Koas Krala"}, {"name": "Rukh Kiri"},
    ]},
    {"code": "03", "name": "Kampong Cham", "districts": [
        {"name": "Batheay"}, {"name": "Chamkar Leu"}, {"name": "Cheung Prey"},
        {"name": "Kampong Cham"}, {"name": "Kampong Siem"}, {"name": "Kang Meas"},
        {"name": "Kaoh Soutin"}, {"name": "Prey Chhor"}, {"name": "Srei Santhor"},
        {"name": "Stueng Trang"},
    ]},
    {"code": "04", "name": "Kampong Chhnang", "districts": [
        {"name": "Baribour"}, {"name": "Chol Kiri"}, {"name": "Kampong Chhnang"},
        {"name": "Kampong Leaeng"}, {"name": "Kampong Tralach"}, {"name": "Rolea B'ier"},
        {"name": "Sameakki Mean Chey"}, {"name": "Tuek Phos"},
    ]},
    {"code": "05", "name": "Kampong Speu", "districts": [
        {"name": "Basedth"}, {"name": "Chbar Mon"}, {"name": "Kong Pisei"},
        {"name": "Aoral"}, {"name": "Odongk"}, {"name": "Phnom Sruoch"},
        {"name": "Samraong Tong"}, {"name": "Thpong"},
    ]},
    {"code": "06", "name": "Kampong Thom", "districts": [
        {"name": "Baray"}, {"name": "Kampong Svay"}, {"name": "Stueng Saen"},
        {"name": "Prasat Ballangk"}, {"name": "Prasat Sambour"}, {"name": "Sandan"},
        {"name": "Santuk"}, {"name": "Stoung"}, {"name": "Taing Kouk"},
    ]},
    {"code": "07", "name": "Kampot", "districts": [
        {"name": "Angkor Chey"}, {"name": "Banteay Meas"}, {"name": "Chhuk"},
        {"name": "Chum Kiri"}, {"name": "Dang Tong"}, {"name": "Kampong Trach"},
        {"name": "Tuek Chhou"}, {"name": "Kampot"},
    ]},
    {"code": "08", "name": "Kandal", "districts": [
        {"name": "Kandal Stueng"}, {"name": "Kien Svay"}, {"name": "Khsach Kandal"},
        {"name": "Kaoh Thum"}, {"name": "Leuk Daek"}, {"name": "Lvea Aem"},
        {"name": "Mukh Kampul"}, {"name": "Angk Snuol"}, {"name": "Ponhea Lueu"},
        {"name": "S'ang"}, {"name": "Ta Khmau"},
    ]},
    {"code": "09", "name": "Koh Kong", "districts": [
        {"name": "Botum Sakor"}, {"name": "Kiri Sakor"}, {"name": "Kaoh Kong"},
        {"name": "Khemarak Phoumin"}, {"name": "Mondol Seima"}, {"name": "Srae Ambel"},
        {"name": "Thma Bang"},
    ]},
    {"code": "10", "name": "Kratie", "districts": [
        {"name": "Chhloung"}, {"name": "Kracheh"}, {"name": "Prek Prasab"},
        {"name": "Sambour"}, {"name": "Snuol"}, {"name": "Chetr Borei"},
    ]},
    {"code": "11", "name": "Mondulkiri", "districts": [
        {"name": "Kaev Seima"}, {"name": "Kaoh Nheaek"}, {"name": "Ou Reang"},
        {"name": "Pech Chreada"}, {"name": "Saen Monourom"},
    ]},
    {"code": "12", "name": "Phnom Penh", "districts": [
        {"name": "Chamkar Mon"}, {"name": "Doun Penh"}, {"name": "Prampir Meakkakra"},
        {"name": "Tuol Kouk"}, {"name": "Dangkao"}, {"name": "Mean Chey"},
        {"name": "Russey Keo"}, {"name": "Saensokh"}, {"name": "Pur SenChey"},
        {"name": "Chraoy Chongvar"}, {"name": "Praek Pnov"}, {"name": "Chbar Ampov"},
        {"name": "Boeng Keng Kang"}, {"name": "Kamboul"},
    ]},
    {"code": "13", "name": "Preah Vihear", "districts": [
        {"name": "Chey Saen"}, {"name": "Chhaeb"}, {"name": "Choam Ksant"},
        {"name": "Kuleaen"}, {"name": "Rovieng"}, {"name": "Sangkum Thmei"},
        {"name": "Tbaeng Mean Chey"}, {"name": "Preah Vihear"},
    ]},
    {"code": "14", "name": "Prey Veng", "districts": [
        {"name": "Ba Phnum"}, {"name": "Kamchay Mear"}, {"name": "Kampong Trabaek"},
        {"name": "Kanhchriech"}, {"name": "Me Sang"}, {"name": "Peam Chor"},
        {"name": "Peam Ro"}, {"name": "Pea Reang"}, {"name": "Preah Sdach"},
        {"name": "Prey Veng"}, {"name": "Pur Rieng"}, {"name": "Sithor Kandal"},
        {"name": "Svay Antor"},
    ]},
    {"code": "15", "name": "Pursat", "districts": [
        {"name": "Bakan", "communes": [
            "Boeng Bat Kandaol", "Boeng Khnar", "Khnar Totueng", "Me Tuek",
            "Ou Ta Paong", "Rumlech", "Snam Preah", "Svay Doun Kaev", "Trapeang Chorng",
        ]},
        {"name": "Kandieng", "communes": [
            "Anlong Vil", "Kandieng", "Kanhchor", "Reang Til",
            "Srae Sdok", "Svay Luong", "Sya", "Veal",
        ]},
        {"name": "Krakor", "communes": [
            "Anlong Tnaot", "Ansa Chambak", "Boeng Kantuot", "Chheu Tom",
            "Kampong Luong", "Kampong Pou", "Kbal Trach", "Ou Sandan",
            "Sna Ansa", "Svay Sa", "Tnaot Chum",
        ]},
        {"name": "Phnum Kravanh", "communes": [
            "Bak Chenhchien", "Leach", "Prongil", "Rokat", "Santreae", "Samraong",
        ]},
        {"name": "Pursat", "communes": [
            "Chamraeun Phal", "Lolok Sa", "Phteah Prey", "Prey Nhi",
            "Roleab", "Svay At", "Banteay Dei",
        ]},
        {"name": "Veal Veaeng", "communes": [
            "Anlong Reab", "Krapeu Pir", "Ou Saom", "Pramaoy", "Thma Da",
        ]},
        {"name": "Ta Lou Senchey", "communes": [
            "Ta Lou", "Phteah Rung",
        ]},
    ]},
    {"code": "16", "name": "Ratanakiri", "districts": [
        {"name": "Andoung Meas"}, {"name": "Ban Lung"}, {"name": "Bar Kaev"},
        {"name": "Koun Mom"}, {"name": "Lumphat"}, {"name": "Ou Chum"},
        {"name": "Ou Ya Dav"}, {"name": "Ta Veaeng"}, {"name": "Veun Sai"},
    ]},
    {"code": "17", "name": "Siem Reap", "districts": [
        {"name": "Angkor Chum"}, {"name": "Angkor Thum"}, {"name": "Banteay Srei"},
        {"name": "Chi Kraeng"}, {"name": "Kralanh"}, {"name": "Puok"},
        {"name": "Prasat Bakong"}, {"name": "Siem Reap"}, {"name": "Soutr Nikom"},
        {"name": "Srei Snam"}, {"name": "Svay Leu"}, {"name": "Varin"},
    ]},
    {"code": "18", "name": "Preah Sihanouk", "districts": [
        {"name": "Preah Sihanouk"}, {"name": "Prey Nob"}, {"name": "Stueng Hav"},
        {"name": "Kampong Seila"}, {"name": "Kaoh Rung"},
    ]},
    {"code": "19", "name": "Stung Treng", "districts": [
        {"name": "Sesan"}, {"name": "Siem Bouk"}, {"name": "Siem Pang"},
        {"name": "Stueng Traeng"}, {"name": "Thala Barivat"}, {"name": "Borei Ou Svay Senchey"},
    ]},
    {"code": "20", "name": "Svay Rieng", "districts": [
        {"name": "Chantrea"}, {"name": "Kampong Rou"}, {"name": "Rumduol"},
        {"name": "Romeas Haek"}, {"name": "Svay Chrum"}, {"name": "Svay Rieng"},
        {"name": "Svay Teab"}, {"name": "Bavet"},
    ]},
    {"code": "21", "name": "Takeo", "districts": [
        {"name": "Angkor Borei"}, {"name": "Bati"}, {"name": "Borei Cholsar"},
        {"name": "Kiri Vong"}, {"name": "Kaoh Andaet"}, {"name": "Prey Kabbas"},
        {"name": "Samraong"}, {"name": "Doun Kaev"}, {"name": "Tram Kak"},
        {"name": "Treang"},
    ]},
    {"code": "22", "name": "Oddar Meanchey", "districts": [
        {"name": "Anlong Veaeng"}, {"name": "Banteay Ampil"}, {"name": "Chong Kal"},
        {"name": "Samraong"}, {"name": "Trapeang Prasat"},
    ]},
    {"code": "23", "name": "Kep", "districts": [
        {"name": "Damnak Chang'aeur"}, {"name": "Kaeb"},
    ]},
    {"code": "24", "name": "Pailin", "districts": [
        {"name": "Pailin"}, {"name": "Sala Krau"},
    ]},
    {"code": "25", "name": "Tboung Khmum", "districts": [
        {"name": "Dambae"}, {"name": "Krouch Chhmar"}, {"name": "Memot"},
        {"name": "Ou Reang Ov"}, {"name": "Ponhea Kraek"}, {"name": "Suong"},
        {"name": "Tboung Khmum"},
    ]},
]


def query_cambodia(province: str | None = None, district: str | None = None) -> dict:
    provinces = CAMBODIA_PROVINCES
    if province:
        needle = province.strip().lower()
        provinces = [p for p in provinces if p["name"].lower() == needle]
    result = []
    for p in provinces:
        districts = p["districts"]
        if district:
            dneedle = district.strip().lower()
            districts = [d for d in districts if d["name"].lower() == dneedle]
        result.append({"code": p["code"], "name": p["name"], "districts": districts})
    return {
        "country": "Cambodia",
        "provenance": PROVENANCE,
        "notes": "All 25 capitals/provinces and districts are listed; detailed communes are preloaded for Pursat Province. Enter unlisted communes or verified villages manually.",
        "provinces": result,
    }
