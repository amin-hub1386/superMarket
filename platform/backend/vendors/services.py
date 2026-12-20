"""سرویس‌های دامنه سفارش: آزادسازی موجودی و انقضای سفارش‌های فرعی پرداخت‌نشده."""
import secrets

from django.db import transaction
from django.utils import timezone

from .models import Order, Product, SubOrder


def generate_order_code():
    for _ in range(10):
        code = secrets.token_hex(4).upper()
        if not Order.objects.filter(code=code).exists():
            return code
    raise RuntimeError('امکان تولید کد سفارش یکتا وجود نداشت')


def release_suborder_stock(suborder):
    """بازگرداندن موجودی اقلام سفارش فرعی؛ idempotent با پرچم stock_released."""
    if suborder.stock_released:
        return False
    for item in suborder.items.all():
        product = Product.objects.select_for_update().filter(id=item.product_id).first()
        if not product:
            continue
        product.stock = round(product.stock + item.quantity, 3)
        product.save(update_fields=['stock', 'updated_at'])
    suborder.stock_released = True
    return True


def expire_overdue_suborders():
    """لغو خودکار سفارش‌های فرعی پرداخت‌نشده پس از پایان مهلت ۲۴ ساعته و آزادسازی موجودی."""
    now = timezone.now()
    overdue_ids = list(
        SubOrder.objects.filter(
            hold_expires_at__lte=now,
            payment_status=SubOrder.PAYMENT_UNPAID,
            stock_released=False,
        ).exclude(
            status__in=(
                SubOrder.STATUS_COMPLETED,
                SubOrder.STATUS_CANCELLED,
                SubOrder.STATUS_EXPIRED,
            )
        ).values_list('id', flat=True)
    )
    expired_count = 0
    for sid in overdue_ids:
        with transaction.atomic():
            sub = SubOrder.objects.select_for_update().filter(id=sid).first()
            if not sub or sub.stock_released or sub.payment_status != SubOrder.PAYMENT_UNPAID:
                continue
            if not sub.hold_expires_at or sub.hold_expires_at > timezone.now():
                continue
            if sub.status in (
                SubOrder.STATUS_COMPLETED,
                SubOrder.STATUS_CANCELLED,
                SubOrder.STATUS_EXPIRED,
            ):
                continue
            release_suborder_stock(sub)
            sub.status = SubOrder.STATUS_EXPIRED
            sub.hold_expires_at = None
            sub.save(update_fields=[
                'stock_released', 'status', 'hold_expires_at', 'updated_at',
            ])
            expired_count += 1
    return expired_count
