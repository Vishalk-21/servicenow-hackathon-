import uuid

import pytest
from fastapi.testclient import TestClient

from app.main import DEPARTMENTS, app
from app.orchestration import JourneyInput, build_journey, dependency_order


def test_parallel_journey_keeps_primary_service_and_offers_earlier_help():
    plan = build_journey(JourneyInput(concerns=['financial_support', 'academic_support'], fee_deadline_days=5), DEPARTMENTS)
    assert set(plan['parallelActions']) == {'financial', 'academic'}
    assert plan['coverage'] == 2
    assert plan['deadlineConflict']
    assert any(resource['forService'] == 'financial' and resource['waitDays'] == 1 for resource in plan['interim'])


def test_dependencies_require_known_policy_and_no_cycle():
    edge = {'source': 'a', 'target': 'b', 'type': 'requires', 'policy_reference': 'demo-policy'}
    assert dependency_order(['b', 'a'], [edge]) == ['a', 'b']
    with pytest.raises(ValueError, match='cycle'):
        dependency_order(['a', 'b'], [edge, {**edge, 'source': 'b', 'target': 'a'}])
    with pytest.raises(ValueError, match='verified'):
        dependency_order(['a', 'b'], [{**edge, 'policy_reference': None}])


def test_consent_recovery_and_stale_plan(monkeypatch):
    monkeypatch.setenv('DEMO_STAFF_PASSWORD', 'test-only')
    monkeypatch.setenv('DEMO_STAFF_DEPARTMENT', 'financial')
    owner = {'X-Demo-Session': str(uuid.uuid4())}
    outsider = {'X-Demo-Session': str(uuid.uuid4())}
    staff = {'X-Demo-Staff': 'test-only'}
    with TestClient(app) as client:
        plan = client.post('/api/v1/journeys/generate', headers=owner, json={
            'concerns': ['financial_support','academic_support'], 'fee_deadline_days':5,
        }).json()
        path = f"/api/v1/journeys/{plan['id']}"
        assert client.get(path, headers=outsider).status_code == 404
        assert client.post(path+'/simulate', headers=owner, json={'version':1,'strategy':'online'}).status_code == 200
        plan = client.post(path+'/select-pathway', headers=owner, json={'version':1,'strategy':'online'}).json()
        assert plan['version'] == 2
        assert client.post(path+'/select-pathway', headers=owner, json={'version':1,'strategy':'online'}).status_code == 409
        financial = {'department_id':'financial','journey_id':plan['id'],'include_deadline':True}
        academic = {**financial,'department_id':'academic'}
        summaries = {item['department_id']:client.post('/api/v1/privacy/preview', headers=owner, json=item).json()['summary']
                     for item in [financial,academic]}
        assert '5 days' in summaries['financial']
        assert '5 days' not in summaries['academic']
        approvals = {item['department_id']:client.post('/api/v1/privacy/approve',headers=owner,json={
            **item,'summary':summaries[item['department_id']],'consent':True,
        }).json()['approvalId'] for item in [financial,academic]}
        payload = {'journey_id':plan['id'],'journey_version':2,'summaries':summaries,'approvals':approvals,
                   'consent':True,'idempotency_key':uuid.uuid4().hex}
        assert client.post('/api/v1/requests',headers=owner,json={**payload,'summaries':{**summaries,'academic':'Changed'}}).status_code == 422
        created = client.post('/api/v1/requests',headers=owner,json=payload)
        assert created.status_code == 201
        request_id = created.json()['id']
        simulation = f'/api/v1/staff/demo/{request_id}/miss-response'
        assert client.post(simulation,headers=owner).status_code == 403
        assert client.post(simulation,headers=staff).json()['updated'] == 1
        assert client.post(simulation,headers=staff).json()['updated'] == 0
        recovery=f'/api/v1/requests/{request_id}/assignments/financial/recovery'
        alt={'department_id':'financial-help','request_id':request_id,'source_department':'financial'}
        summary=client.post('/api/v1/privacy/preview',headers=owner,json=alt).json()['summary']
        body={'department_id':'financial-help','summary':summary,'consent':True,'approval_id':approvals['financial']}
        assert client.post(recovery,headers=owner,json=body).status_code == 422
        body['approval_id']=client.post('/api/v1/privacy/approve',headers=owner,json={
            **alt,'summary':summary,'consent':True,
        }).json()['approvalId']
        recovered=client.post(recovery,headers=owner,json=body)
        assert recovered.status_code == 200
        assignments=recovered.json()['assignments']
        assert [item['departmentId'] for item in assignments] == ['financial','academic','financial-help']
        assert assignments[0]['recoveryState'] == 'overdue_detected'
        assert client.post(recovery,headers=owner,json=body).status_code == 409


def test_pathways_sharing_records_and_academic_recovery(monkeypatch):
    monkeypatch.setenv('DEMO_ACADEMIC_STAFF_PASSWORD', 'academic-secret')
    owner = {'X-Demo-Session': str(uuid.uuid4())}
    academic_staff = {'X-Demo-Staff': 'academic-secret'}
    with TestClient(app) as client:
        plan = client.post('/api/v1/journeys/generate', headers=owner, json={
            'concerns': ['financial_support', 'academic_support', 'accessibility_support'],
            'fee_deadline_days': 5,
        }).json()
        assert 'prep-accessibility' in plan['executionOrder']
        assert 'financial' in plan['parallelActions']
        assert 'academic' in plan['parallelActions']

        pathways = client.get(f"/api/v1/journeys/{plan['id']}/pathways", headers=owner).json()['pathways']
        assert [p['strategy'] for p in pathways] == ['balanced', 'earliest', 'online', 'fewer']
        earliest = next(p for p in pathways if p['strategy'] == 'earliest')
        assert earliest['firstSupportDays'] == 1

        updated_plan = client.patch(f"/api/v1/journeys/{plan['id']}/preferences", headers=owner, json={
            'version': plan['version'],
            'preference': 'Online',
        }).json()
        assert updated_plan['version'] == 2
        assert updated_plan['preference'] == 'Online'

        # Create request for academic and verify sharing records + decline recovery
        preview = client.post('/api/v1/privacy/preview', headers=owner, json={
            'department_id': 'academic', 'journey_id': updated_plan['id'],
        }).json()
        approval = client.post('/api/v1/privacy/approve', headers=owner, json={
            'department_id': 'academic', 'journey_id': updated_plan['id'],
            'summary': preview['summary'], 'consent': True,
        }).json()['approvalId']
        req = client.post('/api/v1/requests', headers=owner, json={
            'journey_id': updated_plan['id'], 'journey_version': updated_plan['version'],
            'summaries': {'academic': preview['summary']},
            'approvals': {'academic': approval},
            'consent': True, 'idempotency_key': uuid.uuid4().hex,
        }).json()

        records = client.get(f"/api/v1/requests/{req['id']}/sharing-records", headers=owner).json()['records']
        assert len(records) == 1
        assert records[0]['consent']['policyVersion'] == '2.0'

        # Academic staff declines with note -> recovery options include Student Welfare Office
        declined = client.patch(
            f"/api/v1/requests/{req['id']}/assignments/academic",
            headers=academic_staff,
            json={'status': 'Declined', 'note': 'Please route to Welfare for cross-unit support'},
        )
        assert declined.status_code == 200
        assert declined.json()['assignments'][0]['events'][-1]['note'] == 'Please route to Welfare for cross-unit support'

        opts = client.get(f"/api/v1/requests/{req['id']}/assignments/academic/recovery-options", headers=owner).json()
        assert any(alt['id'] == 'welfare' for alt in opts['alternatives'])
        assert opts['humanReviewAvailable'] is True

