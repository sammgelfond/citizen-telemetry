"""The app's tests: `python -m unittest` from the project folder finds them here.

The app's modules (`app/`) and the tests' shared fakes import each other by plain name, so both
folders go on the path first.
"""

import sys
from pathlib import Path

TESTS = Path(__file__).resolve().parent
for folder in (TESTS, TESTS.parent / "app"):
    if str(folder) not in sys.path:
        sys.path.insert(0, str(folder))
