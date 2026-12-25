#!/usr/bin/env python3
"""Add a game to the Steam library with its artwork and icon. Deployment pipes this to `python3 -` over SSH.

Prints one word: `added`, `updated`, `current` when nothing needed to change, `postponed` when a game is open,
or `missing` when Steam couldn't add the game. Steam restarts only for `added` and `updated`.
"""

from __future__ import annotations

from collections.abc import Callable
import glob
import os
import shutil
import struct
import subprocess
import sys
import time
from pathlib import Path
from typing import Any

ARTWORK = (
    ("steam-grid-portrait.png", "p.png"),
    ("steam-grid-landscape.png", ".png"),
    ("steam-icon.jpg", "_icon.jpg"),
    ("steam-hero.png", "_hero.png"),
    ("steam-logo.png", "_logo.png"),
)
STEAM_WAIT_SECONDS = 15


def read_cstring(data: bytes, offset: int) -> tuple[str, int]:
    end = data.index(b"\0", offset)
    return data[offset:end].decode("utf-8"), end + 1


class VdfObject(dict[str, Any]):
    """A binary VDF object's values, with each text value's byte range in the file."""

    def __init__(self) -> None:
        super().__init__()
        self.text_ranges: dict[str, tuple[int, int]] = {}


def read_object(data: bytes, offset: int = 0) -> tuple[VdfObject, int]:
    result = VdfObject()

    while offset < len(data):
        value_type = data[offset]
        offset += 1
        if value_type == 8:
            return result, offset

        key, offset = read_cstring(data, offset)
        if value_type == 0:
            value, offset = read_object(data, offset)
        elif value_type == 1:
            start = offset
            value, offset = read_cstring(data, offset)
            result.text_ranges[key] = (start, offset - 1)
        elif value_type == 2:
            value = struct.unpack_from("<I", data, offset)[0]
            offset += 4
        elif value_type == 3:
            value = struct.unpack_from("<f", data, offset)[0]
            offset += 4
        elif value_type == 7:
            value = struct.unpack_from("<Q", data, offset)[0]
            offset += 8
        else:
            raise ValueError(f"unsupported binary VDF value type: {value_type}")

        result[key] = value

    raise ValueError("unterminated binary VDF object")


def normalize_executable(value: str) -> str:
    return value.strip().strip('"')


def matching_shortcuts(target: str, data: bytes) -> list[VdfObject]:
    """Return the shortcuts in one shortcuts.vdf whose Exe names target and that have an appid."""
    root, _ = read_object(data)
    shortcuts = root.get("shortcuts", {})
    return [
        shortcut
        for shortcut in shortcuts.values()
        if isinstance(shortcut, VdfObject)
        and normalize_executable(str(shortcut.get("Exe", ""))) == target
        and isinstance(shortcut.get("appid"), int)
    ]


def set_shortcut_icon(target: str, app_id: int, icon: str, shortcut_file: Path) -> None:
    """Set the icon of each of target's shortcuts with this appid, leaving every other byte alone."""
    data = shortcut_file.read_bytes()
    icon_ranges = []
    for shortcut in matching_shortcuts(target, data):
        if shortcut["appid"] != app_id:
            continue
        if not isinstance(shortcut.get("icon"), str):
            raise ValueError(f"icon field not found in shortcut {app_id} for {target}")
        icon_ranges.append(shortcut.text_ranges["icon"])

    updated = data
    # Replace from the end of the file so earlier ranges stay valid.
    for start, end in sorted(icon_ranges, reverse=True):
        updated = updated[:start] + icon.encode() + updated[end:]
    if updated == data:
        return

    backup = shortcut_file.with_suffix(shortcut_file.suffix + ".steam-game.bak")
    if not backup.exists():
        shutil.copy2(shortcut_file, backup)
    temporary = shortcut_file.with_suffix(shortcut_file.suffix + ".steam-game.tmp")
    temporary.write_bytes(updated)
    os.chmod(temporary, shortcut_file.stat().st_mode)
    os.replace(temporary, shortcut_file)


class LibraryEntry:
    """One of the game's shortcuts, with the artwork and icon Steam should show for it."""

    def __init__(self, target: str, shortcut_file: Path, shortcut: VdfObject, art: Path) -> None:
        self.target = target
        self.shortcut_file = shortcut_file
        self.app_id: int = shortcut["appid"]
        grid = shortcut_file.parent / "grid"
        self.icon = str(grid / f"{self.app_id}_icon.jpg")
        self.icon_is_set = shortcut.get("icon") == self.icon
        self.artwork = [(art / source, grid / f"{self.app_id}{suffix}") for source, suffix in ARTWORK]

    def is_current(self) -> bool:
        return self.icon_is_set and all(
            installed.is_file() and installed.read_bytes() == source.read_bytes()
            for source, installed in self.artwork
        )

    def update(self) -> None:
        for source, installed in self.artwork:
            installed.parent.mkdir(exist_ok=True)
            shutil.copyfile(source, installed)
        set_shortcut_icon(self.target, self.app_id, self.icon, self.shortcut_file)


def find_entries(target: str, art: Path) -> list[LibraryEntry]:
    pattern = str(Path.home() / ".local/share/Steam/userdata/*/config/shortcuts.vdf")
    return [
        LibraryEntry(target, Path(name), shortcut, art)
        for name in sorted(glob.glob(pattern))
        for shortcut in matching_shortcuts(target, Path(name).read_bytes())
    ]


def succeeds(*command: str) -> bool:
    return subprocess.run(command, stdout=subprocess.DEVNULL, check=False).returncode == 0


def steam_service(action: str) -> bool:
    return succeeds("systemctl", "--user", action, "steam-launcher.service")


def steam_processes() -> list[str]:
    return subprocess.run(["pgrep", "-x", "steam"], capture_output=True, text=True, check=False).stdout.split()


def game_is_open() -> bool:
    """Report whether the running Steam has a game open, which restarting it would close."""
    # An older Steam can leave a game running that nobody can see or close, so only this Steam's games count.
    steam = steam_processes()
    return bool(steam) and succeeds("pgrep", "-P", ",".join(steam), "-f", "SteamLaunch AppId=")


def wait_until(condition: Callable[[], bool]) -> bool:
    for _ in range(STEAM_WAIT_SECONDS * 2):
        if condition():
            return True
        time.sleep(0.5)
    return False


def add_to_steam(launcher: str) -> bool:
    """Ask the running Steam to add the game, as `Add to Steam` in SteamOS's file manager does."""
    if not steam_processes():
        return False
    try:
        return subprocess.run(
            ["steamos-add-to-steam", launcher],
            capture_output=True,
            check=False,
            env={"DISPLAY": ":0", **os.environ},
            timeout=STEAM_WAIT_SECONDS,
        ).returncode == 0
    except (FileNotFoundError, subprocess.TimeoutExpired):
        return False


def update_library(target: str, art: Path, launcher: str) -> str:
    result = "updated"
    if not find_entries(target, art):
        if not add_to_steam(launcher) or not wait_until(lambda: bool(find_entries(target, art))):
            return "missing"
        result = "added"
    outdated = [entry for entry in find_entries(target, art) if not entry.is_current()]
    if not outdated:
        return "current"
    if game_is_open():
        return "postponed"

    # Steam rewrites shortcuts.vdf as it exits, so change the file only while Steam is closed.
    restart = steam_service("is-active")
    try:
        if restart:
            print("Restarting Steam to update its library...", file=sys.stderr)
            if not steam_service("stop"):
                raise RuntimeError("Steam could not be stopped.")
            if not wait_until(lambda: not steam_processes()):
                raise RuntimeError("Steam did not close, so its library was left alone.")
        for entry in outdated:
            entry.update()
    finally:
        if restart and not (steam_service("start") and steam_service("is-active")):
            raise RuntimeError("Steam did not restart after its library update.")
    return result


def main() -> int:
    if len(sys.argv) != 4:
        print("usage: update-steam-library.py EXECUTABLE ARTWORK_DIRECTORY LAUNCHER", file=sys.stderr)
        return 2
    try:
        print(update_library(sys.argv[1], Path(sys.argv[2]), sys.argv[3]))
    except (OSError, RuntimeError, ValueError) as error:
        print(error, file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
