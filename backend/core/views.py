import json
from django.http import JsonResponse
from django.views.decorators.csrf import csrf_exempt
from django.views.decorators.http import require_http_methods
from .models import Product, Transaction, TransactionItem, Account, Party
from .audit import audit


def _account(d):
    try:
        return Account.objects.get(id=d.get('accountId'))
    except (Account.DoesNotExist, ValueError, TypeError):
        return None


def _party(d):
    try:
        return Party.objects.get(id=d.get('partyId'))
    except (Party.DoesNotExist, ValueError, TypeError):
        return None


def ok(data):
    return JsonResponse({'ok': True, 'data': data})


def err(msg, status=400):
    return JsonResponse({'ok': False, 'error': msg}, status=status)


def body(request):
    if not request.body:
        return {}
    return json.loads(request.body.decode('utf-8'))


def get_product(pid):
    try:
        return Product.objects.get(id=pid)
    except (Product.DoesNotExist, ValueError, TypeError):
        return None


# ================= Products =================

def product_from_request(d):
    return {
        'name': str(d.get('name', '')).strip(),
        'buy_price': int(d.get('buyPrice') or 0),
        'sell_price': int(d.get('sellPrice') or 0),
        'stock': int(d.get('stock') or 0),
        'unit': str(d.get('unit') or 'عدد').strip() or 'عدد',
        'min_stock': int(d.get('minStock') or 0),
        'expiry': str(d.get('expiry') or ''),
        'barcode': str(d.get('barcode') or '').strip(),
    }


@require_http_methods(['GET', 'POST'])
@csrf_exempt
def products(request):
    if request.method == 'GET':
        return ok([p.to_dict() for p in Product.objects.all()])

    d = body(request)
    f = product_from_request(d)
    if not f['name']:
        return err('نام محصول را وارد کنید')
    if f['buy_price'] <= 0:
        return err('قیمت خرید معتبر وارد کنید')
    if f['sell_price'] <= 0:
        return err('قیمت فروش معتبر وارد کنید')
    if f['stock'] < 0:
        return err('موجودی معتبر وارد کنید')
    if f['expiry'] and not is_valid_jalali(f['expiry']):
        return err('تاریخ انقضا نامعتبر (مثال: 1403-09-15)')
    if Product.objects.filter(name=f['name']).exists():
        return err('محصولی با این نام قبلاً ثبت شده')

    p = Product.objects.create(**f)
    audit('create', 'product', p.id, f'افزودن {p.name}', after=p.to_dict())
    return ok(p.to_dict())


@require_http_methods(['PATCH', 'DELETE'])
@csrf_exempt
def product_detail(request, pid):
    p = get_product(pid)
    if not p:
        return err('محصول یافت نشد', 404)

    if request.method == 'DELETE':
        if request.GET.get('confirm') != 'yes':
            return err('برای حذف محصول، تأیید صریح لازم است (?confirm=yes)', 409)
        before = p.to_dict()
        p.delete()
        audit('delete', 'product', pid, f'حذف {before["name"]}', before=before)
        return ok(True)

    d = body(request)
    before = p.to_dict()
    f2 = product_from_request({**before, **d})
    if not f2['name']:
        return err('نام محصول خالی است')
    if (Product.objects.exclude(id=p.id)
            .filter(name=f2['name']).exists()):
        return err('محصولی با این نام قبلاً ثبت شده')
    for k, v in f2.items():
        setattr(p, k, v)
    p.save()
    audit('update', 'product', p.id, f'ویرایش {p.name}', before=before, after=p.to_dict())
    return ok(p.to_dict())


def is_valid_jalali(s):
    try:
        y, m, d = s.split('-')
        y, m, d = int(y), int(m), int(d)
        return 1300 <= y <= 1500 and 1 <= m <= 12 and 1 <= d <= 31
    except (ValueError, AttributeError):
        return False


# ================= Transactions =================

def make_sale(d):
    date = str(d.get('date') or '')
    if not is_valid_jalali(date):
        return None, 'تاریخ نامعتبر است'
    items_req = d.get('items') or []
    if not items_req:
        return None, 'سبد خالی است'

    # جلوگیری از ثبت تکراری
    lines, total, cost = [], 0, 0
    for it in items_req:
        p = get_product(it.get('productId'))
        if not p:
            return None, 'محصول حذف شده است'
        qty = int(it.get('qty') or 1)
        if qty < 1:
            return None, 'تعداد نامعتبر است'
        if p.stock < qty:
            return None, f'موجودی {p.name} کافی نیست'
        lines.append((p, qty))
        total += p.sell_price * qty
        cost += p.buy_price * qty
    if not d.get('confirmDup'):
        dup = _looks_duplicate(d, total, 'income')
        if dup:
            return None, (
                f'این فروش ظاهراً تکراری است (مشابه در همین چند دقیقه ثبت شده: '
                f'{dup.amount:,} تومان — {dup.note[:40]}…). برای ثبت عمدی، گزینه «تکراری است، ثبت کن» را بزنید')

    t = Transaction.objects.create(
        type='income', date=date,
        category=str(d.get('category') or 'فروش نقدی'),
        note=str(d.get('note') or '') or '، '.join(
            f'{p.name}×{q}' for p, q in lines),
        amount=total, cost=cost, profit=total - cost,
        account=_account(d), party=_party(d),
    )
    for p, qty in lines:
        p.stock -= qty
        p.save()
        TransactionItem.objects.create(
            transaction=t, product=p, name=p.name, qty=qty,
            sell_price=p.sell_price, buy_price=p.buy_price, unit=p.unit)
    audit('create', 'transaction', t.id, f'فروش {total}')
    return t, None


def make_expense(d):
    date = str(d.get('date') or '')
    if not is_valid_jalali(date):
        return None, 'تاریخ نامعتبر است'
    amount = int(d.get('amount') or 0)
    if amount <= 0:
        return None, 'مبلغ معتبر وارد کنید'
    if not d.get('confirmDup'):
        dup = _looks_duplicate(d, amount, 'expense')
        if dup and dup.category == str(d.get('category') or ''):
            return None, (
                f'این هزینه ظاهراً تکراری است (مشابه همین امروز ثبت شده: '
                f'{dup.amount:,} تومان). برای ثبت عمدی، گزینه «تکراری است، ثبت کن» را بزنید')
    t = Transaction.objects.create(
        type='expense', date=date,
        category=str(d.get('category') or 'سایر هزینه'),
        note=str(d.get('note') or ''),
        amount=amount, cost=0, profit=0,
        account=_account(d), party=_party(d),
    )
    audit('create', 'transaction', t.id, f'هزینه {amount}')
    return t, None


@require_http_methods(['GET', 'POST'])
@csrf_exempt
def transactions(request):
    if request.method == 'GET':
        return ok([t.to_dict() for t in Transaction.objects.all()])

    d = body(request)
    t, error = (make_sale(d) if d.get('type') == 'income'
                else make_expense(d))
    if error:
        return err(error)
    return ok(t.to_dict())


def _looks_duplicate(d, amount, tx_type):
    """جلوگیری از ثبت تراکنش تکراری: مشابهِ کاملِ در ۲ دقیقه اخیر"""
    import datetime as dt
    from django.utils import timezone
    window = timezone.now() - dt.timedelta(minutes=2)
    dup = (Transaction.objects
           .filter(type=tx_type, date=str(d.get('date') or ''),
                   amount=amount,
                   created_at__gte=window))
    for x in dup:
        same_items = True
        if tx_type == 'income':
            req = {i.get('productId'): i.get('qty') for i in (d.get('items') or [])}
            cur = {str(i.product_id): i.qty for i in x.items.all()}
            same_items = (req == cur)
        if same_items:
            return x
    return None


@require_http_methods(['DELETE'])
@csrf_exempt
def transaction_detail(request, tid):
    """حذف تراکنش — با تأیید صریح؛ برای فروش، موجودی به انبار برمی‌گردد."""
    if request.GET.get('confirm') != 'yes':
        return err('برای حذف تراکنش، تأیید صریح لازم است (?confirm=yes)', 409)
    try:
        t = Transaction.objects.get(id=tid)
    except (Transaction.DoesNotExist, ValueError, TypeError):
        return err('تراکنش یافت نشد', 404)
    before = t.to_dict()

    # restore stock for sales
    if t.type == 'income':
        for item in t.items.all():
            if item.product:
                item.product.stock += item.qty
                item.product.save()
    t.delete()
    audit('delete', 'transaction', tid,
          f'حذف {"فروش" if before["type"] == "income" else "هزینه"} {before["amount"]:,}'
          + (' — موجودی به انبار برگشت' if before['type'] == 'income' else ''),
          before=before)
    return ok(True)


@require_http_methods(['POST'])
@csrf_exempt
def transactions_clear(request):
    """پاک کردن همه تراکنش‌ها — با تأیید صریح (محافظت از داده مالی)."""
    if request.GET.get('confirm') != 'yes':
        return err('برای پاک‌کردن همه تراکنش‌ها، تأیید صریح لازم است (?confirm=yes)', 409)
    count = Transaction.objects.count()
    if count == 0:
        return ok(0)
    # پشتیبان اضطراری قبل از پاک‌کردن — جلوگیری از از دست رفتن اطلاعات
    from .views_system import create_backup
    safety = create_backup('pre-clear')
    Transaction.objects.all().delete()
    audit('delete', 'transaction', '', f'پاک‌کردن {count} تراکنش (پشتیبان: {safety})')
    return ok(count)


# ================= Stats =================

@require_http_methods(['GET'])
@csrf_exempt
def stats(request):
    txs = Transaction.objects.all()
    income = sum(t.amount for t in txs if t.type == 'income')
    expense = sum(t.amount for t in txs if t.type == 'expense')
    profit = sum(t.profit for t in txs if t.type == 'income')

    products = Product.objects.all()
    inventory_value = sum(p.buy_price * p.stock for p in products)

    return ok({
        'balance': income - expense,
        'income': income,
        'expense': expense,
        'profit': profit,
        'productCount': products.count(),
        'inventoryValue': inventory_value,
        'cashBalance': sum(a.balance() for a in Account.objects.filter(type='cash')),
        'bankBalance': sum(a.balance() for a in Account.objects.filter(type='bank')),
    })