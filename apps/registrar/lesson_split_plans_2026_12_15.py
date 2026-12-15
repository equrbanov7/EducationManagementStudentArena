"""MR-001698: ``split_shared_lessons_20261126 --plan …`` — 935 BM və 935 BM ing «İxtisasyönümlü xarici dil-2».

Hər jurnalı iki müəllim paralel keçir (eyni gün və saat, ayrı otaqlar), amma dərslərin çoxu bir müəllimin adına BİR
dərs kimi yazılıb. Yarıların siyahısını və dərslərin 15 sentyabrdan paralel keçirildiyini müəllim müraciətdə təsdiqləyib;
siyahılar jurnaldakı artıq ayrı yazılmış dərslərin xanaları ilə üst-üstə düşür. Burada YALNIZ qeydiyyat id-ləri var.
"""

from __future__ import annotations

import uuid


def _confirmed(first_teacher: int, first: str, second_teacher: int, second: str) -> dict:
    return {
        first_teacher: frozenset(uuid.UUID(value) for value in first.split()),
        second_teacher: frozenset(uuid.UUID(value) for value in second.split()),
    }


PLANS = {
    "bm": {
        "offering": "bde3ea2e-2cf4-4733-8dff-0547350b8776",  # 935 BM
        "sections": ((8361, 1, 14), (8373, 2, 14)),
        "confirmed": _confirmed(
            8361,
            """
            146770a1-3b2c-4ba8-b0bc-b407b153bd2c
            10d8d26f-1d6e-4cb8-9127-d8a396e2e9e2
            cd35f359-bfb9-402f-a837-9a09fbe57ec0
            ed6ff463-da10-4506-bae7-df20d58569e5
            5343b218-1003-4782-a808-fe6457483707
            82a6907f-b2d2-4eb1-8495-ed4836683d0b
            226ec85c-036e-404b-ab54-87a1eab5e40b
            3f3d9c02-1251-4cdd-ac4c-0bc2322aef27
            e90affc0-67d5-4a30-bf05-474ef51ed13e
            c530fbe5-b06e-40b7-a390-3eda48feaafe
            b657ad7b-a96d-478f-aafc-a810a0dc365f
            07aa072d-bb72-4f66-b4ac-245fd6c687c0
            cb356d1c-3775-428f-83d0-79f8730e6bee
            1be10bbc-db43-47dc-9f53-533bf8352776
            """,
            8373,
            """
            cde425b2-8be9-4a1b-8065-b736b7b0162a
            8d75d109-519e-4d0f-9eb2-62a7f456b814
            93960ef9-f791-48ce-ab84-14eb2613b2a6
            a2d02d4e-742c-4afc-8587-61367166f806
            dc9b8ec9-2598-4284-90ed-416a1f419ab4
            cb21d9a7-61df-4603-a018-d6e10f09607e
            54648432-4a88-4814-b5ce-188e7f20929e
            d1e4758d-edd7-42e8-86a5-1635f0418681
            9b363222-bedf-4292-b422-4d952c7c590e
            b8383702-1fa2-4dc3-a52a-12a69468fca9
            9ebd4a5e-79a0-4d09-87bd-7ff51f74db5f
            7d27eb94-78d8-434a-94bb-85082938cdf2
            55d174c0-f324-44bf-8757-008c765e8486
            91842db5-97aa-4907-b1c6-a17448fcccc2
            """,
        ),
        "reason": "MR-001698: 935 BM — paralel dərslər iki seminar alt qrupuna bölündü",
    },
    "bming": {
        "offering": "9b213b20-2f8a-459d-ad20-841bfebdbcaf",  # 935 BM ing
        "sections": ((8361, 1, 12), (8227, 2, 11)),
        "confirmed": _confirmed(
            8361,
            """
            a60acb85-9f1d-4a7f-8bb1-c5fe96aeb4d5
            b5fdf9f9-24ce-4616-8d4d-fd09fa3ec8bb
            a8588ecd-ad4a-453b-a24f-b4d59c86ae61
            d8850b51-499a-4f89-a305-96a2534a7015
            9388b4eb-a419-4da6-ac35-b0b084da78c6
            61e918fa-6aa3-4f59-88c6-9c93c8ce645f
            f15219cc-8b4d-4067-b7e8-b1c4adebcab6
            71e17427-00a0-425c-a0fe-97af83e90675
            33466801-2752-47dc-ae3a-be0d234f5ec3
            02283d19-846a-43f3-b955-baa91a1d557f
            ec2345dc-9003-479f-8029-b9f9fca13f76
            0c436c5b-d56a-4349-b693-fe15c3836017
            """,
            8227,
            """
            7cd14a05-75f6-4384-9e3c-04917f0e2774
            39096e8f-5ae3-4efc-9bc9-3ba26ec0462d
            cd5e01ac-6ad8-4bb9-a5bb-1ce023cf171e
            a373a855-498f-4140-a61e-08d2ee39e2b7
            157cc9df-7884-438f-9178-f666343bc3a8
            6234d0aa-a517-4e53-a87a-de8e2252ed99
            4c374b10-b79a-4608-849e-bc41f3688f38
            bf3b5074-774c-4140-a1e5-39746d4b66b1
            6879372e-626f-4aa2-814f-1e00499cf2b7
            25c71747-14a2-475e-8fc4-b78e5d362193
            beb35a44-5e10-4db8-8cdb-1bf4acad529e
            """,
        ),
        "reason": "MR-001698: 935 BM ing — paralel dərslər iki seminar alt qrupuna bölündü",
    },
}

__all__ = ["PLANS"]
