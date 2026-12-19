# -*- coding: utf-8 -*-
"""مرکز فرماندهی مدیر — همه اعداد از داده واقعی پایگاه داده استخراج می‌شوند.

مفاهیم تفکیک‌شده:
- فروش (sale)   = تراکنش income «با قلم کالا»
- دریافت        = تراکنش income بدون قلم (مثل قسط نسیه)
- درآمد         = همه تراکنش‌های income
- سود ناخالص    = فروش − بهای خرید کالای فروش‌رفته (COGS)
- سود خالص      = درآمد − همه هزینه‌ها
- مانده صندوق/بانک = افتتاحیه + درآمد − هزینه ± انتقال‌ها (نه فقط فروش − هزینه)
"""
import json
from datetime import datetime, timezone as dt_tz

from django.http import JsonResponse
from django.views.decorators.csrf import csrf_exempt
from django.views.decorators.http import require_http_methods

from .models import (
    Product, Transaction, TransactionItem, Account, Party,
    PurchaseItem, Waste, AuditLog, Transfer, AlertDismiss, MonthlyGoal,
)
from .audit import audit
from .security import protected
from .views import is_valid_jalali

MONTH_NAMES = ['فروردین', 'اردیبهشت', 'خرداد', 'تیر', 'مرداد', 'شهریور',
               'مهر', 'آبان', 'آذر', 'دی', 'بهمن', 'اسفند']


def _ok(data):
    return JsonResponse({'ok': True, 'data': data})


def _err(msg, status=400):
    return JsonResponse({'ok': False, 'error': msg}, status=status)


def _body(request):
    if not request.body:
        return {}
    return json.loads(request.body.decode('utf-8'))


def _today_str():
    from .views_jalali import today_jstr
    return today_jstr()


def _add_days(date_str, days):
    """جمع/کم کردن روز روی رشته تاریخ شمسی (YYYY-MM-DD)"""
    from .views_jalali import jstr_add_days
    return jstr_add_days(date_str, days)


def _month_of(date_str):
    return date_str[:7]


def _sales(qs):
    """جمع فروش (income با قلم کالا) و سود ناخالص"""
    total = profit = 0
    for t in qs.filter(type='income').prefetch_related('items'):
        if t.items.all():
            total += t.amount
            profit += t.profit
    return total, profit


def _pct(cur, prev):
    """درصد تغییر نسبت به دوره قبل — None یعنی دوره قبل داده‌ای ندارد."""
    if not prev:
        return None
    return round((cur - prev) / prev * 100, 1)


# ================= داشبورد اصلی =================

@require_http_methods(['GET'])
@csrf_exempt
@protected
def command(request):
    from_str = request.GET.get('from') or ''
    to_str = request.GET.get('to') or ''
    if not from_str or not to_str or not is_valid_jalali(from_str) or not is_valid_jalali(to_str):
        from_str, to_str = _today_str(), _today_str()

    today = _today_str()
    month = _month_of(today)
    prev_month_last = _add_days(month + '-01', -1)
    prev_month = _month_of(prev_month_last)

    all_tx = list(Transaction.objects.prefetch_related('items').all())
    accounts = list(Account.objects.all())
    products = list(Product.objects.all())

    def tx_in(d1, d2):
        return [t for t in all_tx if d1 <= t.date <= d2]

    def tx_in_month(m):
        return [t for t in all_tx if t.date.startswith(m)]

    # ---------- بخش ۱: خلاصه وضعیت مالی ----------
    today_sales = sum(t.amount for t in tx_in(today, today)
                     if t.type == 'income' and t.items.all())
    yest = _add_days(today, -1)
    yest_sales = sum(t.amount for t in tx_in(yest, yest)
                     if t.type == 'income' and t.items.all())

    month_tx = tx_in_month(month)
    month_sales, month_gross = 0, 0
    month_income = month_expense = 0
    for t in month_tx:
        if t.type == 'income':
            month_income += t.amount
            if t.items.all():
                month_sales += t.amount
                month_gross += t.profit
        else:
            month_expense += t.amount
    month_net = month_income - month_expense  # سود/زیان خالص

    prev_tx = tx_in_month(prev_month)
    prev_sales = sum(t.amount for t in prev_tx
                     if t.type == 'income' and t.items.all())
    prev_income = sum(t.amount for t in prev_tx if t.type == 'income')
    prev_expense = sum(t.amount for t in prev_tx if t.type == 'expense')
    prev_net = prev_income - prev_expense

    cash = sum(a.balance() for a in accounts if a.type == 'cash')
    bank = sum(a.balance() for a in accounts if a.type == 'bank')

    receivables = payables = 0
    for p in Party.objects.all():
        b = p.balance()
        if b > 0:
            receivables += b
        elif b < 0:
            payables += -b

    today_income = sum(t.amount for t in tx_in(today, today) if t.type == 'income')
    today_expense = sum(t.amount for t in tx_in(today, today) if t.type == 'expense')

    summary = {
        'todaySales': today_sales,
        'todaySalesChangePct': _pct(today_sales, yest_sales),
        'monthSales': month_sales,
        'monthSalesChangePct': _pct(month_sales, prev_sales),
        'monthNetProfit': month_net,
        'monthNetProfitChangePct': _pct(month_net, prev_net),
        'monthGrossProfit': month_gross,
        'monthExpense': month_expense,
        'monthExpenseChangePct': _pct(month_expense, prev_expense),
        'cashBalance': cash,
        'bankBalance': bank,
        'receivables': receivables,     # مجموع طلب از مشتریان
        'payables': payables,           # مجموع بدهی ما
        'todayIncome': today_income,
        'todayExpense': today_expense,
        'hasPrevMonthData': prev_income > 0 or prev_expense > 0,
    }

    # ---------- بخش ۲: نمودارها ----------
    def day_series(n):
        out = []
        for i in range(n - 1, -1, -1):
            d = _add_days(today, -i)
            s2, pr = 0, 0
            for t in tx_in(d, d):
                if t.type == 'income' and t.items.all():
                    s2 += t.amount
                    pr += t.profit
            out.append({'date': d, 'sales': s2, 'profit': pr})
        return out

    monthly_map = {}
    for t in all_tx:
        m = _month_of(t.date)
        e = monthly_map.setdefault(m, {'month': m, 'sales': 0, 'income': 0, 'expense': 0, 'profit': 0})
        if t.type == 'income':
            e['income'] += t.amount
            if t.items.all():
                e['sales'] += t.amount
                e['profit'] += t.profit
        else:
            e['expense'] += t.amount
    monthly = sorted(monthly_map.values(), key=lambda x: x['month'])

    charts = {
        'daily7': day_series(7),
        'daily30': day_series(30),
        'monthly': monthly,
        'profitTrend': [{'label': m['month'], 'profit': m['profit'], 'net': m['income'] - m['expense']} for m in monthly],
    }

    # ---------- بخش ۳: وضعیت انبار ----------
    from .views_jalali import days_until_jalali
    inv_total = len(products)
    inv_out = sum(1 for p in products if p.stock <= 0)
    inv_low = sum(1 for p in products if p.min_stock > 0 and 0 < p.stock <= p.min_stock)
    inv_available = sum(1 for p in products if p.stock > 0)
    inv_value = sum(p.buy_price * p.stock for p in products)
    exp_soon, exp_bad = [], []
    for p in products:
        d = days_until_jalali(p.expiry)
        if d is not None:
            if d < 0:
                exp_bad.append((p, d))
            elif d <= 7:
                exp_soon.append((p, d))
    inv_expSoon = len(exp_soon) + len(exp_bad)

    # فروش بازه برای گردش کالا
    range_tx = [t for t in all_tx if from_str <= t.date <= to_str]
    sold_map = {}
    for t in range_tx:
        if t.type != 'income':
            continue
        for it in t.items.all():
            e = sold_map.setdefault(it.name, {'qty': 0, 'amount': 0, 'profit': 0})
            e['qty'] += it.qty
            e['amount'] += it.sell_price * it.qty
            e['profit'] += (it.sell_price - it.buy_price) * it.qty

    # جدول هشدار انبار: کالاهای نیازمند رسیدگی
    need_attention = []
    for p in products:
        if p.stock <= 0:
            status, action = 'ناموجود', 'سفارش فوری'
        elif p.min_stock > 0 and p.stock <= p.min_stock:
            status, action = 'کم‌موجود', 'سفارش مجدد'
        elif p.expiry and days_until_jalali(p.expiry) is not None:
            d = days_until_jalali(p.expiry)
            if d < 0:
                status, action = 'منقضی', 'حذف از قفسه و ثبت ضایعات'
            elif d <= 7:
                status, action = 'نزدیک انقضا', 'تخفیف/پیشنهاد ویژه'
            else:
                continue
        else:
            continue
        need_attention.append({'id': str(p.id), 'name': p.name, 'stock': p.stock,
                               'unit': p.unit, 'minStock': p.min_stock,
                               'status': status, 'action': action})

    inventory = {
        'total': inv_total, 'available': inv_available,
        'low': inv_low, 'out': inv_out, 'expSoon': inv_expSoon,
        'value': inv_value,
        'needAttention': need_attention[:15],
        'slowMovers': [
            {'name': p.name, 'stock': p.stock, 'unit': p.unit, 'salesQty': sold_map.get(p.name, {}).get('qty', 0)}
            for p in products if sold_map.get(p.name, {}).get('qty', 0) == 0
        ][:15],
    }

    # ---------- بخش ۴: بدهی‌ها و مطالبات ----------
    party_list = []
    for p in Party.objects.all():
        b = p.balance()
        if b != 0:
            party_list.append({'id': str(p.id), 'name': p.name, 'phone': p.phone, 'balance': b})
    debts = {
        'receivablesTotal': receivables,
        'payablesTotal': payables,
        'parties': sorted(party_list, key=lambda x: -abs(x['balance'])),
        'note': 'سررسید برای طرف‌حساب‌ها ثبت نشده — پس از افزودن فیلد سررسید، موارد سررسیدشده اینجا نمایش داده می‌شود.',
        'overdueReceivables': 0, 'overduePayables': 0,
    }

    # ---------- بخش ۵: صندوق و بانک ----------
    accs = [a.to_dict() for a in accounts]
    recent_tx = sorted(all_tx, key=lambda t: (t.date, t.created_at or t.id.hex), reverse=True)[:8]
    transfers = [t.to_dict() for t in Transfer.objects.all()[:10]]
    cashbox = {
        'accounts': accs, 'cash': cash, 'bank': bank,
        'todayIncome': today_income, 'todayExpense': today_expense,
        'recent': [{
            'id': str(t.id), 'date': t.date, 'type': t.type,
            'category': t.category, 'note': (t.note or '')[:60], 'amount': t.amount,
            'accountName': t.account.name if t.account_id else None,
        } for t in recent_tx],
        'transfers': transfers,
    }

    # ---------- بخش ۷: عملکرد کالاها ----------
    perf = []
    for p in products:
        s2 = sold_map.get(p.name, {'qty': 0, 'amount': 0, 'profit': 0})
        margin = round(s2['profit'] / s2['amount'] * 100, 1) if s2['amount'] else None
        qty = s2['qty']
        movement = ('بدون گردش' if qty == 0
                    else 'کم‌گردش' if qty <= 3
                    else 'پرفروش' if qty >= 20 else 'عادی')
        perf.append({'id': str(p.id), 'name': p.name, 'qty': qty,
                     'amount': s2['amount'], 'profit': s2['profit'],
                     'margin': margin, 'movement': movement})

    # ---------- بخش ۸: فعالیت‌های اخیر ----------
    acts = []
    for t in sorted(all_tx, key=lambda x: (x.date, x.created_at or x.id.hex), reverse=True)[:12]:
        acts.append({'kind': 'فروش' if t.type == 'income' and t.items.all() else 'دریافت' if t.type == 'income' else 'هزینه',
                     'date': t.date, 'created': int((t.created_at or datetime.now(dt_tz.utc)).timestamp() * 1000) if t.created_at else None,
                     'amount': t.amount, 'detail': (t.note or t.category or '')[:70]})
    for a in AuditLog.objects.all()[:12]:
        acts.append({'kind': f'تغییر ({a.model})', 'date': '',
                     'created': int(a.created_at.timestamp() * 1000) if a.created_at else None,
                     'amount': None, 'detail': f'{a.action}: {a.detail or a.model_name}'[:70]})
    acts.sort(key=lambda x: x['created'] or 0, reverse=True)

    # ---------- هدف فروش ----------
    goal_obj = MonthlyGoal.objects.filter(month=month).first()
    goal = None
    if goal_obj:
        goal = {
            'month': month, 'amount': goal_obj.amount,
            'achieved': month_sales,
            'pct': round(month_sales / goal_obj.amount * 100, 1) if goal_obj.amount else None,
        }

    # ---------- هشدارها ----------
    alerts = _build_alerts(all_tx, products, accounts, cash, today)

    return _ok({
        'range': {'from': from_str, 'to': to_str},
        'summary': summary,
        'charts': charts,
        'inventory': inventory,
        'debts': debts,
        'cashbox': cashbox,
        'productPerf': perf,
        'activity': acts[:18],
        'alerts': alerts,
        'goal': goal,
    })


# ================= هشدارهای هوشمند (قواعد مشخص روی داده واقعی) =================

def _build_alerts(all_tx, products, accounts, cash, today):
    dismissed = set(AlertDismiss.objects.values_list('key', flat=True))
    alerts = []

    def add(key, level, title, detail, when):
        if key in dismissed:
            return
        alerts.append({'key': key, 'level': level, 'title': title,
                       'detail': detail, 'date': when})

    now_ms = int(datetime.now(dt_tz.utc).timestamp() * 1000)

    # ۱) اتمام/کاهش موجودی
    for p in products:
        if p.stock <= 0:
            add(f'out:{p.id}', 'critical', 'اتمام موجودی کالا',
                f'«{p.name}» ناموجود شده است — موجودی صفر.', now_ms)
        elif p.min_stock > 0 and p.stock <= p.min_stock:
            add(f'low:{p.id}:{p.stock}', 'important', 'کاهش موجودی کالا',
                f'«{p.name}»: موجودی {p.stock} {p.unit} به حداقل مجاز ({p.min_stock}) رسیده است.', now_ms)

    # ۲) انقضا
    from .views_jalali import days_until_jalali
    for p in products:
        d = days_until_jalali(p.expiry)
        if d is None:
            continue
        if d < 0:
            add(f'exp:{p.id}', 'critical', 'کالای منقضی',
                f'«{p.name}» {abs(d)} روز پیش منقضی شده — از قفسه جمع و ضایعات ثبت کنید.', now_ms)
        elif d <= 7:
            add(f'exp:{p.id}', 'important', 'نزدیک‌شدن انقضا',
                f'«{p.name}» تا {d} روز آینده منقضی می‌شود.', now_ms)

    # ۳) هزینه غیرعادی: هزینه دسته در این ماه > ۲ برابر میانگین همان دسته در ۶۰ روز قبل
    from .views_jalali import today_jstr, jstr_add_days
    month = today[:7]
    prev_start = jstr_add_days(today, -60)
    cur_cat, prev_cat = {}, {}
    for t in all_tx:
        if t.type != 'expense':
            continue
        if t.date.startswith(month):
            cur_cat[t.category] = cur_cat.get(t.category, 0) + t.amount
        elif t.date >= prev_start:
            prev_cat.setdefault(t.category, []).append(t.amount)
    for cat, total in cur_cat.items():
        prev_list = prev_cat.get(cat) or []
        if len(prev_list) >= 2:
            avg = sum(prev_list) / len(prev_list)
            if total > 2 * avg:
                add(f'exp-cat:{cat}:{month}', 'important', 'هزینه غیرعادی',
                    f'هزینه «{cat}» این ماه {total:,} تومان است؛ بیش از ۲ برابر میانگین ۶۰ روز قبل ({avg:,.0f}).', now_ms)

    # ۴) افزایش غیرعادی قیمت خرید: آخرین قیمت > ۱۲۰٪ قیمت قبلی همان کالا
    last_seen = {}
    for pi in PurchaseItem.objects.select_related('invoice').order_by('invoice__date', 'id'):
        pid = str(pi.product_id)
        prev = last_seen.get(pid)
        if prev and pi.unit_price > prev * 1.2 and prev > 0:
            add(f'buyup:{pid}:{pi.unit_price}', 'important', 'افزایش قیمت خرید',
                f'قیمت خرید «{pi.name}» از {prev:,} به {pi.unit_price:,} تومان رسید (+{round((pi.unit_price/prev-1)*100)}%).', now_ms)
        last_seen[pid] = pi.unit_price

    # ۵) کاهش قابل توجه فروش: فروش امروز < ۶۰٪ میانگین ۶ روز قبل
    sales_6 = []
    for i in range(1, 7):
        d = jstr_add_days(today, -i)
        s2 = sum(t.amount for t in all_tx
                 if t.date == d and t.type == 'income' and t.items.all())
        if s2:
            sales_6.append(s2)
    today_sales = sum(t.amount for t in all_tx
                      if t.date == today and t.type == 'income' and t.items.all())
    if sales_6 and today_sales < (sum(sales_6) / len(sales_6)) * 0.6:
        add(f'saledrop:{today}', 'info', 'کاهش فروش',
            f'فروش امروز ({today_sales:,}) کمتر از ۶۰٪ میانگین ۶ روز اخیر ({sum(sales_6)/len(sales_6):,.0f}) است.', now_ms)

    # ۶) مغایرت صندوق: از ماژول صحت
    from .integrity import _integrity_errors_fast
    errs = _integrity_errors_fast()
    for e2 in errs[:5]:
        add(f'integrity:{hash(e2) & 0xffff}', 'critical', 'مغایرت مالی', e2, now_ms)

    # ۷) پشتیبان‌گیری: نبود پشتیبان در ۴۸ ساعت اخیر
    from pathlib import Path
    from django.conf import settings
    bdir = Path(settings.BASE_DIR) / 'backups'
    import time as _t
    latest = 0
    if bdir.exists():
        for f in bdir.glob('backup-*.json'):
            latest = max(latest, f.stat().st_mtime)
    if not latest or (_t.time() - latest > 48 * 3600):
        add('backup:stale', 'important', 'پشتیبان‌گیری قدیمی',
            'آخرین نسخه پشتیبان بیش از ۴۸ ساعت پیش است — یک پشتیبان جدید تهیه کنید.', now_ms)

    order = {'critical': 0, 'important': 1, 'info': 2}
    alerts.sort(key=lambda a: order[a['level']])
    return alerts[:30]


@require_http_methods(['POST'])
@csrf_exempt
@protected
def alerts_check(request):
    """علامت‌گذاری هشدار به‌عنوان بررسی‌شده"""
    d = _body(request)
    keys = d.get('keys') or []
    for k in keys:
        AlertDismiss.objects.get_or_create(key=str(k)[:200])
    audit('update', 'alert', '', f'بررسی‌شده: {len(keys)} هشدار')
    return _ok(len(keys))


# ================= هدف فروش ماهانه =================

@require_http_methods(['GET', 'POST'])
@csrf_exempt
@protected
def goal(request):
    today = _today_str()
    month = _month_of(today)
    if request.method == 'POST':
        d = _body(request)
        amount = int(d.get('amount') or 0)
        if amount <= 0:
            return _err('مبلغ هدف معتبر وارد کنید')
        obj, _ = MonthlyGoal.objects.update_or_create(month=month, defaults={'amount': amount})
        audit('update', 'goal', month, f'هدف فروش {month}: {amount}')
        return _ok(obj.to_dict())
    obj = MonthlyGoal.objects.filter(month=month).first()
    return _ok(obj.to_dict() if obj else None)


# ================= انتقال بین صندوق و بانک =================

@require_http_methods(['GET', 'POST'])
@csrf_exempt
@protected
def transfers(request):
    if request.method == 'GET':
        return _ok([t.to_dict() for t in Transfer.objects.all()[:50]])
    d = _body(request)
    date = str(d.get('date') or '')
    if not is_valid_jalali(date):
        return _err('تاریخ نامعتبر است')
    amount = int(d.get('amount') or 0)
    if amount <= 0:
        return _err('مبلغ معتبر وارد کنید')
    try:
        src = Account.objects.get(id=d.get('fromId'))
        dst = Account.objects.get(id=d.get('toId'))
    except (Account.DoesNotExist, ValueError, TypeError):
        return _err('حساب مبدا/مقصد یافت نشد')
    if src.id == dst.id:
        return _err('حساب مبدا و مقصد یکسان است')
    tr = Transfer.objects.create(from_account=src, to_account=dst, amount=amount,
                                 date=date, note=str(d.get('note') or ''))
    audit('create', 'transfer', tr.id, f'{amount:,} از {src.name} به {dst.name}',
          after=tr.to_dict())
    return _ok(tr.to_dict())