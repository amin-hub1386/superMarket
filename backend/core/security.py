"""احراز هویت و مدیریت نشست — بدون تغییر در معماری موجود (API ساده JSON)."""
import secrets
from datetime import timedelta
from functools import wraps

from django.utils import timezone
from django.contrib.auth.hashers import make_password, check_password
from django.http import JsonResponse
from django.views.decorators.csrf import csrf_exempt
from django.views.decorators.http import require_http_methods

from .models import Operator, UserSession
from .audit import audit, set_current_operator

SESSION_HOURS = 12
DEFAULT_USER = 'admin'
DEFAULT_PASS = 'admin1234'


def _json_error(msg, status=400):
    return JsonResponse({'ok': False, 'error': msg}, status=status)


def _body(request):
    if not request.body:
        return {}
    import json
    return json.loads(request.body.decode('utf-8'))


def ensure_default_operator():
    """بار اول: ساخت کاربر پیش‌فرض (بعد از اولین ورود باید رمز عوض شود)."""
    if Operator.objects.count() == 0:
        Operator.objects.create(
            username=DEFAULT_USER, display_name='مدیر سوپرمارکت',
            password_hash=make_password(DEFAULT_PASS))


def _session_from_request(request):
    token = request.headers.get('X-Auth-Token', '')
    if not token:
        return None
    s = UserSession.objects.filter(token=token).first()
    if not s:
        return None
    if s.expires_at < timezone.now():
        s.delete()
        return None
    return s


def protected(view):
    """دیکوریتور محافظت — همه APIهای مالی/انبار باید توکن معتبر داشته باشند."""
    @wraps(view)
    def wrapper(request, *args, **kwargs):
        s = _session_from_request(request)
        if not s:
            return _json_error('نشست نامعتبر است — دوباره وارد شوید', 401)
        s.save()  # به‌روزرسانی last_seen
        set_current_operator(s.operator.username)
        return view(request, *args, **kwargs)
    return wrapper


def cleanup_sessions():
    UserSession.objects.filter(expires_at__lt=timezone.now()).delete()


@require_http_methods(['POST'])
@csrf_exempt
def login(request):
    ensure_default_operator()
    cleanup_sessions()
    d = _body(request)
    username = str(d.get('username') or '').strip()
    password = str(d.get('password') or '')
    if not username or not password:
        return _json_error('نام کاربری و رمز عبور را وارد کنید')
    op = Operator.objects.filter(username=username).first()
    if not op or not check_password(password, op.password_hash):
        return _json_error('نام کاربری یا رمز عبور اشتباه است', 401)
    token = secrets.token_hex(24)
    UserSession.objects.create(
        operator=op, token=token,
        expires_at=timezone.now() + timedelta(hours=SESSION_HOURS))
    op.last_login = timezone.now()
    op.save()
    set_current_operator(op.username)
    audit('login', 'operator', op.id, f'ورود {op.username}', before=None, after={'username': op.username})
    return JsonResponse({'ok': True, 'data': {
        'token': token,
        'operator': op.to_dict(),
        'expiresAt': (timezone.now() + timedelta(hours=SESSION_HOURS)).isoformat(),
    }})


@require_http_methods(['POST'])
@csrf_exempt
def logout(request):
    s = _session_from_request(request)
    if s:
        name = s.operator.username
        s.delete()
        audit('logout', 'operator', '', f'خروج {name}')
    return JsonResponse({'ok': True, 'data': True})


@require_http_methods(['POST'])
@csrf_exempt
def change_password(request):
    s = _session_from_request(request)
    if not s:
        return _json_error('نشست نامعتبر است', 401)
    set_current_operator(s.operator.username)
    d = _body(request)
    old = str(d.get('oldPassword') or '')
    new = str(d.get('newPassword') or '')
    if len(new) < 6:
        return _json_error('رمز جدید باید حداقل ۶ کاراکتر باشد')
    if not check_password(old, s.operator.password_hash):
        return _json_error('رمز فعلی اشتباه است')
    s.operator.password_hash = make_password(new)
    s.operator.save()
    audit('update', 'operator', s.operator.id, 'تغییر رمز عبور',
          before=None, after={'username': s.operator.username, 'passwordChanged': True})
    return JsonResponse({'ok': True, 'data': True})


@require_http_methods(['GET'])
@csrf_exempt
def me(request):
    s = _session_from_request(request)
    if not s:
        return _json_error('نشست نامعتبر است', 401)
    return JsonResponse({'ok': True, 'data': {
        'operator': s.operator.to_dict(),
        'expiresAt': s.expires_at.isoformat(),
        'lastSeen': s.last_seen.isoformat(),
        'mustChangeDefault': (
            s.operator.password_hash and _is_default_password(s.operator)
        ),
    }})


def _is_default_password(op):
    try:
        return check_password(DEFAULT_PASS, op.password_hash)
    except Exception:
        return False


@require_http_methods(['GET'])
@csrf_exempt
def sessions(request):
    """مدیریت نشست — فهرست نشست‌های فعال کاربر جاری"""
    s = _session_from_request(request)
    if not s:
        return _json_error('نشست نامعتبر است', 401)
    cleanup_sessions()
    active = UserSession.objects.filter(operator=s.operator).order_by('-last_seen')
    return JsonResponse({'ok': True, 'data': [
        {'token': x.token[:8] + '…', 'createdAt': x.created_at.isoformat(),
         'lastSeen': x.last_seen.isoformat(), 'current': x.id == s.id}
        for x in active
    ]})