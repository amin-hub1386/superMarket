"""احراز هویت ساده با توکن برای برش اول پلتفرم."""
import json
import secrets
from datetime import timedelta
from functools import wraps

from django.conf import settings
from django.http import JsonResponse
from django.utils import timezone

from .models import AuthToken, Vendor


def json_ok(data, status=200):
    return JsonResponse({'ok': True, 'data': data}, status=status)


def json_error(message, status=400):
    return JsonResponse({'ok': False, 'error': message}, status=status)


def parse_body(request):
    if not request.body:
        return {}
    try:
        data = json.loads(request.body.decode('utf-8'))
    except (ValueError, UnicodeDecodeError):
        return {}
    return data if isinstance(data, dict) else {}


def _token_key(request):
    key = request.headers.get('X-Auth-Token', '').strip()
    if key:
        return key
    auth = request.headers.get('Authorization', '').strip()
    if auth.lower().startswith('token '):
        return auth[6:].strip()
    return ''


def current_token(request):
    key = _token_key(request)
    if not key:
        return None
    token = AuthToken.objects.select_related('user').filter(key=key).first()
    if not token:
        return None
    if token.expires_at <= timezone.now():
        token.delete()
        return None
    return token


def current_user(request):
    token = current_token(request)
    if not token or not token.user.is_active:
        return None
    return token.user


def issue_token(user):
    AuthToken.objects.filter(user=user, expires_at__lte=timezone.now()).delete()
    key = secrets.token_hex(32)
    expires_at = timezone.now() + timedelta(hours=settings.PLATFORM_TOKEN_HOURS)
    AuthToken.objects.create(user=user, key=key, expires_at=expires_at)
    return key, expires_at


def auth_required(view):
    @wraps(view)
    def wrapper(request, *args, **kwargs):
        token = current_token(request)
        if not token or not token.user.is_active:
            return json_error('نشست نامعتبر است؛ دوباره وارد شوید', 401)
        request.auth_token = token
        request.user = token.user
        return view(request, *args, **kwargs)
    return wrapper


def staff_required(view):
    @wraps(view)
    @auth_required
    def wrapper(request, *args, **kwargs):
        if not request.user.is_staff:
            return json_error('دسترسی فقط برای مدیر پلتفرم مجاز است', 403)
        return view(request, *args, **kwargs)
    return wrapper


def vendor_required(view):
    @wraps(view)
    @auth_required
    def wrapper(request, *args, **kwargs):
        vendor = Vendor.objects.select_related('store', 'user').filter(user=request.user).first()
        if not vendor:
            return json_error('حساب فروشنده یافت نشد', 403)
        request.vendor = vendor
        return view(request, *args, **kwargs)
    return wrapper
