"""اتصال ارسال سفارش به اسنپ (اسنپ‌باکس).

اگر متغیرهای محیطی `SNAPP_DELIVERY_API_URL` و `SNAPP_DELIVERY_API_KEY` تنظیم شده باشند،
درخواست پیک به صورت واقعی به سرویس اسنپ ارسال می‌شود. در غیر این صورت یک پاسخ
شبیه‌سازی‌شده (فقط برای توسعه/MVP) با کد پیگیری آزمایشی برگردانده می‌شود.
هزینه/کرایه حمل توسط اسنپ محاسبه می‌شود و پلتفرم آن را در مبلغ سفارش حساب نمی‌کند.
"""
import json
import os
import secrets
import urllib.error
import urllib.request


class SnappDeliveryError(Exception):
    """خطای ثبت درخواست پیک اسنپ."""


def snapp_is_configured():
    return bool(
        os.environ.get('SNAPP_DELIVERY_API_URL', '').strip()
        and os.environ.get('SNAPP_DELIVERY_API_KEY', '').strip()
    )


def _extract_tracking_code(body):
    if not isinstance(body, dict):
        return ''
    for key in ('trackingCode', 'tracking_code', 'trackingNumber', 'tracking_number', 'code', 'id'):
        value = body.get(key)
        if value:
            return str(value)
    data = body.get('data')
    if isinstance(data, dict):
        for key in ('trackingCode', 'tracking_code', 'trackingNumber', 'tracking_number', 'code', 'id'):
            value = data.get(key)
            if value:
                return str(value)
    return ''


def _extract_status(body, default='requested'):
    if not isinstance(body, dict):
        return default
    raw = str(body.get('status') or (body.get('data') or {}).get('status') or '').strip().lower()
    aliases = {
        'pending': 'requested',
        'requested': 'requested',
        'created': 'requested',
        'accepted': 'accepted',
        'assigned': 'accepted',
        'delivered': 'delivered',
        'completed': 'delivered',
        'cancelled': 'cancelled',
        'canceled': 'cancelled',
        'failed': 'failed',
    }
    return aliases.get(raw, default)


def request_snapp_delivery(suborder):
    """ثبت درخواست پیک اسنپ برای سفارش فرعی تحویل با اسنپ.

    خروجی: {'trackingCode': str, 'status': str, 'mock': bool}
    """
    order = suborder.order
    store = suborder.store
    url = os.environ.get('SNAPP_DELIVERY_API_URL', '').strip()
    key = os.environ.get('SNAPP_DELIVERY_API_KEY', '').strip()

    if not (url and key):
        return {
            'trackingCode': 'SNB-' + secrets.token_hex(4).upper(),
            'status': 'requested',
            'mock': True,
        }

    payload = {
        'reference': f'{order.code}-{str(suborder.id)[:8]}',
        'orderCode': order.code,
        'origin': {
            'name': store.name,
            'city': store.city,
            'address': store.address,
            'phone': store.phone,
        },
        'destination': {
            'name': order.customer_name,
            'phone': order.customer_phone,
            'address': order.customer_address,
        },
        'itemsTotal': suborder.items_total,
        'note': 'ارسال سفارش مارکت‌پلیس سوپرمارکت',
    }
    callback_url = os.environ.get('SNAPP_DELIVERY_CALLBACK_URL', '').strip()
    if callback_url:
        payload['callbackUrl'] = callback_url

    header_name = os.environ.get('SNAPP_DELIVERY_AUTH_HEADER', 'Authorization').strip() or 'Authorization'
    scheme = os.environ.get('SNAPP_DELIVERY_AUTH_SCHEME', 'Bearer').strip()
    header_value = f'{scheme} {key}'.strip() if scheme else key
    timeout = float(os.environ.get('SNAPP_DELIVERY_TIMEOUT', '15') or 15)

    req = urllib.request.Request(
        url,
        data=json.dumps(payload, ensure_ascii=False).encode('utf-8'),
        method='POST',
        headers={
            'Content-Type': 'application/json',
            'Accept': 'application/json',
            header_name: header_value,
        },
    )
    try:
        with urllib.request.urlopen(req, timeout=timeout) as res:
            raw_body = res.read().decode('utf-8', errors='replace')
    except urllib.error.HTTPError as exc:
        raise SnappDeliveryError(
            f'ثبت درخواست پیک اسنپ ناموفق بود (کد پاسخ {exc.code})') from exc
    except (urllib.error.URLError, TimeoutError, OSError) as exc:
        raise SnappDeliveryError('ارتباط با سرویس اسنپ برقرار نشد؛ دوباره تلاش کنید') from exc

    try:
        body = json.loads(raw_body) if raw_body else {}
    except ValueError as exc:
        raise SnappDeliveryError('پاسخ سرویس اسنپ نامعتبر است') from exc

    if isinstance(body, dict):
        ok_flag = body.get('ok')
        if ok_flag is False or body.get('success') is False:
            message = str(body.get('error') or body.get('message') or 'سرویس اسنپ درخواست را نپذیرفت')
            raise SnappDeliveryError(message)

    tracking_code = _extract_tracking_code(body)
    if not tracking_code:
        raise SnappDeliveryError('سرویس اسنپ کد پیگیری درخواست پیک برنگرداند')
    return {
        'trackingCode': tracking_code,
        'status': _extract_status(body),
        'mock': False,
    }
