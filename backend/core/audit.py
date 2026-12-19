import json
from threading import local
from .models import AuditLog

# کاربر جاری در طول یک درخواست (با دیکوریتور current_operator ست می‌شود)
_ctx = local()


def set_current_operator(name):
    _ctx.name = name


def get_current_operator():
    return getattr(_ctx, 'name', '')


def _dump(v):
    if v is None or v == '':
        return ''
    if isinstance(v, str):
        try:
            json.loads(v)
            return v
        except (ValueError, TypeError):
            pass
    try:
        return json.dumps(v, ensure_ascii=False, default=str)
    except (TypeError, ValueError):
        return str(v)


def audit(action, model, obj_id='', detail='', before=None, after=None):
    """ثبت تاریخچه: نوع عملیات، مدل، قبل/بعد از تغییر، توضیح، کاربر عامل"""
    try:
        AuditLog.objects.create(
            action=action, model_name=model,
            obj_id=str(obj_id or ''), detail=str(detail or '')[:500],
            before_data=_dump(before), after_data=_dump(after),
            operator=get_current_operator(),
        )
    except Exception:
        pass