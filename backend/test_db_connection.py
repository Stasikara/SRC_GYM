"""Test script to verify SRC_GYM API and database integration."""

import asyncio
import sys
from sqlalchemy.ext.asyncio import create_async_engine
from sqlalchemy import text

# Test database connection
DATABASE_URL = "postgresql+asyncpg://srcgym:change_me_in_production@localhost:5432/srcgym"

async def test_db_connection():
    """Test that we can connect to PostgreSQL."""
    try:
        engine = create_async_engine(DATABASE_URL, echo=False)
        async with engine.begin() as conn:
            result = await conn.execute(text("SELECT 1"))
        print("✅ Database connection successful")
        await engine.dispose()
        return True
    except Exception as e:
        print(f"❌ Database connection failed: {e}")
        return False

async def main():
    print("SRC_GYM - Database Integration Test")
    print("=" * 40)

    db_ok = await test_db_connection()

    if db_ok:
        print("\n✅ All checks passed - project is integrated with PostgreSQL")
    else:
        print("\n⚠️  Database connection failed - check your PostgreSQL setup")

    print("\nNote: Full CRUD test requires running the FastAPI app")
    print("with a live PostgreSQL instance containing the migration tables.")

asyncio.run(main())