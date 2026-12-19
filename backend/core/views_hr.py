import json
from django.http import JsonResponse
from django.views.decorators.csrf import csrf_exempt
from django.views.decorators.http import require_http_methods
from .models import Employee, SalaryPayment, Transaction, Product
from .audit import audit
from .views import is_valid_jalali


def ok(data):
    return JsonResponse({'ok': True, 'data': data})


def err(msg, status=400):
    return JsonResponse({'ok': False, 'error': msg}, status=status)


def body(request):
    if not request.body:
        return {}
    return json.loads(request.body.decode('utf-8'))


def _get(pk):
    try:
        return Employee.objects.get(id=pk)
    except (Employee.DoesNotExist, ValueError, TypeError):
        return None


@require_http_methods(['GET', 'POST'])
@csrf_exempt
def employees(request):
    if request.method == 'GET':
        return ok([e.to_dict() for e in Employee.objects.all()])
    d = body(request)
    name = str(d.get('name') or '').strip()
    if not name:
        return err('نام کارمند را وارد کنید')
    e = Employee.objects.create(
        name=name, role=str(d.get('role') or ''),
        monthly_salary=int(d.get('monthlySalary') or 0),
        active=bool(d.get('active', True)))
    audit('create', 'employee', e.id, name)
    return ok(e.to_dict())


@require_http_methods(['DELETE'])
@csrf_exempt
def employee_detail(request, eid):
    e = _get(eid)
    if not e:
        return err('کارمند یافت نشد', 404)
    e.delete()
    audit('delete', 'employee', eid, e.name)
    return ok(True)


@require_http_methods(['GET', 'POST'])
@csrf_exempt
def salaries(request):
    if request.method == 'GET':
        return ok([p.to_dict() for p in SalaryPayment.objects.all()])
    d = body(request)
    e = _get(d.get('employeeId'))
    if not e:
        return err('کارمند یافت نشد')
    date = str(d.get('date') or '')
    if not is_valid_jalali(date):
        return err('تاریخ نامعتبر است')
    amount = int(d.get('amount') or 0)
    if amount <= 0:
        return err('مبلغ معتبر وارد کنید')
    p = SalaryPayment.objects.create(
        employee=e, amount=amount, date=date,
        note=str(d.get('note') or ''))
    # ثبت خودکار هزینه حقوق در دفاتر مالی
    Transaction.objects.create(
        type='expense', date=date, category='حقوق کارکنان',
        note=f'حقوق {e.name}' + (f' — {p.note}' if p.note else ''),
        amount=amount, cost=0, profit=0)
    audit('create', 'salary', p.id, f'{e.name}: {amount}')
    return ok(p.to_dict())