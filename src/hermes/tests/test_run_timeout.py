"""Tests that the plugin waits as long as the page loader lets a call take."""

from __future__ import annotations

import re
import unittest

from support import ROOT, tools

LOADER = ROOT / "src" / "core" / "page" / "load.ts"
#: The most the plugin's wait may exceed the loader's own limits by, in milliseconds.
MAX_SLACK_MS = 60_000


def loader_constant(name: str) -> int:
    """The number a constant of the loader is set to, as written in its source."""
    found = re.search(rf"\b{name}\s*=\s*([0-9_]+)", LOADER.read_text(encoding="utf-8"))
    assert found is not None, f"{name} is not in {LOADER}"
    return int(found.group(1).replace("_", ""))


class RunTimeoutTest(unittest.TestCase):
    def test_it_is_above_the_loader_limits_and_not_far_above(self) -> None:
        limits = loader_constant("CALL_BUDGET_MS") + loader_constant("DRIVER_GRACE_MS")
        timeout = tools.RUN_TIMEOUT_SECONDS * 1000
        self.assertGreater(timeout, limits)
        self.assertLessEqual(timeout, limits + MAX_SLACK_MS)


if __name__ == "__main__":
    unittest.main()
