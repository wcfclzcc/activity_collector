"""Entry point for PyInstaller - avoids relative import issues"""
from activity_collector.cli import main

if __name__ == "__main__":
    raise SystemExit(main())
