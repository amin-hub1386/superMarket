from django.db.models import Sum, F
from django.http import JsonResponse
from django.views.decorators.csrf import csrf_exempt
from django.views.decorators.http import require_http_methods
from .models import Product, Transaction, TransactionItem, PurchaseItem, Waste
from .views_accounting import _tx_in_range


@require_http_methods(['GET'])
@csrf_exempt
def dashboard(request):
    qs = _tx_in_range(request)
    income = sum(t.amount for t in qs.filter(type='income'))
    expense = sum(t.amount for t in qs.filter(type='expense'))
    profit = sum(t.profit for t in qs.filter(type='income'))

    # پرفروش‌ها / کم‌فروش‌ها (بر اساس تعداد و مبلغ فروش)
    agg = {}
    for it in TransactionItem.objects.all():
        a = agg.setdefault(it.name, {'name': it.name, 'qty': 0, 'amount': 0})
        a['qty'] += it.qty
        a['amount'] += it.sell_price * it.qty
    sales = sorted(agg.values(), key=lambda s: -s['qty'])

    # روزانه (۷ روز اخیر بر اساس تاریخ رشته‌ای شمسی از سمت کلاینت محاسبه نمی‌شود؛
    # اینجا بر اساس ماه/روز رشته‌ای در دیتابیس گزارش می‌گیریم)
    daily = {}
    for t in qs:
        d = daily.setdefault(t.date, {'date': t.date, 'income': 0, 'expense': 0, 'profit': 0})
        if t.type == 'income':
            d['income'] += t.amount
            d['profit'] += t.profit
        else:
            d['expense'] += t.amount
    daily = sorted(daily.values(), key=lambda d: d['date'], reverse=True)[:30]

    products = list(Product.objects.filter(active=True))
    low_stock = [
        {'id': str(p.id), 'name': p.name, 'stock': p.stock,
         'minStock': p.min_stock, 'unit': p.unit}
        for p in products if p.min_stock > 0 and p.stock <= p.min_stock
    ]

    return JsonResponse({'ok': True, 'data': {
        'income': income, 'expense': expense, 'profit': profit,
        'salesCount': qs.filter(type='income').count(),
        'topSellers': sales[:10],
        'lowSellers': sorted(sales, key=lambda s: s['qty'])[:10],
        'daily': daily,
        'lowStock': low_stock,
    }})