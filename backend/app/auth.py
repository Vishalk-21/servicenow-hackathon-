from __future__ import annotations

import base64
import hashlib
import hmac
import json
import os
import secrets
import time
from typing import Any


def _secret() -> bytes:
    raw = os.getenv('AUTH_SECRET') or os.getenv('DEMO_STAFF_PASSWORD') or 'carebridge-demo-auth-secret-v1'
    return raw.encode('utf-8')


def hash_password(password: str) -> str:
    salt = secrets.token_hex(16)
    digest = hashlib.pbkdf2_hmac('sha256', password.encode('utf-8'), salt.encode('utf-8'), 120_000).hex()
    return f'pbkdf2_sha256${salt}${digest}'


def verify_password(password: str, stored: str) -> bool:
    try:
        algo, salt, digest = stored.split('$', 2)
        if algo != 'pbkdf2_sha256':
            return False
        candidate = hashlib.pbkdf2_hmac('sha256', password.encode('utf-8'), salt.encode('utf-8'), 120_000).hex()
        return hmac.compare_digest(candidate, digest)
    except Exception:
        return False


def _b64url_encode(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b'=').decode('ascii')


def _b64url_decode(text: str) -> bytes:
    pad = '=' * (-len(text) % 4)
    return base64.urlsafe_b64decode(text + pad)


def issue_token(user: dict[str, Any], ttl_seconds: int = 7 * 24 * 3600) -> str:
    payload = {
        'sub': user['id'],
        'email': user['email'],
        'name': user['name'],
        'role': user.get('role', 'student'),
        'exp': int(time.time()) + ttl_seconds,
    }
    body = _b64url_encode(json.dumps(payload, separators=(',', ':')).encode('utf-8'))
    sig = _b64url_encode(hmac.new(_secret(), body.encode('ascii'), hashlib.sha256).digest())
    return f'{body}.{sig}'


def decode_token(token: str) -> dict[str, Any] | None:
    try:
        body, sig = token.split('.', 1)
        expected = _b64url_encode(hmac.new(_secret(), body.encode('ascii'), hashlib.sha256).digest())
        if not hmac.compare_digest(sig, expected):
            return None
        payload = json.loads(_b64url_decode(body).decode('utf-8'))
        if int(payload.get('exp', 0)) < int(time.time()):
            return None
        return payload
    except Exception:
        return None
