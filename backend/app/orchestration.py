from itertools import combinations
from typing import Literal

import networkx as nx
from pydantic import BaseModel, ConfigDict, Field


Strategy = Literal['balanced', 'earliest', 'online', 'fewer']
INTERIM = {
    'financial': ('Financial Assistance Help Desk', 1, 'Initial fee options and application guidance'),
    'academic': ('Academic Drop-In Session', 1, 'Short session on study planning and exam focus'),
    'wellbeing': ('Peer Support Programme', 2, 'Optional peer listening alongside qualified care'),
    'accommodation': ('Housing Advice Drop-In', 1, 'Urgent tenancy and hostel checklist guidance'),
    'career': ('CV & Portfolio Self-Check Guide', 1, 'Self-guided review while awaiting advisor slot'),
    'accessibility': ('Assistive Tools Quick-Start', 1, 'Immediate access to campus assistive software'),
    'international': ('International Student Desk FAQ', 1, 'Checklist for visa and enrolment queries'),
}

VERIFIED_PREREQUISITES = {
    'accessibility': {
        'id': 'prep-accessibility',
        'title': 'Share learning adjustment preferences',
        'policy_reference': 'demo-accessibility-policy-v1',
        'explanation': 'Verified prerequisite: note classroom or exam format needs before adjustment review.',
    },
}


class JourneyInput(BaseModel):
    model_config = ConfigDict(extra='forbid')
    concerns: list[str] = Field(min_length=1, max_length=12)
    preference: Literal['No preference', 'Online', 'In person'] = 'No preference'
    fee_deadline_days: int | None = Field(default=None, ge=1, le=365)
    strategy: Strategy = 'balanced'
    relationships: list[dict] = Field(default_factory=list, max_length=6)


def dependency_order(node_ids, edges):
    graph = nx.DiGraph()
    graph.add_nodes_from(node_ids)
    for edge in edges:
        if edge['type'] != 'requires':
            continue
        source, target = edge['source'], edge['target']
        if source not in graph or target not in graph or not edge.get('policy_reference'):
            raise ValueError('Prerequisite lacks a verified policy or known endpoint')
        graph.add_edge(source, target)
    if not nx.is_directed_acyclic_graph(graph):
        raise ValueError('Verified prerequisites contain a cycle')
    return list(nx.topological_sort(graph))


def _resolve_mode(service: dict, preference: str, strategy: Strategy) -> str:
    preferred = 'Online' if strategy == 'online' else preference
    if preferred in service['modes']:
        return preferred
    if strategy == 'balanced' and 'In person' in service['modes']:
        return 'In person'
    return service['modes'][0]


def build_journey(body: JourneyInput, directory):
    concerns = list(dict.fromkeys(body.concerns))
    excluded_from_primary = {'safety', 'peer', 'financial-help'} if body.strategy != 'earliest' else {'safety'}
    candidates = [
        {**service, 'covers': [intent for intent in concerns if intent in service['intents']]}
        for service in directory
        if service['id'] not in excluded_from_primary and set(service['intents']).intersection(concerns)
    ]

    def rank(combo):
        if not combo:
            return (0, 0, 0, 0, 0)
        coverage = len({intent for service in combo for intent in service['covers']})
        waits = [service['wait_days'] for service in combo]
        preferred = 'Online' if body.strategy == 'online' else body.preference
        mode_matches = sum(preferred == 'No preference' or preferred in service['modes'] for service in combo)
        # Heuristic matching: 0.60 * Relevance + 0.25 * Availability + 0.15 * Preference
        score = sum(60 + 0.25 * max(0, 100 - wait * 4) for wait in waits) + 15 * mode_matches
        if body.strategy == 'earliest':
            return (coverage, -max(waits, default=0), -sum(waits), -len(combo), score)
        if body.strategy == 'online':
            return (coverage, -(len(combo) - mode_matches), -len(combo), score)
        if body.strategy == 'fewer':
            prereq_penalty = sum(1 for service in combo if service['id'] in VERIFIED_PREREQUISITES)
            return (coverage, -len(combo), -prereq_penalty, score)
        return (coverage, -len(combo), score)

    options = (combo for size in range(len(candidates) + 1) for combo in combinations(candidates, size))
    chosen = list(max(options, key=rank))
    covered = {intent for service in chosen for intent in service['covers']}
    interim = []
    actions = []
    nodes = [{'id': 'student', 'type': 'student', 'title': 'Your support journey'}]
    edges = []
    limitations: list[str] = []

    for intent in concerns:
        nodes.append({'id': intent, 'type': 'concern', 'title': intent.replace('_', ' ').capitalize()})
        edges.append({'source': 'student', 'target': intent, 'type': 'recommended_for'})

    # Student-confirmed concern relationships (visual only, never blocking dependencies)
    for rel in body.relationships:
        src = rel.get('source_intent')
        tgt = rel.get('target_intent')
        if src in concerns and tgt in concerns and src != tgt:
            edges.append({'source': src, 'target': tgt, 'type': 'reported_link'})

    for service in chosen:
        service_id = service['id']
        mode = _resolve_mode(service, body.preference, body.strategy)
        preferred = 'Online' if body.strategy == 'online' else body.preference
        if preferred != 'No preference' and preferred not in service['modes']:
            limitations.append(f"{service['name']} currently offers {', '.join(service['modes'])} only (cannot match {preferred}).")

        prereq = VERIFIED_PREREQUISITES.get(service_id)
        if prereq:
            prereq_node = {
                'id': prereq['id'],
                'type': 'milestone',
                'title': prereq['title'],
                'explanation': prereq['explanation'],
                'isSimulated': True,
            }
            nodes.append(prereq_node)
            edges.append({
                'source': prereq['id'],
                'target': service_id,
                'type': 'requires',
                'policy_reference': prereq['policy_reference'],
            })

        action = {
            'id': service_id,
            'type': 'action',
            'title': service['name'],
            'status': 'planned',
            'intentIds': service['covers'],
            'mode': mode,
            'waitDays': service['wait_days'],
            'isSimulated': True,
            'requiresConsent': True,
            'hasPrerequisite': bool(prereq),
            'explanation': 'Addresses ' + ', '.join(intent.replace('_', ' ') for intent in service['covers']) + '.',
        }
        actions.append(action)
        nodes.append(action)
        edges.extend({'source': intent, 'target': service_id, 'type': 'addresses'} for intent in service['covers'])

        if service_id in INTERIM:
            name, wait, purpose = INTERIM[service_id]
            if wait < service['wait_days']:
                resource = {
                    'id': 'interim-' + service_id,
                    'type': 'interim_support',
                    'title': name,
                    'forService': service_id,
                    'waitDays': wait,
                    'purpose': purpose,
                    'isSimulated': True,
                }
                interim.append(resource)
                nodes.append(resource)
                edges.append({'source': service_id, 'target': resource['id'], 'type': 'interim_support_for'})

    dep_node_ids = [n['id'] for n in nodes if n['type'] in {'action', 'milestone'}]
    execution_order = dependency_order(dep_node_ids, edges)
    blocked_ids = {edge['target'] for edge in edges if edge['type'] == 'requires'}
    parallel_actions = [action['id'] for action in actions if action['id'] not in blocked_ids]

    return {
        'strategy': body.strategy,
        'preference': body.preference,
        'concerns': concerns,
        'actions': actions,
        'nodes': nodes,
        'edges': edges,
        'executionOrder': execution_order,
        'parallelActions': parallel_actions,
        'uncovered': [intent for intent in concerns if intent not in covered],
        'coverage': len(covered),
        'interim': interim,
        'feeDeadlineDays': body.fee_deadline_days,
        'selectedInterim': [],
        'limitations': limitations,
        'deadlineConflict': any(
            action['id'] in {'financial', 'financial-help'}
            and body.fee_deadline_days is not None
            and action['waitDays'] > body.fee_deadline_days
            for action in actions
        ),
        'firstSupportDays': min((action['waitDays'] for action in actions), default=None),
        'lastSupportDays': max((action['waitDays'] for action in actions), default=None),
    }


def compare_pathways(body: JourneyInput, directory) -> list[dict]:
    """Generate dynamic comparison plans for all four strategies without side effects."""
    strategies: list[Strategy] = ['balanced', 'earliest', 'online', 'fewer']
    results = []
    for strategy in strategies:
        variant = JourneyInput.model_validate({**body.model_dump(), 'strategy': strategy})
        results.append(build_journey(variant, directory))
    return results
