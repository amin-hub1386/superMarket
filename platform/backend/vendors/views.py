from datetime import timedelta
import uuid

from django.contrib.auth import authenticate
from django.contrib.auth.models import User
from django.core.exceptions import ValidationError
from django.core.validators import URLValidator, validate_email
from django.db import transaction
from django.db.models import Count, Q
from django.utils import timezone
from django.views.decorators.csrf import csrf_exempt
from django.views.decorators.http import require_http_methods

from .auth import (
    auth_required,
    issue_token,
    json_error,
    json_ok,
    parse_body,
    staff_required,
    vendor_required,
)
from .models import (
    Category,
    CustomerProfile,
    Order,
    OrderItem,
    Product,
    Store,
    SubOrder,
    Vendor,
)
from .services import (
    expire_overdue_suborders,
    generate_order_code,
    release_suborder_stock,
)
from .delivery import SnappDeliveryError, request_snapp_delivery

_URL_VALIDATOR = URLValidator(schemes=['http', 'https'])
ORDER_HOLD_HOURS = 24
_DIGIT_TRANSLATION = str.maketrans('۰۱۲۳۴۵۶۷۸۹٠١٢٣٤٥٦٧٨٩', '01234567890123456789')


def _str(data, key, default='', max_len=None):
    value = data.get(key, default)
    if value is None:
        value = ''
    value = str(value).strip()
    if max_len and len(value) > max_len:
        value = value[:max_len]
    return value


def _email_or_error(raw):
    email = raw.strip()
    if not email:
        return '', None
    try:
        validate_email(email)
    except ValidationError:
        return '', 'ایمیل معتبر نیست'
    return email, None


def _parse_int(value, default=None):
    try:
        return int(str(value).replace(',', '').replace('٬', '').strip())
    except (TypeError, ValueError):
        return default


def _parse_float(value, default=None):
    try:
        return round(float(str(value).replace('٫', '.').replace(',', '').strip()), 3)
    except (TypeError, ValueError):
        return default


def _normalize_phone(raw):
    value = str(raw or '').translate(_DIGIT_TRANSLATION)
    digits = ''.join(ch for ch in value if ch.isdigit())
    if digits.startswith('0098'):
        digits = '0' + digits[4:]
    elif digits.startswith('98') and len(digits) >= 12:
        digits = '0' + digits[2:]
    elif digits.startswith('9') and len(digits) == 10:
        digits = '0' + digits
    return digits


def _valid_phone(phone):
    return 10 <= len(phone) <= 13 and phone.startswith('0')


def _user_payload(user, vendor=None):
    if user.is_staff:
        role = 'admin'
    elif vendor is not None:
        role = 'vendor'
    else:
        role = 'customer'
    return {
        'id': user.id,
        'username': user.username,
        'email': user.email,
        'isStaff': user.is_staff,
        'role': role,
    }


def _vendor_for(user):
    return Vendor.objects.select_related('store', 'user').filter(user=user).first()


def _session_payload(user):
    vendor = _vendor_for(user)
    customer = CustomerProfile.objects.filter(user=user).first()
    return {
        'user': _user_payload(user, vendor),
        'vendor': vendor.to_dict() if vendor else None,
        'customer': customer.to_dict() if customer else None,
    }


def _token_payload(user, token, expires_at):
    payload = _session_payload(user)
    payload['token'] = token
    payload['expiresAt'] = expires_at.isoformat()
    return payload


# ================= Auth =================

@require_http_methods(['POST'])
@csrf_exempt
def register(request):
    d = parse_body(request)
    username = _str(d, 'username')
    password = str(d.get('password') or '')
    email, email_error = _email_or_error(_str(d, 'email'))
    owner_name = _str(d, 'ownerName', max_len=150)
    phone = _str(d, 'phone', max_len=20)
    store_name = _str(d, 'storeName', max_len=200)
    city = _str(d, 'city', max_len=100)
    address = _str(d, 'address')
    description = _str(d, 'description')
    delivery = bool(d.get('deliveryAvailable', True))
    pickup = bool(d.get('pickupAvailable', True))

    if email_error:
        return json_error(email_error)
    if len(username) < 3 or len(username) > 30 or any(ch.isspace() for ch in username):
        return json_error('نام کاربری باید ۳ تا ۳۰ کاراکتر و بدون فاصله باشد')
    if len(password) < 6:
        return json_error('رمز عبور باید حداقل ۶ کاراکتر باشد')
    if not owner_name:
        return json_error('نام و نام خانوادگی مسئول فروشگاه را وارد کنید')
    if not phone:
        return json_error('شماره تماس را وارد کنید')
    if not store_name:
        return json_error('نام فروشگاه را وارد کنید')
    if not city:
        return json_error('شهر را وارد کنید')
    if not address:
        return json_error('نشانی فروشگاه را وارد کنید')
    if not delivery and not pickup:
        return json_error('حداقل یکی از روش‌های ارسال یا تحویل حضوری باید فعال باشد')
    if User.objects.filter(username__iexact=username).exists():
        return json_error('این نام کاربری قبلاً ثبت شده است')

    with transaction.atomic():
        user = User.objects.create_user(username=username, email=email, password=password)
        vendor = Vendor.objects.create(user=user, owner_name=owner_name, phone=phone)
        Store.objects.create(
            vendor=vendor,
            name=store_name,
            city=city,
            address=address,
            phone=phone,
            description=description,
            delivery_available=delivery,
            pickup_available=pickup,
        )

    token, expires_at = issue_token(user)
    return json_ok(_token_payload(user, token, expires_at), status=201)


@require_http_methods(['POST'])
@csrf_exempt
def register_customer(request):
    d = parse_body(request)
    username = _str(d, 'username')
    password = str(d.get('password') or '')
    email, email_error = _email_or_error(_str(d, 'email'))
    full_name = _str(d, 'fullName', max_len=150)
    raw_phone = _str(d, 'phone')
    phone = _normalize_phone(raw_phone)
    address = _str(d, 'address')

    if email_error:
        return json_error(email_error)
    if len(username) < 3 or len(username) > 30 or any(ch.isspace() for ch in username):
        return json_error('نام کاربری باید ۳ تا ۳۰ کاراکتر و بدون فاصله باشد')
    if len(password) < 6:
        return json_error('رمز عبور باید حداقل ۶ کاراکتر باشد')
    if len(full_name) < 2:
        return json_error('نام و نام خانوادگی را وارد کنید')
    if not _valid_phone(phone):
        return json_error('شماره تماس معتبر وارد کنید (مثلاً 09121234567)')
    if User.objects.filter(username__iexact=username).exists():
        return json_error('این نام کاربری قبلاً ثبت شده است')

    with transaction.atomic():
        user = User.objects.create_user(username=username, email=email, password=password)
        CustomerProfile.objects.create(
            user=user, full_name=full_name, phone=phone, address=address)

    token, expires_at = issue_token(user)
    return json_ok(_token_payload(user, token, expires_at), status=201)


@require_http_methods(['POST'])
@csrf_exempt
def login(request):
    d = parse_body(request)
    username = _str(d, 'username')
    password = str(d.get('password') or '')
    if not username or not password:
        return json_error('نام کاربری و رمز عبور را وارد کنید')

    candidate = User.objects.filter(username__iexact=username).first()
    user = authenticate(request, username=candidate.username, password=password) if candidate else None
    if not user or not user.is_active:
        return json_error('نام کاربری یا رمز عبور اشتباه است', 401)

    token, expires_at = issue_token(user)
    return json_ok(_token_payload(user, token, expires_at))


@require_http_methods(['POST'])
@csrf_exempt
@auth_required
def logout(request):
    request.auth_token.delete()
    return json_ok(True)


@require_http_methods(['GET'])
@csrf_exempt
@auth_required
def me(request):
    return json_ok(_session_payload(request.user))


# ================= Vendor profile =================

@require_http_methods(['GET', 'PATCH'])
@csrf_exempt
@vendor_required
def vendor_profile(request):
    vendor = request.vendor

    if request.method == 'GET':
        return json_ok(vendor.to_dict())

    d = parse_body(request)
    store = vendor.store
    resubmitted = vendor.status == Vendor.STATUS_REJECTED

    if 'email' in d:
        email, email_error = _email_or_error(_str(d, 'email'))
        if email_error:
            return json_error(email_error)
        request.user.email = email
        request.user.save(update_fields=['email'])

    if 'ownerName' in d:
        owner_name = _str(d, 'ownerName', max_len=150)
        if not owner_name:
            return json_error('نام و نام خانوادگی مسئول فروشگاه را وارد کنید')
        vendor.owner_name = owner_name
    if 'phone' in d:
        phone = _str(d, 'phone', max_len=20)
        if not phone:
            return json_error('شماره تماس را وارد کنید')
        vendor.phone = phone

    if 'storeName' in d:
        store_name = _str(d, 'storeName', max_len=200)
        if not store_name:
            return json_error('نام فروشگاه را وارد کنید')
        store.name = store_name
    if 'city' in d:
        city = _str(d, 'city', max_len=100)
        if not city:
            return json_error('شهر را وارد کنید')
        store.city = city
    if 'address' in d:
        address = _str(d, 'address')
        if not address:
            return json_error('نشانی فروشگاه را وارد کنید')
        store.address = address
    if 'phone' in d:
        store.phone = vendor.phone
    if 'description' in d:
        store.description = _str(d, 'description')

    delivery = bool(d.get('deliveryAvailable', store.delivery_available))
    pickup = bool(d.get('pickupAvailable', store.pickup_available))
    if not delivery and not pickup:
        return json_error('حداقل یکی از روش‌های ارسال یا تحویل حضوری باید فعال باشد')
    store.delivery_available = delivery
    store.pickup_available = pickup

    if resubmitted:
        vendor.status = Vendor.STATUS_PENDING
        vendor.rejection_reason = ''
        vendor.reviewed_by = None
        vendor.reviewed_at = None

    vendor.save()
    store.save()
    return json_ok(vendor.to_dict())


# ================= Admin review =================

def _vendor_by_id(vid):
    return Vendor.objects.select_related('store', 'user').filter(id=vid).first()


@require_http_methods(['GET'])
@csrf_exempt
@staff_required
def admin_vendors(request):
    status = request.GET.get('status', '').strip()
    allowed = {Vendor.STATUS_PENDING, Vendor.STATUS_APPROVED, Vendor.STATUS_REJECTED}
    qs = Vendor.objects.select_related('store', 'user')
    if status in allowed:
        qs = qs.filter(status=status)

    stats = {'pending': 0, 'approved': 0, 'rejected': 0, 'total': Vendor.objects.count()}
    for row in Vendor.objects.values('status').annotate(count=Count('id')):
        stats[row['status']] = row['count']

    return json_ok({
        'stats': stats,
        'vendors': [v.to_dict() for v in qs.order_by('-created_at')],
    })


@require_http_methods(['POST'])
@csrf_exempt
@staff_required
def admin_approve_vendor(request, vid):
    vendor = _vendor_by_id(vid)
    if not vendor:
        return json_error('فروشنده یافت نشد', 404)
    vendor.status = Vendor.STATUS_APPROVED
    vendor.rejection_reason = ''
    vendor.reviewed_by = request.user
    vendor.reviewed_at = timezone.now()
    vendor.save()
    return json_ok(vendor.to_dict())


@require_http_methods(['POST'])
@csrf_exempt
@staff_required
def admin_reject_vendor(request, vid):
    vendor = _vendor_by_id(vid)
    if not vendor:
        return json_error('فروشنده یافت نشد', 404)
    d = parse_body(request)
    reason = _str(d, 'reason')
    if len(reason) < 3:
        return json_error('دلیل رد را وارد کنید (حداقل ۳ کاراکتر)')
    vendor.status = Vendor.STATUS_REJECTED
    vendor.rejection_reason = reason
    vendor.reviewed_by = request.user
    vendor.reviewed_at = timezone.now()
    vendor.save()
    return json_ok(vendor.to_dict())


# ================= Public stores =================

@require_http_methods(['GET'])
@csrf_exempt
def public_stores(request):
    stores = Store.objects.filter(
        vendor__status=Vendor.STATUS_APPROVED
    ).annotate(
        active_products=Count(
            'products',
            filter=Q(products__active=True, products__category__active=True),
        )
    ).select_related('vendor').order_by('name')
    data = []
    for store in stores:
        item = store.to_dict()
        item['ownerName'] = store.vendor.owner_name
        item['productCount'] = store.active_products
        data.append(item)
    return json_ok({'stores': data, 'count': len(data)})


@require_http_methods(['GET'])
@csrf_exempt
def public_categories(request):
    categories = Category.objects.filter(active=True).order_by('sort_order', 'name')
    return json_ok({'categories': [c.to_dict() for c in categories]})


@require_http_methods(['GET'])
@csrf_exempt
def public_store_detail(request, sid):
    store = Store.objects.select_related('vendor').filter(
        id=sid, vendor__status=Vendor.STATUS_APPROVED
    ).first()
    if not store:
        return json_error('فروشگاه یافت نشد', 404)
    products = Product.objects.filter(
        store=store, active=True, category__active=True
    ).select_related('category').order_by('category__sort_order', 'name')
    data = store.to_dict()
    data['ownerName'] = store.vendor.owner_name
    data['productCount'] = products.count()
    data['products'] = [p.public_dict() for p in products]
    return json_ok(data)


# ================= Vendor catalog =================

def _product_fields(data, store, product=None):
    name = _str(data, 'name', product.name if product else '', max_len=200) \
        if (product is None or 'name' in data) else product.name
    if not name:
        return None, 'نام محصول را وارد کنید'

    if product is None or 'categoryId' in data:
        raw_category = str(data.get('categoryId') or '').strip()
        try:
            category = Category.objects.filter(id=raw_category, active=True).first() if raw_category else None
        except (ValidationError, ValueError):
            category = None
        if not category:
            return None, 'دسته‌بندی معتبر انتخاب کنید'
    else:
        category = product.category

    if product is None or 'price' in data:
        price = _parse_int(data.get('price'), None)
        if price is None or price <= 0:
            return None, 'قیمت باید عددی بزرگ‌تر از صفر باشد'
    else:
        price = product.price

    if product is None or 'stock' in data:
        stock = _parse_float(data.get('stock', 0), None)
        if stock is None or stock < 0:
            return None, 'موجودی باید عددی صفر یا بیشتر باشد'
    else:
        stock = product.stock

    if product is None or 'unit' in data:
        unit = _str(data, 'unit', product.unit if product else 'عدد', max_len=30)
        if not unit:
            return None, 'واحد فروش را وارد کنید'
    else:
        unit = product.unit

    description = _str(data, 'description', product.description if product else '') \
        if (product is None or 'description' in data) else product.description
    image_url = _str(data, 'imageUrl', product.image_url if product else '', max_len=500) \
        if (product is None or 'imageUrl' in data) else product.image_url
    if image_url:
        try:
            _URL_VALIDATOR(image_url)
        except ValidationError:
            return None, 'نشانی تصویر باید با http یا https شروع شود'

    if product is None or 'active' in data:
        active = bool(data.get('active', True)) if product is None else bool(data.get('active', product.active))
    else:
        active = product.active

    duplicates = Product.objects.filter(store=store, name__iexact=name)
    if product is not None:
        duplicates = duplicates.exclude(pk=product.pk)
    if duplicates.exists():
        return None, 'محصولی با این نام در فروشگاه شما وجود دارد'

    return {
        'name': name,
        'category': category,
        'price': price,
        'stock': stock,
        'unit': unit,
        'description': description,
        'image_url': image_url,
        'active': active,
    }, None


@require_http_methods(['GET', 'POST'])
@csrf_exempt
@vendor_required
def vendor_products(request):
    store = request.vendor.store

    if request.method == 'GET':
        qs = Product.objects.filter(store=store).select_related('category')
        status = request.GET.get('status', '').strip()
        if status == 'active':
            qs = qs.filter(active=True)
        elif status == 'archived':
            qs = qs.filter(active=False)
        products = qs.order_by('-active', 'name')
        return json_ok({'products': [p.to_dict() for p in products], 'count': products.count()})

    data = parse_body(request)
    fields, error = _product_fields(data, store)
    if error:
        return json_error(error)
    product = Product.objects.create(store=store, **fields)
    return json_ok(product.to_dict(), status=201)


@require_http_methods(['GET', 'PATCH', 'DELETE'])
@csrf_exempt
@vendor_required
def vendor_product_detail(request, pid):
    product = Product.objects.select_related('category', 'store').filter(
        id=pid, store=request.vendor.store
    ).first()
    if not product:
        return json_error('محصول یافت نشد', 404)

    if request.method == 'GET':
        return json_ok(product.to_dict())

    if request.method == 'DELETE':
        product.active = False
        product.save()
        return json_ok(product.to_dict())

    data = parse_body(request)
    fields, error = _product_fields(data, product.store, product)
    if error:
        return json_error(error)
    for key, value in fields.items():
        setattr(product, key, value)
    product.save()
    return json_ok(product.to_dict())


# ================= Admin categories =================

@require_http_methods(['GET', 'POST'])
@csrf_exempt
@staff_required
def admin_categories(request):
    if request.method == 'GET':
        categories = Category.objects.annotate(
            product_count=Count('products')
        ).order_by('sort_order', 'name')
        return json_ok({
            'categories': [c.to_dict(c.product_count) for c in categories],
            'count': categories.count(),
        })

    data = parse_body(request)
    name = _str(data, 'name', max_len=120)
    icon = _str(data, 'icon', '🛒', max_len=12) or '🛒'
    sort_order = _parse_int(data.get('sortOrder', 0), 0)
    if sort_order is None or sort_order < 0:
        sort_order = 0
    if not name:
        return json_error('نام دسته‌بندی را وارد کنید')
    if Category.objects.filter(name__iexact=name).exists():
        return json_error('دسته‌بندی با این نام از قبل وجود دارد')
    category = Category.objects.create(
        name=name, icon=icon, sort_order=sort_order, active=bool(data.get('active', True)))
    return json_ok(category.to_dict(0), status=201)


@require_http_methods(['PATCH'])
@csrf_exempt
@staff_required
def admin_category_detail(request, cid):
    category = Category.objects.filter(id=cid).first()
    if not category:
        return json_error('دسته‌بندی یافت نشد', 404)

    data = parse_body(request)
    if 'name' in data:
        name = _str(data, 'name', max_len=120)
        if not name:
            return json_error('نام دسته‌بندی را وارد کنید')
        if Category.objects.filter(name__iexact=name).exclude(pk=category.pk).exists():
            return json_error('دسته‌بندی با این نام از قبل وجود دارد')
        category.name = name
    if 'icon' in data:
        category.icon = _str(data, 'icon', '🛒', max_len=12) or '🛒'
    if 'sortOrder' in data:
        sort_order = _parse_int(data.get('sortOrder'), category.sort_order)
        if sort_order is None or sort_order < 0:
            return json_error('ترتیب نمایش باید عددی صفر یا بیشتر باشد')
        category.sort_order = sort_order
    if 'active' in data:
        category.active = bool(data.get('active'))
    category.save()
    return json_ok(category.to_dict(category.products.count()))


# ================= Customer orders (multi-store cart, account required) =================

@require_http_methods(['GET', 'POST'])
@csrf_exempt
@auth_required
def orders(request):
    if request.method == 'GET':
        expire_overdue_suborders()
        order_rows = Order.objects.filter(customer=request.user).prefetch_related(
            'suborders__store', 'suborders__items'
        ).order_by('-created_at')
        data = [order.to_dict() for order in order_rows]
        return json_ok({'orders': data, 'count': len(data)})

    expire_overdue_suborders()
    d = parse_body(request)
    profile = CustomerProfile.objects.filter(user=request.user).first()

    if 'customerName' in d:
        customer_name = _str(d, 'customerName', max_len=150)
    else:
        customer_name = profile.full_name if profile else ''
    if 'customerPhone' in d:
        phone = _normalize_phone(d.get('customerPhone'))
    else:
        phone = profile.phone if profile else ''
    if 'customerAddress' in d:
        address = _str(d, 'customerAddress')
    else:
        address = profile.address if profile else ''

    if len(customer_name) < 2:
        return json_error('نام و نام خانوادگی را وارد کنید')
    if not _valid_phone(phone):
        return json_error('شماره تماس معتبر وارد کنید (مثلاً 09121234567)')

    raw_items = d.get('items')
    if not isinstance(raw_items, list) or not raw_items:
        return json_error('سبد خرید خالی است')

    quantities = {}
    for row in raw_items:
        if not isinstance(row, dict):
            return json_error('ساختار اقلام سبد خرید نامعتبر است')
        pid = str(row.get('productId') or '').strip()
        qty = _parse_float(row.get('quantity'), None)
        if not pid:
            return json_error('شناسه محصول در سبد خرید نامعتبر است')
        try:
            uuid.UUID(pid)
        except (ValueError, TypeError, AttributeError):
            return json_error('شناسه محصول در سبد خرید نامعتبر است')
        if qty is None or qty <= 0:
            return json_error('تعداد هر محصول باید عددی بزرگ‌تر از صفر باشد')
        qty = round(qty, 3)
        if qty > 100000:
            return json_error('تعداد محصول بیش از حد مجاز است')
        quantities[pid] = round(quantities.get(pid, 0) + qty, 3)

    choice_map = {}
    raw_choices = d.get('suborders')
    if isinstance(raw_choices, list):
        for choice in raw_choices:
            if isinstance(choice, dict) and choice.get('storeId'):
                choice_map[str(choice.get('storeId'))] = choice

    with transaction.atomic():
        products = {
            str(p.id): p
            for p in Product.objects.select_for_update().select_related(
                'store', 'category', 'store__vendor'
            ).filter(id__in=list(quantities.keys()))
        }
        if len(products) != len(quantities):
            return json_error(
                'برخی از محصولات سبد خرید دیگر در دسترس نیستند؛ صفحه فروشگاه را بازخوانی کنید')

        grouped = {}
        for pid, qty in quantities.items():
            product = products[pid]
            if not product.active or not product.category.active:
                return json_error(f'محصول «{product.name}» در حال حاضر قابل سفارش نیست')
            if product.store.vendor.status != Vendor.STATUS_APPROVED:
                return json_error(f'فروشگاه «{product.store.name}» در حال حاضر سفارش نمی‌پذیرد')
            if qty > product.stock + 0.0005:
                return json_error(
                    f'موجودی «{product.name}» کافی نیست (موجودی فعلی: {round(product.stock, 3)})')
            grouped.setdefault(str(product.store_id), []).append((product, qty))

        resolved = []
        needs_address = False
        for store_id, lines in grouped.items():
            store = lines[0][0].store
            choice = choice_map.get(store_id)
            if not choice:
                return json_error(f'روش تحویل و پرداخت فروشگاه «{store.name}» را انتخاب کنید')
            fulfillment = str(choice.get('fulfillment') or '').strip()
            payment_method = str(choice.get('paymentMethod') or '').strip()
            if fulfillment not in (SubOrder.FULFILLMENT_DELIVERY, SubOrder.FULFILLMENT_PICKUP):
                return json_error(f'روش تحویل فروشگاه «{store.name}» نامعتبر است')
            if fulfillment == SubOrder.FULFILLMENT_DELIVERY and not store.delivery_available:
                return json_error(f'ارسال با اسنپ برای فروشگاه «{store.name}» فعال نیست')
            if fulfillment == SubOrder.FULFILLMENT_PICKUP and not store.pickup_available:
                return json_error(f'تحویل حضوری برای فروشگاه «{store.name}» فعال نیست')
            if payment_method not in (SubOrder.PAYMENT_ONLINE, SubOrder.PAYMENT_POS):
                return json_error(f'روش پرداخت فروشگاه «{store.name}» نامعتبر است')
            if payment_method == SubOrder.PAYMENT_POS and fulfillment != SubOrder.FULFILLMENT_PICKUP:
                return json_error(
                    'پرداخت با کارتخوان فقط برای تحویل حضوری در فروشگاه امکان‌پذیر است')
            if fulfillment == SubOrder.FULFILLMENT_DELIVERY:
                needs_address = True
            resolved.append((store, fulfillment, payment_method, lines))

        if needs_address and len(address) < 5:
            return json_error('نشانی کامل تحویل سفارش را برای ارسال با اسنپ وارد کنید')

        now = timezone.now()
        hold_until = now + timedelta(hours=ORDER_HOLD_HOURS)
        CustomerProfile.objects.update_or_create(
            user=request.user,
            defaults={'full_name': customer_name, 'phone': phone, 'address': address},
        )
        order = Order.objects.create(
            code=generate_order_code(),
            customer=request.user,
            customer_name=customer_name,
            customer_phone=phone,
            customer_address=address,
        )
        for store, fulfillment, payment_method, lines in resolved:
            items_total = 0
            item_rows = []
            for product, qty in lines:
                line_total = int(round(product.price * qty))
                items_total += line_total
                item_rows.append(OrderItem(
                    product=product,
                    product_name=product.name,
                    unit=product.unit,
                    image_url=product.image_url,
                    unit_price=product.price,
                    quantity=qty,
                    line_total=line_total,
                ))
                product.stock = max(0.0, round(product.stock - qty, 3))
                product.save(update_fields=['stock', 'updated_at'])

            is_online = payment_method == SubOrder.PAYMENT_ONLINE
            suborder = SubOrder.objects.create(
                order=order,
                store=store,
                fulfillment=fulfillment,
                payment_method=payment_method,
                payment_status=SubOrder.PAYMENT_UNPAID,
                status=(
                    SubOrder.STATUS_AWAITING_PAYMENT if is_online else SubOrder.STATUS_NEW
                ),
                items_total=items_total,
                hold_expires_at=hold_until,
            )
            for row in item_rows:
                row.suborder = suborder
            OrderItem.objects.bulk_create(item_rows)

    order = Order.objects.prefetch_related(
        'suborders__store', 'suborders__items'
    ).get(id=order.id)
    return json_ok(order.to_dict(), status=201)


def _owned_order(user, code):
    return Order.objects.filter(
        code=str(code).strip().upper(), customer=user
    ).first()


@require_http_methods(['GET'])
@csrf_exempt
@auth_required
def order_detail(request, code):
    expire_overdue_suborders()
    order = Order.objects.prefetch_related(
        'suborders__store', 'suborders__items'
    ).filter(code=str(code).strip().upper(), customer=request.user).first()
    if not order:
        return json_error('سفارش یافت نشد', 404)
    return json_ok(order.to_dict())


@require_http_methods(['POST'])
@csrf_exempt
@auth_required
def pay_order(request, code):
    """شبیه‌سازی درگاه پرداخت آنلاین (بدون اتصال به PSP واقعی)."""
    expire_overdue_suborders()
    order = _owned_order(request.user, code)
    if not order:
        return json_error('سفارش یافت نشد', 404)

    now = timezone.now()
    paid_count = 0
    with transaction.atomic():
        subs = SubOrder.objects.select_for_update().filter(
            order=order,
            payment_method=SubOrder.PAYMENT_ONLINE,
            payment_status=SubOrder.PAYMENT_UNPAID,
            status=SubOrder.STATUS_AWAITING_PAYMENT,
        )
        for sub in subs:
            if sub.hold_expires_at and sub.hold_expires_at <= now:
                continue
            sub.payment_status = SubOrder.PAYMENT_PAID
            sub.status = SubOrder.STATUS_NEW
            sub.paid_at = now
            sub.hold_expires_at = None
            sub.save()
            paid_count += 1
    if paid_count == 0:
        return json_error('موردی برای پرداخت آنلاین وجود ندارد یا مهلت پرداخت تمام شده است')

    order = Order.objects.prefetch_related(
        'suborders__store', 'suborders__items'
    ).get(id=order.id)
    return json_ok(order.to_dict())


# ================= Vendor suborders =================

@require_http_methods(['GET'])
@csrf_exempt
@vendor_required
def vendor_suborders(request):
    expire_overdue_suborders()
    subs = SubOrder.objects.filter(
        store=request.vendor.store
    ).select_related('store', 'order').prefetch_related('items').order_by('-created_at')
    stats = {'awaiting': 0, 'new': 0, 'preparing': 0, 'ready': 0, 'completed': 0, 'closed': 0}
    data = []
    for sub in subs:
        data.append(sub.to_dict())
        if sub.status == SubOrder.STATUS_AWAITING_PAYMENT:
            stats['awaiting'] += 1
        elif sub.status == SubOrder.STATUS_NEW:
            stats['new'] += 1
        elif sub.status == SubOrder.STATUS_PREPARING:
            stats['preparing'] += 1
        elif sub.status == SubOrder.STATUS_READY:
            stats['ready'] += 1
        elif sub.status == SubOrder.STATUS_COMPLETED:
            stats['completed'] += 1
        else:
            stats['closed'] += 1
    return json_ok({'suborders': data, 'stats': stats, 'count': len(data)})


@require_http_methods(['POST'])
@csrf_exempt
@vendor_required
def vendor_suborder_action(request, sid):
    expire_overdue_suborders()
    action = str(parse_body(request).get('action') or '').strip()
    allowed = {'accept', 'confirm_pos', 'ready', 'request_snapp', 'complete', 'cancel'}
    if action not in allowed:
        return json_error('عملیات نامعتبر است')

    with transaction.atomic():
        sub = SubOrder.objects.select_for_update().select_related(
            'order', 'store'
        ).filter(id=sid, store=request.vendor.store).first()
        if not sub:
            return json_error('سفارش یافت نشد', 404)

        if action == 'confirm_pos':
            if sub.payment_method != SubOrder.PAYMENT_POS:
                return json_error('این سفارش پرداخت آنلاین است')
            if sub.payment_status == SubOrder.PAYMENT_PAID:
                return json_error('پرداخت این سفارش قبلاً تأیید شده است')
            if sub.status not in (
                SubOrder.STATUS_NEW, SubOrder.STATUS_PREPARING, SubOrder.STATUS_READY,
            ):
                return json_error('این سفارش در وضعیت قابل تأیید پرداخت نیست')
            sub.payment_status = SubOrder.PAYMENT_PAID
            sub.paid_at = timezone.now()
            sub.hold_expires_at = None
            sub.save()

        elif action == 'accept':
            if sub.status != SubOrder.STATUS_NEW:
                return json_error('فقط سفارش‌های جدید قابل شروع آماده‌سازی هستند')
            sub.status = SubOrder.STATUS_PREPARING
            sub.save()

        elif action == 'ready':
            if sub.status != SubOrder.STATUS_PREPARING:
                return json_error('ابتدا سفارش را در حال آماده‌سازی قرار دهید')
            sub.status = SubOrder.STATUS_READY
            sub.save()

        elif action == 'request_snapp':
            if sub.fulfillment != SubOrder.FULFILLMENT_DELIVERY:
                return json_error('درخواست پیک اسنپ فقط برای سفارش‌های ارسال با اسنپ است')
            if sub.status != SubOrder.STATUS_READY:
                return json_error('ابتدا سفارش را آماده ارسال با اسنپ کنید')
            if sub.payment_status != SubOrder.PAYMENT_PAID:
                return json_error('پرداخت سفارش هنوز تأیید نشده است')
            if sub.snapp_tracking_code:
                return json_error('درخواست پیک اسنپ برای این سفارش قبلاً ثبت شده است')
            try:
                result = request_snapp_delivery(sub)
            except SnappDeliveryError as exc:
                return json_error(str(exc), 502)
            sub.snapp_tracking_code = result['trackingCode']
            sub.snapp_status = result['status']
            sub.snapp_requested_at = timezone.now()
            sub.save(update_fields=[
                'snapp_tracking_code', 'snapp_status', 'snapp_requested_at', 'updated_at',
            ])

        elif action == 'complete':
            if sub.status != SubOrder.STATUS_READY:
                return json_error('سفارش باید ابتدا آماده تحویل یا ارسال شود')
            if sub.payment_status != SubOrder.PAYMENT_PAID:
                return json_error('برای تکمیل سفارش، ابتدا پرداخت را تأیید کنید')
            if sub.fulfillment == SubOrder.FULFILLMENT_DELIVERY:
                if not sub.snapp_tracking_code:
                    return json_error('برای تکمیل سفارش ارسال با اسنپ، ابتدا پیک اسنپ را درخواست کنید')
                sub.snapp_status = 'delivered'
            sub.status = SubOrder.STATUS_COMPLETED
            sub.hold_expires_at = None
            sub.save()

        elif action == 'cancel':
            if sub.status not in (
                SubOrder.STATUS_AWAITING_PAYMENT,
                SubOrder.STATUS_NEW,
                SubOrder.STATUS_PREPARING,
                SubOrder.STATUS_READY,
            ):
                return json_error('این سفارش قابل لغو نیست')
            release_suborder_stock(sub)
            if sub.payment_status == SubOrder.PAYMENT_PAID:
                sub.payment_status = SubOrder.PAYMENT_REFUNDED
            if sub.fulfillment == SubOrder.FULFILLMENT_DELIVERY and sub.snapp_tracking_code:
                sub.snapp_status = 'cancelled'
            sub.status = SubOrder.STATUS_CANCELLED
            sub.hold_expires_at = None
            sub.save()

    sub = SubOrder.objects.select_related('store', 'order').prefetch_related('items').get(id=sid)
    return json_ok(sub.to_dict())
