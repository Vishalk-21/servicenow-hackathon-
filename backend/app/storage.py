from __future__ import annotations

import copy
import json
import logging
import os
import certifi
from datetime import datetime, timezone
from pathlib import Path
from threading import Lock
from typing import Any

from pymongo import MongoClient, ReturnDocument
from pymongo.errors import PyMongoError


class _UpdateResult:
    def __init__(self, modified_count: int):
        self.modified_count = modified_count


class _MemoryCursor(list):
    def sort(self, key: str, direction: int = 1) -> '_MemoryCursor':
        def _sort_key(doc: dict) -> Any:
            val = _get_nested(doc, key)
            return val.isoformat() if isinstance(val, datetime) else str(val or '')

        return _MemoryCursor(sorted(self, key=_sort_key, reverse=(direction < 0)))


def _get_nested(doc: Any, dotted: str) -> Any:
    cur = doc
    for part in dotted.split('.'):
        if isinstance(cur, dict) and part in cur:
            cur = cur[part]
        else:
            return None
    return cur


def _set_nested(doc: dict, dotted: str, value: Any, matched_index: int | None = None) -> None:
    parts = dotted.split('.')
    cur: Any = doc
    for idx, part in enumerate(parts[:-1]):
        if part == '$':
            if matched_index is None or not isinstance(cur, list):
                return
            cur = cur[matched_index]
        else:
            if isinstance(cur, dict):
                if part not in cur or not isinstance(cur[part], (dict, list)):
                    cur[part] = {}
                cur = cur[part]
            else:
                return
    last = parts[-1]
    if isinstance(cur, dict):
        cur[last] = copy.deepcopy(value)


def _push_nested(doc: dict, dotted: str, value: Any, matched_index: int | None = None) -> None:
    parts = dotted.split('.')
    cur: Any = doc
    for part in parts[:-1]:
        if part == '$':
            if matched_index is None or not isinstance(cur, list):
                return
            cur = cur[matched_index]
        else:
            cur = cur.get(part) if isinstance(cur, dict) else None
            if cur is None:
                return
    last = parts[-1]
    if isinstance(cur, dict):
        cur.setdefault(last, []).append(copy.deepcopy(value))


def _match_condition(val: Any, cond: Any) -> bool:
    if isinstance(cond, dict) and any(k.startswith('$') for k in cond):
        for op, target in cond.items():
            if op == '$in':
                if val not in target:
                    return False
            elif op == '$ne':
                if isinstance(val, list):
                    if target in val:
                        return False
                elif val == target:
                    return False
            elif op == '$lte':
                if val is None or val > target:
                    return False
            elif op == '$exists':
                exists = val is not None
                if bool(target) != exists:
                    return False
            elif op == '$elemMatch':
                if not isinstance(val, list):
                    return False
                if not any(_match_doc(item, target)[0] for item in val):
                    return False
        return True
    if isinstance(val, list):
        return cond in val
    return val == cond


def _match_doc(doc: dict, query: dict) -> tuple[bool, int | None]:
    matched_idx: int | None = None
    for key, cond in query.items():
        if key == '$and':
            for sub in cond:
                ok, idx = _match_doc(doc, sub)
                if not ok:
                    return False, None
                if idx is not None:
                    matched_idx = idx
            continue
        if key == '$or':
            if not any(_match_doc(doc, sub)[0] for sub in cond):
                return False, None
            continue

        if '.' in key and not (isinstance(cond, dict) and '$elemMatch' in cond):
            parts = key.split('.')
            root = doc.get(parts[0])
            if isinstance(root, list):
                sub_key = '.'.join(parts[1:])
                found = False
                for i, item in enumerate(root):
                    if isinstance(item, dict) and _match_condition(_get_nested(item, sub_key), cond):
                        found = True
                        if matched_idx is None:
                            matched_idx = i
                        break
                if not found:
                    return False, None
                continue

        val = _get_nested(doc, key) if '.' in key else doc.get(key)
        if isinstance(cond, dict) and '$elemMatch' in cond:
            if not isinstance(val, list):
                return False, None
            sub_match = None
            for i, item in enumerate(val):
                if isinstance(item, dict) and _match_doc(item, cond['$elemMatch'])[0]:
                    sub_match = i
                    break
            if sub_match is None:
                return False, None
            matched_idx = sub_match
        elif not _match_condition(val, cond):
            return False, None
    return True, matched_idx


def _apply_projection(doc: dict, projection: dict | None, matched_idx: int | None = None) -> dict:
    out = copy.deepcopy(doc)
    if not projection:
        return out
    includes = {k: v for k, v in projection.items() if v}
    excludes = {k for k, v in projection.items() if not v}
    if includes:
        res: dict[str, Any] = {}
        if '_id' not in excludes and '_id' in out:
            res['_id'] = out['_id']
        for k, v in includes.items():
            if isinstance(v, dict) and '$elemMatch' in v and isinstance(out.get(k), list):
                match = next((copy.deepcopy(item) for item in out[k] if _match_doc(item, v['$elemMatch'])[0]), None)
                if match is not None:
                    res[k] = [match]
            elif '.' in k:
                root_key, sub_key = k.split('.', 1)
                if isinstance(out.get(root_key), list):
                    res[root_key] = [{sub_key: item[sub_key]} for item in out[root_key] if isinstance(item, dict) and sub_key in item]
                elif isinstance(out.get(root_key), dict) and sub_key in out[root_key]:
                    res.setdefault(root_key, {})[sub_key] = out[root_key][sub_key]
            elif k in out:
                res[k] = out[k]
        return res
    for k in excludes:
        out.pop(k, None)
    return out


class MemoryCollection:
    """Thread-safe PyMongo-compatible in-memory collection for zero-config cloud demos."""

    def __init__(self, name: str, store: dict[str, list[dict]], lock: Lock, persist_cb):
        self.name = name
        self._store = store
        self._lock = lock
        self._persist = persist_cb
        self._store.setdefault(name, [])

    def _rows(self) -> list[dict]:
        return self._store[self.name]

    def find_one(self, query: dict, projection: dict | None = None) -> dict | None:
        with self._lock:
            for doc in self._rows():
                ok, idx = _match_doc(doc, query)
                if ok:
                    return _apply_projection(doc, projection, idx)
        return None

    def find(self, query: dict, projection: dict | None = None) -> _MemoryCursor:
        with self._lock:
            results = []
            for doc in self._rows():
                ok, idx = _match_doc(doc, query)
                if ok:
                    results.append(_apply_projection(doc, projection, idx))
            return _MemoryCursor(results)

    def insert_one(self, doc: dict) -> None:
        with self._lock:
            self._rows().append(copy.deepcopy(doc))
            self._persist()

    def _apply_update(self, doc: dict, update: Any, matched_idx: int | None) -> None:
        if isinstance(update, list):
            # Support the assignment recovery pipeline used in recover_assignment
            for stage in update:
                if '$set' in stage and 'assignments' in stage['$set']:
                    concat = stage['$set']['assignments'].get('$concatArrays', [])
                    if len(concat) == 2:
                        map_expr, lit_expr = concat
                        dept_cond = map_expr['$map']['in']['$cond']
                        target_dept = dept_cond[0]['$eq'][1]
                        new_event = dept_cond[1]['$mergeObjects'][1]['events']['$concatArrays'][1][0]
                        updated_at = dept_cond[1]['$mergeObjects'][1]['updatedAt']
                        new_item = lit_expr['$literal'][0]
                        for a in doc.get('assignments', []):
                            if a.get('departmentId') == target_dept:
                                a['updatedAt'] = copy.deepcopy(updated_at)
                                a.setdefault('events', []).append(copy.deepcopy(new_event))
                        doc.setdefault('assignments', []).append(copy.deepcopy(new_item))
            return
        if '$set' in update:
            for k, v in update['$set'].items():
                _set_nested(doc, k, v, matched_idx)
        if '$push' in update:
            for k, v in update['$push'].items():
                _push_nested(doc, k, v, matched_idx)

    def update_one(self, query: dict, update: Any) -> _UpdateResult:
        with self._lock:
            for doc in self._rows():
                ok, idx = _match_doc(doc, query)
                if ok:
                    self._apply_update(doc, update, idx)
                    self._persist()
                    return _UpdateResult(1)
        return _UpdateResult(0)

    def find_one_and_update(
        self,
        query: dict,
        update: dict,
        upsert: bool = False,
        return_document: Any = ReturnDocument.AFTER,
        projection: dict | None = None,
    ) -> dict | None:
        with self._lock:
            for doc in self._rows():
                ok, idx = _match_doc(doc, query)
                if ok:
                    before = _apply_projection(doc, projection, idx)
                    self._apply_update(doc, update, idx)
                    self._persist()
                    return before if return_document == ReturnDocument.BEFORE else _apply_projection(doc, projection, idx)
            if upsert:
                new_doc = copy.deepcopy(update.get('$setOnInsert', {}))
                if '_id' not in new_doc and '_id' in query:
                    new_doc['_id'] = query['_id']
                self._apply_update(new_doc, {k: v for k, v in update.items() if k != '$setOnInsert'}, None)
                self._rows().append(new_doc)
                self._persist()
                return _apply_projection(new_doc, projection, None)
        return None


class MemoryStore:
    def __init__(self, path: str | None = None):
        self._lock = Lock()
        self._path = Path(path) if path else None
        self._data: dict[str, list[dict]] = {}
        self._load()
        self.support_requests = MemoryCollection('support_requests', self._data, self._lock, self._save)
        self.support_journeys = MemoryCollection('support_journeys', self._data, self._lock, self._save)
        self.sharing_drafts = MemoryCollection('sharing_drafts', self._data, self._lock, self._save)
        self.users = MemoryCollection('users', self._data, self._lock, self._save)

    def _load(self) -> None:
        if not self._path or not self._path.exists():
            return
        try:
            raw = json.loads(self._path.read_text(encoding='utf-8'))
            self._data = _decode_dates(raw)
        except Exception:
            self._data = {}

    def _save(self) -> None:
        if not self._path:
            return
        try:
            self._path.parent.mkdir(parents=True, exist_ok=True)
            self._path.write_text(json.dumps(_encode_dates(self._data)), encoding='utf-8')
        except Exception:
            pass


def _encode_dates(obj: Any) -> Any:
    if isinstance(obj, datetime):
        return {'__dt__': obj.astimezone(timezone.utc).isoformat()}
    if isinstance(obj, dict):
        return {k: _encode_dates(v) for k, v in obj.items()}
    if isinstance(obj, list):
        return [_encode_dates(v) for v in obj]
    return obj


def _decode_dates(obj: Any) -> Any:
    if isinstance(obj, dict):
        if '__dt__' in obj and len(obj) == 1:
            return datetime.fromisoformat(obj['__dt__'])
        return {k: _decode_dates(v) for k, v in obj.items()}
    if isinstance(obj, list):
        return [_decode_dates(v) for v in obj]
    return obj


def init_storage():
    """Return (backend_mode, ping_fn, support_requests, support_journeys, sharing_drafts, users)."""
    allow_memory = os.getenv('ALLOW_MEMORY_STORE', 'false').lower() == 'true'
    uri = os.getenv('MONGODB_URI', '').strip()
    db_name = os.getenv('MONGODB_DATABASE', 'carebridge')

    if uri or not allow_memory:
        kwargs: dict[str, Any] = {'serverSelectionTimeoutMS': 8000, 'tz_aware': True}
        if uri.startswith('mongodb+srv://') or 'mongodb.net' in uri:
            kwargs['tlsCAFile'] = certifi.where()
        client = MongoClient(uri or 'mongodb://127.0.0.1:27017', **kwargs)
        try:
            if allow_memory:
                client.admin.command('ping')
            db = client[db_name]
            try:
                db.users.create_index('email', unique=True)
            except Exception:
                pass
            return 'mongodb', (lambda: client.admin.command('ping')), db.support_requests, db.support_journeys, db.sharing_drafts, db.users
        except PyMongoError as exc:
            logging.getLogger(__name__).warning('MongoDB unavailable (%s: %s); falling back to memory store', type(exc).__name__, str(exc)[:180])
            if not allow_memory:
                raise

    snap_path = os.getenv('DEMO_STORE_PATH', '/tmp/carebridge_demo_store.json') if os.name != 'nt' else None
    mem = MemoryStore(snap_path)
    return 'memory-demo', (lambda: {'ok': 1}), mem.support_requests, mem.support_journeys, mem.sharing_drafts, mem.users
