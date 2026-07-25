import os

from .db import Database


def main() -> None:
    database = Database(os.getenv("DATABASE_PATH", "/var/lib/xiaoya-api/xiaoya.db"))
    database.initialize()
    database.cleanup(int(os.getenv("RETENTION_DAYS", "30")))


if __name__ == "__main__":
    main()
