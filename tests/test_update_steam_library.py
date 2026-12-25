"""Verify update-steam-library.py against synthetic shortcuts.vdf files and simulated Steam, run as deployment runs it."""

import os
from pathlib import Path
import struct
import subprocess
import sys
import tempfile
import unittest

SOURCE = Path(__file__).resolve().parents[1]
TOOL = (SOURCE / "packaging/update-steam-library.py").read_text()
GAME = "/home/deck/Games/demo/demo"
ART = ("steam-grid-portrait.png", "steam-grid-landscape.png", "steam-icon.jpg", "steam-hero.png", "steam-logo.png")
SUFFIXES = ("p.png", ".png", "_icon.jpg", "_hero.png", "_logo.png")

# Steam's service runs while the file `running` exists. Like Steam, stopping it rewrites shortcuts.vdf.
SYSTEMCTL = """#!/bin/sh
cd "$STEAM_STATE" || exit 1
echo "$2" >> events
case $2 in
  is-active) test -e running ;;
  stop) rm running; if [ -e on-exit.vdf ]; then cp on-exit.vdf "$(cat vdf-path)"; fi ;;
  start) test ! -e broken && touch running ;;
esac
"""
# Only a game that the running Steam started counts, since one left over from an earlier Steam can't be closed there.
PGREP = """#!/bin/sh
cd "$STEAM_STATE" || exit 1
case "$*" in
  "-x steam") test -e running && printf '100\\n200\\n' ;;
  "-P 100,200 -f SteamLaunch AppId=") test -e playing && echo 300 ;;
  *) exit 2 ;;
esac
"""
# Steam adds the game itself, a moment after SteamOS's tool asks it to.
ADD_TO_STEAM = """#!/bin/sh
cd "$STEAM_STATE" || exit 1
test -n "$DISPLAY" && test -e to-add.vdf || exit 1
echo "add:$1" >> events
(sleep 0.6; cp to-add.vdf "$(cat vdf-path)") >/dev/null 2>&1 &
"""
LAUNCHER = "/home/deck/.local/share/applications/demo.desktop"


def text(key, value):
    return b"\x01" + key.encode() + b"\0" + value.encode() + b"\0"


def number(key, value):
    return b"\x02" + key.encode() + b"\0" + struct.pack("<I", value)


def group(key, body):
    return b"\x00" + key.encode() + b"\0" + body + b"\x08"


def shortcut(index, app_id, exe, icon="", *, omit=()):
    """Build one shortcut from a subset of the fields Steam writes, in Steam's order, less any omitted keys."""
    fields = (
        ("appid", number("appid", app_id)),
        ("AppName", text("AppName", f"Game {index}")),
        ("Exe", text("Exe", exe)),
        ("StartDir", text("StartDir", '"/home/deck/Games/demo/"')),
        ("icon", text("icon", icon)),
        ("ShortcutPath", text("ShortcutPath", "")),
        ("LaunchOptions", text("LaunchOptions", "--fullscreen")),
        ("IsHidden", number("IsHidden", 0)),
        ("LastPlayTime", number("LastPlayTime", 1700000000)),
        ("tags", group("tags", text("0", "favorite"))),
    )
    return group(str(index), b"".join(field for key, field in fields if key not in omit))


def library(*shortcuts):
    return b"\x00shortcuts\0" + b"".join(shortcuts) + b"\x08\x08"


class UpdateSteamLibraryTests(unittest.TestCase):
    def setUp(self):
        temporary = tempfile.TemporaryDirectory(prefix="steam-starter library ")
        self.addCleanup(temporary.cleanup)
        base = Path(temporary.name).resolve()
        self.userdata = base / "home/.local/share/Steam/userdata"
        self.art = base / "art"
        self.art.mkdir()
        for name in ART:
            (self.art / name).write_bytes(name.encode())
        self.state = base / "state"
        self.state.mkdir()
        (self.state / "running").touch()
        tools = base / "tools"
        tools.mkdir()
        for name, source in (("systemctl", SYSTEMCTL), ("pgrep", PGREP), ("steamos-add-to-steam", ADD_TO_STEAM)):
            (tools / name).write_text(source)
            (tools / name).chmod(0o755)
        self.env = {key: value for key, value in os.environ.items() if not key.startswith("PYTHON")}
        self.env.pop("DISPLAY", None)
        self.env.update(HOME=str(base / "home"), STEAM_STATE=str(self.state), PATH=f"{tools}:{os.environ['PATH']}")

    def vdf(self, user, data):
        path = self.userdata / user / "config/shortcuts.vdf"
        path.parent.mkdir(parents=True)
        path.write_bytes(data)
        path.chmod(0o600)
        return path

    def run_tool(self, target=GAME):
        # Deployment pipes the script to `python3 -` on the Steam Machine.
        return subprocess.run([sys.executable, "-", target, str(self.art), LAUNCHER], input=TOOL, env=self.env,
                              text=True, capture_output=True, timeout=60)

    def assert_result(self, expected, **options):
        result = self.run_tool(**options)
        self.assertEqual((result.returncode, result.stdout), (0, f"{expected}\n"), result.stderr)

    def events(self):
        path = self.state / "events"
        events = path.read_text().split() if path.exists() else []
        path.unlink(missing_ok=True)
        return events

    def icon(self, path, app_id):
        return str(path.parent / f"grid/{app_id}_icon.jpg")

    def assert_artwork(self, path, app_id):
        for name, suffix in zip(ART, SUFFIXES):
            self.assertEqual((path.parent / f"grid/{app_id}{suffix}").read_bytes(), name.encode())

    def steam_will_add(self, path, shortcuts):
        (self.state / "to-add.vdf").write_bytes(shortcuts)
        (self.state / "vdf-path").write_text(str(path))

    def test_a_new_game_is_added_to_steam_with_its_artwork(self):
        other = shortcut(0, 3000000009, "/home/deck/Games/other/other", "/other.png")
        path = self.vdf("111", library(other))
        self.steam_will_add(path, library(other, shortcut(1, 3000000001, f'"{GAME}"')))

        self.assert_result("added")

        icon = self.icon(path, 3000000001)
        self.assertEqual(path.read_bytes(), library(other, shortcut(1, 3000000001, f'"{GAME}"', icon)))
        self.assert_artwork(path, 3000000001)
        self.assertEqual(self.events(), [f"add:{LAUNCHER}", "is-active", "stop", "start", "is-active"])
        self.assert_result("current")
        self.assertEqual(self.events(), [])

    def test_a_new_game_waits_for_its_artwork_while_a_game_is_open(self):
        path = self.vdf("111", library())
        self.steam_will_add(path, library(shortcut(0, 3000000001, GAME)))
        (self.state / "playing").touch()

        self.assert_result("postponed")

        self.assertEqual(self.events(), [f"add:{LAUNCHER}"])

    def test_a_new_game_is_not_added_while_steam_is_closed(self):
        path = self.vdf("111", library())
        self.steam_will_add(path, library(shortcut(0, 3000000001, GAME)))
        (self.state / "running").unlink()

        self.assert_result("missing")

        self.assertEqual(self.events(), [])

    def test_a_game_steam_cannot_add_changes_nothing(self):
        path = self.vdf("111", library(shortcut(0, 3000000001, f"{GAME}-other"),
                                       shortcut(1, 3000000002, "/home/deck/Games/demo")))
        original = path.read_bytes()

        self.assert_result("missing")

        self.assertEqual(path.read_bytes(), original)
        self.assertEqual(self.events(), [])
        self.assertFalse((path.parent / "grid").exists())

    def test_first_update_sets_only_this_games_icon_and_artwork_for_every_user(self):
        # The lookup strips whitespace and then quotes from Exe.
        paths = {}
        for user, exe in (("111", GAME), ("222", f'"{GAME}"'), ("333", f' "{GAME}"\t')):
            before = shortcut(0, 3000000001, f"{GAME}-other", "/old/other.png")
            after = shortcut(2, 3000000003, "/home/deck/Games/demo", "/old/after.png")
            paths[user] = (self.vdf(user, library(before, shortcut(1, 3000000002, exe, "/old.png"), after)),
                           before, exe, after)

        self.assert_result("updated")

        for path, before, exe, after in paths.values():
            icon = self.icon(path, 3000000002)
            self.assertEqual(path.read_bytes(), library(before, shortcut(1, 3000000002, exe, icon), after))
            self.assertEqual(path.stat().st_mode & 0o777, 0o600)
            self.assert_artwork(path, 3000000002)
            self.assertEqual(len(list((path.parent / "grid").iterdir())), len(ART))
        self.assertEqual(self.events(), ["is-active", "stop", "start", "is-active"])

    def test_later_deployments_leave_steam_running_until_the_artwork_changes(self):
        path = self.vdf("111", library(shortcut(0, 3000000001, GAME)))
        self.assert_result("updated")
        self.events()

        modified = path.stat().st_mtime_ns
        self.assert_result("current")
        self.assertEqual(self.events(), [])
        self.assertEqual(path.stat().st_mtime_ns, modified)

        (self.art / "steam-hero.png").write_bytes(b"new hero")
        self.assert_result("updated")
        self.assertEqual((path.parent / "grid/3000000001_hero.png").read_bytes(), b"new hero")

    def test_a_running_game_is_never_closed(self):
        path = self.vdf("111", library(shortcut(0, 3000000001, GAME)))
        original = path.read_bytes()
        (self.state / "playing").touch()

        self.assert_result("postponed")
        self.assertEqual((path.read_bytes(), self.events()), (original, []))

        (self.state / "playing").unlink()
        self.assert_result("updated")

    def test_changes_steam_saves_while_closing_are_kept(self):
        path = self.vdf("111", library(shortcut(0, 3000000001, GAME)))
        added = shortcut(1, 3000000009, "/home/deck/Games/new/new", "/new.png")
        (self.state / "on-exit.vdf").write_bytes(library(shortcut(0, 3000000001, GAME), added))
        (self.state / "vdf-path").write_text(str(path))

        self.assert_result("updated")

        icon = self.icon(path, 3000000001)
        self.assertEqual(path.read_bytes(), library(shortcut(0, 3000000001, GAME, icon), added))

    def test_steam_that_was_closed_stays_closed(self):
        self.vdf("111", library(shortcut(0, 3000000001, GAME)))
        (self.state / "running").unlink()

        self.assert_result("updated")

        self.assertEqual(self.events(), ["is-active"])

    def test_a_game_added_twice_gets_an_icon_for_each_entry(self):
        path = self.vdf("111", library(shortcut(0, 3000000001, GAME), shortcut(1, 3000000002, f'"{GAME}"')))

        self.assert_result("updated")

        self.assertEqual(path.read_bytes(), library(
            shortcut(0, 3000000001, GAME, self.icon(path, 3000000001)),
            shortcut(1, 3000000002, f'"{GAME}"', self.icon(path, 3000000002)),
        ))

    def test_missing_icon_field_fails_without_borrowing_another_and_restarts_steam(self):
        # Even with no ShortcutPath between, the edit must not reach the next shortcut's icon.
        for user, omit in (("111", ("icon",)), ("222", ("icon", "ShortcutPath"))):
            with self.subTest(omit=omit):
                path = self.vdf(user, library(
                    shortcut(0, 3000000001, GAME, omit=omit),
                    shortcut(1, 3000000002, "/home/deck/Games/other/other", "/old/other.png"),
                ))
                original = path.read_bytes()

                result = self.run_tool()

                self.assertEqual(result.returncode, 1)
                self.assertIn(f"icon field not found in shortcut 3000000001 for {GAME}", result.stderr)
                self.assertEqual(path.read_bytes(), original)
                self.assertTrue((self.state / "running").exists())
                path.unlink()

    def test_steam_failing_to_restart_is_reported(self):
        self.vdf("111", library(shortcut(0, 3000000001, GAME)))
        (self.state / "broken").touch()

        result = self.run_tool()

        self.assertEqual(result.returncode, 1)
        self.assertIn("Steam did not restart", result.stderr)

    def test_first_edit_backs_up_the_original_and_later_edits_keep_it(self):
        original = library(shortcut(0, 3000000001, GAME, "/old.png"))
        path = self.vdf("111", original)
        backup = path.with_name("shortcuts.vdf.steam-game.bak")

        self.assert_result("updated")
        path.write_bytes(library(shortcut(0, 3000000001, GAME, "/changed.png")))
        self.assert_result("updated")

        self.assertEqual(backup.read_bytes(), original)
        self.assertEqual(sorted(entry.name for entry in path.parent.iterdir()),
                         ["grid", "shortcuts.vdf", "shortcuts.vdf.steam-game.bak"])


if __name__ == "__main__":
    unittest.main()
