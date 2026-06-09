#!/usr/bin/env python3
"""Build script for packaging activity_collector as a standalone .exe using PyInstaller."""

import subprocess
import sys
from pathlib import Path


def main():
    # Resolve paths
    script_dir = Path(__file__).parent
    desktop_dir = script_dir.parent
    project_root = desktop_dir.parent.parent
    collector_dir = project_root / 'packages' / 'collector'
    spec_file = script_dir / 'activity_collector.spec'
    dist_dir = desktop_dir / 'dist' / 'collector'
    work_dir = desktop_dir / 'dist' / 'pyinstaller-build'

    # Check if PyInstaller is installed
    try:
        import PyInstaller  # noqa: F401
    except ImportError:
        print('PyInstaller not found. Installing...')
        subprocess.check_call([sys.executable, '-m', 'pip', 'install', 'pyinstaller'])

    # Build command
    cmd = [
        sys.executable, '-m', 'PyInstaller',
        '--clean',
        '--noconfirm',
        '--distpath',
        str(dist_dir),
        '--workpath',
        str(work_dir),
        str(spec_file),
    ]

    print(f'Building collector.exe from {collector_dir}...')
    print(f'Command: {" ".join(cmd)}')

    result = subprocess.run(cmd, cwd=str(project_root))

    if result.returncode == 0:
        output_path = dist_dir / 'activity-collector.exe'
        if output_path.exists():
            size_mb = output_path.stat().st_size / (1024 * 1024)
            print(f'Success! Output: {output_path} ({size_mb:.1f} MB)')
        else:
            print('Warning: Build succeeded but output file not found at expected path.')
    else:
        print(f'Build failed with exit code {result.returncode}')
        sys.exit(result.returncode)


if __name__ == '__main__':
    main()
