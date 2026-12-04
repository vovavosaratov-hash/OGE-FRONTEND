"""Adapt one deterministic variant per subject from the team's OGE generator."""

import base64
import hashlib
import json
import sys
from pathlib import Path
from zipfile import ZipFile, ZipInfo, ZIP_DEFLATED

source, dest = map(Path, sys.argv[1:3])
dest.mkdir(parents=True, exist_ok=True)


def read(path):
    return json.loads((source / path).read_text(encoding="utf-8-sig"))


def encoded(value):
    return json.dumps(value, ensure_ascii=False, sort_keys=True).encode()


def variant(subject):
    math = subject == "MATH"
    images = {}
    if math:
        bank = read("data/banks/bank_math.json")
    else:
        positions = {}
        for row in read("druzhba_project/phys_data.json"):
            positions.setdefault(row["positionId"], row)
        bank = []
        for pos, row in sorted(positions.items()):
            code = f"PHYS-{row['taskId']}"
            paths = []
            for index, image in enumerate(row["image"] or []):
                blob = base64.b64decode(image, validate=True)
                ext = "png" if blob.startswith(b"\x89PNG") else "jpg"
                path = f"resources/{code}-{index}.{ext}"
                images[path] = blob
                paths.append(path)
            bank.append(
                dict(
                    taskId=code,
                    positionId=pos,
                    type=row["typeAns"],
                    text=row["text"],
                    correctKey=[str(row["answer"])],
                    topicId=f"PHYS-{pos}",
                    maxPoints=2 if row["typeAns"] == "extended_answer" else 1,
                    difficulty=row["difficulty"],
                    resources=paths,
                )
            )
    tasks, topics, keys, criteria = [], {}, {}, {}
    for row in sorted(bank, key=lambda item: item["positionId"]):
        code, topic = row["taskId"], row["topicId"]
        paths = []
        for path in row["resources"]:
            if math:
                name = "resources/" + Path(path).name
                images[name] = (source / path).read_bytes()
            else:
                name = path
            paths.append(name)
        essay = row["type"] == "extended_answer"
        topics[topic] = dict(code=topic, title=topic)
        kind = "ESSAY" if essay else "TEXT"
        if not essay:
            key = row["correctKey"]
            keys[code] = {
                "value": list(
                    dict.fromkeys(
                        str(s) for v in key for s in (v, str(v).replace(",", "."))
                    )
                )
            }
        else:
            levels = row.get("criteria") or [
                {
                    "points": 2,
                    "description": "Решение обосновано и получен верный вывод",
                },
                {"points": 1, "description": "Есть верные шаги, но решение неполное"},
                {"points": 0, "description": "Решение отсутствует или неверно"},
            ]
            criteria[code] = {
                "criteria": [dict(code="K1", maxScore=row["maxPoints"], levels=levels)]
            }
        tasks.append(
            dict(
                code=code,
                topicCode=topic,
                maxScore=row["maxPoints"],
                answerType=kind,
                geometry=topic.startswith("MATH-GEO"),
                body=dict(
                    text=row["text"],
                    topicId=topic,
                    difficulty=row["difficulty"],
                    pictures=paths,
                    tables=row.get("tables", []),
                ),
            )
        )
    codes = [t["code"] for t in tasks]
    version = "1.0"
    schema = f"{subject}-OGE-SCHEMA-1.0"
    docs = {
        "passport.json": dict(
            name="КИМ команды ОГЭ " + subject,
            schemaVersion=schema,
            sourceVersion=version,
            subject=subject,
        ),
        "topics.json": list(topics.values()),
        "tree.json": {"topics": list(topics)},
        "tasks.json": tasks,
        "plan.json": {"tasks": codes},
        "variants/team.json": {"code": "TEAM", "taskCodes": codes},
        "prototypes.json": [],
        "keys.json": keys,
        "criteria.json": criteria,
        "materials.json": [{"path": p} for p in images],
    }
    files = {name: encoded(value) for name, value in docs.items()}
    files.update(images)
    files["instruction.md"] = (
        "Выполните задания и отправьте работу на проверку.".encode()
    )
    files["manifest.json"] = encoded(
        dict(
            schemaVersion=schema,
            sourceVersion=version,
            files={
                p: dict(size=len(data), sha256=hashlib.sha256(data).hexdigest())
                for p, data in files.items()
            },
        )
    )
    with ZipFile(dest / f"{subject}.zip", "w") as out:
        for name, data in sorted(files.items()):
            out.writestr(ZipInfo(name), data, compress_type=ZIP_DEFLATED)


for subject in ("MATH", "PHYS"):
    variant(subject)
