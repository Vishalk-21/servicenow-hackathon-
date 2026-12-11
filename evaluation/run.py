"""Compare first-match referrals with ISOE on the existing fictional fixtures."""
import json
import sys
from pathlib import Path
from statistics import mean
from time import perf_counter

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'backend'))

from app.main import DEPARTMENTS
from app.orchestration import JourneyInput, build_journey
from tests.test_routing_evaluation import CASES


def evaluate():
    baseline_coverage = plan_coverage = concern_count = 0
    baseline_unnecessary = orchestration_unnecessary = 0
    durations = []
    for _, expected in CASES:
        concern_count += len(expected)
        baseline = [next((d for d in DEPARTMENTS if intent in d['intents']), None) for intent in sorted(expected)]
        baseline = [d for d in baseline if d]
        baseline_coverage += len({intent for d in baseline for intent in d['intents'] if intent in expected})
        baseline_unnecessary += len(baseline) - len({d['id'] for d in baseline})
        if not expected:
            continue
        start = perf_counter()
        plan = build_journey(JourneyInput(concerns=sorted(expected)), DEPARTMENTS)
        durations.append((perf_counter() - start) * 1000)
        plan_coverage += plan['coverage']
        orchestration_unnecessary += len(plan['actions']) - len({d['id'] for d in plan['actions']})
    return {
        'scenarios': len(CASES),
        'confirmed_concerns': concern_count,
        'baseline_covered': baseline_coverage,
        'orchestration_covered': plan_coverage,
        'baseline_duplicate_referrals': baseline_unnecessary,
        'orchestration_duplicate_referrals': orchestration_unnecessary,
        'mean_plan_build_ms': round(mean(durations), 3),
        'scope': 'Synthetic confirmed intents. Timing excludes API, database and Gemini.',
    }


if __name__ == '__main__':
    print(json.dumps(evaluate(), indent=2))
