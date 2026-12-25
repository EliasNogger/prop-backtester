"""What the dashboard starts in the background: the robustness checks, then the trade lists for the pass chance as a range, then random entries, the S&P test and the look-ahead test. Each only redoes what has changed."""
import subprocess, sys, pathlib
H = pathlib.Path(__file__).resolve().parent
for f, n in (('checks_run.py', 4), ('versions_run.py', 3), ('entries_run.py', 3), ('other_market.py', 3), ('look_ahead.py', 3)): subprocess.run([sys.executable, '-X', 'utf8', str(H / f), '--workers', str(n)], cwd=H)
