from sqlalchemy import ForeignKey, String
from sqlalchemy.orm import Mapped, mapped_column
from app.db import Base


class Room(Base):
    __tablename__ = "stand_rooms"
    name: Mapped[str] = mapped_column(String(40), primary_key=True)
    code: Mapped[str] = mapped_column(String(12))
    announcement: Mapped[str] = mapped_column(String(500), default="")


class Desk(Base):
    __tablename__ = "stand_desks"
    assignment_id: Mapped[str] = mapped_column(ForeignKey("exam_assignments.id"), primary_key=True)
    room: Mapped[str] = mapped_column(ForeignKey("stand_rooms.name"))
    seat: Mapped[int]
    contrast: Mapped[bool] = mapped_column(default=False)
    zoom: Mapped[int] = mapped_column(default=100)
