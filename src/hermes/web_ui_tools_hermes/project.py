"""The plugin's identity and constants that differ between tool packages."""

from __future__ import annotations

#: The plugin's name: used as a log prefix, approval rule key prefix and Hermes toolset prefix.
PLUGIN_NAME = "web-ui-tools"

#: The built command-line name used in error and log messages.
CLI_NAME = "web-ui-tools-cli"

#: The prefix skills start with: skills named ``<SKILL_PREFIX><topic>`` are registered without it.
SKILL_PREFIX = "webui-"

#: The emoji each toolset is shown with; empty by default until a project adds its own.
TOOLSET_EMOJI: dict[str, str] = {}

#: The settings the tools themselves read: each snake_case name and a type (``text``, ``boolean``, ``number``,
#: ``list``, ``path`` or ``paths``) or a dict with ``type`` and optional bounds (``integer``, ``min``, ``max``),
#: as in ``src/project.ts``. Write OPTIONS on one line with double quotes. A setting ``a_b`` becomes ``--a-b``.
OPTIONS: dict[str, str | dict[str, object]] = {"state_dir": "path", "output_dir": "path", "image_dirs": {"type": "paths", "max": 20}, "compare_threshold": {"type": "number", "integer": True, "min": 0, "max": 255}, "page_hosts": {"type": "list", "max": 50}, "no_browser_sandbox": "boolean", "viewports": {"type": "list", "max": 4}, "color_schemes": {"type": "list", "max": 2}, "tesseract_path": {"type": "paths", "max": 1}, "ocr_program": {"type": "paths", "max": 1}, "ocr_languages": {"type": "list", "max": 8}}

__all__ = [
    "CLI_NAME",
    "OPTIONS",
    "PLUGIN_NAME",
    "SKILL_PREFIX",
    "TOOLSET_EMOJI",
]
