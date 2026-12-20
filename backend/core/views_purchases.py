import json
from django.http import JsonResponse
from django.views.decorators.csrf import csrf_exempt
from django.views.decorators.http import require_http_methods
from .models import (
    Product, Transaction, Supplier, PurchaseInvoice, PurchaseItem,
    Waste, StockCount,
)
from .audit import audit
from .views import is_valid_jalali, qty_value


def ok(data):
    return JsonResponse({'ok': True, 'data': data})


def err(msg, status=400):
    return JsonResponse({'ok': False, 'error': msg}, status=status)


def body(request):
    if not request.body:
        return {}
    return json.loads(request.body.decode('utf-8'))


def _get(model, pk):
    try:
        return model.objects.get(id=pk)
    except (model.DoesNotExist, ValueError, TypeError):
        return None


# ================= تأمین‌کنندگان =================

@require_http_methods(['GET', 'POST'])
@csrf_exempt
def suppliers(request):
    if request.method == 'GET':
        return ok([s.to_dict() for s in Supplier.objects.all()])
    d = body(request)
    name = str(d.get('name') or '').strip()
    if not name:
        return err('نام تأمین‌کننده را وارد کنید')
    s = Supplier.objects.create(
        name=name, phone=str(d.get('phone') or ''), note=str(d.get('note') or ''))
    audit('create', 'supplier', s.id, name)
    return ok(s.to_dict())


@require_http_methods(['PATCH', 'DELETE'])
@csrf_exempt
def supplier_detail(request, sid):
    s = _get(Supplier, sid)
    if not s:
        return err('تأمین‌کننده یافت نشد', 404)
    before = s.to_dict()
    if request.method == 'DELETE':
        # حذف فیزیکی ممنوع — فقط آرشیو
        if s.active:
            s.active = False
            s.save()
            audit('update', 'supplier', sid, f'آرشیو {s.name}', before=before, after=s.to_dict())
        return ok(s.to_dict())
    d = body(request)
    if 'active' in d:
        s.active = bool(d.get('active'))
    if 'name' in d and str(d.get('name')).strip():
        s.name = str(d.get('name')).strip()
    if 'phone' in d:
        s.phone = str(d.get('phone') or '').strip()
    if 'note' in d:
        s.note = str(d.get('note') or '')
    s.save()
    audit('update', 'supplier', sid, f'ویرایش {s.name}', before=before, after=s.to_dict())
    return ok(s.to_dict())


# ================= فاکتور خرید =================

@require_http_methods(['GET', 'POST'])
@csrf_exempt
def purchases(request):
    if request.method == 'GET':
        return ok([i.to_dict() for i in PurchaseInvoice.objects.all()])

    d = body(request)
    date = str(d.get('date') or '')
    if not is_valid_jalali(date):
        return err('تاریخ نامعتبر است')
    items_req = d.get('items') or []
    if not items_req:
        return err('حداقل یک قلم کالا وارد کنید')

    supplier = _get(Supplier, d.get('supplierId'))
    total = 0
    lines = []
    for it in items_req:
        p = _get(Product, it.get('productId'))
        if not p:
            return err('محصول حذف شده است')
        if not p.active:
            return err(f'«{p.name}» آرشیو شده است')
        qty = qty_value(it.get('qty') or 0)
        if qty <= 0:
            return err('تعداد نامعتبر است')
        price = int(it.get('unitPrice') or 0)
        if price < 0:
            return err('قیمت خرید نامعتبر است')
        lines.append((p, qty, price))
        total += qty * price
    total = int(round(total))

    inv = PurchaseInvoice.objects.create(
        supplier=supplier, date=date, total=total,
        note=str(d.get('note') or ''))
    for p, qty, price in lines:
        p.stock = round(p.stock + qty, 3)   # ورود کالا به انبار
        if price > 0:
            p.buy_price = price  # به‌روزرسانی قیمت خرید
        p.save()
        PurchaseItem.objects.create(
            invoice=inv, product=p, name=p.name, qty=qty,
            unit_price=price, unit=p.unit)

    # ثبت خودکار هزینه خرید در دفاتر مالی
    Transaction.objects.create(
        type='expense', date=date, category='خرید کالا',
        note=(f'فاکتور خرید از {supplier.name}' if supplier else 'فاکتور خرید') + f' ({inv.id.hex[:8]})',
        amount=total, cost=0, profit=0)
    audit('create', 'purchase', inv.id, f'{total} تومان')
    return ok(inv.to_dict())


@require_http_methods(['DELETE'])
@csrf_exempt
def purchase_detail(request, iid):
    inv = _get(PurchaseInvoice, iid)
    if not inv:
        return err('فاکتور یافت نشد', 404)
    # برگشت موجودی (تا سقف موجودی فعلی)
    for item in inv.items.all():
        if item.product:
            item.product.stock = max(0, round(item.product.stock - item.qty, 3))
            item.product.save()
    inv.delete()
    audit('delete', 'purchase', iid)
    return ok(True)


# ================= ضایعات =================

@require_http_methods(['GET', 'POST'])
@csrf_exempt
def wastes(request):
    if request.method == 'GET':
        return ok([w.to_dict() for w in Waste.objects.all()])
    d = body(request)
    date = str(d.get('date') or '')
    if not is_valid_jalali(date):
        return err('تاریخ نامعتبر است')
    p = _get(Product, d.get('productId'))
    if not p:
        return err('محصول یافت نشد')
    qty = qty_value(d.get('qty') or 0)
    if qty <= 0:
        return err('تعداد نامعتبر است')
    if qty > p.stock + 1e-9:
        return err(f'موجودی {p.name} کافی نیست ({p.stock} {p.unit})')
    p.stock = round(p.stock - qty, 3)
    p.save()
    w = Waste.objects.create(
        product=p, name=p.name, qty=qty,
        unit_cost=p.buy_price, reason=str(d.get('reason') or ''), date=date)
    audit('create', 'waste', w.id, f'{p.name}×{qty}')
    return ok(w.to_dict())


# ================= انبارگردانی =================

@require_http_methods(['GET', 'POST'])
@csrf_exempt
def stockcounts(request):
    if request.method == 'GET':
        return ok([c.to_dict() for c in StockCount.objects.all()])

    d = body(request)
    date = str(d.get('date') or '')
    if not is_valid_jalali(date):
        return err('تاریخ نامعتبر است')
    rows = d.get('rows') or []
    if not rows:
        return err('ردیفی برای انبارگردانی ارسال نشده')

    created = []
    for r in rows:
        p = _get(Product, r.get('productId'))
        if not p:
            return err('محصول حذف شده است')
        counted = qty_value(r.get('counted') or 0)
        if counted < 0:
            return err('تعداد شمارش نامعتبر است')
        diff = round(counted - p.stock, 3)
        if abs(diff) < 1e-9:
            continue
        c = StockCount.objects.create(
            product=p, name=p.name, system_qty=p.stock,
            counted_qty=counted, diff=diff, date=date)
        p.stock = counted   # تنظیم موجودی با شمارش واقعی
        p.save()
        created.append(c.to_dict())
    audit('create', 'stockcount', '', f'{len(created)} ردیف')
    return ok(created)