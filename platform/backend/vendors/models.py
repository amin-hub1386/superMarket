import uuid

from django.contrib.auth.models import User
from django.db import models


class AuthToken(models.Model):
    user = models.ForeignKey(User, related_name='platform_tokens', on_delete=models.CASCADE)
    key = models.CharField(max_length=64, unique=True, db_index=True)
    created_at = models.DateTimeField(auto_now_add=True)
    expires_at = models.DateTimeField(db_index=True)

    class Meta:
        ordering = ['-created_at']


class CustomerProfile(models.Model):
    """حساب مشتری: خرید فقط با حساب کاربری انجام می‌شود."""
    user = models.OneToOneField(User, related_name='customer_profile', on_delete=models.CASCADE)
    full_name = models.CharField(max_length=150)
    phone = models.CharField(max_length=20)
    address = models.TextField(blank=True, default='')
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    def to_dict(self):
        return {
            'fullName': self.full_name,
            'phone': self.phone,
            'address': self.address,
            'updatedAt': self.updated_at.isoformat() if self.updated_at else None,
        }


class Vendor(models.Model):
    STATUS_PENDING = 'pending'
    STATUS_APPROVED = 'approved'
    STATUS_REJECTED = 'rejected'
    STATUS_CHOICES = [
        (STATUS_PENDING, 'در انتظار تأیید'),
        (STATUS_APPROVED, 'تأییدشده'),
        (STATUS_REJECTED, 'ردشده'),
    ]

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    user = models.OneToOneField(User, related_name='vendor', on_delete=models.CASCADE)
    owner_name = models.CharField(max_length=150)
    phone = models.CharField(max_length=20)
    status = models.CharField(max_length=12, choices=STATUS_CHOICES, default=STATUS_PENDING, db_index=True)
    rejection_reason = models.TextField(blank=True, default='')
    reviewed_by = models.ForeignKey(
        User, null=True, blank=True, on_delete=models.SET_NULL, related_name='reviewed_vendors')
    reviewed_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['-created_at']

    def to_dict(self):
        store = getattr(self, 'store', None)
        return {
            'id': str(self.id),
            'ownerName': self.owner_name,
            'phone': self.phone,
            'status': self.status,
            'statusLabel': self.get_status_display(),
            'rejectionReason': self.rejection_reason,
            'reviewedAt': self.reviewed_at.isoformat() if self.reviewed_at else None,
            'createdAt': self.created_at.isoformat() if self.created_at else None,
            'updatedAt': self.updated_at.isoformat() if self.updated_at else None,
            'user': {
                'id': self.user_id,
                'username': self.user.username,
                'email': self.user.email,
                'isStaff': self.user.is_staff,
            },
            'store': store.to_dict() if store else None,
        }


class Store(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    vendor = models.OneToOneField(Vendor, related_name='store', on_delete=models.CASCADE)
    name = models.CharField(max_length=200)
    city = models.CharField(max_length=100)
    address = models.TextField()
    phone = models.CharField(max_length=20)
    description = models.TextField(blank=True, default='')
    delivery_available = models.BooleanField(default=True)
    pickup_available = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['name']

    def to_dict(self):
        return {
            'id': str(self.id),
            'name': self.name,
            'city': self.city,
            'address': self.address,
            'phone': self.phone,
            'description': self.description,
            'deliveryAvailable': self.delivery_available,
            'pickupAvailable': self.pickup_available,
            'createdAt': self.created_at.isoformat() if self.created_at else None,
            'updatedAt': self.updated_at.isoformat() if self.updated_at else None,
        }


class Category(models.Model):
    """دسته‌بندی مشترک پلتفرم — فقط مدیر پلتفرم آن را مدیریت می‌کند."""
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    name = models.CharField(max_length=120, unique=True)
    icon = models.CharField(max_length=12, blank=True, default='🛒')
    sort_order = models.PositiveIntegerField(default=0)
    active = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['sort_order', 'name']

    def to_dict(self, product_count=None):
        data = {
            'id': str(self.id),
            'name': self.name,
            'icon': self.icon or '🛒',
            'sortOrder': self.sort_order,
            'active': self.active,
            'createdAt': self.created_at.isoformat() if self.created_at else None,
        }
        if product_count is not None:
            data['productCount'] = product_count
        return data


class Product(models.Model):
    """مالکیت کاتالوگ با فروشگاه است؛ دسته‌بندی از تاکسونومی مشترک پلتفرم می‌آید."""
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    store = models.ForeignKey(Store, related_name='products', on_delete=models.CASCADE)
    category = models.ForeignKey(Category, related_name='products', on_delete=models.PROTECT)
    name = models.CharField(max_length=200)
    description = models.TextField(blank=True, default='')
    price = models.PositiveIntegerField(default=0)  # تومان
    unit = models.CharField(max_length=30, default='عدد')
    stock = models.FloatField(default=0)  # مقدار اعشاری مجاز تا ۳ رقم اعشار
    image_url = models.CharField(max_length=500, blank=True, default='')
    active = models.BooleanField(default=True)  # آرشیو به‌جای حذف فیزیکی
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['-active', 'name']

    def to_dict(self):
        return {
            'id': str(self.id),
            'storeId': str(self.store_id),
            'name': self.name,
            'description': self.description,
            'price': self.price,
            'unit': self.unit,
            'stock': self.stock,
            'inStock': self.stock > 0,
            'imageUrl': self.image_url,
            'active': self.active,
            'category': self.category.to_dict() if self.category_id else None,
            'createdAt': self.created_at.isoformat() if self.created_at else None,
            'updatedAt': self.updated_at.isoformat() if self.updated_at else None,
        }

    def public_dict(self):
        data = self.to_dict()
        data.pop('stock', None)
        data.pop('active', None)
        return data


class Order(models.Model):
    """سفارش مشتری — می‌تواند شامل چند سفارش فرعی از فروشگاه‌های مختلف باشد."""
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    code = models.CharField(max_length=12, unique=True)
    customer = models.ForeignKey(
        User, null=True, blank=True, on_delete=models.SET_NULL, related_name='orders')
    customer_name = models.CharField(max_length=150)
    customer_phone = models.CharField(max_length=20, db_index=True)
    customer_address = models.TextField(blank=True, default='')
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['-created_at']

    def to_dict(self):
        subs = list(self.suborders.all())
        total = sum(s.items_total for s in subs)
        online_payable = sum(
            s.items_total for s in subs
            if s.payment_method == SubOrder.PAYMENT_ONLINE
            and s.payment_status == SubOrder.PAYMENT_UNPAID
            and s.status == SubOrder.STATUS_AWAITING_PAYMENT
        )
        pos_payable = sum(
            s.items_total for s in subs
            if s.payment_method == SubOrder.PAYMENT_POS
            and s.payment_status == SubOrder.PAYMENT_UNPAID
            and s.status in (SubOrder.STATUS_NEW, SubOrder.STATUS_PREPARING, SubOrder.STATUS_READY)
        )
        return {
            'id': str(self.id),
            'code': self.code,
            'customerName': self.customer_name,
            'customerPhone': self.customer_phone,
            'customerAddress': self.customer_address,
            'total': total,
            'onlinePayable': online_payable,
            'posPayable': pos_payable,
            'storeCount': len({str(s.store_id) for s in subs}),
            'suborders': [s.to_dict() for s in subs],
            'createdAt': self.created_at.isoformat() if self.created_at else None,
            'updatedAt': self.updated_at.isoformat() if self.updated_at else None,
        }


class SubOrder(models.Model):
    """سفارش فرعی هر فروشگاه با روش تحویل و پرداخت مستقل."""
    FULFILLMENT_DELIVERY = 'delivery'
    FULFILLMENT_PICKUP = 'pickup'
    FULFILLMENT_CHOICES = [
        (FULFILLMENT_DELIVERY, 'ارسال با اسنپ'),
        (FULFILLMENT_PICKUP, 'تحویل حضوری در فروشگاه'),
    ]

    PAYMENT_ONLINE = 'online'
    PAYMENT_POS = 'pos'
    PAYMENT_METHOD_CHOICES = [
        (PAYMENT_ONLINE, 'پرداخت آنلاین'),
        (PAYMENT_POS, 'پرداخت با کارتخوان در فروشگاه'),
    ]

    PAYMENT_UNPAID = 'unpaid'
    PAYMENT_PAID = 'paid'
    PAYMENT_REFUNDED = 'refunded'
    PAYMENT_STATUS_CHOICES = [
        (PAYMENT_UNPAID, 'پرداخت‌نشده'),
        (PAYMENT_PAID, 'پرداخت‌شده'),
        (PAYMENT_REFUNDED, 'بازپرداخت‌شده'),
    ]

    STATUS_AWAITING_PAYMENT = 'awaiting_payment'
    STATUS_NEW = 'new'
    STATUS_PREPARING = 'preparing'
    STATUS_READY = 'ready'
    STATUS_COMPLETED = 'completed'
    STATUS_CANCELLED = 'cancelled'
    STATUS_EXPIRED = 'expired'
    STATUS_CHOICES = [
        (STATUS_AWAITING_PAYMENT, 'در انتظار پرداخت آنلاین'),
        (STATUS_NEW, 'جدید'),
        (STATUS_PREPARING, 'در حال آماده‌سازی'),
        (STATUS_READY, 'آماده تحویل'),
        (STATUS_COMPLETED, 'تکمیل‌شده'),
        (STATUS_CANCELLED, 'لغوشده'),
        (STATUS_EXPIRED, 'منقضی و لغوشده'),
    ]

    SNAPP_STATUS_LABELS = {
        '': 'درخواست پیک ثبت نشده',
        'requested': 'درخواست پیک اسنپ ثبت شد',
        'accepted': 'پیک اسنپ پذیرفت',
        'delivered': 'تحویل با اسنپ انجام شد',
        'cancelled': 'درخواست پیک اسنپ لغو شد',
        'failed': 'خطا در درخواست پیک اسنپ',
    }

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    order = models.ForeignKey(Order, related_name='suborders', on_delete=models.CASCADE)
    store = models.ForeignKey(Store, related_name='suborders', on_delete=models.PROTECT)
    fulfillment = models.CharField(max_length=12, choices=FULFILLMENT_CHOICES)
    payment_method = models.CharField(max_length=10, choices=PAYMENT_METHOD_CHOICES)
    payment_status = models.CharField(
        max_length=10, choices=PAYMENT_STATUS_CHOICES, default=PAYMENT_UNPAID)
    status = models.CharField(max_length=20, choices=STATUS_CHOICES, default=STATUS_NEW)
    items_total = models.PositiveIntegerField(default=0)
    hold_expires_at = models.DateTimeField(null=True, blank=True, db_index=True)
    paid_at = models.DateTimeField(null=True, blank=True)
    stock_released = models.BooleanField(default=False)
    snapp_tracking_code = models.CharField(max_length=64, blank=True, default='')
    snapp_status = models.CharField(max_length=20, blank=True, default='')
    snapp_requested_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['created_at']

    def status_label(self):
        if self.status == self.STATUS_READY:
            if self.fulfillment == self.FULFILLMENT_PICKUP:
                return 'آماده تحویل حضوری'
            return 'در انتظار پیک اسنپ' if self.snapp_tracking_code else 'آماده ارسال با اسنپ'
        return self.get_status_display()

    def to_dict(self):
        order = self.order
        store = self.store
        items = list(self.items.all())
        return {
            'id': str(self.id),
            'orderCode': order.code,
            'customerName': order.customer_name,
            'customerPhone': order.customer_phone,
            'customerAddress': order.customer_address,
            'storeId': str(self.store_id),
            'storeName': store.name,
            'storeCity': store.city,
            'storeAddress': store.address,
            'storePhone': store.phone,
            'fulfillment': self.fulfillment,
            'fulfillmentLabel': self.get_fulfillment_display(),
            'deliveryProvider': 'snapp' if self.fulfillment == self.FULFILLMENT_DELIVERY else '',
            'snappTrackingCode': self.snapp_tracking_code,
            'snappStatus': self.snapp_status,
            'snappStatusLabel': self.SNAPP_STATUS_LABELS.get(self.snapp_status, self.snapp_status),
            'snappRequestedAt': (
                self.snapp_requested_at.isoformat() if self.snapp_requested_at else None),
            'paymentMethod': self.payment_method,
            'paymentMethodLabel': self.get_payment_method_display(),
            'paymentStatus': self.payment_status,
            'paymentStatusLabel': self.get_payment_status_display(),
            'status': self.status,
            'statusLabel': self.status_label(),
            'itemsTotal': self.items_total,
            'holdExpiresAt': self.hold_expires_at.isoformat() if self.hold_expires_at else None,
            'paidAt': self.paid_at.isoformat() if self.paid_at else None,
            'createdAt': self.created_at.isoformat() if self.created_at else None,
            'updatedAt': self.updated_at.isoformat() if self.updated_at else None,
            'items': [i.to_dict() for i in items],
        }


class OrderItem(models.Model):
    suborder = models.ForeignKey(SubOrder, related_name='items', on_delete=models.CASCADE)
    product = models.ForeignKey(Product, related_name='order_items', on_delete=models.PROTECT)
    product_name = models.CharField(max_length=200)
    unit = models.CharField(max_length=30)
    image_url = models.CharField(max_length=500, blank=True, default='')
    unit_price = models.PositiveIntegerField()
    quantity = models.FloatField()
    line_total = models.PositiveIntegerField()
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['id']

    def to_dict(self):
        return {
            'id': self.id,
            'productId': str(self.product_id),
            'productName': self.product_name,
            'unit': self.unit,
            'imageUrl': self.image_url,
            'unitPrice': self.unit_price,
            'quantity': self.quantity,
            'lineTotal': self.line_total,
        }
