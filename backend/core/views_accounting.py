import json
from django.http import JsonResponse
from django.views.decorators.csrf import csrf_exempt
from django.views.decorators.http import require_http_methods
from .models import Account, Party, Transaction
from .audit import audit


def ok(data):
    return JsonResponse({'ok': True, 'data': data})


def err(msg, status=400):
    return JsonResponse({'ok': False, 'error': msg}, status=status)


def body(request):
    if not request.body:
        return {}
    return json.loads(request.body.decode('utf-8'))


# ================= صندوق نقدی / حساب بانکی =================

@require_http_methods(['GET', 'POST'])
@csrf_exempt
def accounts(request):
    if request.method == 'GET':
        return ok([a.to_dict() for a in Account.objects.all()])
    d = body(request)
    name = str(d.get('name') or '').strip()
    if not name:
        return err('نام حساب را وارد کنید')
    typ = d.get('type') if d.get('type') in ('cash', 'bank') else 'cash'
    a = Account.objects.create(
        name=name, type=typ,
        opening_balance=int(d.get('openingBalance') or 0))
    audit('create', 'account', a.id, name)
    return ok(a.to_dict())


@require_http_methods(['DELETE'])
@csrf_exempt
def account_detail(request, aid):
    try:
        a = Account.objects.get(id=aid)
    except (Account.DoesNotExist, ValueError, TypeError):
        return err('حساب یافت نشد', 404)
    a.delete()
    audit('delete', 'account', aid, a.name)
    return ok(True)


# ================= بدهکار / طلبکار =================

@require_http_methods(['GET', 'POST'])
@csrf_exempt
def parties(request):
    if request.method == 'GET':
        return ok([p.to_dict() for p in Party.objects.all()])
    d = body(request)
    name = str(d.get('name') or '').strip()
    if not name:
        return err('نام طرف حساب را وارد کنید')
    p = Party.objects.create(
        name=name,
        phone=str(d.get('phone') or ''),
        note=str(d.get('note') or ''))
    audit('create', 'party', p.id, name)
    return ok(p.to_dict())


@require_http_methods(['DELETE'])
@csrf_exempt
def party_detail(request, pid):
    try:
        p = Party.objects.get(id=pid)
    except (Party.DoesNotExist, ValueError, TypeError):
        return err('طرف حساب یافت نشد', 404)
    p.delete()
    audit('delete', 'party', pid, p.name)
    return ok(True)


# ================= گزارش سود و زیان =================

def _tx_in_range(request):
    frm = request.GET.get('from') or ''
    to = request.GET.get('to') or ''
    qs = Transaction.objects.all()
    if frm:
        qs = qs.filter(date__gte=frm)
    if to:
        qs = qs.filter(date__lte=to)
    return qs


def _by_category(qs, tx_type):
    out = {}
    for t in qs.filter(type=tx_type):
        key = t.category or 'سایر'
        out[key] = out.get(key, 0) + t.amount
    return sorted(out.items(), key=lambda kv: -kv[1])


@require_http_methods(['GET'])
@csrf_exempt
def report_pl(request):
    qs = _tx_in_range(request)
    income = sum(t.amount for t in qs.filter(type='income'))
    expense = sum(t.amount for t in qs.filter(type='expense'))
    cogs = sum(t.cost for t in qs.filter(type='income'))
    return ok({
        'income': income,
        'expense': expense,
        'cogs': cogs,
        'grossProfit': income - cogs,
        'netProfit': income - expense,
        'incomeByCategory': [{'category': k, 'amount': v} for k, v in _by_category(qs, 'income')],
        'expenseByCategory': [{'category': k, 'amount': v} for k, v in _by_category(qs, 'expense')],
        'salesCount': qs.filter(type='income').count(),
    })


def _day_key(date_str):
    return date_str.rsplit('-', 1)[0]  # YYYY-MM


@require_http_methods(['GET'])
@csrf_exempt
def report_monthly(request):
    """درآمد/هزینه/سود به تفکیک ماه"""
    qs = _tx_in_range(request)
    months = {}
    for t in qs:
        key = _day_key(t.date)
        m = months.setdefault(key, {'month': key, 'income': 0, 'expense': 0, 'profit': 0})
        if t.type == 'income':
            m['income'] += t.amount
            m['profit'] += t.profit
        else:
            m['expense'] += t.amount
    return ok(sorted(months.values(), key=lambda m: m['month'], reverse=True))