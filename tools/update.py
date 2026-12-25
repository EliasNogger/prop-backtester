"""Run after adding or changing a strategy, the prices or years.json: works out what the Compare, Stage plan and Today pages show. A few minutes with many strategies.
The dashboard's server makes the rest (cache/, robust/results) by itself when it starts."""
import os, pathlib, subprocess
D = pathlib.Path(__file__).resolve().parents[1] / 'design'
for f in ('check_props.js', 'build_compare.js', 'build_plans.js', 'build_plans_vest.js'): print(f, flush=True); subprocess.run(['node', str(D / f)], env=os.environ | dict(FROM='2020'), check=True)
print('done. Start the dashboard again.')
