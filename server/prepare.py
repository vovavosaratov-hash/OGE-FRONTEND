"""Seed the local presentation stand. Re-running preserves attempts and results."""

import asyncio
import hashlib
from datetime import timedelta
from pathlib import Path

from sqlalchemy import select

from app.models.room import Room, Desk
from app.db import SessionLocal, utcnow
from app.kim import import_archive
from app.models.content import (
    Exam,
    ExamAssignment,
    ExamVariant,
    ExamVariantTask,
    KimPackageVersion,
    ScoringRuleVersion,
    TaskVersion,
)
from scripts.seed import DEMO_USERS, seed_users


async def main():
    DEMO_USERS["organizer"] = "ORGANIZER"
    async with SessionLocal() as db:
        users = await seed_users(db)
        room = await db.get(Room, "А-101")
        if not room:
            room = Room(name="А-101", code="410101", announcement="")
            db.add(room)
            await db.flush()
        for subject in ("MATH", "PHYS"):
            payload = (Path(__file__).parent / "kits" / f"{subject}.zip").read_bytes()
            checksum = hashlib.sha256(payload).hexdigest()
            package = await db.scalar(
                select(KimPackageVersion).where(KimPackageVersion.checksum == checksum)
            )
            if not package:
                result = await import_archive(db, payload, users["content"].id)
                package = await db.get(KimPackageVersion, result["packageVersionId"])
            tasks = (
                await db.scalars(
                    select(TaskVersion).where(TaskVersion.package_version_id == package.id)
                )
            ).all()
            variant = await db.scalar(
                select(ExamVariant)
                .join(ExamVariantTask)
                .where(ExamVariantTask.task_version_id == tasks[0].id)
            )
            exam = await db.scalar(select(Exam).where(Exam.variant_id == variant.id))
            if not exam:
                now = utcnow()
                maximum = sum(t.max_score for t in tasks)
                rule = ScoringRuleVersion(
                    subject=subject,
                    version=1,
                    effective_from=now,
                    thresholds={"3": 8, "4": 15, "5": 22}
                    if subject == "MATH"
                    else {"3": 8, "4": 15, "5": 21},
                    max_primary=maximum,
                    geometry_min=2 if subject == "MATH" else 0,
                    discrepancy_threshold=1,
                )
                db.add(rule)
                await db.flush()
                exam = Exam(
                    variant_id=variant.id,
                    scoring_rule_id=rule.id,
                    opens_at=now,
                    closes_at=now + timedelta(days=365),
                    duration_seconds=14100,
                    status="SCHEDULED",
                )
                db.add(exam)
                await db.flush()
                db.add(ExamAssignment(exam_id=exam.id, student_id=users["student"].id))
            await db.flush()
            assignment = await db.scalar(
                select(ExamAssignment).where(
                    ExamAssignment.exam_id == exam.id,
                    ExamAssignment.student_id == users["student"].id,
                )
            )
            if assignment and not await db.get(Desk, assignment.id):
                db.add(Desk(assignment_id=assignment.id, room=room.name, seat=1))
            await db.commit()


if __name__ == "__main__":
    asyncio.run(main())
