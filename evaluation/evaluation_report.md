# Synthetic evaluation

Run `python evaluation/run.py` with the backend environment active. The 30 labeled scenarios in `backend/tests/test_routing_evaluation.py` are the shared input. This run supplies their confirmed labels directly to each router.

Coverage is the number of labeled concerns addressed by at least one returned department. Duplicate referrals count repeated assignments to the same department in a scenario. Both systems covered 30 of 30 confirmed concerns and generated zero duplicates. Mean orchestration computation took 0.222 ms over the non-empty inputs on the development machine.

This set does not demonstrate a routing accuracy advantage. It contains few competing services and timing excludes Gemini, database writes, and browser work. Separate integration tests exercise missed-response detection, repeated checks, consent binding, and recovery. These checks are scenario-based and do not establish population-wide rates or any reduction in real student waiting time.
