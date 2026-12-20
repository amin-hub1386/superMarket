"""کنترل صحت اطلاعات مالی — شناسایی مغایرت‌ها بدون تغییر داده."""
from collections import defaultdict

from django.db import models as dj_models
from django.http import JsonResponse
from django.views.decorators.csrf import csrf_exempt
from django.views.decorators.http import require_http_methods

from .models import Transaction, TransactionItem, Product, Account, Party, PurchaseItem, Waste, StockCount


def _integrity_errors_fast():
    """فقط خطاهای سخت مغایرت — برای موتور هشدار داشبورد (سریع، بدون warnings)."""
    errors = []
    for t in Transaction.objects.filter(type='income').prefetch_related('items'):
        items = list(t.items.all())
        if not items:
            if not t.party_id:
                errors.append(f'تراکنش درآمد {t.id.hex[:8]} بدون قلم و طرف حساب — احتمالاً ثبت ناقص')
            continue
        amount = int(round(sum(i.sell_price * i.qty for i in items)))
        cost = int(round(sum(i.buy_price * i.qty for i in items)))
        if t.amount != amount or t.cost != cost or t.profit != t.amount - t.cost:
            errors.append(f'فروش {t.id.hex[:8]} ({t.date}): مبلغ/هزینه/سود با اقلام آن هم‌خوانی ندارد')
    neg = [p.name for p in Product.objects.filter(stock__lt=0)]
    if neg:
        errors.append('موجودی منفی: ' + '، '.join(neg))
    return errors


@require_http_methods(['GET'])
@csrf_exempt
def integrity_check(request):
    """بررسی صحت محاسبات و شناسایی مغایرت‌ها.

    بررسی‌ها:
    1. هر فروش: مبلغ/هزینه/سود با اقلام آن تراکنش هم‌خوانی دارد؟
    2. موجودی محصولات منفی؟
    3. مانده حساب‌ها و طرف‌حساب‌ها با جمع تراکنش‌ها هم‌خوانی دارد؟
    4. تراکنش‌های تکراری (نوع+تاریخ+مبلغ+دسته)؟
    5. جمع درآمد/هزینه/سود عمومی.
    """
    errors, warnings = [], []

    # ۱) هم‌خوانی هر فروش با اقلامش
    bad_sales = 0
    for t in Transaction.objects.filter(type='income').prefetch_related('items'):
        items = list(t.items.all())
        if not items:
            # دریافت/واریز بدون قلم کالا فقط با «طرف حساب» مجاز است
            if t.party_id:
                if t.amount <= 0:
                    errors.append(f'دریافت {t.id.hex[:8]} ({t.date}): مبلغ نامعتبر')
                    bad_sales += 1
                continue
            warnings.append(
                f'تراکنش درآمد {t.id.hex[:8]} ({t.date} — {t.amount:,} تومان) '
                f'نه قلم کالایی دارد و نه طرف حسابی — ممکن است ثبت ناقص باشد')
            bad_sales += 1
            continue
        amount = int(round(sum(i.sell_price * i.qty for i in items)))
        cost = int(round(sum(i.buy_price * i.qty for i in items)))
        if t.amount != amount:
            errors.append(f'فروش {t.id.hex[:8]} ({t.date}): مبلغ {t.amount:,} با اقلام ({amount:,}) هم‌خوانی ندارد')
            bad_sales += 1
        if t.cost != cost:
            errors.append(f'فروش {t.id.hex[:8]} ({t.date}): هزینه کالا {t.cost:,} با اقلام ({cost:,}) هم‌خوانی ندارد')
            bad_sales += 1
        if t.profit != t.amount - t.cost:
            errors.append(f'فروش {t.id.hex[:8]}: سود ({t.profit:,}) = مبلغ − هزینه نیست')
            bad_sales += 1

    # ۲) موجودی منفی
    neg = [p.name for p in Product.objects.filter(stock__lt=0)]
    if neg:
        errors.append('موجودی منفی: ' + '، '.join(neg))

    # ۳) مانده حساب‌ها و طرف‌حساب‌ها (شامل انتقال‌ها)
    from .models import Transfer
    for a in Account.objects.all():
        bal = a.opening_balance + sum(
            (t.amount if t.type == 'income' else -t.amount)
            for t in Transaction.objects.filter(account=a))
        bal -= Transfer.objects.filter(from_account=a).aggregate(s=dj_models.Sum('amount'))['s'] or 0
        bal += Transfer.objects.filter(to_account=a).aggregate(s=dj_models.Sum('amount'))['s'] or 0
        if a.balance() != bal:
            errors.append(f'حساب {a.name}: مانده محاسبه‌شده ناهم‌خوان است ({a.balance()} vs {bal})')
    for p in Party.objects.all():
        bal = sum((t.amount if t.type == 'income' else -t.amount)
                  for t in Transaction.objects.filter(party=p))
        if p.balance() != bal:
            errors.append(f'طرف‌حساب {p.name}: مانده ناهم‌خوان است')

    # ۴) تراکنش‌های تکراری
    groups = defaultdict(list)
    for t in Transaction.objects.all():
        groups[(t.type, t.date, t.amount, t.category, t.note)].append(t)
    for key, ts in groups.items():
        if len(ts) > 1:
            warnings.append(
                f'{len(ts)} تراکنش مشابه ({ts[0].type == "income" and "فروش" or "هزینه"} — '
                f'{ts[0].date} — {ts[0].amount:,} تومان — «{ts[0].note[:40]}») '
                f'ممکن است تکراری باشد')

    # ۵) جاری‌های کلی
    txs = Transaction.objects.all()
    income = sum(t.amount for t in txs.filter(type='income'))
    expense = sum(t.amount for t in txs.filter(type='expense'))
    profit = sum(t.profit for t in txs.filter(type='income'))

    # ۶) تراکنش فروش بدون اثر انبارِ معکوس‌پذیر (قلم بدون محصول زنده)
    orphan_items = TransactionItem.objects.filter(product=None).count()
    if orphan_items:
        warnings.append(f'{orphan_items} قلم فروش به محصول حذف‌شده اشاره می‌کند (فقط اطلاع)')

    summary = {
        'transactions': txs.count(),
        'sales': txs.filter(type='income').count(),
        'expenses': txs.filter(type='expense').count(),
        'income': income,
        'expense': expense,
        'profit': profit,
        'balance': income - expense,
        'cashBalance': sum(a.balance() for a in Account.objects.filter(type='cash')),
        'bankBalance': sum(a.balance() for a in Account.objects.filter(type='bank')),
        'products': Product.objects.filter(active=True).count(),
        'inventoryValue': int(round(sum(p.buy_price * p.stock for p in Product.objects.filter(active=True)))),
        'badSales': bad_sales,
    }

    return JsonResponse({'ok': True, 'data': {
        'healthy': len(errors) == 0,
        'errors': errors[:50],
        'warnings': warnings[:50],
        'summary': summary,
    }})