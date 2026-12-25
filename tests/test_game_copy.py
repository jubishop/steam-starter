"""Verify that the copy a new game begins as has only what a game uses, and nothing that refers to the rest."""

import json
from pathlib import Path
import re
import shutil
import subprocess
import sys
import tempfile
import unittest

SOURCE = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(SOURCE / "bin"))
from _checks import MARKERS, validate  # noqa: E402

# Everything a new game starts with, at the top level and in .github. A new entry belongs here when games use it, and
# in .gitattributes when only this repository does.
SHIPPED = {
    ".agents", ".claude", ".github/workflows/build.yml", ".gitignore", ".nvmrc", ".starter-template", "AGENTS.md",
    "LICENSE", "README.md", "assets", "electron", "electron-builder.config.cjs", "game.config.json", "index.html",
    "package-lock.json", "package.json", "packaging", "scripts", "shipit.cmd", "src", "tsconfig.json",
    "tsconfig.scripts.json", "vite.config.ts", "vitest.config.ts",
}
# Project Starter manages .gitignore's patterns, and package-lock.json names other packages' own bin/ files.
UNREAD = {".gitignore", "package-lock.json"}


def files(root):
    listed = subprocess.run(["git", "ls-files", "-z"], cwd=root, check=True, capture_output=True, text=True).stdout
    return set(listed.split("\0")) - {""}


class GameCopyTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        temporary = tempfile.TemporaryDirectory(prefix="steam-starter game copy ")
        cls.addClassCleanup(temporary.cleanup)
        cls.base = Path(temporary.name).resolve()
        cls.game = cls.base / "game"
        subprocess.run([str(SOURCE / "bin/make-game-copy"), str(cls.game)], check=True)
        # The link checks read the files Git tracks.
        subprocess.run(["git", "init", "--quiet"], cwd=cls.game, check=True)
        subprocess.run(["git", "add", "--all"], cwd=cls.game, check=True)
        cls.shipped = files(cls.game)

    def test_has_only_what_a_game_uses(self):
        entries = {name if name.startswith(".github/") else name.split("/")[0] for name in self.shipped}
        self.assertEqual(entries, SHIPPED, "Leave a file only this repository uses out in .gitattributes, "
                                           "or add one that games use to SHIPPED.")
        managed = json.loads((SOURCE / ".project-starter.json").read_text())["managed"]
        self.assertEqual(self.shipped & set(managed), set(), "Leave Project Starter's files out in .gitattributes.")

    def test_never_mentions_what_is_left_out(self):
        left_out = files(SOURCE) - self.shipped
        folders = {parent.as_posix() + "/" for name in left_out for parent in Path(name).parents if parent.name}
        folders = {folder for folder in folders if not any(name.startswith(folder) for name in self.shipped)}
        names = "|".join(map(re.escape, sorted(left_out | folders, reverse=True)))
        # A path in this repository, not one that merely ends the same way, such as /usr/bin/env.
        mention = re.compile(r"(?<![\w./-])(?:\.{1,2}/)*(?:" + names + r")|Project Starter")
        found = []
        for name in sorted(self.shipped - UNREAD):
            path = self.game / name
            content = path.read_bytes() if path.is_file() else b""
            if b"\0" not in content:
                found += [f"{name}:{number}: {match[0]}" for number, line in enumerate(content.decode().splitlines(), 1)
                          for match in mention.finditer(line)]
        self.assertEqual(found, [], "A game has none of these files, so move what mentions them into one left out too.")

    def test_links_resolve(self):
        self.assertEqual(validate(self.game, areas=(), options={}), [])

    def test_finished_game_must_drop_the_maintainer_instructions(self):
        game = self.base / "finished"
        shutil.copytree(self.game, game, symlinks=True, ignore=shutil.ignore_patterns(".git", ".starter-template"))

        def problems():
            return subprocess.run(["node", "scripts/validate-config.mjs"], cwd=game, capture_output=True, text=True).stderr

        self.assertIn("title is still the starter's", problems())
        self.assertNotIn("AGENTS.md", problems())
        shutil.copy2(SOURCE / "AGENTS.md", game / "AGENTS.md")
        for marker in MARKERS:
            self.assertIn(marker, problems())


if __name__ == "__main__":
    unittest.main()
